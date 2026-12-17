import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger as _logger } from 'storybook/internal/client-logger';
import {
  GLOBALS_UPDATED,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  SET_STORIES,
  UPDATE_GLOBALS,
} from 'storybook/internal/core-events';
import type { GlobalsUpdatedPayload, SetGlobalsPayload } from 'storybook/internal/types';

import { EventEmitter } from 'events';

import { getEventMetadata as _getEventData } from '../lib/events.ts';
import type { ModuleArgs } from '../lib/types.tsx';
import type { SubAPI } from '../modules/globals.ts';
import { init as initModule } from '../modules/globals.ts';
import type { API } from '../root.tsx';

const getEventMetadata = vi.mocked(_getEventData, true);
const logger = vi.mocked(_logger, true);

vi.mock('storybook/internal/client-logger');
vi.mock('../lib/events');
beforeEach(() => {
  getEventMetadata.mockReset().mockReturnValue({ sourceType: 'local' } as any);
});

function createMockStore() {
  let state = {};
  return {
    getState: vi.fn().mockImplementation(() => state),
    setState: vi.fn().mockImplementation((s) => {
      state = { ...state, ...s };
    }),
  };
}

describe('globals API', () => {
  it('sets a sensible initialState', () => {
    const store = createMockStore();
    const channel = new EventEmitter();
    const { state } = initModule({ store, provider: { channel } } as unknown as ModuleArgs);

    expect(state).toEqual({
      userGlobals: {},
      storyGlobals: {},
      globals: {},
      globalTypes: {},
    });
  });

  it('set global args on SET_GLOBALS', () => {
    const channel = new EventEmitter();
    const store = createMockStore();
    const { state } = initModule({
      store,
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState(state);

    channel.emit(SET_GLOBALS, {
      globals: { a: 'b' },
      globalTypes: { a: {} },
    } satisfies SetGlobalsPayload);
    expect(store.getState()).toEqual({
      userGlobals: { a: 'b' },
      storyGlobals: {},
      globals: { a: 'b' },
      globalTypes: { a: {} },
    });
  });

  it('emits UPDATE_GLOBALS if retains a user globals value different to what receives on SET_GLOBALS', () => {
    const channel = new EventEmitter();
    const listener = vi.fn();
    channel.on(UPDATE_GLOBALS, listener);

    const store = createMockStore();
    const { state } = initModule({
      store,
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState({
      ...state,
      userGlobals: { a: 'c' },
      globals: { a: 'c' },
    });

    channel.emit(SET_GLOBALS, {
      globals: { a: 'b' },
      globalTypes: { a: {} },
    } satisfies SetGlobalsPayload);
    expect(store.getState()).toEqual({
      userGlobals: { a: 'b' },
      storyGlobals: {},
      globals: { a: 'b' },
      globalTypes: { a: {} },
    });

    expect(listener).toHaveBeenCalledWith({
      globals: { a: 'c' },
      options: { target: 'storybook-preview-iframe' },
    });
  });

  it('does not push story globals to preview when SET_GLOBALS fires with empty globals', () => {
    const channel = new EventEmitter();
    const listener = vi.fn();
    channel.on(UPDATE_GLOBALS, listener);

    const store = createMockStore();
    const { state } = initModule({
      store,
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState({
      ...state,
      userGlobals: {},
      storyGlobals: { viewport: 'mobile1' },
      globals: { viewport: 'mobile1' },
    });

    channel.emit(SET_GLOBALS, {
      globals: {},
      globalTypes: {},
    } satisfies SetGlobalsPayload);

    expect(listener).not.toHaveBeenCalled();
  });

  it('ignores SET_STORIES from other refs', () => {
    const channel = new EventEmitter();
    const api = { findRef: vi.fn() };
    const store = createMockStore();
    const { state } = initModule({
      store,
      fullAPI: api,
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState(state);

    getEventMetadata.mockReturnValueOnce({ sourceType: 'external', ref: { id: 'ref' } } as any);
    channel.emit(SET_STORIES, { globals: { a: 'b' } });
    expect(store.getState()).toEqual({
      userGlobals: {},
      storyGlobals: {},
      globals: {},
      globalTypes: {},
    });
  });

  it('ignores SET_GLOBALS from other refs', () => {
    const api = { findRef: vi.fn() };
    const channel = new EventEmitter();
    const store = createMockStore();
    const { state } = initModule({
      store,
      fullAPI: api,
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState(state);

    getEventMetadata.mockReturnValueOnce({ sourceType: 'external', ref: { id: 'ref' } } as any);
    channel.emit(SET_GLOBALS, {
      globals: { a: 'b' },
      globalTypes: { a: {} },
    } satisfies SetGlobalsPayload);
    expect(store.getState()).toEqual({
      userGlobals: {},
      storyGlobals: {},
      globals: {},
      globalTypes: {},
    });
  });

  it('updates the state when the preview emits GLOBALS_UPDATED', () => {
    const channel = new EventEmitter();
    const api = { findRef: vi.fn() };
    const store = createMockStore();
    const { state } = initModule({
      store,
      fullAPI: api,
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState(state);

    channel.emit(GLOBALS_UPDATED, {
      initialGlobals: { a: 'b' },
      userGlobals: { a: 'b' },
      storyGlobals: {},
      globals: { a: 'b' },
    } satisfies GlobalsUpdatedPayload);
    expect(store.getState()).toEqual({
      userGlobals: { a: 'b' },
      storyGlobals: {},
      globals: { a: 'b' },
      globalTypes: {},
    });

    channel.emit(GLOBALS_UPDATED, {
      initialGlobals: { a: 'b' },
      userGlobals: { a: 'c' },
      storyGlobals: {},
      globals: { a: 'c' },
    } satisfies GlobalsUpdatedPayload);
    expect(store.getState()).toEqual({
      userGlobals: { a: 'c' },
      storyGlobals: {},
      globals: { a: 'c' },
      globalTypes: {},
    });

    // SHOULD NOT merge globals
    channel.emit(GLOBALS_UPDATED, {
      initialGlobals: { a: 'b' },
      userGlobals: { d: 'e' },
      storyGlobals: {},
      globals: { d: 'e' },
    } satisfies GlobalsUpdatedPayload);
    expect(store.getState()).toEqual({
      userGlobals: { d: 'e' },
      storyGlobals: {},
      globals: { d: 'e' },
      globalTypes: {},
    });
  });

  it('ignores GLOBALS_UPDATED from other refs', () => {
    const channel = new EventEmitter();
    const api = { findRef: vi.fn() };
    const store = createMockStore();
    const { state } = initModule({
      store,
      fullAPI: api,
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState(state);

    getEventMetadata.mockReturnValueOnce({ sourceType: 'external', ref: { id: 'ref' } } as any);
    logger.warn.mockClear();
    channel.emit(GLOBALS_UPDATED, {
      initialGlobals: { a: 'b' },
      userGlobals: { a: 'b' },
      storyGlobals: {},
      globals: { a: 'b' },
    } satisfies GlobalsUpdatedPayload);
    expect(store.getState()).toEqual({
      userGlobals: {},
      storyGlobals: {},
      globals: {},
      globalTypes: {},
    });
    expect(logger.warn).toHaveBeenCalled();
  });

  it('emits UPDATE_GLOBALS when updateGlobals is called', () => {
    const channel = new EventEmitter();
    const fullAPI = {} as unknown as API;
    const store = createMockStore();
    const listener = vi.fn();
    channel.on(UPDATE_GLOBALS, listener);

    const { api } = initModule({ store, fullAPI, provider: { channel } } as unknown as ModuleArgs);
    (api as SubAPI).updateGlobals({ a: 'b' });

    expect(listener).toHaveBeenCalledWith({
      globals: { a: 'b' },
      options: { target: 'storybook-preview-iframe' },
    });
  });
});

describe('globals of a composed Storybook', () => {
  const REF_WARNING = 'received globals from a non-local ref. This is not currently supported.';
  const REF_UPDATE_WARNING =
    'received a GLOBALS_UPDATED from a non-local ref. This is not currently supported.';

  const hostState = {
    globals: { theme: 'dark', outline: true, locale: 'en' },
    userGlobals: { theme: 'dark', outline: true, locale: 'en' },
    storyGlobals: {},
    globalTypes: { theme: {}, locale: {} },
  };
  // What the host started with: the user chose the theme.
  const HOST_INITIAL = { theme: 'light', outline: true, locale: 'en' };

  function setup(
    state: Record<string, unknown> = { ...hostState, refId: 'ref' },
    hostInitial: Record<string, unknown> | null = HOST_INITIAL
  ) {
    const channel = new EventEmitter();
    const store = createMockStore();
    initModule({
      store,
      fullAPI: { findRef: vi.fn() },
      provider: { channel },
    } as unknown as ModuleArgs);
    store.setState(state);

    const fromRef = (type: string, payload: unknown, id = 'ref') => {
      getEventMetadata.mockReturnValueOnce({ sourceType: 'external', ref: { id } } as any);
      channel.emit(type, payload);
    };
    const fromHost = (type: string, payload: unknown) => channel.emit(type, payload);
    const hostReports = (
      userGlobals: Record<string, unknown>,
      initialGlobals: Record<string, unknown> = HOST_INITIAL,
      storyGlobals: Record<string, unknown> = {}
    ) =>
      fromHost(GLOBALS_UPDATED, {
        initialGlobals,
        userGlobals,
        storyGlobals,
        globals: { ...userGlobals, ...storyGlobals },
      } satisfies GlobalsUpdatedPayload);
    if (hostInitial) {
      hostReports(hostState.userGlobals, hostInitial);
    }
    const sent = vi.fn();
    channel.on(UPDATE_GLOBALS, sent);
    logger.warn.mockClear();

    const toRef = (globals: Record<string, unknown>, id = 'ref') => ({
      globals,
      options: { target: `storybook-ref-${id}` },
    });
    const refAnnounces = (id?: string) =>
      fromRef(
        SET_GLOBALS,
        { globals: { theme: 'light', outline: true }, globalTypes: { theme: {} } },
        id
      );
    return { channel, store, sent, fromRef, fromHost, hostReports, toRef, refAnnounces };
  }

  it('sends what the user chose on the host to the shown frame when it announces itself', () => {
    const { store, sent, toRef, refAnnounces } = setup();

    refAnnounces();

    expect(sent.mock.calls).toEqual([[toRef({ theme: 'dark' })]]);
    expect(store.getState()).toEqual({ ...hostState, refId: 'ref' });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('leaves the frame its own value of a global the user did not choose on the host', () => {
    const { sent, fromRef, fromHost, toRef } = setup();

    fromRef(SET_GLOBALS, {
      globals: { theme: 'light', outline: false, locale: 'nl' },
      globalTypes: {},
    });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });

    expect(sent.mock.calls).toEqual([[toRef({ theme: 'dark' })]]);
  });

  it('leaves out globals the composed Storybook does not declare', () => {
    const { sent, fromRef, toRef } = setup(undefined, {
      theme: 'light',
      outline: false,
      locale: 'nl',
    });

    fromRef(SET_GLOBALS, { globals: { outline: false }, globalTypes: { locale: {} } });

    expect(sent.mock.calls).toEqual([[toRef({ outline: true, locale: 'en' })]]);
  });

  it('sends nothing to a frame that is not shown', () => {
    const { sent, refAnnounces } = setup({ ...hostState, refId: undefined });
    refAnnounces();
    expect(sent).not.toHaveBeenCalled();

    const other = setup({ ...hostState, refId: 'other' });
    other.refAnnounces('ref');
    expect(other.sent).not.toHaveBeenCalled();
  });

  it('sends nothing when the frame already has the host values', () => {
    const { sent, fromRef } = setup();

    fromRef(SET_GLOBALS, { globals: { theme: 'dark', outline: true }, globalTypes: {} });

    expect(sent).not.toHaveBeenCalled();
  });

  it('does not send the host globals back to the host when a composed Storybook announces itself', () => {
    const { sent, refAnnounces } = setup({ ...hostState, refId: undefined });

    refAnnounces();

    expect(sent).not.toHaveBeenCalled();
  });

  it('sends what the user chose once the host reports it, when the frame was first', () => {
    const { sent, fromHost, hostReports, toRef, refAnnounces } = setup(
      { globals: {}, userGlobals: {}, storyGlobals: {}, globalTypes: {}, refId: 'ref' },
      null
    );

    refAnnounces();
    fromHost(SET_GLOBALS, { globals: hostState.userGlobals, globalTypes: hostState.globalTypes });
    expect(sent).not.toHaveBeenCalled();

    hostReports(hostState.userGlobals);
    expect(sent.mock.calls).toEqual([[toRef({ theme: 'dark' })]]);
  });

  it('takes the globals of the URL for the choice of the user until the host reports', () => {
    const { sent, fromRef, toRef } = setup(
      {
        ...hostState,
        userGlobals: { ...hostState.userGlobals, backgrounds: { value: 'dark', grid: false } },
        customQueryParams: { globals: 'backgrounds.value:dark;density:compact' },
        refId: 'ref',
      },
      null
    );

    fromRef(SET_GLOBALS, {
      globals: { theme: 'light', backgrounds: { value: 'light' }, density: 'cosy' },
      globalTypes: {},
    });

    expect(sent.mock.calls).toEqual([[toRef({ backgrounds: { value: 'dark', grid: false } })]]);
  });

  it('sends a change of what the user chose to the shown frame, once', () => {
    const { sent, hostReports, toRef, refAnnounces } = setup();
    refAnnounces();
    sent.mockClear();

    const userGlobals = { theme: 'dark', outline: false, locale: 'fr' };
    hostReports(userGlobals);
    hostReports(userGlobals);

    expect(sent.mock.calls).toEqual([[toRef({ outline: false })]]);
  });

  it('gives the frame its own value back when the user resets a global on the host', () => {
    const { sent, fromRef, hostReports, toRef } = setup();
    fromRef(SET_GLOBALS, { globals: { theme: 'sepia', outline: true }, globalTypes: {} });
    expect(sent.mock.calls).toEqual([[toRef({ theme: 'dark' })]]);
    sent.mockClear();

    hostReports(HOST_INITIAL);
    hostReports(HOST_INITIAL);

    expect(sent.mock.calls).toEqual([[toRef({ theme: 'sepia' })]]);
  });

  it('never answers what the frame reports, and takes only the story globals of its story', () => {
    const { store, sent, fromRef, refAnnounces } = setup();
    refAnnounces();
    sent.mockClear();

    fromRef(GLOBALS_UPDATED, {
      initialGlobals: { theme: 'light', outline: true },
      userGlobals: { theme: 'dark', outline: true },
      storyGlobals: { theme: 'story' },
      globals: { theme: 'story', outline: true },
    } satisfies GlobalsUpdatedPayload);

    expect(sent).not.toHaveBeenCalled();
    expect(store.getState()).toEqual({
      ...hostState,
      storyGlobals: { theme: 'story' },
      globals: { ...hostState.userGlobals, theme: 'story' },
      refId: 'ref',
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('shows the story globals of the shown story: of the frame, then of the host again', () => {
    const { store, fromHost, hostReports, refAnnounces } = setup();
    hostReports(hostState.userGlobals, HOST_INITIAL, { locale: 'nl' });
    expect(store.getState().storyGlobals).toEqual({ locale: 'nl' });

    refAnnounces();
    expect(store.getState()).toMatchObject({ storyGlobals: {}, globals: hostState.userGlobals });

    store.setState({ refId: undefined });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });
    expect(store.getState()).toMatchObject({
      userGlobals: hostState.userGlobals,
      storyGlobals: { locale: 'nl' },
      globals: { ...hostState.userGlobals, locale: 'nl' },
    });
  });

  it('reads the report of a preview that predates userGlobals', () => {
    const { sent, fromRef, fromHost, refAnnounces } = setup();
    refAnnounces();
    sent.mockClear();

    fromRef(GLOBALS_UPDATED, {
      initialGlobals: { theme: 'light', outline: true },
      globals: { theme: 'dark', outline: true },
    });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });

    expect(sent).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('warns when the frame changes a global by itself, and sends the host value at the next change', () => {
    const { sent, fromRef, fromHost, toRef, refAnnounces } = setup();
    refAnnounces();
    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'dark', outline: true } });
    sent.mockClear();

    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'light', outline: true } });

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(REF_UPDATE_WARNING);
    expect(sent).not.toHaveBeenCalled();

    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });
    expect(sent.mock.calls).toEqual([[toRef({ theme: 'dark' })]]);
  });

  it('does not take a report that crossed a newer value for a change by the frame', () => {
    const { sent, fromRef, fromHost, refAnnounces } = setup();
    refAnnounces();
    sent.mockClear();

    // Sent just before, and not in this report yet.
    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'light', outline: true } });
    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'dark', outline: true } });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });

    expect(logger.warn).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
  });

  it('does not take the answers to a value that was sent, changed and sent again for a change by the frame', () => {
    const { sent, fromRef, hostReports, toRef, refAnnounces } = setup();
    refAnnounces();
    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'dark', outline: true } });
    sent.mockClear();

    hostReports({ ...hostState.userGlobals, theme: 'blue' });
    hostReports({ ...hostState.userGlobals, theme: 'dark' });
    hostReports({ ...hostState.userGlobals, theme: 'blue' });
    expect(sent.mock.calls).toEqual([
      [toRef({ theme: 'blue' })],
      [toRef({ theme: 'dark' })],
      [toRef({ theme: 'blue' })],
    ]);

    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'blue', outline: true } });
    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'dark', outline: true } });
    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'blue', outline: true } });

    expect(logger.warn).not.toHaveBeenCalled();
    expect(sent).toHaveBeenCalledTimes(3);
  });

  it('does not send a value again that the frame will not take', () => {
    const { sent, fromRef, fromHost, hostReports, refAnnounces } = setup();
    refAnnounces();
    sent.mockClear();

    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'light', outline: true } });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });
    hostReports(hostState.userGlobals);

    expect(sent).not.toHaveBeenCalled();
  });

  it('sends what the user chose on the host when a frame is shown again', () => {
    const { store, sent, fromHost, hostReports, toRef, refAnnounces } = setup();
    refAnnounces();
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });
    sent.mockClear();

    store.setState({ refId: undefined });
    hostReports({ ...hostState.userGlobals, theme: 'blue' });
    expect(sent).not.toHaveBeenCalled();

    store.setState({ refId: 'ref' });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });
    expect(sent.mock.calls).toEqual([[toRef({ theme: 'blue' })]]);
  });

  it('starts over when the frame loads a new document', () => {
    const { sent, toRef, refAnnounces } = setup();
    refAnnounces();
    refAnnounces();

    expect(sent.mock.calls).toEqual([[toRef({ theme: 'dark' })], [toRef({ theme: 'dark' })]]);
  });

  it('keeps each composed Storybook apart', () => {
    const { store, sent, fromRef, fromHost, toRef, refAnnounces } = setup();
    refAnnounces('ref');
    fromRef(SET_GLOBALS, { globals: { theme: 'blue' }, globalTypes: {} }, 'second');
    expect(sent.mock.calls).toEqual([[toRef({ theme: 'dark' })]]);

    store.setState({ refId: 'second' });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });
    expect(sent.mock.calls[1]).toEqual([toRef({ theme: 'dark' }, 'second')]);
  });

  it('still warns once that globals only the composed Storybook has are not supported', () => {
    const { fromRef, fromHost } = setup();

    fromRef(SET_GLOBALS, { globals: { theme: 'dark', density: 'compact' }, globalTypes: {} });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(REF_WARNING);
  });

  it('still warns about a report from a frame that never announced itself', () => {
    const { store, sent, fromRef } = setup();

    fromRef(GLOBALS_UPDATED, { userGlobals: { theme: 'light' } });

    expect(logger.warn).toHaveBeenCalledWith(REF_UPDATE_WARNING);
    expect(sent).not.toHaveBeenCalled();
    expect(store.getState()).toEqual({ ...hostState, refId: 'ref' });
  });

  it('changes nothing for a Storybook without composed Storybooks', () => {
    const { store, sent, fromHost } = setup({ ...hostState });

    fromHost(SET_GLOBALS, { globals: { theme: 'light' }, globalTypes: { theme: {} } });
    expect(sent.mock.calls).toEqual([
      [{ globals: hostState.userGlobals, options: { target: 'storybook-preview-iframe' } }],
    ]);

    fromHost(GLOBALS_UPDATED, { ...hostState, initialGlobals: {} });
    fromHost(SET_CURRENT_STORY, { storyId: 'a--b', viewMode: 'story' });
    expect(sent).toHaveBeenCalledTimes(1);
    expect(store.getState()).toEqual({ ...hostState, globalTypes: { theme: {} } });
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
