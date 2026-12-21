// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CONFIG_ERROR,
  CURRENT_STORY_WAS_SET,
  FORCE_REMOUNT,
  GLOBALS_UPDATED,
  MANAGER_INERT_ATTRIBUTE_CHANGED,
  PLAY_FUNCTION_THREW_EXCEPTION,
  PREVIEW_KEYDOWN,
  RESET_STORY_ARGS,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
  STORY_THREW_EXCEPTION,
  STORY_UNCHANGED,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';

import {
  MAIN_FRAME_ID,
  type PreviewFrameSender,
  deliverToPreviewFrame,
  registerPreviewFrame,
  setPreviewFrameSender,
  subscribeToPreviewFrame,
} from '../../../channels/postmessage/frames.ts';
import {
  PLAY_TURN_ENDED,
  PLAY_TURN_REQUESTED,
} from '../../../shared/constants/preview-instance.ts';
import { COMPLETED_GRACE_MS } from './frameActivity.ts';
import { createFrameFacts } from './frameFacts.ts';
import {
  BOOT_ANSWER_TIMEOUT_MS,
  CONVERGE_STEP_TIMEOUT_MS,
  CONVERGE_TIMEOUT_MS,
  createStoryInstance,
} from './storyInstance.ts';

const STORY_ID = 'button-component--base';
const A = 'storybook-instance-a';
const B = 'storybook-instance-b';

const receive = (instanceId: string, type: string, ...args: unknown[]) =>
  deliverToPreviewFrame(instanceId, { type, args, from: 'preview', instanceId }, {});

let sender: ReturnType<typeof vi.fn<PreviewFrameSender>>;
beforeEach(() => {
  vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
  sender = vi.fn<PreviewFrameSender>();
  setPreviewFrameSender(sender);
});
const registerLiveFrame = (id: string) =>
  registerPreviewFrame(document.createElement('iframe'), { id, kind: 'instance', mode: 'live' });

const setup = (instanceId = A) => {
  registerLiveFrame(instanceId);
  const instance = createStoryInstance({ instanceId, storyId: STORY_ID });
  const disconnect = instance.connect();
  return { instance, disconnect };
};

