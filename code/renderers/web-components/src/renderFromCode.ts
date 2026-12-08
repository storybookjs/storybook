import type { RenderFromCode } from 'storybook/internal/types';

import type { WebComponentsRenderer } from './types.ts';

/**
 * Draws a story from typed code. Code that starts with a tag is html, drawn as a page draws it,
 * scripts included. Other code is JavaScript as a story's render writes it, a lit template or a
 * render function, which runs as it is typed: lit's `html` needs no compiler.
 */
export const renderFromCode: RenderFromCode<WebComponentsRenderer> = (code, { scope, onError }) => {
  if (code.trimStart().startsWith('<')) {
    return () => document.createRange().createContextualFragment(code);
  }

  const names = Object.keys(scope);
  // Throws an `EvalError` only where the page's Content Security Policy forbids eval.
  const run = new Function(...names, `'use strict';\nreturn (\n${code}\n);`);
  let value: unknown;
  try {
    value = run(...names.map((name) => scope[name]));
  } catch (error) {
    throw error instanceof EvalError ? new Error(String(error)) : error;
  }

  return (args, context) => {
    try {
      return typeof value === 'function' ? value(args, context) : value;
    } catch (error) {
      onError(error);
      // What the canvas holds, put back as it is, until the preview draws the render before.
      const kept = document.createDocumentFragment();
      kept.append(...context.canvasElement.childNodes);
      return kept;
    }
  };
};
