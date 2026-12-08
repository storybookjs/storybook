import type { RenderFromCode } from 'storybook/internal/types';

import {
  type ComponentOptions,
  compile,
  h,
  isReactive,
  isVNode,
  onErrorCaptured,
  toRefs,
} from 'vue';

import type { VueRenderer } from './types.ts';

/**
 * Draws a story from a typed template, as the component its file's render returns with that
 * template in place of its own. The template can name what that component's `setup` returns, the
 * story's args and the values of the story's file.
 */
export const renderFromCode: RenderFromCode<VueRenderer> = (code, { scope, render, onError }) => {
  // Vue's compiler reports an eval the page refuses as an expression that does not parse.
  new Function('');
  // Vue reads a template that starts with `#` as the selector of an element.
  const draw = compile(code.replace(/^#/, '&#35;'), {
    onError: ({ message, loc }) => {
      throw new SyntaxError(loc ? `${message} (${loc.start.line}:${loc.start.column})` : message);
    },
  });

  return (args, context) => {
    const story = render(args, context);
    // A story that is a function or a vnode has nothing but what it draws.
    const own: ComponentOptions = typeof story === 'function' || isVNode(story) ? {} : story;
    const Typed: ComponentOptions = {
      ...own,
      // Inherited, not registered: Vue warns for a registered name that is an HTML tag, as `meta`.
      components: { __proto__: scope, ...own.components },
      setup(props, setupContext) {
        const state = own.setup?.(props, setupContext);
        return { ...scope, ...toRefs(args), ...(isReactive(state) ? toRefs(state) : state) };
      },
      render: draw,
    };
    return {
      setup() {
        onErrorCaptured((error) => {
          onError(error);
          return false;
        });
        return () => h(Typed);
      },
    };
  };
};
