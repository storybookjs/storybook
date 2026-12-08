import { expect, it } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import type { Renderer, StoryContext } from 'storybook/internal/types';

import { HooksContext, applyHooks, useState } from './hooks.ts';
import { addons } from './main.ts';

it('is outside a render again after a story function throws', () => {
  addons.setChannel(new Channel({}));
  const hooks = new HooksContext<Renderer>();
  const story = applyHooks<Renderer>((storyFn) => storyFn)(() => {
    useState(0);
    throw new Error('thrown while drawing');
  }, []);

  expect(() => story({ hooks } as unknown as StoryContext<Renderer>)).toThrow(
    'thrown while drawing'
  );

  expect(hooks.currentPhase).toBe('NONE');
  expect(globalThis.STORYBOOK_HOOKS_CONTEXT).toBeUndefined();
});
