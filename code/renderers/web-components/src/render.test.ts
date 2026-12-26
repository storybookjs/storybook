/** @vitest-environment happy-dom */
import type { RenderContext, StoryContext } from 'storybook/internal/types';

import { html } from 'lit';
import { describe, expect, it, vi } from 'vitest';

import { render, renderToCanvas } from './render.ts';
import type { WebComponentsRenderer } from './types.ts';

const X_CARD_TAG = 'x-card';

class XCard extends HTMLElement {
  static observedAttributes = ['label'];

  size: string | null = 'md';
}

if (!customElements.get(X_CARD_TAG)) {
  customElements.define(X_CARD_TAG, XCard);
}

const CONTEXT = {
  id: 'x-card--a',
  component: X_CARD_TAG,
} as StoryContext<WebComponentsRenderer>;

describe('render', () => {
  it('assigns every arg as a property when the flag is off', () => {
    const element = render({ label: 'x', 'my-change-event': vi.fn() }, CONTEXT) as HTMLElement & {
      label?: string;
      'my-change-event'?: unknown;
    };

    expect(element.localName).toBe(X_CARD_TAG);
    expect(element.label).toBe('x');
    expect(element['my-change-event']).toBeTypeOf('function');
    expect(element.hasAttribute('label')).toBe(false);
  });

  it('returns a fragment that binds observed attributes and event args when the flag is on', () => {
    const handler = vi.fn();
    vi.stubGlobal('FEATURES', { docgenServer: true });

    const result = render({ label: 'x', 'my-change-event': handler }, CONTEXT);
    expect(result).toBeInstanceOf(DocumentFragment);
    const element = (result as DocumentFragment).lastElementChild as HTMLElement;
    const event = new CustomEvent('my-change');
    element.dispatchEvent(event);

    expect(element.getAttribute('label')).toBe('x');
    expect(handler).toHaveBeenCalledWith(event);
  });

  it.each([
    { args: { size: null }, expected: null },
    { args: { size: undefined }, expected: 'md' },
    { args: { size: 'sm' }, expected: 'sm' },
  ])('gives the element size $expected for $args when the flag is on', ({ args, expected }) => {
    vi.stubGlobal('FEATURES', { docgenServer: true });

    const result = render(args, CONTEXT) as DocumentFragment;

    expect((result.lastElementChild as XCard).size).toBe(expected);
  });

  it('returns a fragment with scoped style rules before the element when the flag is on', () => {
    vi.stubGlobal('FEATURES', { docgenServer: true });

    const result = render({ 'panel-part': 'color: red;' }, CONTEXT) as DocumentFragment;
    const host = document.createElement('div');
    host.append(result);

    expect(host.innerHTML).toBe(
      '<style>@scope {\n  :scope > style + x-card::part(panel) { color: red; }\n}</style><x-card></x-card>'
    );
    expect(host.lastElementChild?.localName).toBe(X_CARD_TAG);
  });
});

describe('renderToCanvas', () => {
  const createContext = (element: unknown, forceRemount = true) =>
    ({
      storyFn: () => element,
      title: 'Example',
      name: 'Default',
      showMain: vi.fn(),
      showError: vi.fn(),
      forceRemount,
    }) as unknown as RenderContext<WebComponentsRenderer>;

  it('removes an HTML string story on teardown', () => {
    const canvas = document.createElement('div');

    const teardown = renderToCanvas(createContext('<p id="a">Hello</p>'), canvas);

    expect(canvas.innerHTML).toBe('<p id="a">Hello</p>');
    expect(teardown).toBeTypeOf('function');
    teardown();
    expect(canvas.innerHTML).toBe('');
  });

  it('removes a lit template story on teardown and can render it again', () => {
    const canvas = document.createElement('div');
    const context = createContext(html`<p id="a">Hello</p>`, false);

    const teardown = renderToCanvas(context, canvas);

    expect(canvas.querySelector('[id="a"]')).not.toBeNull();
    expect(teardown).toBeTypeOf('function');
    teardown();
    expect(canvas.innerHTML).toBe('');

    renderToCanvas(context, canvas);
    expect(canvas.querySelector('[id="a"]')).not.toBeNull();
  });

  it('still returns a teardown when the same node is rendered again', () => {
    const canvas = document.createElement('div');
    const element = document.createElement('p');
    renderToCanvas(createContext(element), canvas);

    const teardown = renderToCanvas(createContext(element, false), canvas);

    expect(canvas.firstChild).toBe(element);
    expect(teardown).toBeTypeOf('function');
    teardown();
    expect(canvas.innerHTML).toBe('');
  });

  it('does not clear a newer story when an older teardown runs late', () => {
    const canvas = document.createElement('div');
    const oldTeardown = renderToCanvas(createContext('<p id="old">Old</p>'), canvas);

    const teardown = renderToCanvas(createContext('<p id="new">New</p>'), canvas);
    oldTeardown();

    expect(canvas.innerHTML).toBe('<p id="new">New</p>');
    teardown();
    expect(canvas.innerHTML).toBe('');
  });

  it('clears an earlier story when a later storyFn throws', () => {
    const canvas = document.createElement('div');
    const teardown = renderToCanvas(createContext('<p id="a">Hello</p>'), canvas);
    expect(canvas.innerHTML).toBe('<p id="a">Hello</p>');

    const throwingContext = {
      storyFn: () => {
        throw new Error('render failed');
      },
      title: 'Example',
      name: 'Throwing',
      showMain: vi.fn(),
      showError: vi.fn(),
      forceRemount: true,
    } as unknown as RenderContext<WebComponentsRenderer>;
    expect(() => renderToCanvas(throwingContext, canvas)).toThrow('render failed');

    teardown();
    expect(canvas.innerHTML).toBe('');
  });

  it('clears on teardown after re-rendering the same DOM node', () => {
    const canvas = document.createElement('div');
    const element = document.createElement('p');
    renderToCanvas(createContext(element), canvas);

    const teardown = renderToCanvas(createContext(element, false), canvas);

    expect(canvas.firstChild).toBe(element);
    teardown();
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