describe('createStoryInstance', () => {
  const sent = () =>
    sender.mock.calls.map(([record, event]) => [record.id, event.type, event.args]);

  it('keeps the frame busy when an args rerender finishes during play', () => {
    const { instance } = setup();
    receive(A, SET_GLOBALS, { globals: {} });
    const phase = (newPhase: string) =>
      receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase });
    phase('loading');
    phase('rendering');
    receive(A, 'previewInstancePlayTurnRequested', { storyId: STORY_ID, token: 't1' });
    phase('playing');
    phase('loading');
    phase('rendering');
    phase('completing');
    phase('completed');
    phase('afterEach');
    phase('finished');

    expect({ idle: instance.isIdle(), playing: instance.isPlaying() }).toEqual({
      idle: false,
      playing: true,
    });

    receive(A, SET_GLOBALS, { globals: { theme: 'dark' } });
    expect(instance.getState().globals).toEqual({ theme: 'dark' });
    expect(instance.isPlaying()).toBe(true);
    expect(instance.isIdle()).toBe(false);

    receive(A, 'previewInstancePlayTurnEnded', { token: 't1' });
    expect(instance.isIdle()).toBe(false);
    phase('finished');
    expect(instance.isIdle()).toBe(true);
  });

  it('keeps the frame busy when play finishes before an args rerender', () => {
    const { instance } = setup();
    const phase = (newPhase: string) =>
      receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase });
    phase('loading');
    phase('rendering');
    receive(A, 'previewInstancePlayTurnRequested', { storyId: STORY_ID, token: 't1' });
    phase('playing');
    phase('loading');
    phase('played');
    receive(A, 'previewInstancePlayTurnEnded', { storyId: STORY_ID, token: 't1' });
    phase('completing');
    phase('completed');
    phase('afterEach');
    phase('finished');

    expect(instance.isIdle()).toBe(false);
    phase('rendering');
    phase('completing');
    phase('completed');
    phase('afterEach');
    phase('finished');
    expect(instance.isIdle()).toBe(true);
  });

  it.each(['before', 'after'])(
    'keeps the pool and canvas busy when play fails %s the args rerender finishes',
    (order) => {
      const { instance } = setup();
      const facts = createFrameFacts();
      subscribeToPreviewFrame(A, facts.record);
      const phase = (newPhase: string) =>
        receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase });
      const idle = () => ({ pool: instance.isIdle(), canvas: facts.isIdle() });

      receive(A, SET_GLOBALS, { globals: {} });
      receive(A, CURRENT_STORY_WAS_SET, { storyId: STORY_ID, viewMode: 'story' });
      receive(A, STORY_PREPARED, { id: STORY_ID, args: {} });
      phase('loading');
      receive(A, PLAY_TURN_REQUESTED, { storyId: STORY_ID, token: 't1' });
      phase('playing');
      phase('loading');
      if (order === 'after') {
        phase('finished');
      }

      phase('errored');
      receive(A, PLAY_TURN_ENDED, { token: 't1' });
      expect(idle()).toEqual({ pool: false, canvas: false });
      phase('finished');
      if (order === 'before') {
        expect(idle()).toEqual({ pool: false, canvas: false });
        phase('finished');
      }
      expect(idle()).toEqual({ pool: true, canvas: true });
    }
  );

  it('sends the same Controls edit again after the story changed the arg back', () => {
    const { instance } = setup();
    const args = { checked: false };
    const edit = { checked: true };
    receive(A, STORY_PREPARED, { id: STORY_ID, args, initialArgs: args });
    instance.updateArgs(edit);
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: edit });
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args });

    sender.mockClear();
    instance.updateArgs(edit);

    expect(sent()).toEqual([[A, UPDATE_STORY_ARGS, [{ storyId: STORY_ID, updatedArgs: edit }]]]);
  });

  it('sends the same toolbar edit again after the story changed the global back', () => {
    const { instance } = setup();
    const light = { theme: 'light' };
    const dark = { theme: 'dark' };
    receive(A, SET_GLOBALS, { globals: light });
    instance.updateGlobals(dark);
    receive(A, GLOBALS_UPDATED, { userGlobals: dark, globals: dark });
    receive(A, GLOBALS_UPDATED, { userGlobals: light, globals: light });

    sender.mockClear();
    instance.updateGlobals(dark);

    expect(sent()).toEqual([[A, UPDATE_GLOBALS, [{ globals: dark }]]]);
  });

  it('starts booting and reports nothing', () => {
    const { instance } = setup();

    expect(instance.getState()).toEqual({ status: 'booting' });
  });

  it('follows the preview from prepared to rendered', () => {
    const { instance } = setup();
    const listener = vi.fn();
    instance.subscribe(listener);

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'Button' } });
    expect(instance.getState()).toEqual({
      status: 'prepared',
      phase: 'preparing',
      args: { children: 'Button' },
    });

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'rendering' });
    receive(A, STORY_RENDERED, STORY_ID);
    expect(instance.getState()).toEqual({
      status: 'rendered',
      phase: 'rendering',
      args: { children: 'Button' },
    });
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('reports the args the preview last reported', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'Button' } });

    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: { children: 'Changed' } });

    expect(instance.getState().args).toEqual({ children: 'Changed' });
  });

  it('ignores events of another story and of another instance', () => {
    const { instance } = setup(A);
    setup(B);

    receive(A, STORY_PREPARED, { id: 'other--story', args: { children: 'Other' } });
    receive(A, STORY_RENDERED, 'other--story');
    receive(B, STORY_PREPARED, { id: STORY_ID, args: { children: 'B' } });

    expect(instance.getState()).toEqual({ status: 'booting' });
  });

  it('sends no args before the story is prepared', () => {
    const { instance } = setup();

    instance.setArgs({ children: 'Wanted' });
    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    instance.setArgs({ children: 'Wanted again' });

    expect(sender).not.toHaveBeenCalled();
  });

  it('sends the wanted args the preview does not have once the story is prepared', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'Wanted', size: 'small', onClick: undefined });

    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'Button', size: 'small' } });

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, [{ storyId: STORY_ID, updatedArgs: { children: 'Wanted' } }]],
    ]);
  });

  it('sends nothing when the preview already has the wanted args', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'Wanted' });

    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'Wanted', size: 'small' } });

    expect(sender).not.toHaveBeenCalled();
  });

  it('sends only the args that changed, to its own frame', () => {
    const a = setup(A);
    const b = setup(B);
    a.instance.setArgs({ children: 'A', size: 'small' });
    b.instance.setArgs({ children: 'B', size: 'small' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A', size: 'small' } });
    receive(B, STORY_PREPARED, { id: STORY_ID, args: { children: 'B', size: 'small' } });

    a.instance.setArgs({ children: 'A', size: 'medium' });
    a.instance.setArgs({ children: 'A', size: 'medium' });

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, [{ storyId: STORY_ID, updatedArgs: { size: 'medium' } }]],
    ]);
  });

  it('sends a change back to a value the preview has not confirmed yet', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'A' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A' } });

    instance.setArgs({ children: 'B' });
    instance.setArgs({ children: 'A' });

    expect(sent().map(([, , [payload]]) => payload.updatedArgs)).toEqual([
      { children: 'B' },
      { children: 'A' },
    ]);
  });

  it('resets an arg that is no longer wanted', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'A', size: 'small' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A', size: 'small' } });

    instance.setArgs({ children: 'A' });

    expect(sent()).toEqual([[A, RESET_STORY_ARGS, [{ storyId: STORY_ID, argNames: ['size'] }]]]);
  });

  it('holds args back again while a new document prepares, then sends what it lacks', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'A' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A' } });
    receive(A, STORY_RENDERED, STORY_ID);

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    instance.setArgs({ children: 'B' });
    expect(instance.getState().status).toBe('booting');
    expect(sender).not.toHaveBeenCalled();

    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A' } });
    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, [{ storyId: STORY_ID, updatedArgs: { children: 'B' } }]],
    ]);
  });

  it('returns to its state and takes args again when a re-selected story is unchanged', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'A' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A' } });
    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'completed' });
    receive(A, STORY_RENDERED, STORY_ID);

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    receive(A, STORY_UNCHANGED, 'other--story');
    expect(instance.getState()).toMatchObject({ status: 'booting', phase: 'preparing' });

    receive(A, STORY_UNCHANGED, STORY_ID);
    expect(instance.getState()).toEqual({
      status: 'rendered',
      phase: 'completed',
      args: { children: 'A' },
      error: undefined,
    });
    expect(sender).not.toHaveBeenCalled();

    instance.setArgs({ children: 'typed' });
    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, [{ storyId: STORY_ID, updatedArgs: { children: 'typed' } }]],
    ]);
  });

  it('sends what changed while an unchanged story was being re-selected', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'A', size: 'small' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A', size: 'small' } });
    instance.setArgs({ children: 'B', size: 'small' });
    sender.mockClear();

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    instance.setArgs({ children: 'A' });
    expect(sender).not.toHaveBeenCalled();
    receive(A, STORY_UNCHANGED, STORY_ID);

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, [{ storyId: STORY_ID, updatedArgs: { children: 'A' } }]],
      [A, RESET_STORY_ARGS, [{ storyId: STORY_ID, argNames: ['size'] }]],
    ]);
  });

  it('resets an arg it no longer wants when the preview reports it again', () => {
    const { instance } = setup();
    const initialArgs = { children: 'Button', size: 'medium' };
    instance.setArgs({ children: 'B', size: 'small' });
    receive(A, STORY_PREPARED, {
      id: STORY_ID,
      initialArgs,
      args: { children: 'B', size: 'small' },
    });
    instance.setArgs({ children: 'B' });
    sender.mockClear();

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    receive(A, STORY_PREPARED, {
      id: STORY_ID,
      initialArgs,
      args: { children: 'B', size: 'small' },
    });
    expect(sent()).toEqual([[A, RESET_STORY_ARGS, [{ storyId: STORY_ID, argNames: ['size'] }]]]);
    sender.mockClear();

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    receive(A, STORY_PREPARED, {
      id: STORY_ID,
      initialArgs,
      args: { children: 'B', size: 'medium' },
    });
    expect(sender).not.toHaveBeenCalled();
  });

  it('resets an arg that was dropped before the story was prepared', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'B', size: 'small' });
    instance.setArgs({ children: 'B' });

    receive(A, STORY_PREPARED, {
      id: STORY_ID,
      initialArgs: { children: 'Button', size: 'medium', variant: 'solid' },
      args: { children: 'B', size: 'small', variant: 'ghost' },
    });

    expect(sent()).toEqual([[A, RESET_STORY_ARGS, [{ storyId: STORY_ID, argNames: ['size'] }]]]);
  });

  it('ignores reports that do not have the expected shape', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A' } });
    const prepared = instance.getState();

    receive(A, STORY_RENDER_PHASE_CHANGED, {
      storyId: STORY_ID,
      newPhase: { $$typeof: Symbol.for('react.element'), type: 'div', props: {} },
    });
    receive(A, STORY_RENDER_PHASE_CHANGED, null);
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: 'not args' });
    receive(A, STORY_ARGS_UPDATED);
    receive(A, STORY_PREPARED, { id: STORY_ID, args: ['not args'] });
    receive(A, STORY_PREPARED, null);

    expect(instance.getState()).toBe(prepared);
  });

  it('reports a missing story and a config error', () => {
    const missing = setup(A);
    const broken = setup(B);

    receive(A, STORY_MISSING);
    receive(B, CONFIG_ERROR, { message: 'preview.ts threw' });

    expect(missing.instance.getState()).toEqual({
      status: 'error',
      error: `Story "${STORY_ID}" was not found`,
    });
    expect(broken.instance.getState()).toEqual({ status: 'error', error: 'preview.ts threw' });
  });

  it('keeps sending args after a render error and recovers on the next render', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'A' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'A' } });
    receive(A, STORY_THREW_EXCEPTION, { name: 'Error', message: 'boom' });
    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'errored' });
    expect(instance.getState()).toMatchObject({ status: 'error', error: 'boom' });

    instance.setArgs({ children: 'B' });
    receive(A, STORY_RENDERED, STORY_ID);

    expect(sent()).toHaveLength(1);
    expect(instance.getState()).toMatchObject({ status: 'rendered', error: undefined });
  });

  it('neither hears nor sends after disconnect, and works again after reconnect', () => {
    const { instance, disconnect } = setup();
    instance.setArgs({ children: 'A' });

    disconnect();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'Button' } });
    expect(instance.getState()).toEqual({ status: 'booting' });
    expect(sender).not.toHaveBeenCalled();

    instance.connect();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'Button' } });
    expect(instance.getState().status).toBe('prepared');
    expect(sent()).toHaveLength(1);
  });

  it('stops notifying a listener that unsubscribed', () => {
    const { instance } = setup();
    const listener = vi.fn();
    const unsubscribe = instance.subscribe(listener);

    unsubscribe();
    receive(A, STORY_RENDERED, STORY_ID);

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('createStoryInstance in a re-used frame', () => {
  const OTHER = 'button-component--variants';
  const INITIAL_GLOBALS = { theme: 'light', locale: 'en' };

  const sent = () => sender.mock.calls.map(([, event]) => [event.type, event.args[0]]);
  const phase = (storyId: string, newPhase: string) =>
    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId, newPhase });
  const argsUpdated = (storyId: string, args: object) =>
    receive(A, STORY_ARGS_UPDATED, { storyId, args });
  const globalsUpdated = (userGlobals: object) =>
    receive(A, GLOBALS_UPDATED, { userGlobals, initialGlobals: INITIAL_GLOBALS });

  const adopt = ({
    shows = OTHER as string | undefined,
    args = {},
    globals = undefined as object | undefined,
    getPrepared = undefined as ((storyId: string) => unknown) | undefined,
  } = {}) => {
    registerLiveFrame(A);
    const instance = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: { shows, getPrepared },
    });
    instance.setArgs(args);
    instance.setGlobals(globals);
    const disconnect = instance.connect();
    return { instance, disconnect };
  };
  const heardOnChannel = (instance: ReturnType<typeof createStoryInstance>, type: string) => {
    const heard: unknown[] = [];
    instance.channel.on(type, (payload: unknown) =>
      heard.push({ payload, parameters: instance.getState().parameters })
    );
    return heard;
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is hidden from the start and sends nothing before it connects', () => {
    registerLiveFrame(A);
    const instance = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: { shows: OTHER },
    });

    expect(instance.isRevealed()).toBe(false);
    expect(instance.isIdle()).toBe(false);
    expect(instance.getState()).toEqual({ status: 'booting' });
    expect(sender).not.toHaveBeenCalled();
  });

  it('stays revealed in a frame of its own', () => {
    const { instance } = setup();

    expect(instance.isRevealed()).toBe(true);
    expect(instance.getStoryId()).toBe(STORY_ID);
    expect(sender).not.toHaveBeenCalled();
  });

  it('brings the frame to its globals, then its args, then its story', () => {
    const { instance } = adopt({ args: { children: 'Mine' }, globals: { theme: 'dark' } });
    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);

    globalsUpdated({ theme: 'dark', locale: 'en' });
    expect(sent().slice(1)).toEqual([[RESET_STORY_ARGS, { storyId: STORY_ID }]]);

    argsUpdated(STORY_ID, { children: 'Button', size: 'medium' });
    expect(sent().slice(2)).toEqual([
      [UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Mine' } }],
    ]);
    expect(sent().map(([type]) => type)).not.toContain(SET_CURRENT_STORY);

    argsUpdated(STORY_ID, { children: 'Mine', size: 'medium' });
    expect(sent().slice(3)).toEqual([
      [SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }],
    ]);
    expect(instance.isRevealed()).toBe(false);

    phase(STORY_ID, 'preparing');
    receive(A, STORY_PREPARED, {
      id: STORY_ID,
      initialArgs: { children: 'Button', size: 'medium' },
      args: { children: 'Mine', size: 'medium' },
    });
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'rendering');
    expect(instance.isRevealed()).toBe(false);
    phase(STORY_ID, 'completing');

    expect(instance.isRevealed()).toBe(true);
    expect(sent()).toHaveLength(4);
    expect(instance.getState()).toMatchObject({
      status: 'prepared',
      args: { children: 'Mine', size: 'medium' },
      globals: { theme: 'dark', locale: 'en' },
    });
  });

  it('notifies its listeners when it hides and when it reveals', () => {
    const { instance } = adopt();
    const seen: boolean[] = [];
    instance.subscribe(() => seen.push(instance.isRevealed()));

    argsUpdated(STORY_ID, {});
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'played');

    expect(seen.at(-1)).toBe(true);
    expect(seen).toContain(false);
  });

  it('skips the globals when none are wanted, and the args update when the reset gives them', () => {
    adopt({ args: { children: 'Button' } });
    expect(sent()).toEqual([[RESET_STORY_ARGS, { storyId: STORY_ID }]]);

    argsUpdated(STORY_ID, { children: 'Button' });

    expect(sent().slice(1)).toEqual([
      [SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }],
    ]);
  });

  it('resets the globals an earlier holder left behind', () => {
    adopt({ globals: { theme: 'dark' } });

    globalsUpdated({ theme: 'dark', locale: 'fr', outline: true });
    expect(sent().slice(1)).toEqual([
      [UPDATE_GLOBALS, { globals: { locale: 'en', outline: undefined } }],
    ]);

    globalsUpdated({ theme: 'dark', locale: 'en' });
    expect(sent().slice(2)).toEqual([[RESET_STORY_ARGS, { storyId: STORY_ID }]]);
  });

  it('resets every global to its initial value when it wants none', () => {
    adopt({ globals: {} });
    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: {} }]]);

    globalsUpdated({ theme: 'dark', locale: 'en' });

    expect(sent().slice(1)).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'light' } }]]);
  });

  it('remounts instead of selecting when the frame already shows the story', () => {
    const { instance } = adopt({ shows: STORY_ID, args: { children: 'Mine' } });

    argsUpdated(STORY_ID, { children: 'Theirs' });
    argsUpdated(STORY_ID, { children: 'Mine' });

    expect(sent()).toEqual([
      [RESET_STORY_ARGS, { storyId: STORY_ID }],
      [UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Mine' } }],
      [FORCE_REMOUNT, { storyId: STORY_ID }],
    ]);
    expect(instance.getState()).toMatchObject({ status: 'prepared', args: { children: 'Mine' } });

    instance.setArgs({ children: 'Typed' });
    expect(sent().at(-1)).toEqual([
      UPDATE_STORY_ARGS,
      { storyId: STORY_ID, updatedArgs: { children: 'Typed' } },
    ]);
  });

  describe('in a frame that does not prepare the story again', () => {
    const PREPARED = {
      id: STORY_ID,
      args: { children: 'Theirs' },
      initialArgs: { children: 'Button' },
      argTypes: { children: { name: 'children' } },
      parameters: { layout: 'centered' },
    };
    const getPrepared = (storyId: string) => (storyId === STORY_ID ? PREPARED : undefined);
    const known = {
      status: 'prepared',
      args: { children: 'Mine' },
      initialArgs: PREPARED.initialArgs,
      argTypes: PREPARED.argTypes,
      parameters: PREPARED.parameters,
    };

    it('knows what the frame said of the story it remounts', () => {
      const { instance } = adopt({ shows: STORY_ID, args: { children: 'Mine' }, getPrepared });

      argsUpdated(STORY_ID, { children: 'Button' });
      argsUpdated(STORY_ID, { children: 'Mine' });

      expect(sent().at(-1)).toEqual([FORCE_REMOUNT, { storyId: STORY_ID }]);
      expect(instance.getState()).toMatchObject(known);
      expect(instance.getInitialArgs()).toEqual(PREPARED.initialArgs);
    });

    it('knows what the frame said of the story it selects and the frame still has', () => {
      const { instance } = adopt({ shows: undefined, args: { children: 'Mine' }, getPrepared });

      argsUpdated(STORY_ID, { children: 'Button' });
      argsUpdated(STORY_ID, { children: 'Mine' });
      expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);
      phase(STORY_ID, 'preparing');
      receive(A, STORY_UNCHANGED, STORY_ID);

      expect(instance.getState()).toMatchObject(known);
      expect(instance.getInitialArgs()).toEqual(PREPARED.initialArgs);
    });

    it('tells its channel that the story it remounts is prepared, with the args it has now', () => {
      const { instance } = adopt({ shows: STORY_ID, args: { children: 'Mine' }, getPrepared });
      const heard = heardOnChannel(instance, STORY_PREPARED);

      argsUpdated(STORY_ID, { children: 'Button' });
      argsUpdated(STORY_ID, { children: 'Mine' });

      expect(heard).toEqual([
        {
          payload: { ...PREPARED, args: { children: 'Mine' } },
          parameters: PREPARED.parameters,
        },
      ]);
    });

    it('tells its channel that a story the frame still has is prepared', () => {
      const { instance } = adopt({ shows: undefined, args: { children: 'Mine' }, getPrepared });
      const heard = heardOnChannel(instance, STORY_PREPARED);

      argsUpdated(STORY_ID, { children: 'Button' });
      argsUpdated(STORY_ID, { children: 'Mine' });
      phase(STORY_ID, 'preparing');
      receive(A, STORY_UNCHANGED, STORY_ID);

      expect(heard).toEqual([
        {
          payload: { ...PREPARED, args: { children: 'Mine' } },
          parameters: PREPARED.parameters,
        },
      ]);
    });

    it('tells its channel nothing of a story the frame said nothing of', () => {
      const { instance } = adopt({ shows: STORY_ID, args: { children: 'Mine' } });
      const heard = heardOnChannel(instance, STORY_PREPARED);

      argsUpdated(STORY_ID, { children: 'Button' });
      argsUpdated(STORY_ID, { children: 'Mine' });

      expect(heard).toEqual([]);
    });

    it('knows nothing of a story the frame said nothing of', () => {
      const { instance } = adopt({
        shows: STORY_ID,
        args: { children: 'Mine' },
        getPrepared: () => ({ ...PREPARED, id: OTHER }),
      });

      argsUpdated(STORY_ID, { children: 'Button' });
      argsUpdated(STORY_ID, { children: 'Mine' });

      expect(instance.getState()).toEqual({ status: 'prepared', args: { children: 'Mine' } });
    });
  });

  it('never sends the args of the earlier holder', () => {
    adopt({ shows: STORY_ID, args: { size: 'small' } });

    argsUpdated(STORY_ID, { children: 'Button', size: 'medium' });
    argsUpdated(STORY_ID, { children: 'Button', size: 'small' });

    const updates = sent().filter(([type]) => type === UPDATE_STORY_ARGS);
    expect(updates).toEqual([
      [UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { size: 'small' } }],
    ]);
  });

  it('reveals only on a render that started after it selected the story', () => {
    const { instance } = adopt();
    phase(STORY_ID, 'completed');
    phase(STORY_ID, 'finished');
    argsUpdated(STORY_ID, {});
    expect(sent().at(-1)?.[0]).toBe(SET_CURRENT_STORY);

    phase(STORY_ID, 'completed');
    phase(OTHER, 'loading');
    phase(OTHER, 'played');
    expect(instance.isRevealed()).toBe(false);

    phase(STORY_ID, 'rendering');
    phase(STORY_ID, 'playing');
    expect(instance.isRevealed()).toBe(true);
  });

  it('waits for the frame to finish a render before it selects', () => {
    adopt({ globals: {} });
    globalsUpdated({ theme: 'light', locale: 'en' });
    phase(OTHER, 'loading');
    phase(OTHER, 'rendering');

    argsUpdated(STORY_ID, {});
    expect(sent().at(-1)?.[0]).toBe(RESET_STORY_ARGS);

    phase(OTHER, 'completed');
    expect(sent().at(-1)?.[0]).toBe(RESET_STORY_ARGS);
    phase(OTHER, 'finished');
    vi.advanceTimersByTime(0);
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);
  });

  it('waits for a render that starts right after the one that finished', () => {
    adopt({ globals: {} });
    phase(OTHER, 'loading');
    phase(OTHER, 'rendering');
    globalsUpdated({ theme: 'light', locale: 'en' });
    argsUpdated(STORY_ID, {});

    phase(OTHER, 'finished');
    phase(OTHER, 'loading');
    vi.advanceTimersByTime(0);
    expect(sent().map(([type]) => type)).not.toContain(SET_CURRENT_STORY);

    phase(OTHER, 'rendering');
    phase(OTHER, 'finished');
    vi.advanceTimersByTime(0);
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);
  });

  it('waits for every render when one started beside another', () => {
    adopt();
    phase(OTHER, 'loading');
    phase(OTHER, 'completing');
    phase(OTHER, 'loading');
    argsUpdated(STORY_ID, {});

    phase(OTHER, 'finished');
    vi.advanceTimersByTime(0);
    expect(sent().map(([type]) => type)).not.toContain(SET_CURRENT_STORY);

    phase(OTHER, 'finished');
    vi.advanceTimersByTime(0);
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);
  });

  it('counts a render that was aborted as ended', () => {
    adopt();
    phase(OTHER, 'loading');
    argsUpdated(STORY_ID, {});

    phase(OTHER, 'aborted');
    vi.advanceTimersByTime(0);

    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);
  });

  it('selects after the step wait when a render of the frame never ends', () => {
    adopt();
    phase(OTHER, 'loading');
    argsUpdated(STORY_ID, {});

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);

    phase(OTHER, 'finished');
    vi.advanceTimersByTime(0);
    expect(sent().filter(([type]) => type === SET_CURRENT_STORY)).toHaveLength(1);
  });

  it('waits for the frame to rest before it sends its globals', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: {} });
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'rendering');
    instance.setGlobals({ theme: 'dark' });

    instance.setStory(OTHER);
    expect(sent()).toEqual([]);

    phase(STORY_ID, 'finished');
    vi.advanceTimersByTime(0);
    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
  });

  it('waits for the previous play turn before resetting the next story after a hot update', () => {
    const { instance } = setup();
    receive(A, SET_GLOBALS, { globals: {} });
    receive(A, 'previewInstancePlayTurnRequested', { storyId: STORY_ID, token: 't1' });
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'finished');

    instance.setStory(OTHER);
    receive(A, SET_GLOBALS, { globals: { theme: 'dark' } });
    vi.advanceTimersByTime(0);
    expect(sent().map(([type]) => type)).not.toContain(RESET_STORY_ARGS);

    receive(A, 'previewInstancePlayTurnEnded', { storyId: STORY_ID, token: 't1' });
    vi.advanceTimersByTime(0);
    expect(sent().at(-1)).toEqual([RESET_STORY_ARGS, { storyId: OTHER }]);
  });

  it('sends no globals to a document that has them, so its story does not render again', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: {} });
    globalsUpdated({ theme: 'dark', locale: 'en' });
    instance.setGlobals({ theme: 'dark' });
    phase(STORY_ID, 'finished');
    sender.mockClear();

    instance.setStory(OTHER);

    expect(sent()).toEqual([[RESET_STORY_ARGS, { storyId: OTHER }]]);
  });

  it('sends no globals to a warm frame whose document is known to have them', () => {
    registerLiveFrame(A);
    const instance = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: { shows: OTHER, globals: INITIAL_GLOBALS, initialGlobals: INITIAL_GLOBALS },
    });
    instance.setGlobals({});
    instance.connect();

    expect(sent()).toEqual([[RESET_STORY_ARGS, { storyId: STORY_ID }]]);
  });

  it('has the globals and the global types its document announced, from the start to the end', () => {
    const globalTypes = { theme: { name: 'Theme', defaultValue: 'light' } };
    registerLiveFrame(A);
    const instance = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: {
        shows: STORY_ID,
        globals: INITIAL_GLOBALS,
        initialGlobals: INITIAL_GLOBALS,
        globalTypes,
      },
    });
    const known = { globals: INITIAL_GLOBALS, globalTypes };
    expect(instance.getState()).toEqual({ status: 'booting', ...known });
    instance.setGlobals({});
    instance.connect();
    expect(instance.getState()).toEqual({ status: 'booting', ...known });

    argsUpdated(STORY_ID, {});

    expect(sent().at(-1)).toEqual([FORCE_REMOUNT, { storyId: STORY_ID }]);
    expect(instance.getState()).toEqual({ status: 'prepared', args: {}, ...known });
  });

  it('sends its globals to a warm frame whose document has globals of another holder', () => {
    registerLiveFrame(A);
    const instance = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: {
        shows: OTHER,
        globals: { ...INITIAL_GLOBALS, locale: 'fr' },
        initialGlobals: INITIAL_GLOBALS,
      },
    });
    instance.setGlobals({});
    instance.connect();

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: {} }]]);
  });

  it('sends its globals to a document that has globals of another holder', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: {} });
    globalsUpdated({ theme: 'dark', locale: 'fr' });
    instance.setGlobals({ theme: 'dark' });
    phase(STORY_ID, 'finished');
    sender.mockClear();

    instance.setStory(OTHER);

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
  });

  it('moves on when the preview does not answer a step', () => {
    const { instance } = adopt({ args: { children: 'Mine' }, globals: { theme: 'dark' } });

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    expect(sent().at(-1)?.[0]).toBe(RESET_STORY_ARGS);

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);
    expect(sent().map(([type]) => type)).not.toContain(UPDATE_STORY_ARGS);
    expect(instance.isRevealed()).toBe(false);

    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS);
    expect(instance.isRevealed()).toBe(true);
  });

  it('selects after the step timeout when a render never finishes', () => {
    adopt();
    phase(OTHER, 'playing');
    argsUpdated(STORY_ID, {});
    expect(sent()).toHaveLength(1);

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);

    expect(sent().at(-1)?.[0]).toBe(SET_CURRENT_STORY);
  });

  it('sends the args it lacks when the story is prepared after an unanswered reset', () => {
    adopt({ args: { children: 'Mine' } });
    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    sender.mockClear();

    receive(A, STORY_PREPARED, {
      id: STORY_ID,
      initialArgs: { children: 'Button', size: 'medium', variant: 'solid' },
      args: { children: 'Theirs', size: 'small', variant: 'solid' },
    });

    expect(sent()).toEqual([
      [UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Mine' } }],
      [RESET_STORY_ARGS, { storyId: STORY_ID, argNames: ['size'] }],
    ]);
  });

  it('starts over when the document reloads, at most twice', () => {
    const reload = (from: string) =>
      deliverToPreviewFrame(
        A,
        {
          type: SET_GLOBALS,
          from,
          args: [{ globals: { theme: 'light', locale: 'en' }, globalTypes: {} }],
        },
        {}
      );
    const { instance } = adopt({ shows: STORY_ID, globals: { theme: 'dark' } });
    globalsUpdated({ theme: 'dark', locale: 'en' });
    argsUpdated(STORY_ID, {});
    expect(sent().at(-1)?.[0]).toBe(FORCE_REMOUNT);

    sender.mockClear();
    reload('first');
    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
    globalsUpdated({ theme: 'dark', locale: 'en' });
    argsUpdated(STORY_ID, {});
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);

    sender.mockClear();
    reload('second');
    expect(sent()).toHaveLength(1);

    sender.mockClear();
    reload('third');
    expect(sender).not.toHaveBeenCalled();
    expect(instance.isRevealed()).toBe(false);

    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS);
    expect(instance.isRevealed()).toBe(true);
  });

  it('converges again when the document reloads after it was revealed', () => {
    const { instance } = adopt();
    argsUpdated(STORY_ID, {});
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'finished');
    expect(instance.isRevealed()).toBe(true);
    sender.mockClear();

    receive(A, SET_GLOBALS, { globals: {}, globalTypes: {} });

    expect(instance.isRevealed()).toBe(false);
    expect(sent()).toEqual([[RESET_STORY_ARGS, { storyId: STORY_ID }]]);
  });

  it('remounts a story the frame turns out to have selected already, then reports how it renders', () => {
    const { instance } = adopt({ shows: undefined });
    argsUpdated(STORY_ID, {});
    phase(STORY_ID, 'preparing');
    receive(A, STORY_UNCHANGED, STORY_ID);

    expect(sent().at(-1)).toEqual([FORCE_REMOUNT, { storyId: STORY_ID }]);
    expect(instance.isRevealed()).toBe(false);
    expect(instance.getState().status).toBe('prepared');

    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'rendering');
    receive(A, STORY_RENDERED, STORY_ID);
    phase(STORY_ID, 'finished');

    expect(instance.isRevealed()).toBe(true);
    expect(instance.getState()).toMatchObject({ status: 'rendered', phase: 'finished' });
    expect(instance.isIdle()).toBe(true);
  });

  it('remounts when it is set back to the story its own document rendered', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'Button' } });
    receive(A, STORY_RENDERED, STORY_ID);
    phase(STORY_ID, 'finished');

    instance.setStory(OTHER);
    instance.setStory(STORY_ID);
    argsUpdated(STORY_ID, { children: 'Button' });

    expect(sent().map(([type]) => type)).not.toContain(SET_CURRENT_STORY);
    expect(sent().at(-1)).toEqual([FORCE_REMOUNT, { storyId: STORY_ID }]);

    phase(STORY_ID, 'rendering');
    receive(A, STORY_RENDERED, STORY_ID);
    phase(STORY_ID, 'finished');
    expect(instance.getState().status).toBe('rendered');
    expect(instance.isIdle()).toBe(true);
  });

  it('takes completed as the end of a render in a preview that has no later phase', () => {
    const { instance } = adopt();
    const listener = vi.fn();
    phase(OTHER, 'rendering');
    argsUpdated(STORY_ID, {});
    phase(OTHER, 'completed');
    expect(sent().map(([type]) => type)).not.toContain(SET_CURRENT_STORY);

    vi.advanceTimersByTime(COMPLETED_GRACE_MS + 1);
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: STORY_ID, viewMode: 'story' }]);

    phase(STORY_ID, 'rendering');
    phase(STORY_ID, 'completed');
    expect(instance.isRevealed()).toBe(true);
    expect(instance.isIdle()).toBe(true);

    instance.subscribe(listener);
    instance.setStory(OTHER);
    argsUpdated(OTHER, {});
    expect(sent().at(-1)).toEqual([SET_CURRENT_STORY, { storyId: OTHER, viewMode: 'story' }]);
  });

  it('releases every queued render in a preview that ends on completed', () => {
    const { instance } = setup();
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'completed');
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'completed');

    vi.advanceTimersByTime(COMPLETED_GRACE_MS);
    expect(instance.isIdle()).toBe(true);
    instance.setStory(OTHER);
    expect(sent()).toEqual([[RESET_STORY_ARGS, { storyId: OTHER }]]);
  });

  it.each([true, false])(
    'counts a failed play once in a legacy preview with throwPlayFunctionExceptions=%s',
    (throws) => {
      const { instance } = setup();
      phase(STORY_ID, 'loading');
      phase(STORY_ID, 'playing');
      phase(STORY_ID, 'loading');
      phase(STORY_ID, 'errored');
      receive(A, PLAY_FUNCTION_THREW_EXCEPTION, { message: 'play failed' });
      if (throws) {
        receive(A, STORY_THREW_EXCEPTION, { message: 'play failed' });
        phase(STORY_ID, 'errored');
      } else {
        phase(STORY_ID, 'completed');
      }

      vi.advanceTimersByTime(COMPLETED_GRACE_MS);
      expect(instance.isIdle()).toBe(false);
      phase(STORY_ID, 'completed');
      expect(instance.isIdle()).toBe(true);
    }
  );

  it('tells its listeners when a completed render turns out to have ended', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { id: STORY_ID, args: {} });
    phase(STORY_ID, 'completed');
    const idle: boolean[] = [];
    instance.subscribe(() => idle.push(instance.isIdle()));
    expect(instance.isIdle()).toBe(false);

    vi.advanceTimersByTime(COMPLETED_GRACE_MS);

    expect(idle).toEqual([true]);
  });

  it('waits for finished in a preview that goes on after completed', () => {
    const { instance } = adopt();
    phase(OTHER, 'rendering');
    argsUpdated(STORY_ID, {});

    phase(OTHER, 'completed');
    phase(OTHER, 'afterEach');
    vi.advanceTimersByTime(COMPLETED_GRACE_MS * 2);
    expect(sent().map(([type]) => type)).not.toContain(SET_CURRENT_STORY);
    expect(instance.isIdle()).toBe(false);

    phase(OTHER, 'finished');
    vi.advanceTimersByTime(0);
    expect(sent().at(-1)?.[0]).toBe(SET_CURRENT_STORY);
  });

  it('waits through an animation after a failed play in a preview without play turns', () => {
    const { instance } = setup();
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'playing');
    phase(STORY_ID, 'errored');
    phase(STORY_ID, 'completing');
    vi.advanceTimersByTime(COMPLETED_GRACE_MS * 2);
    phase(STORY_ID, 'completed');
    vi.advanceTimersByTime(COMPLETED_GRACE_MS * 2);
    expect(instance.isIdle()).toBe(false);
    phase(STORY_ID, 'finished');
    expect(instance.isIdle()).toBe(true);
  });

  it('brings a frame to its globals when the preview does not tell the user globals apart', () => {
    adopt({ globals: { theme: 'dark' } });

    receive(A, GLOBALS_UPDATED, {
      globals: { theme: 'dark', locale: 'fr' },
      initialGlobals: INITIAL_GLOBALS,
    });

    expect(sent().slice(1)).toEqual([[UPDATE_GLOBALS, { globals: { locale: 'en' } }]]);
  });

  it('sends the globals it gets later to a frame that never reported any', () => {
    const { instance } = adopt();
    argsUpdated(STORY_ID, {});
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'finished');
    sender.mockClear();

    instance.setGlobals({ theme: 'dark' });
    instance.setGlobals({ theme: 'dark' });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
  });

  it('reveals when the story is missing or broken', () => {
    const missing = adopt();
    receive(A, STORY_MISSING);
    expect(missing.instance.isRevealed()).toBe(true);
    expect(missing.instance.getState().status).toBe('error');
    missing.disconnect();

    const broken = adopt();
    argsUpdated(STORY_ID, {});
    receive(A, STORY_THREW_EXCEPTION, { message: 'boom' });
    expect(broken.instance.isRevealed()).toBe(true);
  });

  it('shows another story in the same document', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'First' });
    receive(A, STORY_PREPARED, { id: STORY_ID, args: { children: 'First' } });
    phase(STORY_ID, 'finished');
    expect(instance.isIdle()).toBe(true);
    sender.mockClear();

    instance.setStory(OTHER);
    instance.setArgs({ label: 'Second' });

    expect(instance.getStoryId()).toBe(OTHER);
    expect(instance.isRevealed()).toBe(false);
    expect(instance.isIdle()).toBe(false);
    expect(instance.getState()).toEqual({ status: 'booting' });
    expect(sent()).toEqual([[RESET_STORY_ARGS, { storyId: OTHER }]]);

    argsUpdated(OTHER, { label: 'Button' });
    argsUpdated(OTHER, { label: 'Second' });
    expect(sent().slice(1)).toEqual([
      [UPDATE_STORY_ARGS, { storyId: OTHER, updatedArgs: { label: 'Second' } }],
      [SET_CURRENT_STORY, { storyId: OTHER, viewMode: 'story' }],
    ]);

    receive(A, STORY_RENDERED, STORY_ID);
    expect(instance.getState().status).toBe('booting');
    phase(OTHER, 'loading');
    phase(OTHER, 'finished');
    expect(instance.isRevealed()).toBe(true);
    expect(instance.isIdle()).toBe(true);
  });

  it('does nothing when it is set to the story it has', () => {
    const { instance } = setup();

    instance.setStory(STORY_ID);

    expect(instance.isRevealed()).toBe(true);
    expect(sender).not.toHaveBeenCalled();
  });

  it('resets every arg an earlier holder changed when the story is prepared', () => {
    adopt({ args: { children: 'Mine' } });
    argsUpdated(STORY_ID, { children: 'Button' });
    argsUpdated(STORY_ID, { children: 'Mine' });
    sender.mockClear();

    receive(A, STORY_PREPARED, {
      id: STORY_ID,
      initialArgs: { children: 'Button', size: 'medium', variant: 'solid' },
      args: { children: 'Mine', size: 'small', variant: 'ghost' },
    });

    expect(sent()).toEqual([
      [RESET_STORY_ARGS, { storyId: STORY_ID, argNames: ['size', 'variant'] }],
    ]);
  });

  it('is idle once the last render of its story ended', () => {
    const { instance } = adopt();
    argsUpdated(STORY_ID, {});
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'playing');
    expect(instance.isRevealed()).toBe(true);
    expect(instance.isIdle()).toBe(false);

    phase(STORY_ID, 'afterEach');
    expect(instance.isIdle()).toBe(false);
    phase(STORY_ID, 'finished');
    expect(instance.isIdle()).toBe(true);
    phase(STORY_ID, 'rendering');
    expect(instance.isIdle()).toBe(false);
    phase(STORY_ID, 'aborted');
    expect(instance.isIdle()).toBe(true);
  });

  it('sends a later change of its wanted globals', () => {
    const { instance } = adopt({ globals: { theme: 'dark' } });
    globalsUpdated({ theme: 'dark', locale: 'en' });
    instance.setGlobals({ theme: 'dark', locale: 'fr' });
    expect(sent().map(([type]) => type)).toEqual([UPDATE_GLOBALS, RESET_STORY_ARGS]);

    argsUpdated(STORY_ID, {});
    phase(STORY_ID, 'loading');
    phase(STORY_ID, 'finished');
    expect(sent().at(-1)).toEqual([UPDATE_GLOBALS, { globals: { locale: 'fr' } }]);

    sender.mockClear();
    globalsUpdated({ theme: 'dark', locale: 'fr' });
    instance.setGlobals({ theme: 'dark', locale: 'fr' });
    instance.setGlobals(undefined);
    expect(sender).not.toHaveBeenCalled();
  });

  it('stops its timers when it disconnects', () => {
    const { instance, disconnect } = adopt();

    disconnect();
    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS * 2);

    expect(instance.isRevealed()).toBe(false);
    expect(sent()).toHaveLength(1);
  });
});

