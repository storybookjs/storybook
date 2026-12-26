// @vitest-environment happy-dom
import { cleanup, render as renderDom } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as React from 'react';

// React 18 (used in this repo) does not export `use`, so the `{ spy: true }` form cannot provide
// it: the factory only adds a bare mock, its behavior is configured in `beforeEach` below.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  use: vi.fn(),
}));

const {
  AsyncComponentCacheProvider,
  createAsyncComponentCache,
  getAsyncComponentPromise,
  isAsyncFunctionComponent,
  isStructurallyEqual,
  prepareAsyncElement,
  wrapAsyncComponent,
} = await import('./async-component.tsx');
const { render } = await import('../render.tsx');

afterEach(() => {
  cleanup();
});

type SettledPromise = Promise<unknown> & {
  __value?: unknown;
  __settled?: boolean;
  __tracked?: boolean;
};

// React 18 types don't know about `use`, see the mock above.
const use = vi.mocked((React as unknown as { use: (promise: Promise<unknown>) => unknown }).use);

const trackPromise = (promise: SettledPromise) => {
  if (!promise.__tracked) {
    promise.__tracked = true;
    promise.then(
      (value) => {
        promise.__value = value;
        promise.__settled = true;
      },
      () => {
        promise.__settled = true;
      }
    );
  }
};

beforeEach(() => {
  // Stand-in for React 19's `use()`: return the settled value of a promise, throw it otherwise.
  use.mockImplementation((promise: SettledPromise) => {
    if (promise.__settled) {
      return promise.__value;
    }
    trackPromise(promise);
    throw promise;
  });
});

// Async components are not valid JSX element types for React 18 types.
const asComponent = <Props,>(component: (props: Props) => Promise<React.ReactNode>) =>
  component as unknown as React.FunctionComponent<Props>;

const settle = async <T,>(promise: Promise<T>) => {
  const value = await promise;
  Object.assign(promise, { __value: value, __settled: true });
  return value;
};

describe('isAsyncFunctionComponent', () => {
  it('detects async functions and arrows only', () => {
    expect(isAsyncFunctionComponent(async () => null)).toBe(true);
    expect(isAsyncFunctionComponent(async function Component() {})).toBe(true);
    expect(isAsyncFunctionComponent(() => null)).toBe(false);
    expect(isAsyncFunctionComponent(function Component() {})).toBe(false);
    expect(isAsyncFunctionComponent(class Component {})).toBe(false);
    expect(isAsyncFunctionComponent(React.memo(() => null))).toBe(false);
    expect(isAsyncFunctionComponent('div')).toBe(false);
    expect(isAsyncFunctionComponent(null)).toBe(false);
  });
});

