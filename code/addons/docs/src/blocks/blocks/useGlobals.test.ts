// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { GLOBALS_UPDATED, STORY_ARGS_UPDATED } from 'storybook/internal/core-events';
import type { DocsContextProps, PreparedStory } from 'storybook/internal/types';

import { useArgs, useArgsIfDefined } from './useArgs.ts';
import { useGlobals } from './useGlobals.ts';

const story = { id: 'button--primary' } as PreparedStory;
const otherStory = { id: 'button--secondary' } as PreparedStory;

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
  const updateArgs = (storyId: string, changed: Partial<typeof storyContext>) =>
    act(() => {
      Object.assign(storyContext, changed);
      context.channel.emit(STORY_ARGS_UPDATED, { storyId });
    });
  return { context, storyContext, updateGlobals, updateArgs };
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

  it('useArgs returns the same args reference when globals change but unmappedArgs stays the same', () => {
    const { context, updateGlobals, storyContext } = setup();
    const { result } = renderHook(() => useArgs(story, context));
    const refBefore = result.current[0];

    // Globals change but unmappedArgs object reference is unchanged
    updateGlobals({ globals: { locale: 'es', theme: 'dark' } });

    // storyContext.unmappedArgs is still the same object — no re-render, same reference
    expect(result.current[0]).toBe(refBefore);
    expect(storyContext.unmappedArgs).toBe(refBefore);
  });
});

describe('when STORY_ARGS_UPDATED fires', () => {
  it('useArgs updates when the event is for the current story', () => {
    const { context, updateArgs } = setup();
    const { result } = renderHook(() => useArgs(story, context));
    expect(result.current[0]).toEqual({});

    updateArgs(story.id, { unmappedArgs: { label: 'Click me' } });

    expect(result.current[0]).toEqual({ label: 'Click me' });
  });

  it('useArgs does not update when the event is for a different story', () => {
    const { context, updateArgs } = setup();
    const { result } = renderHook(() => useArgs(story, context));
    const refBefore = result.current[0];

    // Event for a different story — must not affect this hook
    updateArgs(otherStory.id, { unmappedArgs: { label: 'Other story' } });

    expect(result.current[0]).toBe(refBefore);
  });
});

describe('when story switches', () => {
  it('useArgsIfDefined returns the new story args immediately on rerender', () => {
    const primaryContext = {
      args: {},
      unmappedArgs: { label: 'Primary' },
      globals: {},
    };
    const secondaryContext = {
      args: {},
      unmappedArgs: { label: 'Secondary' },
      globals: {},
    };
    const channel = new Channel({});
    const context = {
      channel,
      getStoryContext: (s: PreparedStory) =>
        s.id === story.id ? primaryContext : secondaryContext,
    } as unknown as DocsContextProps;

    const { result, rerender } = renderHook(({ s }) => useArgsIfDefined(s, context), {
      initialProps: { s: story as PreparedStory | void },
    });

    expect(result.current?.[0]).toEqual({ label: 'Primary' });

    act(() => {
      rerender({ s: otherStory });
    });

    // After story switch, args reflect the new story without waiting for an event
    expect(result.current?.[0]).toEqual({ label: 'Secondary' });
    // And the previous story's args are gone
    expect(result.current?.[0]).not.toEqual({ label: 'Primary' });
  });

  it('does not subscribe while no story is defined', () => {
    const { context } = setup();
    const on = vi.spyOn(context.channel, 'on');
    const off = vi.spyOn(context.channel, 'off');
    const { result, rerender } = renderHook(({ s }) => useArgsIfDefined(s, context), {
      initialProps: { s: undefined as PreparedStory | void },
    });
    expect(result.current).toBeUndefined();
    expect(on).not.toHaveBeenCalled();
    rerender({ s: story });
    expect(on).toHaveBeenCalledTimes(2);
    rerender({ s: undefined });
    expect(off).toHaveBeenCalledTimes(2);
    expect(result.current).toBeUndefined();
  });
});
