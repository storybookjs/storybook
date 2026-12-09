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

type Edit = {
  draw: (context: object, cache: unknown[]) => unknown;
  // The cache of `v-once` and `v-memo`, by place in the template: the edit's own, on each canvas.
  cache: unknown[];
  onError: (error: unknown) => void;
};

// The edit each canvas is drawn by. A story that typed code draws already takes the next edit in
// place: what its setup holds stays, and so does what the components of its template hold, as the
// template's component stays and only its render follows the edit.
const drawn = new WeakMap<HTMLElement, ShallowRef<Edit | undefined>>();

// Vue's diff trusts what the compiler marked of a template's vnodes only between two drawings of
// the same template. An edit draws another one, so each vnode of the template says what Vue's own
// render functions and slots written by hand say: compare all of me (`PatchFlags.BAIL` of
// `@vue/shared`, which `vue` does not hand out). The vnodes a component draws itself keep their
// marks. A vnode drawn again, as one of `v-once`, is compared in full already.
const BAIL = -2;
const bailed = new WeakSet<object>();
function bail<Node>(node: Node): Node {
  if (Array.isArray(node)) {
    node.forEach(bail);
  } else if (isVNode(node) && !bailed.has(node)) {
    bailed.add(node);
    node.patchFlag = BAIL;
    // What a `<Suspense>` shows, which Vue takes from its slots when the vnode is made.
    const suspense = node as { ssContent?: unknown; ssFallback?: unknown };
    bail(suspense.ssContent);
    bail(suspense.ssFallback);
    const { children } = node;
    if (Array.isArray(children)) {
      children.forEach(bail);
    } else if (children && typeof children === 'object' && !isVNode(children)) {
      // Slots as a render function writes them, without the compiler's mark of stable slots.
      node.children = Object.fromEntries(
        Object.entries(children).flatMap(([name, slot]) =>
          typeof slot === 'function' ? [[name, (...props: unknown[]) => bail(slot(...props))]] : []
        )
      );
    }
  }
  return node;
}

// What the story's setup returned, and its args, for the template of each edit to name.
const STORY: InjectionKey<object> = Symbol('story');

export const renderFromCode: RenderFromCode<VueRenderer> = (code, { scope, render, onError }) => {
  // Vue reads a template that starts with `#` as the selector of an element.
  const draw = compile(code.replace(/^#/, '&#35;'), {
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
    const shown = drawn.get(context.canvasElement) ?? shallowRef<Edit>();
    drawn.set(context.canvasElement, shown);
    if (shown.value?.draw !== draw) {
      shown.value = { draw: draw as Edit['draw'], cache: [], onError };
    }

    // The template's component, which the story keeps while it is typed in. An edit that throws
    // while it is drawn leaves the drawing before it, and what its components hold, as it was.
    let last: unknown;
    const template: ComponentOptions = {
      ...own,
      // Inherited, not registered: Vue warns for a registered name of an HTML tag, such as `meta`.
      components: { __proto__: scope, ...own.components },
      setup: () => ({ ...names, ...inject(STORY) }),
      // Marked as Vue marks a template it compiles at runtime, which names what it reads by `with`.
      render: Object.assign(
        (context: object) => {
          try {
            last = bail(shown.value!.draw(context, shown.value!.cache));
          } catch (error) {
            if (last === undefined) {
              throw error;
            }
            logger.error(error);
            shown.value!.onError(error);
          }
          return last;
        },
        { _rc: true }
      ),
    };

    // The story's own setup runs a level below where its errors are caught, as a hook of it may
    // throw for what an edit wrote, such as a ref the template no longer gives.
    const ownSetup: ComponentOptions = {
      props: own.props,
      setup(props, setupContext) {
        const state = own.setup?.(props, setupContext);
        provide(STORY, { ...toRefs(args), ...(isReactive(state) ? toRefs(state) : state) });
        return () => h(template);
      },
    };
    return {
      setup() {
        onErrorCaptured((error) => {
          logger.error(error);
          shown.value!.onError(error);
          return false;
        });
        return () => h(ownSetup);
      },
    };
  };
  typedRenders.add(typed);
  return typed;
};
