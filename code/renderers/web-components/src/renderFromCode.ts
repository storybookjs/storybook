import type { RenderFromCode } from 'storybook/internal/types';

import { isTemplateResult } from 'lit/directive-helpers.js';

import type { WebComponentsRenderer } from './types.ts';

// Code that starts with a tag is html, drawn as a page draws it, scripts included. Other code is
// JavaScript as a story's render writes it, which runs as typed: lit's `html` needs no compiler.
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
      const story = typeof value === 'function' ? value(args, context) : value;
      if (!(isTemplateResult(story) || typeof story === 'string' || story instanceof Node)) {
        throw new TypeError(
          `The code returns ${typeof story}, not a lit template, a string or a node to draw.`
        );
      }
      return story as WebComponentsRenderer['storyResult'];
    } catch (error) {
      onError(error);
      // What the canvas holds, put back as it is, until the preview draws the render before.
      const kept = document.createDocumentFragment();
      kept.append(...context.canvasElement.childNodes);
      return kept;
    }
  };
};
