import { logger } from 'storybook/internal/client-logger';
import type { RenderFromCode } from 'storybook/internal/types';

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

import type { VueRenderer } from './types.ts';

type Edit = { component: ComponentOptions; onError: (error: unknown) => void };

// The edit each canvas is drawn by. A story that typed code draws already takes the next edit in
// place: what its setup holds stays, and only its template is drawn anew.
const drawn = new WeakMap<HTMLElement, ShallowRef<Edit>>();

// What the story's setup returned, and its args, for the template of each edit to name.
const STORY: InjectionKey<object> = Symbol('story');

export const renderFromCode: RenderFromCode<VueRenderer> = (code, { scope, render, onError }) => {
  // Throws where a page forbids eval, before Vue says anything of the code.
  new Function('');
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

  let component: ComponentOptions | undefined;
  return (args, context) => {
    const story = render(args, context);
    const own: ComponentOptions = typeof story === 'function' || isVNode(story) ? {} : story;
    component ??= {
      ...own,
      // Inherited, not registered: Vue warns for a registered name of an HTML tag, such as `meta`.
      components: { __proto__: scope, ...own.components },
      setup: () => ({ ...names, ...inject(STORY) }),
      render: draw,
    };
    const shown = drawn.get(context.canvasElement) ?? shallowRef<Edit>({ component, onError });
    drawn.set(context.canvasElement, shown);
    shown.value = { component, onError };

    // The story's own setup runs a level below where its errors are caught, as a hook of it may
    // throw for what an edit wrote, such as a ref the template no longer gives.
    const ownSetup: ComponentOptions = {
      props: own.props,
      setup(props, setupContext) {
        const state = own.setup?.(props, setupContext);
        provide(STORY, { ...toRefs(args), ...(isReactive(state) ? toRefs(state) : state) });
        return () => h(shown.value.component);
      },
    };
    return {
      inheritAttrs: false,
      setup(_, { attrs }) {
        onErrorCaptured((error) => {
          logger.error(error);
          shown.value.onError(error);
          return false;
        });
        return () => h(ownSetup, attrs);
      },
    };
  };
};
