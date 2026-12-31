// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { GLOBALS_UPDATED } from 'storybook/internal/core-events';
import type { DocsContextProps, PreparedStory } from 'storybook/internal/types';

import { useArgs } from './useArgs.ts';
import { useGlobals } from './useGlobals.ts';

const story = { id: 'button--primary' } as PreparedStory;

const setup = () => {
  const storyContext = { args: {}, unmappedArgs: {}, globals: { locale: 'en', theme: 'dark' } };
  const context = {
    channel: new Channel({}),
    getStoryContext: () => storyContext,
  } as unknown as DocsContextProps;
  const updateGlobals = (changed: Partial<typeof storyContext>) =>
    act(() => {
      Object.assign(storyContext, changed);
      context.channel.emit(GLOBALS_UPDATED, { globals: { locale: 'es', theme: 'light' } });
    });
  return { context, updateGlobals };
};

describe('when globals change', () => {
  it('useGlobals keeps the globals that the story overrides', () => {
    const { context, updateGlobals } = setup();
    const { result } = renderHook(() => useGlobals(story, context));

    updateGlobals({ globals: { locale: 'es', theme: 'dark' } });

    expect(result.current).toEqual([{ locale: 'es', theme: 'dark' }]);
  });

  it('useArgs includes the option of an arg that a global makes available', () => {
    const { context, updateGlobals } = setup();
    const { result } = renderHook(() => useArgs(story, context));
    expect(result.current[0]).toEqual({});

    updateGlobals({ args: { icon: { mapped: true } }, unmappedArgs: { icon: 'ArrowRight' } });

    expect(result.current[0]).toEqual({ icon: 'ArrowRight' });
  });
});