describe('a story instance and the frame it shares', () => {
  const OTHER = 'button-component--variants';

  const sent = () => sender.mock.calls.map(([, event]) => [event.type, event.args[0]]);
  const phase = (storyId: string, newPhase: string) =>
    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId, newPhase });

  const adopt = (globals?: object) => {
    registerLiveFrame(A);
    const instance = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: { shows: OTHER },
    });
    instance.setGlobals(globals);
    instance.connect();
    return instance;
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tells its frame to unselect the story', () => {
    const { instance } = setup();

    expect(instance.unselect()).toBe(true);

    expect(sent()).toEqual([['previewInstanceUnselectStory', {}]]);
  });

  it('unselects nothing before it connects, after it disconnects, or while it converges', () => {
    registerLiveFrame(B);
    const unconnected = createStoryInstance({ instanceId: B, storyId: STORY_ID });
    expect(unconnected.unselect()).toBe(false);

    const connected = setup(A);
    connected.disconnect();
    expect(connected.instance.unselect()).toBe(false);

    const converging = adopt();
    sender.mockClear();
    expect(converging.unselect()).toBe(false);
    expect(sender).not.toHaveBeenCalled();
  });

  it('has not failed to converge while the preview answers every step', () => {
    const instance = adopt({});
    receive(A, GLOBALS_UPDATED, { userGlobals: {}, initialGlobals: {} });
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: {} });
    phase(STORY_ID, 'rendering');
    phase(STORY_ID, 'finished');

    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS);

    expect(instance.isRevealed()).toBe(true);
    expect(instance.didConvergeFail()).toBe(false);
  });

  it('has failed once its story rendered while a step was never answered', () => {
    const instance = adopt();
    const failed: boolean[] = [];
    instance.subscribe(() => failed.push(instance.didConvergeFail()));
    expect(sent()).toEqual([[RESET_STORY_ARGS, { storyId: STORY_ID }]]);

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    expect(instance.didConvergeFail()).toBe(false);
    expect(instance.isRevealed()).toBe(false);

    phase(STORY_ID, 'rendering');
    phase(STORY_ID, 'finished');

    expect(instance.isRevealed()).toBe(true);
    expect(instance.didConvergeFail()).toBe(true);
    expect(failed.at(-1)).toBe(true);
  });

  it('has not failed when the answer to a step comes late', () => {
    const instance = adopt();
    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);

    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: {} });
    phase(STORY_ID, 'rendering');
    phase(STORY_ID, 'finished');

    expect(instance.isRevealed()).toBe(true);
    expect(instance.didConvergeFail()).toBe(false);
  });

  it('has not failed, at any moment, for a story the preview does not have', () => {
    const instance = adopt();
    const failed: boolean[] = [];
    instance.subscribe(() => failed.push(instance.didConvergeFail()));

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    receive(A, STORY_MISSING, STORY_ID);

    expect(instance.getState().status).toBe('error');
    expect(instance.isRevealed()).toBe(true);
    expect(failed).not.toContain(true);
  });

  it('has not failed for a story that is slow to load', () => {
    const instance = adopt();
    const failed: boolean[] = [];
    instance.subscribe(() => failed.push(instance.didConvergeFail()));

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    phase(STORY_ID, 'preparing');
    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS);

    expect(instance.isRevealed()).toBe(true);
    expect(failed).not.toContain(true);
  });

  it('tells whether a story in the frame plays, or waits for its turn to', () => {
    const { instance } = setup(A);
    const playing: boolean[] = [];
    instance.subscribe(() => playing.push(instance.isPlaying()));
    expect(instance.isPlaying()).toBe(false);

    receive(A, 'previewInstancePlayTurnRequested', { storyId: STORY_ID, token: 't1' });
    expect(playing.at(-1)).toBe(true);

    phase(STORY_ID, 'playing');
    expect(instance.isPlaying()).toBe(true);

    phase(STORY_ID, 'played');
    receive(A, 'previewInstancePlayTurnEnded', { storyId: STORY_ID, token: 't1' });
    expect(playing.at(-1)).toBe(false);
  });

  it('does not count a frame that stays busy as an unanswered step', () => {
    const instance = adopt();
    phase(OTHER, 'playing');
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: {} });

    vi.advanceTimersByTime(CONVERGE_STEP_TIMEOUT_MS);
    phase(STORY_ID, 'rendering');
    phase(STORY_ID, 'finished');

    expect(instance.isRevealed()).toBe(true);
    expect(instance.didConvergeFail()).toBe(false);
  });

  it('has failed to converge when no render starts before it gives up', () => {
    const instance = adopt();
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: {} });
    expect(instance.didConvergeFail()).toBe(false);

    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS);

    expect(instance.isRevealed()).toBe(true);
    expect(instance.didConvergeFail()).toBe(true);
  });

  it('has not failed when a render that started outlasts the wait', () => {
    const instance = adopt();
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: {} });
    phase(STORY_ID, 'loading');

    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS);

    expect(instance.isRevealed()).toBe(true);
    expect(instance.didConvergeFail()).toBe(false);
  });

  it('is shown once its story is mounted and waits for its turn to play', () => {
    const instance = adopt();
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: {} });

    receive(A, 'previewInstancePlayTurnRequested', { storyId: STORY_ID, token: 't1' });
    expect(instance.isRevealed()).toBe(false);

    phase(STORY_ID, 'rendering');
    receive(A, 'previewInstancePlayTurnRequested', { storyId: OTHER, token: 't1' });
    expect(instance.isRevealed()).toBe(false);

    receive(A, 'previewInstancePlayTurnRequested', { storyId: STORY_ID, token: 't1' });
    expect(instance.isRevealed()).toBe(true);
  });
});

