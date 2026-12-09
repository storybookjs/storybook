import type { RenderFromCode } from 'storybook/internal/types';

import { isTemplateResult } from 'lit/directive-helpers.js';

import { openAt } from './open-markup.ts';
import type { WebComponentsRenderer } from './types.ts';

// Why markup that leaves a tag or a quote open does not compile, on the line of `code` it is in
// where that is known.
function stillOpen(code: string, offset: number | undefined) {
  return Object.assign(new SyntaxError('A tag or the quote of an attribute is still open.'), {
    ...(offset !== undefined && { codeLine: code.slice(0, offset).split('\n').length }),
  });
}

// Where in `code` the place `offset` of a template's text is, its holes written as one character:
// each piece of the template is found after the one before it.
function placeInCode(code: string, pieces: readonly string[], offset: number) {
  let from = 0;
  let left = offset;
  for (const piece of pieces) {
    const at = piece === '' ? from : code.indexOf(piece, from);
    if (at === -1) {
      return undefined;
    }
    if (left <= piece.length) {
      return at + left;
    }
    left -= piece.length + 1;
    from = at + piece.length;
  }
  return undefined;
}

// The first strings lit was given for each template, by their text. Lit draws a template it has
// drawn into a place again by updating its values, and knows a template by its strings: typed code
// evaluated again gives new ones, also where the template reads the same. The last templates only.
const templates = new Map<string, TemplateStringsArray>();
function sameStrings(strings: TemplateStringsArray) {
  const text = strings.raw.join('\u0000');
  const known = templates.get(text) ?? strings;
  templates.delete(text);
  templates.set(text, known);
  if (templates.size > 100) {
    templates.delete(templates.keys().next().value!);
  }
  return known;
}

// Code that starts with a tag is html, drawn as a page draws it, scripts included. Other code is
// JavaScript as a story's render writes it, which runs as typed: lit's `html` needs no compiler.
// Either is not drawn while it leaves a tag or a quote open: the story stays as it was.
export const renderFromCode: RenderFromCode<WebComponentsRenderer> = (code, { scope, onError }) => {
  if (code.trimStart().startsWith('<')) {
    const open = openAt(code);
    if (open !== -1) {
      throw stillOpen(code, open);
    }
    return () => document.createRange().createContextualFragment(code);
  }

  // The `html` of the story's file, which reads each template it is given before lit does.
  const { html } = scope;
  const checked =
    typeof html === 'function'
      ? {
          ...scope,
          html: (strings: TemplateStringsArray, ...values: unknown[]) => {
            // Not called as a tag of a template: nothing to read.
            if (!Array.isArray(strings) || !('raw' in strings)) {
              return html(strings, ...values);
            }
            const open = openAt(strings.raw.join('0'));
            if (open !== -1) {
              throw stillOpen(code, placeInCode(code, strings.raw, open));
            }
            return html(sameStrings(strings), ...values);
          },
        }
      : scope;
  const names = Object.keys(checked);
  const value: unknown = new Function(...names, `'use strict';\nreturn (\n${code}\n);`)(
    ...names.map((name) => checked[name])
  );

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
