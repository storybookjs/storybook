import type { RenderFromCode } from 'storybook/internal/types';

import { isTemplateResult } from 'lit/directive-helpers.js';

import type { WebComponentsRenderer } from './types.ts';

// Where `markup` leaves a tag or the quote of an attribute open, as markup typed key by key does
// for a moment, or -1. A browser draws what follows such a place into the tag: a tag is open when
// another starts before it ends, and a quote when a tag starts in it. A comment, and the text of a
// script or a style, are no markup.
function openAt(markup: string): number {
  let tag = -1;
  let quote = -1;
  for (let at = 0; at < markup.length; at++) {
    const char = markup[at];
    const starts = char === '<' && /[a-z/]/i.test(markup[at + 1] ?? '');
    if (quote !== -1) {
      if (starts) {
        return quote;
      }
      quote = char === markup[quote] ? -1 : quote;
    } else if (tag === -1) {
      if (markup.startsWith('<!--', at)) {
        const end = markup.indexOf('-->', at + 4);
        if (end === -1) {
          return at;
        }
        at = end + 2;
      } else if (starts) {
        tag = at;
      }
    } else if (starts) {
      return tag;
    } else if (char === '"' || char === "'") {
      quote = at;
    } else if (char === '>') {
      const raw = /^<(script|style)\b/i.exec(markup.slice(tag))?.[1];
      tag = -1;
      if (raw) {
        const end = markup.toLowerCase().indexOf(`</${raw.toLowerCase()}`, at);
        at = end === -1 ? markup.length : end - 1;
      }
    }
  }
  return quote !== -1 ? quote : tag;
}

// Why markup that leaves a tag or a quote open does not compile, on the line of `code` it is in.
function stillOpen(code: string, offset: number) {
  return Object.assign(new SyntaxError('A tag or the quote of an attribute is still open.'), {
    codeLine: code.slice(0, offset).split('\n').length,
  });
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
            const open = openAt(strings.join('0'));
            if (open !== -1) {
              const start = Math.max(0, code.indexOf(strings.raw[0]));
              throw stillOpen(code, start + openAt(strings.raw.join('0')));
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
