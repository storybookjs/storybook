import { openMarkupAt, stillOpen } from 'storybook/internal/docs-tools/snippets';
import type { RenderFromCode } from 'storybook/internal/types';

import type { HtmlRenderer } from './types.ts';

// Code that starts with a tag is html, drawn as a story's string is, scripts included. Other code is
// JavaScript as a story's render writes it, which runs as typed with the names of the story's file
// each time the story is drawn, as its render does, and returns a string or a node, or a function of
// the args that does. Html is not drawn while it leaves a tag or a quote open: the story stays as it
// was.
export const renderFromCode: RenderFromCode<HtmlRenderer> = (code, { scope, onError }) => {
  if (code.trimStart().startsWith('<')) {
    const open = openMarkupAt(code);
    if (open !== -1) {
      throw stillOpen(code, open);
    }
    return () => code;
  }

  const names = Object.keys(scope);
  const run = new Function(...names, `'use strict';\nreturn (\n${code}\n);`);

  return (args, context) => {
    try {
      const value: unknown = run(...names.map((name) => scope[name]));
      const story = typeof value === 'function' ? value(args, context) : value;
      if (typeof story === 'string' && openMarkupAt(story) !== -1) {
        throw stillOpen(story, undefined);
      }
      if (!(typeof story === 'string' || story instanceof Node)) {
        throw new TypeError(`The code returns ${typeof story}, not a string or a node to draw.`);
      }
      return story;
    } catch (error) {
      onError(error);
      // What the canvas holds, put back as it is, until the preview draws the render before.
      const kept = document.createDocumentFragment();
      kept.append(...context.canvasElement.childNodes);
      return kept;
    }
  };
};
