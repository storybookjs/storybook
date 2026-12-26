import * as React from 'react';

import { isEqualWith } from 'es-toolkit/predicate';

/**
 * Storybook renders React Server Components (RSC) in the browser by wrapping the story in
 * `<Suspense>` and relying on React's (unsupported) handling of async client components.
 *
 * Since React 19 RC1 (Suspense sibling pre-warming), React commits the fallback right away and
 * re-runs the suspended component from scratch on every retry. An async component creates a brand
 * new Promise on every run, so React never observes a resolved promise and re-renders forever.
 *
 * @see https://github.com/storybookjs/storybook/issues/30317
 * @see https://github.com/storybookjs/storybook/issues/29255
 *
 * To make the render converge, async function components are replaced by a thin client component
 * that caches the Promise per component + props in a story-scoped React context and reads it with
 * `React.use()`. Frameworks apply `wrapAsyncComponent` at the JSX runtime level (see
 * `@storybook/nextjs/rsc/jsx-runtime` and `@storybook/nextjs-vite/rsc/jsx-runtime`), while the
 * renderer applies it to the story's `component` in the default `render` function, which creates
 * the element with `React.createElement`.
 */

type AnyProps = Record<string, unknown>;

type AsyncFunctionComponent<Props = never> = ((props: Props) => Promise<React.ReactNode>) & {
  displayName?: string;
};

type CacheEntry = { props: unknown; promise: Promise<React.ReactNode> };

export type AsyncComponentPromiseCache = WeakMap<
  AsyncFunctionComponent,
  Map<React.Key | null, CacheEntry[]>
>;

type GlobalRscState = {
  wrappers: WeakMap<AsyncFunctionComponent, React.FunctionComponent<AnyProps>>;
  cacheContext: React.Context<AsyncComponentPromiseCache | null>;
  fallbackCache: AsyncComponentPromiseCache;
};

/**
 * Prop under which the JSX runtime forwards the element `key` to the wrapper so that keyed
 * siblings get their own cache bucket.
 */
const INSTANCE_KEY_PROP = '__storybookAsyncComponentKey';

const REACT_ELEMENT_TYPES = new Set<symbol>([
  Symbol.for('react.transitional.element'),
  Symbol.for('react.element'),
]);

const GLOBAL_RSC_STATE_KEY = Symbol.for('storybook.react.asyncComponentState');

// Stored on `globalThis` so `@storybook/react` (entry-preview) and `@storybook/react/internal/rsc`
// (JSX runtime shims) share the same Context and wrapper cache even across distinct module loads.
const getGlobalRscState = (): GlobalRscState => {
  const globalObj = globalThis as Record<symbol, GlobalRscState | undefined>;
  let state = globalObj[GLOBAL_RSC_STATE_KEY];
  if (!state) {
    state = {
      wrappers: new WeakMap(),
      cacheContext: React.createContext<AsyncComponentPromiseCache | null>(null),
      fallbackCache: new WeakMap(),
    };
    globalObj[GLOBAL_RSC_STATE_KEY] = state;
  }
  return state;
};

export const createAsyncComponentCache = (): AsyncComponentPromiseCache => new WeakMap();

/**
 * Provides an isolated async component promise cache scoped to a single story render root.
 * Must sit above `<React.Suspense>` so the cache survives Suspense retries and is dropped when the
 * story root unmounts.
 */
export const AsyncComponentCacheProvider: React.FunctionComponent<{
  children?: React.ReactNode;
}> = ({ children }) => {
  const cacheRef = React.useRef<AsyncComponentPromiseCache | null>(null);
  if (!cacheRef.current) {
    cacheRef.current = createAsyncComponentCache();
  }
  const { cacheContext: CacheContext } = getGlobalRscState();
  return <CacheContext.Provider value={cacheRef.current}>{children}</CacheContext.Provider>;
};

export const isAsyncFunctionComponent = (type: unknown): type is AsyncFunctionComponent =>
  typeof type === 'function' && type.constructor?.name === 'AsyncFunction';

const isReactElement = (
  value: unknown
): value is { type: unknown; key: unknown; props: AnyProps } =>
  typeof value === 'object' &&
  value !== null &&
  REACT_ELEMENT_TYPES.has((value as { $$typeof?: symbol }).$$typeof as symbol);

