/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ArgsStoryFn, RenderContext, StoryContext } from 'storybook/internal/types';

import { html } from 'lit';

import { renderToCanvas } from './render.ts';
import { renderFromCode } from './renderFromCode.ts';
import type { WebComponentsRenderer } from './types.ts';

type Render = ArgsStoryFn<WebComponentsRenderer>;

const scope = { html, GREETING: 'Hello' };
const onError = vi.fn();
const showError = vi.fn();
// Typed code is the whole render, so the render of the story's file is not drawn.
const render: Render = () => {
  throw new Error('The render of the story file is not drawn');
};
const compile = (code: string) => renderFromCode(code, { scope, render, onError }) as Render;

let canvas: HTMLElement;

const draw = (render: Render, args: Record<string, unknown> = {}) => {
  const storyContext = {
    id: 'card--a',
    args,
    canvasElement: canvas,
  } as unknown as StoryContext<WebComponentsRenderer>;
  renderToCanvas(
    {
      storyFn: () => render(args, storyContext),
      showMain: () => {},
      showError,
      forceRemount: false,
    } as unknown as RenderContext<WebComponentsRenderer>,
    canvas
  );
  return canvas.innerHTML.replace(/<!--[^]*?-->/g, '');
};

beforeEach(() => {
  onError.mockClear();
  showError.mockClear();
  canvas = document.createElement('div');
  document.body.replaceChildren(canvas);
});

describe('renderFromCode', () => {
  describe('html', () => {
    it('draws the html', () => {
      expect(draw(compile('<x-card label="Save">Go</x-card>'))).toBe(
        '<x-card label="Save">Go</x-card>'
      );
    });

    it('reads code that starts with a tag after blank lines as html', () => {
      expect(draw(compile('\n  <p>a</p>'))).toBe('\n  <p>a</p>');
    });

    it('draws a new copy of the html for each render', () => {
      const render = compile('<p>a</p>');

      expect(render({}, {} as never)).not.toBe(render({}, {} as never));
    });
  });

  describe('JavaScript', () => {
    it('draws a lit template with the values of the story file', () => {
      expect(draw(compile('html`<p>${GREETING}</p>`'))).toBe(
        '<div id="root-inner"><p>Hello</p></div>'
      );
    });

    it('draws what a render function returns for the args', () => {
      expect(draw(compile('({ label }) => html`<p>${label}</p>`'), { label: 'Save' })).toBe(
        '<div id="root-inner"><p>Save</p></div>'
      );
    });

    it('draws a string a render function returns as html', () => {
      expect(draw(compile("() => '<b>bold</b>'"))).toBe('<b>bold</b>');
    });

    it('draws a node a render function returns', () => {
      expect(
        draw(compile("() => Object.assign(document.createElement('p'), { textContent: 'a' })"))
      ).toBe('<p>a</p>');
    });

    it('throws a SyntaxError for code that does not parse', () => {
      expect(() => compile('html`<p>${</p>`')).toThrow(SyntaxError);
    });

    it('throws what the code throws when it is compiled', () => {
      expect(() => compile('html`<p>${missing}</p>`')).toThrow(ReferenceError);
    });

    it('throws an EvalError that the code throws as an Error, not as a refused eval', () => {
      expect(() => compile('(() => { throw new EvalError("own") })()')).toThrow(
        expect.objectContaining({ name: 'Error', message: 'EvalError: own' })
      );
    });

    it('hands what a render function throws to onError and keeps what the canvas shows', () => {
      draw(compile('html`<p>Before</p>`'));
      const shown = canvas.firstChild;

      expect(draw(compile('() => missing'))).toBe('<div id="root-inner"><p>Before</p></div>');
      expect(canvas.firstChild).toBe(shown);
      expect(onError).toHaveBeenCalledWith(expect.any(ReferenceError));
      expect(showError).not.toHaveBeenCalled();
    });

    it('hands a value it cannot draw to onError and keeps what the canvas shows', () => {
      draw(compile('html`<p>Before</p>`'));

      expect(draw(compile('() => {}'))).toBe('<div id="root-inner"><p>Before</p></div>');
      expect(onError).toHaveBeenCalledWith(expect.any(TypeError));
      expect(showError).not.toHaveBeenCalled();
    });
  });
});
