import { describe, expect, it } from 'vitest';

import { Channel, type Listener } from 'storybook/internal/channels';
import {
  FORCE_REMOUNT,
  PLAY_FUNCTION_THREW_EXCEPTION,
  STORY_RENDER_PHASE_CHANGED,
  STORY_THREW_EXCEPTION,
  UNHANDLED_ERRORS_WHILE_PLAYING,
} from 'storybook/internal/core-events';

import { EVENTS } from '../../instrumenter/EVENTS.ts';
import { type Call, CallStates, type RenderPhase } from '../../instrumenter/types.ts';
import { INTERNAL_RENDER_CALL_ID } from '../constants.ts';
import { INITIAL_CONTROL_STATES, INITIAL_PANEL_STATE, type PanelState } from './panelStore.ts';
import {
  type InteractionsSession,
  type RenderTracker,
  createInteractionsSession,
  getInteractionsSession,
  getRenderPhaseState,
  trackRenderPhase,
} from './renderLifecycle.ts';

describe('trackRenderPhase', () => {
  const replay = (
    events: { storyId: string; newPhase: RenderPhase; renderId: number }[],
    currentStoryId: string
  ) => {
    let tracker: RenderTracker = {};
    return events.flatMap((event) => {
      const result = trackRenderPhase(tracker, event, currentStoryId);
      tracker = result.tracker;
      const again = result.isRerender ? ' again' : '';
      return result.isCurrentRender ? [`${event.storyId}:${event.newPhase}${again}`] : [];
    });
  };

  it('ignores phases of a torn down render of the previous story', () => {
    const handled = replay(
      [
        { storyId: 'page--logged-in', newPhase: 'rendering', renderId: 2 },
        { storyId: 'page--logged-in', newPhase: 'playing', renderId: 2 },
        { storyId: 'page--logged-out', newPhase: 'aborted', renderId: 1 },
        { storyId: 'page--logged-in', newPhase: 'completed', renderId: 2 },
      ],
      'page--logged-in'
    );

    expect(handled).toEqual([
      'page--logged-in:rendering',
      'page--logged-in:playing',
      'page--logged-in:completed',
    ]);
  });

  it('ignores phases of an older concurrent render of the same story', () => {
    const handled = replay(
      [
        { storyId: 'page--logged-in', newPhase: 'rendering', renderId: 1 },
        { storyId: 'page--logged-in', newPhase: 'rendering', renderId: 2 },
        { storyId: 'page--logged-in', newPhase: 'aborted', renderId: 1 },
        { storyId: 'page--logged-in', newPhase: 'completed', renderId: 2 },
      ],
      'page--logged-in'
    );

    expect(handled).toEqual([
      'page--logged-in:rendering',
      'page--logged-in:rendering',
      'page--logged-in:completed',
    ]);
  });

  it('reports another rendering phase of the same render as rendering it again', () => {
    const handled = replay(
      [
        { storyId: 'page--logged-in', newPhase: 'preparing', renderId: 2 },
        { storyId: 'page--logged-in', newPhase: 'rendering', renderId: 2 },
        { storyId: 'page--logged-in', newPhase: 'completed', renderId: 2 },
        { storyId: 'page--logged-in', newPhase: 'loading', renderId: 2 },
        { storyId: 'page--logged-in', newPhase: 'rendering', renderId: 2 },
        { storyId: 'page--logged-in', newPhase: 'rendering', renderId: 3 },
      ],
      'page--logged-in'
    );

    expect(handled).toEqual([
      'page--logged-in:preparing',
      'page--logged-in:rendering',
      'page--logged-in:completed',
      'page--logged-in:rendering again',
      'page--logged-in:rendering',
    ]);
  });
});