describe('the globals of a story instance', () => {
  const INITIAL_GLOBALS = { theme: 'light', locale: 'en' };

  const sent = () => sender.mock.calls.map(([, event]) => [event.type, event.args[0]]);
  const booted = (globals: object) => receive(A, SET_GLOBALS, { globals, globalTypes: {} });
  const globalsUpdated = (userGlobals: object) =>
    receive(A, GLOBALS_UPDATED, { userGlobals, initialGlobals: INITIAL_GLOBALS });

  it('sends nothing before the preview reported its globals', () => {
    const { instance } = setup();

    instance.setGlobals({ theme: 'dark' });

    expect(sender).not.toHaveBeenCalled();
  });

  it('sends the wanted globals the preview does not have', () => {
    const { instance } = setup();
    booted({ theme: 'light', locale: 'fr' });

    instance.setGlobals({ theme: 'dark', locale: 'fr' });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
    expect(instance.isRevealed()).toBe(true);
  });

  it('sends a change of one global and leaves the others alone', () => {
    const { instance } = setup();
    booted({ theme: 'dark', locale: 'en' });
    instance.setGlobals({ theme: 'dark', locale: 'en' });
    expect(sender).not.toHaveBeenCalled();

    instance.setGlobals({ theme: 'dark', locale: 'fr' });
    globalsUpdated({ theme: 'dark', locale: 'fr' });
    instance.setGlobals({ theme: 'dark', locale: 'fr' });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { locale: 'fr' } }]]);
    expect(instance.getState().globals).toEqual({ theme: 'dark', locale: 'fr' });
  });

  it('puts a global that is no longer wanted back to its initial value', () => {
    const { instance } = setup();
    booted({ theme: 'light', locale: 'en' });
    instance.setGlobals({ theme: 'dark', locale: 'fr' });
    globalsUpdated({ theme: 'dark', locale: 'fr' });
    sender.mockClear();

    instance.setGlobals({ theme: 'dark' });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { locale: 'en' } }]]);
  });

  it('leaves a global alone that it never wanted', () => {
    const { instance } = setup();
    booted({ theme: 'light', locale: 'fr' });
    globalsUpdated({ theme: 'light', locale: 'fr' });

    instance.setGlobals({ theme: 'dark' });
    globalsUpdated({ theme: 'dark', locale: 'fr' });
    instance.setGlobals({});

    expect(sent()).toEqual([
      [UPDATE_GLOBALS, { globals: { theme: 'dark' } }],
      [UPDATE_GLOBALS, { globals: { theme: 'light' } }],
    ]);
  });

  it('resets a global whose initial value the preview has not reported yet', () => {
    const { instance } = setup();
    booted({ theme: 'dark', locale: 'fr' });
    instance.setGlobals({ theme: 'dark', locale: 'fr' });

    instance.setGlobals({ theme: 'dark' });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { locale: undefined } }]]);
  });

  it('sends nothing when the globals are taken away altogether', () => {
    const { instance } = setup();
    booted({ theme: 'light', locale: 'en' });
    instance.setGlobals({ theme: 'dark' });
    globalsUpdated({ theme: 'dark', locale: 'en' });
    sender.mockClear();

    instance.setGlobals(undefined);

    expect(sender).not.toHaveBeenCalled();
  });

  it('sends a global once that the preview never reports', () => {
    const { instance } = setup();
    booted({ theme: 'light', locale: 'en' });

    instance.setGlobals({ outline: true });
    globalsUpdated({ theme: 'light', locale: 'en' });
    instance.setGlobals({ outline: true });
    instance.setGlobals({ outline: true });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { outline: true } }]]);
  });

  it('sends a global once to a preview that does not tell the user globals apart', () => {
    const { instance } = setup();
    booted({ theme: 'light', locale: 'en' });

    instance.setGlobals({ theme: 'dark' });
    receive(A, GLOBALS_UPDATED, {
      globals: { theme: 'dark', locale: 'en' },
      initialGlobals: INITIAL_GLOBALS,
    });
    instance.setGlobals({ theme: 'dark' });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
    expect(instance.getState().globals).toEqual({ theme: 'dark', locale: 'en' });

    instance.setGlobals({});
    expect(sent().at(-1)).toEqual([UPDATE_GLOBALS, { globals: { theme: 'light' } }]);
  });

  it('sends a global once when the preview keeps reporting another value', () => {
    const { instance } = setup();
    booted({ theme: 'light', locale: 'en' });

    instance.setGlobals({ theme: 'dark' });
    receive(A, GLOBALS_UPDATED, { initialGlobals: INITIAL_GLOBALS });
    globalsUpdated({ theme: 'light', locale: 'en' });
    instance.setGlobals({ theme: 'dark' });

    expect(sent()).toHaveLength(1);
  });

  it('sends its globals again to a new document, removed ones included', () => {
    const { instance } = setup();
    booted({ theme: 'dark', locale: 'fr' });
    instance.setGlobals({ theme: 'dark', locale: 'fr' });
    globalsUpdated({ theme: 'dark', locale: 'fr' });
    instance.setGlobals({ theme: 'night' });
    globalsUpdated({ theme: 'night', locale: 'en' });
    sender.mockClear();

    booted({ theme: 'dark', locale: 'fr' });

    expect(sent()).toEqual([[UPDATE_GLOBALS, { globals: { theme: 'night', locale: 'en' } }]]);
    expect(instance.isRevealed()).toBe(true);
  });
});

