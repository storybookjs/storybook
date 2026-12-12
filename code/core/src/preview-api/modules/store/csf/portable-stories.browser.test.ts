// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';

import { composeStory } from './portable-stories.ts';

it('removes animation listeners and observer when afterEach throws', async () => {
  const canvasElement = document.createElement('div');
  const getAnimations = vi.fn(() => []);
  vi.stubGlobal('document', {
    createElement: document.createElement.bind(document),
    querySelectorAll: document.querySelectorAll.bind(document),
    getAnimations,
  });
  const disconnect = vi.fn();
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
      disconnect = disconnect;
    }
  );
  vi.stubGlobal('__vitest_browser__', true);
  const error = new Error('afterEach failed');

  const story = composeStory(
    { render: () => {} },
    {},
    {
      afterEach: async () => {
        expect(getAnimations).toHaveBeenCalledOnce();
        throw error;
      },
      mount: (context) => async () => context.canvas,
    }
  );

  await expect(story.run({ canvasElement })).rejects.toBe(error);

  dispatchEvent(new Event('animationstart'));
  dispatchEvent(new Event('transitionrun'));

  expect(getAnimations).toHaveBeenCalledOnce();
  expect(disconnect).toHaveBeenCalledOnce();
});
