// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { logger } from 'storybook/internal/client-logger';
import {
  GLOBALS_UPDATED,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  STORY_PREPARED,
} from 'storybook/internal/core-events';

import { MAIN_FRAME_ID, registerPreviewFrame } from '../../../channels/postmessage/frames.ts';
import { OPEN_IN_CANVAS_TIMEOUT_MS, openStoryInCanvas } from './openInCanvas.ts';

vi.mock('storybook/internal/client-logger');

const STORY = 'button--primary';
const INITIAL_ARGS = { label: 'Button', primary: false };

type Api = Parameters<typeof openStoryInCanvas>[0];

describe('openStoryInCanvas', () => {
  let channel: Channel;
  let api: { [Key in keyof Api]: ReturnType<typeof vi.fn> };

  const open = (promotion: Partial<Parameters<typeof openStoryInCanvas>[1]> = {}) =>
    openStoryInCanvas(api as unknown as Api, { storyId: STORY, ...promotion });

  const hears = (type: string, payload: unknown, refId?: string) =>
    channel.receive({ type, args: [payload], from: 'preview', ...(refId && { refId }) });

  const showInCanvas = (args: object) => {
    const element = document.body.appendChild(document.createElement('iframe'));
    element.id = MAIN_FRAME_ID;
    registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
    api.getUrlState.mockReturnValue({ viewMode: 'story' });
    api.getCurrentStoryData.mockReturnValue({ type: 'story', id: STORY, prepared: true, args });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
    channel = new Channel({});
    api = {
      getData: vi.fn((id: string, refId?: string) => ({ type: 'story', id, refId })),
      getCurrentStoryData: vi.fn(),
      getUrlState: vi.fn(() => ({ viewMode: 'settings' })),
      getUserGlobals: vi.fn(() => ({})),
      getChannel: vi.fn(() => channel),
      setQueryParams: vi.fn(),
      selectStory: vi.fn(),
      updateStoryArgs: vi.fn(),
      updateGlobals: vi.fn(),
    };
  });

  afterEach(() => {
    vi.runAllTimers();
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('navigates to the story with the args that differ from its initial ones', () => {
    open({ args: { label: 'Hello', primary: false }, initialArgs: INITIAL_ARGS });

    expect(api.setQueryParams).toHaveBeenCalledExactlyOnceWith({ args: 'label:Hello' });
    expect(api.selectStory).toHaveBeenCalledExactlyOnceWith(STORY, undefined, { ref: undefined });
    expect(api.updateStoryArgs).not.toHaveBeenCalled();
  });

  it('clears the args of the URL for a story with its initial args', () => {
    open({ args: INITIAL_ARGS, initialArgs: INITIAL_ARGS });

    expect(api.setQueryParams).toHaveBeenCalledExactlyOnceWith({ args: null });
  });

  it('names every arg a URL can carry when the initial args are not known', () => {
    open({ args: { label: 'Hello', primary: false } });

    expect(api.setQueryParams).toHaveBeenCalledExactlyOnceWith({
      args: 'label:Hello;primary:!false',
    });
  });

  it('navigates to a story of a composed Storybook, without its globals', () => {
    open({ refId: 'docs', args: { label: 'Hello' }, globals: { theme: 'dark' } });

    expect(api.setQueryParams).toHaveBeenCalledExactlyOnceWith({ args: 'label:Hello' });
    expect(api.selectStory).toHaveBeenCalledExactlyOnceWith(STORY, undefined, { ref: 'docs' });
  });

  it('refuses an id that is not a story', () => {
    api.getData.mockReturnValue({ type: 'docs' });

    expect(open()).toBeUndefined();
    expect(api.selectStory).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  describe('once the canvas prepared the story', () => {
    it('waits for the composed frame even when the host prepares the same story first', () => {
      const args = { ...INITIAL_ARGS, label: 'Hello <b>' };
      open({ refId: 'docs', args, initialArgs: INITIAL_ARGS });
      channel.emit(SET_CURRENT_STORY, { storyId: STORY, options: { target: 'docs' } });
      expect(api.setQueryParams).toHaveBeenCalledWith({ args: null });
      hears(STORY_PREPARED, { id: STORY, args });

      expect(api.updateStoryArgs).not.toHaveBeenCalled();
      hears(STORY_PREPARED, { id: STORY, args: INITIAL_ARGS }, 'docs');
      expect(api.updateStoryArgs).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ id: STORY, refId: 'docs' }),
        { label: args.label }
      );
    });

    it('sends the args the URL could not carry', () => {
      const args = { label: 'Hello <b>', primary: true };
      open({ args, initialArgs: INITIAL_ARGS });
      expect(api.setQueryParams).toHaveBeenCalledExactlyOnceWith({ args: 'primary:!true' });

      hears(STORY_PREPARED, { id: STORY, args: { label: 'Button', primary: true } });

      expect(api.updateStoryArgs).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ id: STORY }),
        { label: 'Hello <b>' }
      );
    });

    it('takes back an arg the document of the canvas had edited', () => {
      open({ args: { label: 'Button' }, initialArgs: INITIAL_ARGS });

      hears(STORY_PREPARED, { id: STORY, args: { label: 'Button', primary: true } });

      expect(api.updateStoryArgs).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        primary: undefined,
      });
    });

    it('sends nothing to a canvas that has the args, and leaves functions alone', () => {
      open({ args: { label: 'Hello', onClick: () => {} } });

      hears(STORY_PREPARED, { id: STORY, args: { label: 'Hello' } });

      expect(api.updateStoryArgs).not.toHaveBeenCalled();
    });

    it('sends them once', () => {
      open({ args: { label: 'Hello' } });

      hears(STORY_PREPARED, { id: STORY, args: {} });
      hears(STORY_PREPARED, { id: STORY, args: {} });

      expect(api.updateStoryArgs).toHaveBeenCalledOnce();
    });

    it('ignores another story, and a story of a composed Storybook', () => {
      open({ args: { label: 'Hello' } });

      hears(STORY_PREPARED, { id: 'button--secondary', args: {} });
      hears(STORY_PREPARED, { id: STORY, args: {} }, 'docs');

      expect(api.updateStoryArgs).not.toHaveBeenCalled();
    });

    it.each([
      [undefined, 'docs'],
      ['docs', undefined],
    ])('stops waiting when the same story ID switches from %s to %s', (refId, target) => {
      open({ refId, args: { label: 'Hello' } });
      channel.emit(SET_CURRENT_STORY, { storyId: STORY, options: { target } });
      hears(STORY_PREPARED, { id: STORY, args: {} }, refId);

      expect(api.updateStoryArgs).not.toHaveBeenCalled();
    });

    it('stops waiting when the manager selects another story', () => {
      open({ args: { label: 'Hello' } });

      channel.emit(SET_CURRENT_STORY, { storyId: 'button--secondary' });
      hears(STORY_PREPARED, { id: STORY, args: {} });

      expect(api.updateStoryArgs).not.toHaveBeenCalled();
    });

    it('stops waiting when the canvas takes too long, or when told to', () => {
      open({ args: { label: 'Hello' } });
      vi.advanceTimersByTime(OPEN_IN_CANVAS_TIMEOUT_MS);
      hears(STORY_PREPARED, { id: STORY, args: {} });

      open({ args: { label: 'Hello' } })?.();
      hears(STORY_PREPARED, { id: STORY, args: {} });

      expect(api.updateStoryArgs).not.toHaveBeenCalled();
    });

    it('lets a later call replace an earlier one', () => {
      open({ args: { label: 'First' } });
      open({ args: { label: 'Second' } });

      hears(STORY_PREPARED, { id: STORY, args: {} });

      expect(api.updateStoryArgs).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        label: 'Second',
      });
    });
  });

  describe('with globals', () => {
    it('puts them in the URL and sends the canvas those it reports otherwise', () => {
      open({ globals: { theme: 'dark', locale: 'en' } });
      expect(api.setQueryParams).toHaveBeenCalledExactlyOnceWith({
        args: null,
        globals: 'theme:dark;locale:en',
      });

      hears(STORY_PREPARED, { id: STORY, args: {} });
      hears(GLOBALS_UPDATED, { userGlobals: { theme: 'light', locale: 'en' } });

      expect(api.updateGlobals).toHaveBeenCalledExactlyOnceWith({ theme: 'dark' });
    });

    it('sends nothing to a canvas that has them', () => {
      open({ globals: { theme: 'dark' } });

      hears(STORY_PREPARED, { id: STORY, args: {} });
      hears(GLOBALS_UPDATED, { userGlobals: { theme: 'dark' } });
      hears(GLOBALS_UPDATED, { userGlobals: { theme: 'light' } });

      expect(api.updateGlobals).not.toHaveBeenCalled();
    });

    it('sends again what the manager pushes back to a new document', () => {
      api.getUserGlobals.mockReturnValue({ theme: 'light', locale: 'en' });
      open({ globals: { theme: 'dark', locale: 'en' } });

      hears(SET_GLOBALS, { globals: { theme: 'dark', locale: 'en' } });
      hears(STORY_PREPARED, { id: STORY, args: {} });
      hears(GLOBALS_UPDATED, { userGlobals: { theme: 'dark', locale: 'en' } });

      expect(api.updateGlobals).toHaveBeenCalledExactlyOnceWith({ theme: 'dark' });
    });

    it('waits for the globals the canvas reports after it prepared the story', () => {
      open({ globals: { theme: 'dark' } });

      hears(GLOBALS_UPDATED, { userGlobals: { theme: 'light' } });
      expect(api.updateGlobals).not.toHaveBeenCalled();

      hears(STORY_PREPARED, { id: STORY, args: {} });
      hears(GLOBALS_UPDATED, { userGlobals: { theme: 'light' } }, 'docs');
      expect(api.updateGlobals).not.toHaveBeenCalled();
    });
  });

  describe('when the canvas shows the story already', () => {
    it('sends what differs at once, without navigating', () => {
      showInCanvas({ label: 'Button', primary: true });
      api.getUserGlobals.mockReturnValue({ theme: 'light' });

      open({ args: { label: 'Hello', primary: true }, globals: { theme: 'dark' } });

      expect(api.selectStory).not.toHaveBeenCalled();
      expect(api.setQueryParams).not.toHaveBeenCalled();
      expect(api.updateStoryArgs).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        label: 'Hello',
      });
      expect(api.updateGlobals).toHaveBeenCalledExactlyOnceWith({ theme: 'dark' });
    });

    it('navigates when the canvas shows its docs', () => {
      showInCanvas({});
      api.getUrlState.mockReturnValue({ viewMode: 'docs' });

      open({ args: { label: 'Hello' } });

      expect(api.selectStory).toHaveBeenCalledOnce();
    });
  });
});