describe('getRenderPhaseState', () => {
  const storyId = 'story--id';
  const error = { name: 'Error', message: 'argTypes is gone', stack: 'stack' } as Error;
  const renderCycle = (renderId: number, phases: RenderPhase[]) =>
    phases.map((newPhase) => ({ storyId, newPhase, renderId }));
  // The phases StoryRender reports when the play function throws, then when a re-render follows.
  const failedPlay = [
    ...renderCycle(1, ['preparing', 'loading', 'rendering', 'playing', 'errored']),
    { caughtException: error },
    ...renderCycle(1, ['completing', 'completed', 'afterEach', 'finished']),
  ];
  const rerender = renderCycle(1, ['loading', 'rendering', 'completing', 'completed']);

  const replay = (
    events: (
      | { storyId: string; newPhase: RenderPhase; renderId: number }
      | { caughtException: Error }
    )[]
  ) => {
    let tracker: RenderTracker = {};
    return events.reduce<PanelState>((state, event) => {
      if ('caughtException' in event) {
        return { ...state, caughtException: event.caughtException, hasException: true };
      }
      const result = trackRenderPhase(tracker, event, storyId);
      tracker = result.tracker;
      return result.isCurrentRender
        ? getRenderPhaseState(state, event.newPhase, result.isRerender)
        : state;
    }, INITIAL_PANEL_STATE);
  };

  it('reports the exception of a failed play', () => {
    expect(replay(failedPlay)).toMatchObject({ status: 'errored', caughtException: error });
  });

  it('keeps the failure of the last play through a re-render, which does not play again', () => {
    expect(replay([...failedPlay, ...rerender])).toMatchObject({
      status: 'errored',
      caughtException: error,
      hasException: true,
    });
  });

  it('drops the failure of the last play once a remount plays again', () => {
    const remount = renderCycle(1, ['loading', 'rendering', 'playing', 'played', 'completed']);

    expect(replay([...failedPlay, ...remount])).toMatchObject({
      status: 'completed',
      caughtException: undefined,
      hasException: false,
    });
  });

  it('drops the failure of the last play for a new render of the story', () => {
    const newRender = renderCycle(2, ['preparing', 'loading', 'rendering', 'completed']);

    expect(replay([...failedPlay, ...newRender])).toMatchObject({
      status: 'completed',
      caughtException: undefined,
    });
  });
});

