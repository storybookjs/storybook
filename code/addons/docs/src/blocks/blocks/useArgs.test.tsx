// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { GLOBALS_UPDATED, STORY_ARGS_UPDATED } from 'storybook/internal/core-events';
import type { Args, DocsContextProps, PreparedStory } from 'storybook/internal/types';

import { useArgs } from './useArgs.ts';

describe('useArgs', () => {
  it('uses the raw args for controls, including mapped and conditionally hidden values', () => {
    const channel = new Channel({});
    const story = { id: 'example--primary' } as PreparedStory;
    const raw = { icon: 'arrow', showDetails: false, details: 'hidden' };
    const getStoryContext = vi.fn(() => ({
      unmappedArgs: raw,
      args: { icon: { name: 'arrow' }, showDetails: false },
    }));
    const context = { channel, getStoryContext } as unknown as DocsContextProps;

    const { result } = renderHook(() => useArgs(story, context));
    expect(result.current[0]).toBe(raw);
    expect(result.current[0]).toEqual(raw);
  });

  it('reads the current story when the block switches stories without an args event', () => {
    const channel = new Channel({});
    const a = { id: 'example--a' } as PreparedStory;
    const b = { id: 'example--b' } as PreparedStory;
    const rawA = { label: 'A' };
    const rawB = { label: 'B', other: true };
    const context = {
      channel,
      getStoryContext: (story: PreparedStory) => ({
        unmappedArgs: story.id === a.id ? rawA : rawB,
      }),
    } as unknown as DocsContextProps;

    const { result, rerender } = renderHook(({ story }) => useArgs(story, context), {
      initialProps: { story: a },
    });
    expect(result.current[0]).toBe(rawA);
    rerender({ story: b });
    expect(result.current[0]).toBe(rawB);
    rerender({ story: a });
    expect(result.current[0]).toBe(rawA);
  });

  it('reads the docs store rather than accepting a serialized echo from an iframe', () => {
    const channel = new Channel({});
    const story = { id: 'example--primary' } as PreparedStory;
    const onClick = vi.fn();
    let raw = { label: 'initial', extra: { values: [1, 2] }, onClick };
    const context = {
      channel,
      getStoryContext: () => ({ args: raw, unmappedArgs: raw }),
    } as unknown as DocsContextProps;

    const { result } = renderHook(() => useArgs(story, context));
    raw = { ...raw, label: 'changed' };
    act(() => channel.emit(STORY_ARGS_UPDATED, { storyId: story.id, args: raw }));
    expect(result.current[0]).toBe(raw);

    act(() =>
      channel.emit(STORY_ARGS_UPDATED, {
        storyId: story.id,
        args: JSON.parse(JSON.stringify(raw)),
      })
    );
    expect(result.current[0]).toBe(raw);
    expect(result.current[0].onClick).toBe(onClick);

    act(() => channel.emit(STORY_ARGS_UPDATED, { storyId: 'other--story', args: {} }));
    expect(result.current[0]).toBe(raw);
  });

  it('refreshes args on GLOBALS_UPDATED for a conditional arg whose `if` depends on a global', () => {
    const channel = new Channel({});
    const story = { id: 'example--primary' } as PreparedStory;
    let raw: Args = {};
    const context = {
      channel,
      getStoryContext: () => ({ unmappedArgs: raw }),
    } as unknown as DocsContextProps;

    const { result } = renderHook(() => useArgs(story, context));
    expect(result.current[0]).toEqual({});

    raw = { icon: 'ArrowRight' };
    act(() => channel.emit(GLOBALS_UPDATED, {}));
    expect(result.current[0]).toBe(raw);
  });

  it('does not apply GLOBALS_UPDATED args from a previous story after a story switch', () => {
    const channel = new Channel({});
    const a = { id: 'example--a' } as PreparedStory;
    const b = { id: 'example--b' } as PreparedStory;
    const rawA = { label: 'A', fromGlobal: 'x' };
    const rawB = { label: 'B' };
    const context = {
      channel,
      getStoryContext: (s: PreparedStory) => ({
        unmappedArgs: s.id === a.id ? rawA : rawB,
      }),
    } as unknown as DocsContextProps;

    const { result, rerender } = renderHook(({ story }) => useArgs(story, context), {
      initialProps: { story: a },
    });
    expect(result.current[0]).toBe(rawA);

    rerender({ story: b });
    expect(result.current[0]).toBe(rawB);

    // A GLOBALS_UPDATED fires after the switch — must reflect b's args, never a's.
    act(() => channel.emit(GLOBALS_UPDATED, {}));
    expect(result.current[0]).toBe(rawB);
  });
});
