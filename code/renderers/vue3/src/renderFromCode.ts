import { logger } from 'storybook/internal/client-logger';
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

export const renderFromCode: RenderFromCode<VueRenderer> = (code, { scope, render, onError }) => {
  // Throws where a page forbids eval, which Vue's dev compiler says as an expression it cannot parse.
  new Function('');
  // Vue reads a template that starts with `#` as the selector of an element.
  const draw = compile(code.replace(/^#/, '&#35;'), {
    onError: ({ message, loc }) => {
      throw new SyntaxError(loc ? `${message} (${loc.start.line}:${loc.start.column})` : message);
    },
  });

  // Vue keeps a name that starts with `$` or `_` to itself, and warns for one a setup returns.
  const names = Object.fromEntries(Object.entries(scope).filter(([name]) => !/^[$_]/.test(name)));

  return (args, context) => {
    const story = render(args, context);
    const own: ComponentOptions = typeof story === 'function' || isVNode(story) ? {} : story;
    const Typed: ComponentOptions = {
      ...own,
      // Inherited, not registered: Vue warns for a registered `meta`, as for any name of an HTML tag.
      components: { __proto__: scope, ...own.components },
      setup(props, setupContext) {
        const state = own.setup?.(props, setupContext);
        return { ...names, ...toRefs(args), ...(isReactive(state) ? toRefs(state) : state) };
      },
      render: draw,
    };
    return {
      setup() {
        onErrorCaptured((error) => {
          logger.error(error);
          onError(error);
          return false;
        });
        return () => h(Typed);
      },
    };
  };
};