describe('createInteractionsSession', () => {
  const error = { name: 'Error', message: 'argTypes is gone' } as Error;
  let session: InteractionsSession;
  const listen = (storyId: string, refId?: string) => {
    session = createInteractionsSession();
    const channel = new Channel({});
    const selection = { storyId, refId };
    session.listen({
      on: (type, handler) => {
        channel.on(type, handler);
        return () => channel.off(type, handler);
      },
      getUrlState: () => ({
        storyId: selection.storyId,
        path: `/story/${selection.refId ? `${selection.refId}_` : ''}${selection.storyId}`,
      }),
    });
    const emit = (type: string, payload: unknown, sender = selection.refId) => {
      const event = { type, args: [payload], from: sender ?? 'local', refId: sender };
      channel.receive(event);
    };
    const phases = (
      newPhases: RenderPhase[],
      render: { storyId: string; renderId?: number } = { storyId, renderId: 1 },
      sender = selection.refId
    ) =>
      newPhases.forEach((newPhase) =>
        emit(STORY_RENDER_PHASE_CHANGED, { ...render, newPhase }, sender)
      );
    return { emit, phases, selection };
  };

  it('keeps a failure recorded without a mounted panel through the next re-render', () => {
    const { emit, phases } = listen('closed--story');

    phases(['preparing', 'loading', 'rendering', 'playing', 'errored']);
    emit(PLAY_FUNCTION_THREW_EXCEPTION, error);
    phases(['completing', 'completed', 'loading', 'rendering', 'completing', 'completed']);

    expect(session.store.getState()).toMatchObject({ status: 'errored', caughtException: error });
  });

  it("ignores play errors that arrive outside the current render's errored phase", () => {
    const { emit, phases } = listen('shown--story');

    phases(['preparing', 'loading', 'rendering', 'playing', 'played', 'completing', 'completed']);
    phases(['errored'], { storyId: 'previous--story', renderId: 1 });
    emit(PLAY_FUNCTION_THREW_EXCEPTION, error);
    emit(UNHANDLED_ERRORS_WHILE_PLAYING, [error]);
    phases(['loading', 'rendering', 'completing', 'completed']);

    expect(session.store.getState()).toMatchObject({
      status: 'completed',
      caughtException: undefined,
      unhandledErrors: undefined,
    });
  });

  it('ignores a late failure after switching refs with the panel closed', () => {
    const storyId = 'button--primary';
    const { emit, phases, selection } = listen(storyId, 'first');
    const firstRender = { storyId, renderId: 2 };
    phases(['rendering', 'playing'], firstRender);

    selection.refId = 'second';
    phases(['rendering', 'playing', 'played', 'completed']);
    phases(['errored'], firstRender, 'first');
    emit(PLAY_FUNCTION_THREW_EXCEPTION, error, 'first');
    emit(UNHANDLED_ERRORS_WHILE_PLAYING, [error], 'first');
    phases(['loading', 'rendering', 'completed']);

    expect(session.store.getState()).toMatchObject({
      status: 'completed',
      caughtException: undefined,
      unhandledErrors: undefined,
    });
  });

  it('keeps the error details from the active preview when both refs fail', () => {
    const { emit, phases, selection } = listen('button--secondary', 'first');
    phases(['rendering', 'playing']);
    selection.refId = 'second';
    phases(['rendering', 'playing', 'errored']);
    emit(PLAY_FUNCTION_THREW_EXCEPTION, error);
    emit(UNHANDLED_ERRORS_WHILE_PLAYING, [error]);
    const hiddenError = new Error('error in hidden preview');
    phases(['errored'], { storyId: selection.storyId, renderId: 1 }, 'first');
    emit(PLAY_FUNCTION_THREW_EXCEPTION, hiddenError, 'first');
    emit(UNHANDLED_ERRORS_WHILE_PLAYING, [hiddenError], 'first');

    expect(session.store.getState()).toMatchObject({
      status: 'errored',
      caughtException: error,
      unhandledErrors: [error],
    });
  });

  it('keeps applying the visible ref after a hidden ref reports a newer render', () => {
    const storyId = 'button--primary';
    const { phases, selection } = listen(storyId, 'first');
    phases(['rendering', 'playing'], { storyId, renderId: 2 });

    selection.refId = 'second';
    phases(['rendering', 'playing']);
    phases(['errored'], { storyId, renderId: 2 }, 'first');
    phases(['played', 'completed']);

    expect(session.store.getState()).toMatchObject({ status: 'completed' });
  });

  it('keeps a legacy preview failure through a rerender and clears it on a successful play', () => {
    const legacyRender = { storyId: 'legacy--story' };
    const { emit, phases } = listen(legacyRender.storyId, 'legacy');
    phases(['preparing', 'loading', 'rendering', 'playing', 'errored'], legacyRender);
    emit(PLAY_FUNCTION_THREW_EXCEPTION, error);
    emit(UNHANDLED_ERRORS_WHILE_PLAYING, [error]);

    expect(session.store.getState()).toMatchObject({
      status: 'errored',
      caughtException: error,
      unhandledErrors: [error],
      hasException: true,
    });
    phases(['completing', 'completed', 'loading', 'rendering', 'completed'], legacyRender);
    expect(session.store.getState()).toMatchObject({
      status: 'errored',
      caughtException: error,
      unhandledErrors: [error],
    });
    phases(['loading', 'rendering', 'playing', 'played', 'completed'], legacyRender);
    expect(session.store.getState()).toMatchObject({
      status: 'completed',
      caughtException: undefined,
      unhandledErrors: undefined,
    });
  });

  it('stores play errors without a mounted panel and drops them when the story remounts', () => {
    const { emit, phases } = listen('story--id');

    phases(['preparing', 'loading', 'rendering', 'playing', 'errored']);
    emit(PLAY_FUNCTION_THREW_EXCEPTION, error);
    expect(session.store.getState()).toMatchObject({ caughtException: error, hasException: true });

    emit(FORCE_REMOUNT, { storyId: 'other--story' });
    expect(session.store.getState().caughtException).toBe(error);

    emit(FORCE_REMOUNT, { storyId: 'story--id' });
    expect(session.store.getState()).toMatchObject({
      caughtException: undefined,
      hasException: false,
    });
  });

  it("drops the previous story's calls when a render starts, except retained ones", () => {
    const { phases, emit } = listen('next--story');
    const previousCall = (id: string, retain: boolean): Call => ({
      id,
      storyId: 'previous--story',
      cursor: 0,
      ancestors: [],
      path: [],
      method: 'fn',
      args: [],
      interceptable: false,
      retain,
    });
    emit(EVENTS.CALL, previousCall('previous--story [0] action', true));
    emit(EVENTS.CALL, previousCall('previous--story [1] click', false));

    phases(['preparing', 'loading', 'rendering']);

    expect(new Set(session.calls.keys())).toEqual(
      new Set([INTERNAL_RENDER_CALL_ID, 'previous--story [0] action'])
    );
  });

  const playCall = (id: string, ancestors: string[] = []): Call => ({
    id,
    storyId: 'played--story',
    cursor: 0,
    ancestors,
    path: [],
    method: ancestors.length ? 'click' : 'step',
    args: [],
    interceptable: true,
    retain: false,
  });
  const playLog = (ids: string[], step: string) =>
    ids.map((callId) => ({
      callId,
      status: CallStates.DONE,
      ancestors: callId === step ? [] : [step],
    }));

  it('lists the play it heard without a mounted panel', () => {
    const { emit, phases } = listen('played--story');
    const [step, click] = ['played--story [0] step', 'played--story [1] click'];

    phases(['preparing', 'loading', 'rendering', 'playing']);
    emit(EVENTS.CALL, playCall(step));
    emit(EVENTS.CALL, playCall(click, [step]));
    emit(EVENTS.SYNC, {
      storyId: 'played--story',
      logItems: playLog([step, click], step),
      controlStates: { ...INITIAL_CONTROL_STATES, start: true, back: true, goto: true },
    });
    phases(['played', 'completing', 'completed']);

    const { status, log, interactionsCount, controlStates } = session.store.getState();
    expect({ status, interactionsCount, start: controlStates.start }).toEqual({
      status: 'completed',
      interactionsCount: 1,
      start: true,
    });
    expect(log.map(({ callId, status: callStatus }) => [callId, callStatus])).toEqual([
      [INTERNAL_RENDER_CALL_ID, CallStates.DONE],
      [step, CallStates.DONE],
      [click, CallStates.DONE],
    ]);
  });

  it('publishes the new call data when a retry repeats the same log', () => {
    const { emit, phases } = listen('played--story');
    const id = 'played--story [0] step';
    phases(['rendering', 'playing']);
    const sync = () =>
      emit(EVENTS.SYNC, {
        storyId: 'played--story',
        logItems: playLog([id], id),
        controlStates: INITIAL_CONTROL_STATES,
      });
    emit(EVENTS.CALL, playCall(id));
    sync();
    const before = session.store.getState();
    emit(EVENTS.CALL, { ...playCall(id), args: ['retried'] });
    sync();
    const after = session.store.getState();
    expect(after.log).toEqual(before.log);
    expect(after).not.toBe(before);
    expect(session.calls.get(id)?.args).toEqual(['retried']);
  });

  it('records a render error with the story it shows', () => {
    const { emit, phases } = listen('broken--story');
    phases(['rendering']);
    emit(STORY_THREW_EXCEPTION, { name: 'Error', message: 'Broken', stack: '' });

    const { hasException, log } = session.store.getState();
    expect(hasException).toBe(true);
    expect(log).toMatchObject([{ callId: INTERNAL_RENDER_CALL_ID, status: CallStates.ERROR }]);
    expect(session.calls.get(INTERNAL_RENDER_CALL_ID)).toMatchObject({
      id: INTERNAL_RENDER_CALL_ID,
      storyId: 'broken--story',
      exception: { message: 'Broken', callId: INTERNAL_RENDER_CALL_ID },
    });
  });

  it('updates the panel when a second render error replaces the first', () => {
    const { emit, phases } = listen('broken--story');
    phases(['rendering']);
    emit(STORY_THREW_EXCEPTION, { name: 'Error', message: 'First', stack: '' });
    const first = session.store.getState();
    emit(STORY_THREW_EXCEPTION, { name: 'Error', message: 'Second', stack: '' });
    expect(session.store.getState()).not.toBe(first);
    expect(session.calls.get(INTERNAL_RENDER_CALL_ID)?.exception?.message).toBe('Second');
  });

  it('keeps the play of its own frame when another session hears the same story', () => {
    const first = listen('same--story');
    const firstSession = session;
    const second = listen('same--story');
    const call = { id: 'same--story [0] click', storyId: 'same--story' } as Call;

    first.phases(['preparing', 'loading', 'rendering', 'playing']);
    first.emit(EVENTS.CALL, { ...call, args: ['first'] });
    second.phases(['preparing', 'loading', 'rendering', 'playing', 'completed']);
    second.emit(EVENTS.CALL, { ...call, args: ['second'] });

    expect(firstSession.store.getState().status).toBe('playing');
    expect(firstSession.calls.get(call.id)?.args).toEqual(['first']);
    expect(session.store.getState().status).toBe('completed');
    expect(session.calls.get(call.id)?.args).toEqual(['second']);
  });
});