const comparePropsValue = (a: unknown, b: unknown): boolean | undefined => {
  if (Object.is(a, b)) {
    return true;
  }
  if (typeof a === 'function' || typeof b === 'function') {
    // Story render functions recreate inline callbacks on every Suspense retry; match by
    // source, name and arity so retries converge while `useId()` keeps separate tree instances
    // in distinct cache buckets.
    return (
      typeof a === 'function' &&
      typeof b === 'function' &&
      a.toString() === b.toString() &&
      a.name === b.name &&
      a.length === b.length
    );
  }
  if (isReactElement(a) || isReactElement(b)) {
    return (
      isReactElement(a) &&
      isReactElement(b) &&
      Object.is(a.type, b.type) &&
      a.key === b.key &&
      isStructurallyEqual(a.props, b.props)
    );
  }
  if (a instanceof URL || b instanceof URL) {
    return a instanceof URL && b instanceof URL && a.href === b.href;
  }
  if (
    a instanceof Promise ||
    b instanceof Promise ||
    a instanceof WeakMap ||
    b instanceof WeakMap ||
    a instanceof WeakSet ||
    b instanceof WeakSet
  ) {
    return false;
  }
  return undefined;
};

/**
 * Structural equality for the props of a server component. Props coming from a re-executed parent
 * (story function, decorators, client components) are new objects on every render, but a server
 * component only needs to run again when their _values_ differ.
 */
export const isStructurallyEqual = (a: unknown, b: unknown): boolean =>
  isEqualWith(a, b, comparePropsValue);

export const getAsyncComponentPromise = <Props,>(
  type: AsyncFunctionComponent<Props>,
  props: Props,
  key: React.Key | null = null,
  promiseCache: AsyncComponentPromiseCache = getGlobalRscState().fallbackCache
): Promise<React.ReactNode> => {
  let byKey = promiseCache.get(type);
  if (!byKey) {
    byKey = new Map();
    promiseCache.set(type, byKey);
  }
  let entries = byKey.get(key);
  if (!entries) {
    entries = [];
    byKey.set(key, entries);
  }
  const cached = entries.find((entry) => isStructurallyEqual(entry.props, props));
  if (cached) {
    return cached.promise;
  }

  const promise = type(props);
  entries.push({ props, promise });
  return promise;
};

/**
 * Returns a sync client component standing in for an async (server) component. Anything that is
 * not an async function component is returned untouched, so this is safe to apply to every JSX
 * element type.
 */
export const wrapAsyncComponent = <T,>(type: T): T => {
  const use = (React as { use?: <V>(promise: Promise<V>) => V }).use;
  if (!isAsyncFunctionComponent(type) || typeof use !== 'function') {
    return type;
  }

  const { wrappers, cacheContext, fallbackCache } = getGlobalRscState();
  let wrapper = wrappers.get(type);
  if (!wrapper) {
    const AsyncComponent: React.FunctionComponent<AnyProps> = ({
      [INSTANCE_KEY_PROP]: key,
      ...props
    }) => {
      const promiseCache = React.useContext(cacheContext) ?? fallbackCache;
      return use(
        getAsyncComponentPromise(
          type as AsyncFunctionComponent<AnyProps>,
          props,
          (key as React.Key | undefined) ?? null,
          promiseCache
        )
      );
    };
    AsyncComponent.displayName = type.displayName ?? type.name ?? 'AsyncComponent';
    wrappers.set(type, AsyncComponent);
    wrapper = AsyncComponent;
  }
  return wrapper as unknown as T;
};

/**
 * Prepares the arguments of a JSX runtime call (`jsx`, `jsxs`, `jsxDEV`): swaps an async component
 * for its wrapper and forwards the element `key` so that keyed siblings are cached separately.
 * Anything else is returned untouched.
 */
export const prepareAsyncElement = <Type, Props>(
  type: Type,
  props: Props,
  key?: React.Key | null
): { type: Type; props: Props } => {
  const wrapped = wrapAsyncComponent(type);
  if (wrapped === type || key == null) {
    return { type: wrapped, props };
  }
  return { type: wrapped, props: { ...props, [INSTANCE_KEY_PROP]: key } };
};