describe('isStructurallyEqual', () => {
  const Component = (_props: { label?: string; children?: React.ReactNode }) => null;

  it('compares primitives, arrays, dates and plain objects by value', () => {
    expect(isStructurallyEqual({ a: 1, b: 'x' }, { a: 1, b: 'x' })).toBe(true);
    expect(isStructurallyEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(isStructurallyEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(isStructurallyEqual([1, [2, 3]], [1, [2, 3]])).toBe(true);
    expect(isStructurallyEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(isStructurallyEqual(new Date(0), new Date(0))).toBe(true);
    expect(isStructurallyEqual(new Date(0), new Date(1))).toBe(false);
    expect(isStructurallyEqual(NaN, NaN)).toBe(true);
  });

  it('compares functions by source, name and arity', () => {
    const fn = () => 1;
    expect(isStructurallyEqual(fn, fn)).toBe(true);
    expect(
      isStructurallyEqual(
        () => 1,
        () => 1
      )
    ).toBe(true);
    expect(
      isStructurallyEqual(
        () => 1,
        () => 2
      )
    ).toBe(false);
    expect(
      isStructurallyEqual(
        function a() {},
        function b() {}
      )
    ).toBe(false);
  });

  it('compares React elements by type, key and props', () => {
    expect(
      isStructurallyEqual(<Component>{'child'}</Component>, <Component>{'child'}</Component>)
    ).toBe(true);
    expect(isStructurallyEqual(<Component key="a" />, <Component key="b" />)).toBe(false);
    expect(isStructurallyEqual(<Component />, <div />)).toBe(false);
    expect(
      isStructurallyEqual(
        <div>
          <Component label="a" />
        </div>,
        <div>
          <Component label="b" />
        </div>
      )
    ).toBe(false);
  });

  it('compares Map, Set, URL, RegExp and deep React element trees by value', () => {
    expect(isStructurallyEqual(new Map([['a', 1]]), new Map([['a', 1]]))).toBe(true);
    expect(isStructurallyEqual(new Map([['a', 1]]), new Map([['a', 2]]))).toBe(false);
    expect(isStructurallyEqual(new Set([1, 2]), new Set([1, 2]))).toBe(true);
    expect(isStructurallyEqual(new URL('https://storybook.js.org/a'), new URL('https://storybook.js.org/a'))).toBe(true);
    expect(isStructurallyEqual(new URL('https://storybook.js.org/a'), new URL('https://storybook.js.org/b'))).toBe(false);
    expect(isStructurallyEqual(/abc/gi, /abc/gi)).toBe(true);

    const buildDeepTree = (depth: number): React.ReactElement => {
      let node: React.ReactElement = <span>leaf</span>;
      for (let i = 0; i < depth; i += 1) {
        node = <div>{node}</div>;
      }
      return node;
    };
    expect(isStructurallyEqual(buildDeepTree(60), buildDeepTree(60))).toBe(true);
  });

  it('compares promises by identity only', () => {
    const promise = Promise.resolve(1);
    expect(isStructurallyEqual({ promise }, { promise })).toBe(true);
    expect(isStructurallyEqual({ promise }, { promise: Promise.resolve(1) })).toBe(false);
  });
});

describe('getAsyncComponentPromise', () => {
  it('runs the component once per distinct props and reuses the promise afterwards', () => {
    const cache = createAsyncComponentCache();
    const component = vi.fn(async ({ label }: { label: string }) => <>{label}</>);

    const first = getAsyncComponentPromise(component, { label: 'a' }, null, cache);
    const second = getAsyncComponentPromise(component, { label: 'a' }, null, cache);
    const third = getAsyncComponentPromise(component, { label: 'b' }, null, cache);

    expect(first).toBe(second);
    expect(third).not.toBe(first);
    expect(component).toHaveBeenCalledTimes(2);
  });

  it('keeps two parents passing closures capturing different values isolated by instance key', async () => {
    const cache = createAsyncComponentCache();
    const Child = async ({ read }: { read: () => string }) => <>{read()}</>;
    const makeClosure = (value: string) => () => value;

    const first = getAsyncComponentPromise(Child, { read: makeClosure('first') }, ':r1:', cache);
    const second = getAsyncComponentPromise(Child, { read: makeClosure('second') }, ':r2:', cache);

    expect(first).not.toBe(second);
    await expect(first).resolves.toEqual(<>first</>);
    await expect(second).resolves.toEqual(<>second</>);
  });

  it('does not evict entries when more than 50 keyed instances are rendered', () => {
    const cache = createAsyncComponentCache();
    const component = vi.fn(async ({ id }: { id: number }) => <>{id}</>);

    const firstPass = Array.from({ length: 60 }, (_, id) =>
      getAsyncComponentPromise(component, { id }, id, cache)
    );
    const secondPass = Array.from({ length: 60 }, (_, id) =>
      getAsyncComponentPromise(component, { id }, id, cache)
    );

    expect(secondPass).toEqual(firstPass);
    expect(component).toHaveBeenCalledTimes(60);
  });

  it('isolates caches across distinct story roots', () => {
    const component = vi.fn(async () => null);
    const firstRoot = createAsyncComponentCache();
    const secondRoot = createAsyncComponentCache();

    const first = getAsyncComponentPromise(component, {}, null, firstRoot);
    const second = getAsyncComponentPromise(component, {}, null, secondRoot);

    expect(second).not.toBe(first);
    expect(component).toHaveBeenCalledTimes(2);
  });

  it('keeps a rejected promise so that a failing component is not retried forever', async () => {
    const cache = createAsyncComponentCache();
    const component = vi.fn(async () => {
      throw new Error('boom');
    });

    const first = getAsyncComponentPromise(component, {}, null, cache);
    await expect(first).rejects.toThrow('boom');
    expect(getAsyncComponentPromise(component, {}, null, cache)).toBe(first);
    expect(component).toHaveBeenCalledTimes(1);
  });
});

describe('wrapAsyncComponent', () => {
  it('returns non-async types untouched', () => {
    const Sync = () => null;
    class ClassComponent extends React.Component {}
    expect(wrapAsyncComponent(Sync)).toBe(Sync);
    expect(wrapAsyncComponent(ClassComponent)).toBe(ClassComponent);
    expect(wrapAsyncComponent('div')).toBe('div');
    expect(wrapAsyncComponent(React.Fragment)).toBe(React.Fragment);
  });

  it('returns a memoized sync wrapper carrying the original name', () => {
    const Async = asComponent(async function MyServerComponent() {
      return null;
    });
    const Wrapper = wrapAsyncComponent(Async);

    expect(Wrapper).not.toBe(Async);
    expect(isAsyncFunctionComponent(Wrapper)).toBe(false);
    expect((Wrapper as React.FunctionComponent).displayName).toBe('MyServerComponent');
    expect(wrapAsyncComponent(Async)).toBe(Wrapper);
  });

  it('suspends on the cached promise inside AsyncComponentCacheProvider and settles on retry', async () => {
    let runs = 0;
    let pendingPromise: Promise<React.ReactNode> | undefined;
    const Async = async ({ label }: { label: string }) => {
      runs += 1;
      return <span>{label}</span>;
    };
    use.mockImplementationOnce((promise: SettledPromise) => {
      pendingPromise = promise as Promise<React.ReactNode>;
      trackPromise(promise);
      throw promise;
    });
    const Wrapper = wrapAsyncComponent(asComponent(Async));

    const { container } = renderDom(
      <AsyncComponentCacheProvider>
        <React.Suspense fallback={<span>loading</span>}>
          <Wrapper label="a" />
        </React.Suspense>
      </AsyncComponentCacheProvider>
    );

    expect(container.textContent).toBe('loading');
    expect(pendingPromise).toBeInstanceOf(Promise);
    await settle(pendingPromise!);

    // Wait for React Suspense retry microtask to commit the resolved tree.
    await vi.waitFor(() => {
      expect(container.textContent).toBe('a');
    });
    expect(runs).toBe(1);
    expect(use.mock.calls.map(([promise]) => promise)).toEqual([pendingPromise, pendingPromise]);
  });

  it('isolates promises across separate AsyncComponentCacheProvider roots', async () => {
    let runs = 0;
    const Async = async ({ label }: { label: string }) => {
      runs += 1;
      return <span>{label}</span>;
    };
    use.mockImplementation((promise: SettledPromise) => {
      if (promise.__settled) {
        return promise.__value;
      }
      throw promise;
    });
    const Wrapper = wrapAsyncComponent(asComponent(Async));

    renderDom(
      <>
        <AsyncComponentCacheProvider>
          <React.Suspense fallback={null}>
            <Wrapper label="same" />
          </React.Suspense>
        </AsyncComponentCacheProvider>
        <AsyncComponentCacheProvider>
          <React.Suspense fallback={null}>
            <Wrapper label="same" />
          </React.Suspense>
        </AsyncComponentCacheProvider>
      </>
    );

    expect(runs).toBe(2);
  });

  it('converges when a story render function recreates an inline callback prop across Suspense retries', async () => {
    let runs = 0;
    const AsyncList = async ({ onSelect }: { onSelect: (id: number) => string }) => {
      runs += 1;
      return <span>{onSelect(1)}</span>;
    };
    const WrappedList = wrapAsyncComponent(asComponent(AsyncList));
    const renderFn = () => <WrappedList onSelect={(id) => `item-${id}`} />;
    const { container } = renderDom(
      <AsyncComponentCacheProvider>
        <React.Suspense fallback={<span>loading</span>}>
          {React.createElement(renderFn)}
        </React.Suspense>
      </AsyncComponentCacheProvider>
    );

    await vi.waitFor(() => {
      expect(container.textContent).toBe('item-1');
    });
    expect(runs).toBe(1);
  });

  it('converges when a story render function passes children with an inline handler across Suspense retries', async () => {
    let runs = 0;
    const AsyncLayout = async ({ children }: { children: React.ReactNode }) => {
      runs += 1;
      return <div>{children}</div>;
    };
    const WrappedLayout = wrapAsyncComponent(asComponent(AsyncLayout));
    const renderFn = () => (
      <WrappedLayout>
        <button onClick={() => {}}>Save</button>
      </WrappedLayout>
    );
    const { container } = renderDom(
      <AsyncComponentCacheProvider>
        <React.Suspense fallback={<span>loading</span>}>
          {React.createElement(renderFn)}
        </React.Suspense>
      </AsyncComponentCacheProvider>
    );

    await vi.waitFor(() => {
      expect(container.textContent).toBe('Save');
    });
    expect(runs).toBe(1);
  });
});

describe('prepareAsyncElement', () => {
  it('swaps async types and forwards the key through a private prop', () => {
    const Async = asComponent(async (_props: { label: string }) => null);
    const prepared = prepareAsyncElement(Async, { label: 'a' }, 'row-1');

    expect(prepared.type).toBe(wrapAsyncComponent(Async));
    expect(prepared.props).toMatchObject({ label: 'a', __storybookAsyncComponentKey: 'row-1' });
    expect(prepareAsyncElement(Async, { label: 'a' }, null).props).toEqual({ label: 'a' });
  });

  it('leaves everything else untouched', () => {
    const Sync = () => null;
    const props = { label: 'a' };

    expect(prepareAsyncElement(Sync, props, 'key')).toEqual({ type: Sync, props });
    expect(prepareAsyncElement('div', props, 'key')).toEqual({ type: 'div', props });
  });

  it('does not leak the key prop into the async component', async () => {
    let received: unknown;
    const Async = asComponent(async (props: { label: string }) => {
      received = props;
      return null;
    });
    const prepared = prepareAsyncElement(Async, { label: 'a' }, 'row-1');
    const Wrapper = prepared.type as React.FunctionComponent<Record<string, unknown>>;

    renderDom(
      <AsyncComponentCacheProvider>
        <React.Suspense fallback={null}>
          <Wrapper {...(prepared.props as Record<string, unknown>)} />
        </React.Suspense>
      </AsyncComponentCacheProvider>
    );
    expect(received).toEqual({ label: 'a' });
  });
});

describe('default render', () => {
  const Async = asComponent(async (_props: { label: string }) => null);
  const context = (rsc: boolean) =>
    ({
      id: 'story',
      component: Async,
      parameters: { react: { rsc } },
    }) as unknown as Parameters<typeof render>[1];

  it('swaps an async story component for the cached wrapper when RSC is enabled', () => {
    expect(render({ label: 'a' }, context(true))).toMatchObject({
      type: wrapAsyncComponent(Async),
      props: { label: 'a' },
    });
  });

  it('renders the component as is otherwise', () => {
    expect(render({ label: 'a' }, context(false))).toMatchObject({
      type: Async,
      props: { label: 'a' },
    });
  });
});
