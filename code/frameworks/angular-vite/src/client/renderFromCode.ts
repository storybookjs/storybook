import type { RenderFromCode } from 'storybook/internal/types';

import { parseTemplate } from '@angular/compiler';
import { ErrorHandler } from '@angular/core';

import type { AngularRenderer } from './types.ts';

// Angular also rejects the drawing of a template that threw as it was created, but the preview
// already draws the story as it was before.
export const errorsOfTypedTemplates = new WeakSet<object>();

/**
 * Draws a story from a typed template, with everything else its render returns. The template can
 * name the values of the story's file, as the code under the story does for an arg of one.
 */
export const renderFromCode: RenderFromCode<AngularRenderer> = (
  template,
  { scope, render, onError }
) => {
  const [error] = parseTemplate(template, '').errors ?? [];
  if (error) {
    const { line, col } = error.span.start;
    throw new SyntaxError(`${error.msg.replace(/ in @\d+:\d+$/, '')} (${line + 1}:${col + 1})`);
  }
  const named = Object.fromEntries(
    Object.entries(scope).filter(([name]) =>
      new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(template)
    )
  );
  // Angular hands what a story throws, while it is drawn or later, to the application's handler.
  const handleError = (error: unknown) => {
    if (error instanceof Object) {
      errorsOfTypedTemplates.add(error);
    }
    onError(error);
  };
  const errorHandler = { provide: ErrorHandler, useValue: { handleError } };
  return (args, context) => {
    const story = render(args, context);
    return {
      ...story,
      template,
      props: { ...named, ...story.props },
      applicationConfig: {
        ...story.applicationConfig,
        providers: [...(story.applicationConfig?.providers ?? []), errorHandler],
      },
    };
  };
};
