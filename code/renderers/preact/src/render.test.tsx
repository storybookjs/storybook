// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RenderContext } from 'storybook/internal/types';

import * as preact from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { act } from 'preact/test-utils';

import { renderToCanvas } from './render.tsx';
import type { PreactRenderer } from './types.ts';

const { h } = preact;

let canvasElement: HTMLElement;

beforeEach(() => {
  canvasElement = document.createElement('div');
  document.body.appendChild(canvasElement);
});

afterEach(() => {
  preact.render(null, canvasElement);
  canvasElement.remove();
});

const Counter = ({ label }: { label: string }) => {
  const [count, setCount] = useState(0);
  return h('button', { onClick: () => setCount((c) => c + 1) }, `${label}: ${count}`);
};

type UnboundStoryFn = RenderContext<PreactRenderer>['unboundStoryFn'];

const makeStory = (): UnboundStoryFn => (context) => h(Counter, { label: context.args.label });

const makeRenderContext = (
  unboundStoryFn: UnboundStoryFn,
  args: { label: string },
  forceRemount: boolean,
  globals: Record<string, unknown> = {}
): RenderContext<PreactRenderer> => {
  const partialContext: Partial<RenderContext<PreactRenderer>['storyContext']> = {
    id: 'component--story',
    args,
    globals,
  };
  const storyContext = partialContext as RenderContext<PreactRenderer>['storyContext'];
  return {
    id: 'component--story',
    componentId: 'component',
    title: 'Component',
    name: 'Story',
    tags: [],
    storyContext,
    unboundStoryFn,
    storyFn: () => unboundStoryFn(storyContext),
    showMain: vi.fn(),
    showError: vi.fn(),
    showException: vi.fn(),
    forceRemount,
  };
};

const clickButton = () =>
  act(() => {
    canvasElement.querySelector('button')!.click();
  });

describe('renderToCanvas', () => {
  it('re-renders the story in place when args change, keeping component state and DOM', async () => {
    const story = makeStory();
    renderToCanvas(makeRenderContext(story, { label: 'Count' }, true), canvasElement);
    await clickButton();
    await clickButton();
    const button = canvasElement.querySelector('button');
    expect(button?.textContent).toBe('Count: 2');

    await act(() => {
      renderToCanvas(makeRenderContext(story, { label: 'Clicks' }, false), canvasElement);
    });

    expect(canvasElement.querySelector('button')).toBe(button);
    expect(button?.textContent).toBe('Clicks: 2');
  });

  it('re-renders in place with the new globals when globals change', async () => {
    const story: UnboundStoryFn = (context) =>
      h(Counter, { label: `${context.args.label} (${context.globals.theme})` });
    renderToCanvas(
      makeRenderContext(story, { label: 'Count' }, true, { theme: 'light' }),
      canvasElement
    );
    await clickButton();
    const button = canvasElement.querySelector('button');
    expect(button?.textContent).toBe('Count (light): 1');

    await act(() => {
      renderToCanvas(
        makeRenderContext(story, { label: 'Count' }, false, { theme: 'dark' }),
        canvasElement
      );
    });

    expect(canvasElement.querySelector('button')).toBe(button);
    expect(button?.textContent).toBe('Count (dark): 1');
  });

  it('remounts the story when forceRemount is set, resetting component state', async () => {
    const story = makeStory();
    renderToCanvas(makeRenderContext(story, { label: 'Count' }, true), canvasElement);
    await clickButton();
    const button = canvasElement.querySelector('button');
    expect(button?.textContent).toBe('Count: 1');

    await act(() => {
      renderToCanvas(makeRenderContext(story, { label: 'Count' }, true), canvasElement);
    });

    expect(canvasElement.querySelector('button')).not.toBe(button);
    expect(canvasElement.querySelector('button')?.textContent).toBe('Count: 0');
  });

  it('mounts a fresh story when the story function changes', async () => {
    renderToCanvas(makeRenderContext(makeStory(), { label: 'Count' }, true), canvasElement);
    await clickButton();
    expect(canvasElement.querySelector('button')?.textContent).toBe('Count: 1');

    await act(() => {
      renderToCanvas(makeRenderContext(makeStory(), { label: 'Count' }, false), canvasElement);
    });

    expect(canvasElement.querySelector('button')?.textContent).toBe('Count: 0');
  });

  it('returns a teardown that unmounts the story', async () => {
    const cleanup = vi.fn();
    const WithEffect = () => {
      useEffect(() => cleanup, []);
      return h('p', null, 'mounted');
    };
    let teardown: ReturnType<typeof renderToCanvas> | undefined;
    await act(() => {
      teardown = renderToCanvas(
        makeRenderContext(() => h(WithEffect, {}), { label: '' }, true),
        canvasElement
      );
    });
    expect(canvasElement.textContent).toBe('mounted');
    expect(teardown!).toBeTypeOf('function');

    await act(() => {
      teardown!();
    });

    expect(cleanup).toHaveBeenCalledOnce();
    expect(canvasElement.innerHTML).toBe('');
  });
});