describe('a story instance and the manager around it', () => {
  const OTHER = 'button-component--variants';

  const sent = () => sender.mock.calls.map(([, event]) => [event.type, event.args[0]]);
  const addRoot = (isInert: boolean) => {
    const root = document.createElement('div');
    root.id = 'root';
    root.toggleAttribute('inert', isInert);
    document.body.append(root);
    return root;
  };
  const prepare = () =>
    receive(A, STORY_PREPARED, { id: STORY_ID, initialArgs: {}, args: { children: 'Button' } });

  afterEach(() => {
    document.getElementById('root')?.remove();
  });

  it('tells a frame whose story is prepared that the manager is inert', () => {
    addRoot(true);
    setup();

    prepare();

    expect(sent()).toEqual([[MANAGER_INERT_ATTRIBUTE_CHANGED, true]]);
  });

  it('says nothing about inert while the manager is not', () => {
    addRoot(false);
    setup();

    prepare();

    expect(sender).not.toHaveBeenCalled();
  });

  it('tells a re-used frame that the manager is inert when it is revealed', () => {
    vi.useFakeTimers();
    addRoot(true);
    registerLiveFrame(A);
    const instance = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: { shows: OTHER },
    });
    instance.connect();
    expect(sent().map(([type]) => type)).not.toContain(MANAGER_INERT_ATTRIBUTE_CHANGED);

    vi.advanceTimersByTime(CONVERGE_TIMEOUT_MS);
    vi.useRealTimers();

    expect(instance.isRevealed()).toBe(true);
    expect(sent().at(-1)).toEqual([MANAGER_INERT_ATTRIBUTE_CHANGED, true]);
  });

  it('hands a key pressed in a revealed frame to its holder', () => {
    const onKeydown = vi.fn();
    registerLiveFrame(A);
    createStoryInstance({ instanceId: A, storyId: STORY_ID, onKeydown }).connect();
    const payload = { event: { key: 'f' } };

    receive(A, PREVIEW_KEYDOWN, payload);

    expect(onKeydown).toHaveBeenCalledExactlyOnceWith(payload);
    expect(sender).not.toHaveBeenCalled();
  });

  it('drops a key pressed in a frame that is not revealed yet', () => {
    const onKeydown = vi.fn();
    registerLiveFrame(A);
    const disconnect = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      adopt: { shows: OTHER },
      onKeydown,
    }).connect();

    receive(A, PREVIEW_KEYDOWN, { event: { key: 'f' } });
    disconnect();

    expect(onKeydown).not.toHaveBeenCalled();
  });

  it('stops handing over keys once it is disconnected', () => {
    const onKeydown = vi.fn();
    registerLiveFrame(A);
    const disconnect = createStoryInstance({
      instanceId: A,
      storyId: STORY_ID,
      onKeydown,
    }).connect();

    disconnect();
    receive(A, PREVIEW_KEYDOWN, { event: { key: 'f' } });

    expect(onKeydown).not.toHaveBeenCalled();
  });
});

