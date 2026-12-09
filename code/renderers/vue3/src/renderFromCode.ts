import { logger } from 'storybook/internal/client-logger';
import type { ArgsStoryFn, RenderFromCode } from 'storybook/internal/types';

import {
  type ComponentOptions,
  type InjectionKey,
  type ShallowRef,
  compile,
  h,
  inject,
  isReactive,
  isVNode,
  onErrorCaptured,
  provide,
  shallowRef,
  toRefs,
} from 'vue';

import { typedRenders } from './render.ts';
import type { VueRenderer } from './types.ts';

type Edit = { draw: (...args: any[]) => any; onError: (error: unknown) => void };

// EXPERIMENT: a template drawn without the compiler's optimizations, which assume the vnodes of the
// same template on both sides of a patch.
const plain = (node: any): any => {
  if (Array.isArray(node)) {
    node.forEach(plain);
    return node;
  }
  if (!isVNode(node)) {
    return node;
  }
  (node as any).patchFlag = -2;
  (node as any).dynamicChildren = null;
  const children = (node as any).children;
  if (Array.isArray(children)) {
    children.forEach(plain);
  } else if (children && typeof children === 'object') {
    for (const key of Object.keys(children)) {
      const slot = children[key];
      if (key !== '_' && typeof slot === 'function') {
        children[key] = (...a: unknown[]) => plain(slot(...a));
      }
    }
    children._ = 2;
  }
  return node;
};
const stables = new WeakMap<HTMLElement, ComponentOptions>();

// The edit each canvas is drawn by. A story that typed code draws already takes the next edit in
// place: what its setup holds stays, and only its template is drawn anew.
const drawn = new WeakMap<HTMLElement, ShallowRef<Edit>>();

// What the story's setup returned, and its args, for the template of each edit to name.
const STORY: InjectionKey<object> = Symbol('story');

export const renderFromCode: RenderFromCode<VueRenderer> = (code, { scope, render, onError }) => {
  // Vue reads a template that starts with `#` as the selector of an element.
  const draw = compile(code.replace(/^#/, '&#35;'), {
    hoistStatic: false,
    cacheHandlers: false,
    onError: ({ message, loc }) => {
      throw Object.assign(
        new SyntaxError(loc ? `${message} (${loc.start.line}:${loc.start.column})` : message),
        { codeLine: loc?.start.line }
      );
    },
  });

  // Vue keeps a name that starts with `$` or `_` to itself, and warns for one a setup returns.
  const names = Object.fromEntries(Object.entries(scope).filter(([name]) => !/^[$_]/.test(name)));

  const typed: ArgsStoryFn<VueRenderer> = (args, context) => {
    const story = render(args, context);
    const own: ComponentOptions = typeof story === 'function' || isVNode(story) ? {} : story;
    const shown = drawn.get(context.canvasElement) ?? shallowRef<Edit>({ draw, onError });
    drawn.set(context.canvasElement, shown);
    shown.value = { draw, onError };
    const component = stables.get(context.canvasElement) ?? {
      components: { __proto__: scope, ...own.components },
      setup: () => ({ ...names, ...inject(STORY) }),
      // A template compiled at runtime reads its names through `with`, which Vue gives a proxy of its own.
      render: Object.assign((...a: unknown[]) => plain(shown.value.draw(...a)), { _rc: true }),
    };
    stables.set(context.canvasElement, component);

    // The story's own setup runs a level below where its errors are caught, as a hook of it may
    // throw for what an edit wrote, such as a ref the template no longer gives.
    const ownSetup: ComponentOptions = {
      props: own.props,
      setup(props, setupContext) {
        const state = own.setup?.(props, setupContext);
        provide(STORY, { ...toRefs(args), ...(isReactive(state) ? toRefs(state) : state) });
        return () => h(component);
      },
    };
    return {
      setup() {
        onErrorCaptured((error) => {
          logger.error(error);
          shown.value.onError(error);
          return false;
        });
        return () => h(ownSetup);
      },
    };
  };
  typedRenders.add(typed);
  return typed;
};
