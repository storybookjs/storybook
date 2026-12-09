import type { ArgsStoryFn, RenderFromCode } from 'storybook/internal/types';

import { parseTemplate } from '@angular/compiler';
import { APP_BOOTSTRAP_LISTENER, ErrorHandler } from '@angular/core';

import type { AngularRenderer } from './types.ts';

export const errorsOfTypedTemplates = new WeakSet<object>();

export const typedRenders = new WeakSet<object>();

// Draws a story from a typed template, with everything else its render returns. The template can
// also name a value of the story's file.
export const renderFromCode: RenderFromCode<AngularRenderer> = (
  template,
  { scope, render, onError }
) => {
  const [error] = parseTemplate(template, '').errors ?? [];
  if (error) {
    const { line, col } = error.span.start;
    const message = `${error.msg.replace(/ in @\d+:\d+$/, '')} (${line + 1}:${col + 1})`;
    throw Object.assign(new SyntaxError(message), { codeLine: line + 1 });
  }
  const named = Object.fromEntries(
    Object.entries(scope).filter(([name]) =>
      new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(template)
    )
  );
  const typed: ArgsStoryFn<AngularRenderer> = (args, context) => {
    const story = render(args, context);
    // Once Angular has drawn the template, an error may come from a click or from the rest of the
    // page, as Angular's global error listeners report those to the same handler.
    let drawn = false;
    const handleError = (thrown: unknown) => {
      if (!drawn) {
        if (thrown instanceof Object) {
          errorsOfTypedTemplates.add(thrown);
        }
        onError(thrown);
      }
      new ErrorHandler().handleError(thrown);
    };
    return {
      ...story,
      template,
      props: { ...named, ...story.props },
      applicationConfig: {
        ...story.applicationConfig,
        providers: [
          ...(story.applicationConfig?.providers ?? []),
          { provide: ErrorHandler, useValue: { handleError } },
          { provide: APP_BOOTSTRAP_LISTENER, multi: true, useValue: () => (drawn = true) },
        ],
      },
    };
  };
  typedRenders.add(typed);
  return typed;
};
