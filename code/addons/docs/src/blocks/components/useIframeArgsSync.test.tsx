// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { STORY_PREPARED, UPDATE_STORY_ARGS } from 'storybook/internal/core-events';
import type { Args, PreparedStory } from 'storybook/internal/types';

import { useIframeArgsSync } from './useIframeArgsSync.ts';

const makeStory = (id: string, initialArgs: Args = {}): PreparedStory =>
  ({ id, initialArgs }) as unknown as PreparedStory;

/** Attach a mock channel to an iframe's contentWindow. */
const attachChannel = (
  iframe: HTMLIFrameElement,
  story: PreparedStory,
  { alreadyPrepared = true } = {}
) => {
  const listeners: Record<string, Array<(payload: unknown) => void>> = {};
  const receive = vi.fn();
  const channel = {
    last: (event: string) =>
      event === STORY_PREPARED && alreadyPrepared ? [{ id: story.id }] : undefined,
    on: (event: string, cb: (payload: unknown) => void) => {
      (listeners[event] ??= []).push(cb);
    },
    off: (event: string, cb: (payload: unknown) => void) => {
      listeners[event] = (listeners[event] ?? []).filter((f) => f !== cb);
    },
    emit: (event: string, payload: unknown) => listeners[event]?.forEach((cb) => cb(payload)),
    receive,
  };
  Object.assign(iframe.contentWindow!, { __STORYBOOK_ADDONS_CHANNEL__: channel });
  return { channel, receive };
};

describe('useIframeArgsSync', () => {
  it('preserves deleted args, callbacks, sparse arrays, shared references and cycles', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const story = makeStory('example--primary', { removed: 'initial' });
    const { receive } = attachChannel(iframe, story);
    const iframeRef = { current: iframe };
    try {
      const { rerender, unmount } = renderHook(
        ({ args }: { args: Args }) => useIframeArgsSync(iframeRef, story, args),
        { initialProps: { args: story.initialArgs } }
      );
      const callback = vi.fn();
      const shared: Args = { items: [1, , 3], missing: undefined, callback };
      shared.self = shared;
      rerender({ args: { first: shared, second: shared } });

      expect(receive).toHaveBeenCalledTimes(1);
      const event = receive.mock.calls[0][0];
      expect(event.type).toBe(UPDATE_STORY_ARGS);
      const { updatedArgs } = event.args[0];
      expect(Object.hasOwn(updatedArgs, 'removed')).toBe(true);
      expect(updatedArgs.removed).toBeUndefined();
      expect(updatedArgs.first).not.toBe(shared);
      expect(updatedArgs.first).toBe(updatedArgs.second);
      expect(updatedArgs.first.self).toBe(updatedArgs.first);
      expect(updatedArgs.first.callback).toBe(callback);
      expect(Object.hasOwn(updatedArgs.first, 'missing')).toBe(true);
      expect(Object.hasOwn(updatedArgs.first.items, 1)).toBe(false);
      unmount();
    } finally {
      iframe.remove();
    }
  });

  it('sends no UPDATE_STORY_ARGS when args match the initial delivery', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const story = makeStory('example--primary', { label: 'Go' });
    const { receive } = attachChannel(iframe, story);
    const iframeRef = { current: iframe };
    try {
      const { unmount } = renderHook(
        ({ args }: { args: Args }) => useIframeArgsSync(iframeRef, story, args),
        { initialProps: { args: story.initialArgs } }
      );
      // No args changed from initialArgs, so nothing to deliver
      expect(receive).not.toHaveBeenCalled();
      unmount();
    } finally {
      iframe.remove();
    }
  });

  it('sends no UPDATE_STORY_ARGS when args is undefined (__forceInitialArgs path)', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const story = makeStory('example--primary', { label: 'Go' });
    const { receive } = attachChannel(iframe, story);
    const iframeRef = { current: iframe };
    try {
      const { unmount } = renderHook(
        ({ args }: { args: Args | undefined }) => useIframeArgsSync(iframeRef, story, args),
        { initialProps: { args: undefined as Args | undefined } }
      );
      expect(receive).not.toHaveBeenCalled();
      unmount();
    } finally {
      iframe.remove();
    }
  });

  it('delivers args immediately via channel.last when STORY_PREPARED already fired', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const story = makeStory('example--primary', { label: 'Go' });
    // alreadyPrepared: true means channel.last returns the prepared signal immediately
    const { receive } = attachChannel(iframe, story, { alreadyPrepared: true });
    const iframeRef = { current: iframe };
    try {
      const { unmount } = renderHook(
        ({ args }: { args: Args }) => useIframeArgsSync(iframeRef, story, args),
        { initialProps: { args: story.initialArgs } }
      );
      // No diff from initialArgs at this point, nothing to deliver yet
      expect(receive).not.toHaveBeenCalled();

      // Now args change — the hook is already ready, so it delivers immediately
      act(() => {
        renderHook(({ args }: { args: Args }) => useIframeArgsSync(iframeRef, story, args), {
          initialProps: { args: { label: 'Stop' } },
        });
      });
      expect(receive).toHaveBeenCalledTimes(1);
      expect(receive.mock.calls[0][0].type).toBe(UPDATE_STORY_ARGS);
      unmount();
    } finally {
      iframe.remove();
    }
  });

  it('waits for STORY_PREPARED before delivering args when iframe is not yet prepared', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const story = makeStory('example--primary', { label: 'Go' });
    // alreadyPrepared: false means channel.last returns nothing — must wait for the event
    const { channel, receive } = attachChannel(iframe, story, { alreadyPrepared: false });
    const iframeRef = { current: iframe };
    try {
      const { rerender, unmount } = renderHook(
        ({ args }: { args: Args }) => useIframeArgsSync(iframeRef, story, args),
        { initialProps: { args: story.initialArgs } }
      );

      // Args change but story not yet prepared — no delivery
      rerender({ args: { label: 'Stop' } });
      expect(receive).not.toHaveBeenCalled();

      // Story prepared fires → hook becomes ready → delivers the pending arg change
      act(() => {
        channel.emit(STORY_PREPARED, { id: story.id });
      });
      expect(receive).toHaveBeenCalledTimes(1);
      expect(receive.mock.calls[0][0].type).toBe(UPDATE_STORY_ARGS);
      expect(receive.mock.calls[0][0].args[0].updatedArgs).toEqual({ label: 'Stop' });
      unmount();
    } finally {
      iframe.remove();
    }
  });
  it('redelivers changed args after a load that reuses the prepared channel', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const story = makeStory('example--primary', { label: 'Go' });
    const { receive } = attachChannel(iframe, story);
    const iframeRef = { current: iframe };
    try {
      const args = { label: 'Stop' };
      const { unmount } = renderHook(() => useIframeArgsSync(iframeRef, story, args));
      expect(receive).toHaveBeenCalledTimes(1);
      act(() => iframe.dispatchEvent(new Event('load')));
      expect(receive).toHaveBeenCalledTimes(2);
      expect(receive.mock.calls[1][0].args[0].updatedArgs).toEqual({ label: 'Stop' });
      unmount();
    } finally {
      iframe.remove();
    }
  });
});