describe('a story instance whose document loaded', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports an error when the document never sends an event', () => {
    const { instance } = setup();
    const listener = vi.fn();
    instance.subscribe(listener);

    instance.frameLoaded();
    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS - 1);
    expect(instance.getState()).toEqual({ status: 'booting' });

    vi.advanceTimersByTime(1);
    expect(instance.getState()).toEqual({ status: 'error', error: 'The preview did not answer' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(sender).not.toHaveBeenCalled();
  });

  it('waits without a deadline until the document loaded', () => {
    const { instance } = setup();

    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS * 3);

    expect(instance.getState()).toEqual({ status: 'booting' });
  });

  it('reports no error when the preview sent any event, before or after the load', () => {
    const early = setup(A);
    receive(A, 'services:sync-request', {});
    early.instance.frameLoaded();
    const late = setup(B);
    late.instance.frameLoaded();
    receive(B, SET_GLOBALS, { globals: {}, globalTypes: {} });

    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS);

    expect(early.instance.getState().status).toBe('booting');
    expect(late.instance.getState().status).toBe('booting');
  });

  it('drops the error when the preview answers after all', () => {
    const { instance } = setup();
    instance.frameLoaded();
    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS);

    receive(A, SET_GLOBALS, { globals: { theme: 'light' }, globalTypes: {} });
    expect(instance.getState()).toEqual({
      status: 'booting',
      globals: { theme: 'light' },
      globalTypes: {},
    });

    receive(A, STORY_PREPARED, { id: STORY_ID, args: {} });
    expect(instance.getState().status).toBe('prepared');
  });

  const setupWithWindow = (contentWindow: object) => {
    const element = document.createElement('iframe');
    Object.defineProperty(element, 'contentWindow', { value: contentWindow });
    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
    const instance = createStoryInstance({ instanceId: A, storyId: STORY_ID });
    instance.connect();
    return instance;
  };

  it('keeps waiting for a document that started a preview and says nothing yet', () => {
    const instance = setupWithWindow({ __STORYBOOK_PREVIEW__: {} });
    instance.frameLoaded();

    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS * 6);
    expect(instance.getState()).toEqual({ status: 'booting' });

    receive(A, STORY_PREPARED, { id: STORY_ID, args: {} });
    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS * 6);
    expect(instance.getState().status).toBe('prepared');
  });

  it('reports the error for a document that started no preview', () => {
    const instance = setupWithWindow({});
    instance.frameLoaded();

    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS);

    expect(instance.getState()).toMatchObject({ status: 'error' });
  });

  it('reports the error for a document of another origin, which it cannot read', () => {
    const instance = setupWithWindow(
      new Proxy(
        {},
        {
          has: () => {
            throw new Error('cross-origin');
          },
        }
      )
    );
    instance.frameLoaded();

    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS);

    expect(instance.getState()).toMatchObject({ status: 'error' });
  });

  it('has no deadline before it connects or after it disconnects', () => {
    registerLiveFrame(A);
    const instance = createStoryInstance({ instanceId: A, storyId: STORY_ID });
    instance.frameLoaded();
    const disconnect = instance.connect();
    instance.frameLoaded();
    disconnect();

    vi.advanceTimersByTime(BOOT_ANSWER_TIMEOUT_MS * 2);

    expect(instance.getState()).toEqual({ status: 'booting' });
  });
});