describe('getInteractionsSession', () => {
  const createApi = () => {
    const channel = new Channel({});
    return {
      channel,
      on: (type: string, handler: Listener) => {
        channel.on(type, handler);
        return () => channel.off(type, handler);
      },
      getUrlState: () => ({ storyId: 'a--story', path: '/story/a--story' }),
    };
  };
  const render = { type: STORY_RENDER_PHASE_CHANGED, from: 'local' };
  const phase = (newPhase: RenderPhase) => ({
    ...render,
    args: [{ storyId: 'a--story', renderId: 1, newPhase }],
  });

  it('gives each API one session that listens to it', () => {
    const page = createApi();
    const scope = createApi();

    scope.channel.receive(phase('rendering'));
    getInteractionsSession(scope);
    scope.channel.receive(phase('playing'));

    expect(getInteractionsSession(scope)).toBe(getInteractionsSession(scope));
    expect(getInteractionsSession(scope).store.getState().status).toBe('playing');
    expect(getInteractionsSession(page)).not.toBe(getInteractionsSession(scope));
    expect(getInteractionsSession(page).store.getState()).toEqual(INITIAL_PANEL_STATE);
  });

  it('gives an API that is bound to one frame a session for each frame it is bound to', () => {
    const first = new Channel({});
    const second = new Channel({});
    let frame = first;
    const scope = { ...createApi(), getChannel: () => frame };

    const played = getInteractionsSession(scope);
    first.receive(phase('rendering'));
    first.receive(phase('playing'));
    frame = second;
    const fresh = getInteractionsSession(scope);
    first.receive(phase('completed'));

    expect(fresh).not.toBe(played);
    expect(fresh.store.getState()).toEqual(INITIAL_PANEL_STATE);
    expect(played.store.getState().status).toBe('completed');

    second.receive(phase('rendering'));
    second.receive(phase('playing'));
    frame = first;

    expect(getInteractionsSession(scope)).toBe(played);
    expect(played.store.getState().status).toBe('completed');
  });

  it('follows the frame of a composed Storybook, whose events name no ref', () => {
    const frame = new Channel({});
    const scope = {
      ...createApi(),
      getUrlState: () => ({ storyId: 'a--story', path: '/story/composed_a--story' }),
      getChannel: () => frame,
    };

    const session = getInteractionsSession(scope);
    frame.receive(phase('rendering'));
    frame.receive(phase('playing'));
    frame.receive(phase('errored'));
    const error = { name: 'Error', message: 'Broken' };
    frame.receive({ type: PLAY_FUNCTION_THREW_EXCEPTION, from: 'local', args: [error] });

    expect(session.store.getState()).toMatchObject({ status: 'errored', caughtException: error });
  });
});
