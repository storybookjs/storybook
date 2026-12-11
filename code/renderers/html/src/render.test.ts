/** @vitest-environment happy-dom */
import type { RenderContext } from 'storybook/internal/types';

import { describe, expect, it, vi } from 'vitest';

import { renderToCanvas } from './render.ts';
import type { HtmlRenderer } from './types.ts';

const createContext = (element: unknown, forceRemount = true) =>
  ({
    storyFn: () => element,
    title: 'Example',
    name: 'Default',
    showMain: vi.fn(),
    showError: vi.fn(),
    forceRemount,
  }) as unknown as RenderContext<HtmlRenderer>;

describe('renderToCanvas', () => {
  it('removes an HTML string story on teardown', () => {
    const canvas = document.createElement('div');

    const teardown = renderToCanvas(createContext('<p id="a">Hello</p>'), canvas);

    expect(canvas.innerHTML).toBe('<p id="a">Hello</p>');
    expect(teardown).toBeTypeOf('function');
    teardown?.();
    expect(canvas.innerHTML).toBe('');
  });

  it('removes a DOM node story on teardown', () => {
    const canvas = document.createElement('div');
    const element = document.createElement('p');

    const teardown = renderToCanvas(createContext(element), canvas);

    expect(canvas.firstChild).toBe(element);
    expect(teardown).toBeTypeOf('function');
    teardown?.();
    expect(canvas.innerHTML).toBe('');
  });

  it('still returns a teardown when the same node is rendered again', () => {
    const canvas = document.createElement('div');
    const element = document.createElement('p');
    renderToCanvas(createContext(element), canvas);

    const teardown = renderToCanvas(createContext(element, false), canvas);

    expect(canvas.firstChild).toBe(element);
    expect(teardown).toBeTypeOf('function');
    teardown?.();
    expect(canvas.innerHTML).toBe('');
  });

  it('shows an error and returns a teardown for an invalid story result', () => {
    const canvas = document.createElement('div');
    const context = createContext(undefined);

    const teardown = renderToCanvas(context, canvas);

    expect(context.showError).toHaveBeenCalled();
    expect(teardown).toBeTypeOf('function');
  });
});