describe('what a story instance tells a panel', () => {
  const sent = () =>
    sender.mock.calls.map(([record, event]) => [record.id, event.type, event.args[0]]);
  const PREPARED = {
    id: STORY_ID,
    args: { children: 'Button', size: 'medium' },
    initialArgs: { children: 'Button', size: 'medium' },
    argTypes: { children: { name: 'children', control: { type: 'text' } } },
    parameters: { layout: 'centered' },
  };

  it('goes by the id of its frame', () => {
    expect(setup(B).instance.id).toBe(B);
  });

  it('keeps what the preview reports of the prepared story', () => {
    const { instance } = setup();

    receive(A, STORY_PREPARED, PREPARED);

    const { args, initialArgs, argTypes, parameters } = PREPARED;
    expect(instance.getState()).toEqual({
      status: 'prepared',
      args,
      initialArgs,
      argTypes,
      parameters,
    });
  });

  it('keeps the global types and the story globals of its document', () => {
    const { instance } = setup();
    const globalTypes = { theme: { name: 'Theme', defaultValue: 'light' } };

    receive(A, SET_GLOBALS, { globals: { theme: 'light' }, globalTypes });
    receive(A, GLOBALS_UPDATED, {
      userGlobals: { theme: 'light' },
      storyGlobals: { theme: 'dark' },
      globals: { theme: 'dark' },
      initialGlobals: { theme: 'light' },
    });

    expect(instance.getState()).toMatchObject({
      globals: { theme: 'light' },
      storyGlobals: { theme: 'dark' },
      globalTypes,
    });
  });

  it('keeps the last reported globals when a preview sends a malformed update', () => {
    const { instance } = setup();
    receive(A, SET_GLOBALS, { globals: { theme: 'dark' } });

    receive(A, SET_GLOBALS, { globals: null });
    receive(A, GLOBALS_UPDATED, null);

    expect(instance.getState().globals).toEqual({ theme: 'dark' });
  });

  it('hears the events of its own frame on its channel, after it took them in', () => {
    const { instance } = setup(A);
    setup(B);
    const heard = vi.fn(() => instance.getState().args);
    instance.channel.on(STORY_PREPARED, heard);

    receive(B, STORY_PREPARED, { ...PREPARED, args: { children: 'B' } });
    receive(A, STORY_PREPARED, PREPARED);

    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveReturnedWith(PREPARED.args);
    expect(heard.mock.contexts[0]).toMatchObject({ instanceId: A, from: 'preview' });
    expect(instance.channel.last(STORY_PREPARED)).toEqual([PREPARED]);
  });

  it('keeps canvas events off a story channel given the main frame id', () => {
    const instance = createStoryInstance({ instanceId: MAIN_FRAME_ID, storyId: STORY_ID });
    const heard = vi.fn();
    instance.channel.on(STORY_RENDERED, heard);
    const disconnect = instance.connect();

    receive(MAIN_FRAME_ID, STORY_RENDERED, STORY_ID);
    disconnect();

    expect(instance.getState().status).toBe('booting');
    expect(heard).not.toHaveBeenCalled();
  });

  it('sends holder commands privately with one sender per connection', () => {
    const { instance, disconnect } = setup();
    const echo = vi.fn();
    instance.channel.on(UPDATE_STORY_ARGS, echo);

    receive(A, STORY_PREPARED, PREPARED);
    instance.updateArgs({ children: 'One' });
    instance.updateArgs({ children: 'Two' });
    disconnect();
    instance.connect();
    receive(A, STORY_PREPARED, PREPARED);

    const [first, second, reconnected] = sender.mock.calls.map(([, event]) => event.from);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(reconnected).toBeTruthy();
    expect(reconnected).not.toBe(first);
    expect(echo).not.toHaveBeenCalled();
  });

  it('echoes a panel command only on its own channel and forwards its transport options', () => {
    const { instance } = setup(A);
    const { instance: other } = setup(B);
    const echo = vi.fn();
    const otherEcho = vi.fn();
    instance.channel.on(UPDATE_STORY_ARGS, echo);
    other.channel.on(UPDATE_STORY_ARGS, otherEcho);

    const payload = {
      storyId: STORY_ID,
      updatedArgs: { children: 'Panel' },
      options: { maxDepth: 5 },
    };
    instance.channel.emit(UPDATE_STORY_ARGS, payload);

    expect(sender).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: A }),
      expect.objectContaining({ type: UPDATE_STORY_ARGS, args: [payload] }),
      payload.options
    );
    expect(echo).toHaveBeenCalledExactlyOnceWith(payload);
    expect(otherEcho).not.toHaveBeenCalled();
  });

  it('sends what its channel emits to its own frame only', () => {
    const { instance } = setup(A);
    setup(B);

    instance.channel.emit('addon/event', { step: 1 });

    expect(sent()).toEqual([[A, 'addon/event', { step: 1 }]]);
  });

  it('hears and sends nothing on its channel once it is disconnected', () => {
    const { instance, disconnect } = setup();
    const heard = vi.fn();
    instance.channel.on(STORY_PREPARED, heard);
    disconnect();

    receive(A, STORY_PREPARED, PREPARED);
    instance.channel.emit('addon/event', {});

    expect(heard).not.toHaveBeenCalled();
    expect(sender).not.toHaveBeenCalled();
  });

  it('sends an update of some args and leaves the other args alone', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'Owner', size: 'small' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Owner', size: 'small' } });

    instance.updateArgs({ children: 'Panel' });

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Panel' } }],
    ]);
  });

  it('skips unchanged panel values but sends an undo before the preview reports the edit', () => {
    const { instance } = setup();
    const globals = { theme: 'light' };
    receive(A, SET_GLOBALS, { globals });
    receive(A, STORY_PREPARED, PREPARED);

    instance.updateArgs({ children: 'Button' });
    instance.updateGlobals(globals);
    instance.updateArgs({ children: 'Button!' });
    instance.updateArgs({ children: 'Button' });
    instance.updateGlobals({ theme: 'dark' });
    instance.updateGlobals(globals);

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Button!' } }],
      [A, UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Button' } }],
      [A, UPDATE_GLOBALS, { globals: { theme: 'dark' } }],
      [A, UPDATE_GLOBALS, { globals }],
    ]);
  });

  it('has an updated arg before the preview reports it', () => {
    const { instance } = setup();
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Button', size: 'small' } });

    instance.updateArgs({ children: 'Panel' });

    expect(instance.getState().args).toEqual({ children: 'Button', size: 'small' });
    expect(instance.getArgs()).toEqual({ children: 'Panel', size: 'small' });
  });

  it('has the value the preview reported for an arg it was given another value for', () => {
    const { instance } = setup();
    instance.setArgs({ checked: false });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { checked: false } });

    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: { checked: true } });

    expect(instance.getArgs()).toEqual({ checked: true });
  });

  it('has the args it was given before the story is prepared', () => {
    const { instance } = setup();

    instance.setArgs({ checked: false });

    expect(instance.getArgs()).toEqual({ checked: false });
  });

  it('sends an updated arg again when the story prepares anew', () => {
    const { instance } = setup();
    instance.setArgs({ size: 'small' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Button', size: 'small' } });
    instance.updateArgs({ children: 'Panel' });
    sender.mockClear();

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Button', size: 'small' } });

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Panel' } }],
    ]);
  });

  it('keeps an updated arg when the same args are set again', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'Owner' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Owner', size: 'medium' } });
    instance.updateArgs({ children: 'Panel' });
    sender.mockClear();

    instance.setArgs({ children: 'Owner' });

    expect(sender).not.toHaveBeenCalled();
  });

  it('gives an updated arg up to a new value that is set for it', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'Owner' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Owner', size: 'medium' } });
    instance.updateArgs({ children: 'Panel', size: 'large' });
    sender.mockClear();

    instance.setArgs({ children: 'Owner again' });

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Owner again' } }],
    ]);
  });

  it('resets the named args to the initial args of the story', () => {
    const { instance } = setup();
    instance.setArgs({ children: 'Owner', size: 'small' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Owner', size: 'small' } });
    instance.updateArgs({ children: 'Panel' });
    sender.mockClear();

    instance.resetArgs(['children']);
    instance.setArgs({ children: 'Owner', size: 'small' });

    expect(sent()).toEqual([[A, RESET_STORY_ARGS, { storyId: STORY_ID, argNames: ['children'] }]]);
  });

  it('resets every arg when no arg is named', () => {
    const { instance } = setup();
    instance.setArgs({ size: 'small' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Button', size: 'small' } });
    instance.updateArgs({ children: 'Panel' });
    sender.mockClear();

    instance.resetArgs();

    expect(sent()).toEqual([[A, RESET_STORY_ARGS, { storyId: STORY_ID, argNames: undefined }]]);
  });

  it('leaves a reset arg at its initial value when the story prepares anew', () => {
    const { instance } = setup();
    instance.setArgs({ size: 'small' });
    receive(A, STORY_PREPARED, { ...PREPARED, args: { children: 'Button', size: 'small' } });
    instance.resetArgs(['size']);
    sender.mockClear();

    receive(A, STORY_RENDER_PHASE_CHANGED, { storyId: STORY_ID, newPhase: 'preparing' });
    receive(A, STORY_PREPARED, PREPARED);

    expect(sender).not.toHaveBeenCalled();
  });

  it('sends an update of some globals and leaves the other globals alone', () => {
    const { instance } = setup();
    instance.setGlobals({ locale: 'fr' });
    receive(A, SET_GLOBALS, { globals: { theme: 'light', locale: 'fr' }, globalTypes: {} });

    instance.updateGlobals({ theme: 'dark' });
    instance.setGlobals({ locale: 'fr' });

    expect(sent()).toEqual([[A, UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
  });

  it('updates a global of an instance that was given no globals', () => {
    const { instance } = setup();
    receive(A, SET_GLOBALS, { globals: { theme: 'light', locale: 'en' }, globalTypes: {} });

    instance.updateGlobals({ theme: 'dark' });

    expect(sent()).toEqual([[A, UPDATE_GLOBALS, { globals: { theme: 'dark' } }]]);
  });
});
