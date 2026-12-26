// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { UPDATE_STORY_ARGS } from 'storybook/internal/core-events';
import type { Args, PreparedStory } from 'storybook/internal/types';

import { useIframeArgsSync } from './useIframeArgsSync';

describe('useIframeArgsSync', () => {
  it('preserves deleted args, callbacks, sparse arrays, shared references and cycles', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const receive = vi.fn();
    const story = {
      id: 'example--primary',
      initialArgs: { removed: 'initial' },
    } as unknown as PreparedStory;
    Object.assign(iframe.contentWindow!, {
      __STORYBOOK_ADDONS_CHANNEL__: { last: () => [{ id: story.id }], receive },
    });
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
});
