import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EventEmitter } from 'events';
import { SET_INDEX, STORY_PREPARED } from 'storybook/internal/core-events';
import { init as initStories } from '../modules/stories.ts';
import type { ModuleArgs } from '../lib/types.tsx';
import { createMockStore } from '../test-utils/refs.ts';
import { getEventMetadata } from '../lib/events.ts';
import type { API } from '../root.tsx';

describe('getEventMetadata', () => {
  const fullAPIMock = { findRef: vi.fn(), getRefs: vi.fn() };
  const fullAPI = fullAPIMock as unknown as API;

  beforeEach(() => {
    vi.stubGlobal('location', {
      origin: 'http://localhost:6006',
      href: 'http://localhost:6006/',
      pathname: '/',
    });
  });

  it('returns local if the event source is the same current location', () => {
    expect(
      getEventMetadata({ type: 'event', source: 'http://localhost:6006' }, fullAPI)
    ).toMatchObject({
      sourceType: 'local',
    });
  });

  it('ignores events from the previous version while its iframe is still mounted', () => {
    const ref = { id: 'remote', url: 'https://example.com/v2', previewInitialized: false };
    const channel = new EventEmitter();
    const store = createMockStore({ refs: { remote: ref }, filters: {} });
    const api = { getRefs: () => store.getState().refs, setRef: vi.fn(), updateRef: vi.fn() };
    initStories({ store, provider: { channel }, fullAPI: api } as unknown as ModuleArgs);
    const send = (version: string) => {
      Object.assign(channel, {
        refId: ref.id,
        source: `https://example.com/${version}/iframe.html`,
      });
      channel.emit(SET_INDEX, { v: 5, entries: {} });
      channel.emit(STORY_PREPARED, { id: 'a--1', parameters: {} });
    };
    send('v1');
    expect(api.setRef).not.toHaveBeenCalled();
    expect(api.updateRef).not.toHaveBeenCalled();
    expect(store.getState().index).toBeUndefined();
    send('v2');
    expect(api.setRef).toHaveBeenCalledOnce();
    expect(api.updateRef).toHaveBeenCalledOnce();
  });

  it('returns external if the refId is set', () => {
    fullAPIMock.getRefs.mockReset().mockReturnValue({
      ref: { id: 'ref' },
    });

    expect(
      getEventMetadata(
        { type: 'event', source: 'http://localhost:6006/foo/bar', refId: 'ref' },
        fullAPI
      )
    ).toMatchObject({
      sourceType: 'external',
      ref: { id: 'ref' },
    });
  });

  it('returns external if the source is set to something other and ref is unset (SB5)', () => {
    fullAPIMock.findRef.mockReset().mockReturnValue({ id: 'ref' });

    expect(
      getEventMetadata({ type: 'event', source: 'http://storybook.host' }, fullAPI)
    ).toMatchObject({
      sourceType: 'external',
      ref: { id: 'ref' },
    });
  });
});
