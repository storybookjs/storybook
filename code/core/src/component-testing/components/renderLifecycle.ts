import type { Listener } from 'storybook/internal/channels';
import {
  FORCE_REMOUNT,
  PLAY_FUNCTION_THREW_EXCEPTION,
  STORY_RENDER_PHASE_CHANGED,
  STORY_THREW_EXCEPTION,
  UNHANDLED_ERRORS_WHILE_PLAYING,
} from 'storybook/internal/core-events';
import { parsePath } from 'storybook/internal/router';

import { type API, addons } from 'storybook/manager-api';

import { EVENTS } from '../../instrumenter/EVENTS.ts';
import {
  type Call,
  CallStates,
  type LogItem,
  type RenderPhase,
  type SyncPayload,
} from '../../instrumenter/types.ts';
import { INTERNAL_RENDER_CALL_ID } from '../constants.ts';
import type { PlayStatus } from './StatusBadge.tsx';
import {
  INITIAL_CONTROL_STATES,
  INITIAL_PANEL_STATE,
  type PanelState,
  type PanelStore,
  createPanelStore,
  getPanelState,
  pruneToggles,
} from './panelStore.ts';

const playStatusMap: Record<
  Extract<RenderPhase, 'rendering' | 'playing' | 'completed' | 'errored' | 'aborted'>,
  PlayStatus
> = {
  rendering: 'rendering',
  playing: 'playing',
  completed: 'completed',
  errored: 'errored',
  aborted: 'aborted',
};

const terminalStatuses: PlayStatus[] = ['completed', 'errored', 'aborted'];

interface RenderPhaseEvent {
  storyId: string;
  renderId?: number;
  newPhase: RenderPhase;
}

export interface RenderTracker {
  event?: RenderPhaseEvent;
  refId?: string;
  hasRendered?: boolean;
}

export const trackRenderPhase = (
  tracker: RenderTracker,
  event: RenderPhaseEvent,
  currentStoryId: string | undefined,
  refId?: string
): { tracker: RenderTracker; isCurrentRender: boolean; isRerender: boolean } => {
  // A render torn down by a story switch can still report phases after the new story started.
  if (event.storyId !== currentStoryId) {
    return { tracker, isCurrentRender: false, isRerender: false };
  }

  const sameStory = tracker.refId === refId && tracker.event?.storyId === event.storyId;
  const previousRenderId = tracker.event?.renderId;
  // Storybook 9.0 previews send phases without render IDs.
  const isOlderRender =
    previousRenderId !== undefined &&
    event.renderId !== undefined &&
    event.renderId < previousRenderId;
  if (sameStory && (isOlderRender || ['preparing', 'loading'].includes(event.newPhase))) {
    return { tracker, isCurrentRender: false, isRerender: false };
  }

  const hasRendered = sameStory && previousRenderId === event.renderId && !!tracker.hasRendered;
  const isRendering = event.newPhase === 'rendering';

  return {
    tracker: { event, refId, hasRendered: hasRendered || isRendering },
    isCurrentRender: true,
    // A re-render or a remount renders the same story render again, unlike a story switch or HMR.
    isRerender: isRendering && hasRendered,
  };
};

// A re-render does not play again, so it keeps the last play's errors until a new play starts.
export const getRenderPhaseState = (
  state: PanelState,
  phase: RenderPhase,
  isRerender: boolean
): PanelState => {
  if (phase === 'rendering') {
    const { caughtException, unhandledErrors } = isRerender ? state : INITIAL_PANEL_STATE;
    return {
      ...INITIAL_PANEL_STATE,
      revision: state.revision,
      caughtException,
      unhandledErrors,
      hasException: !!caughtException || !!unhandledErrors,
    };
  }

  const current =
    phase === 'playing'
      ? { ...state, caughtException: undefined, unhandledErrors: undefined, hasException: false }
      : state;
  const status =
    phase in playStatusMap && !terminalStatuses.includes(current.status)
      ? playStatusMap[phase as keyof typeof playStatusMap]
      : current.status;
  const hasPlayFailed = !!current.caughtException || !!current.unhandledErrors;

  return {
    ...current,
    status: status === 'completed' && hasPlayFailed ? 'errored' : status,
    pausedAt: undefined,
  };
};

export const getInternalRenderCall = (storyId: string, exception?: Call['exception']): Call => ({
  id: INTERNAL_RENDER_CALL_ID,
  method: 'render',
  args: [],
  cursor: 0,
  storyId,
  ancestors: [],
  path: [],
  interceptable: true,
  retain: false,
  exception,
});

export const getInternalRenderLogItem = (status: CallStates): LogItem => ({
  callId: INTERNAL_RENDER_CALL_ID,
  status,
  ancestors: [],
});

type FrameChannel = Record<'on' | 'off', (type: string, listener: Listener) => void>;

type SessionApi = Pick<API, 'on'> & {
  getUrlState: () => { storyId?: string; path: string };
  getChannel?: () => FrameChannel | undefined;
};

// What a mounted panel adds to the list of calls: the ones it collapsed.
export type InteractionsView = Pick<
  Parameters<typeof getPanelState>[1],
  'collapsed' | 'setCollapsed' | 'toggles'
>;

const NO_VIEW: InteractionsView = { collapsed: new Set(), setCollapsed: () => {} };

export interface InteractionsSession {
  store: PanelStore<PanelState>;
  getCalls: () => Map<Call['id'], Omit<Call, 'status'>>;
  recordCall: (call: Call) => void;
  // Lists the calls as the panel shows them until the returned function is called.
  setView: (view: InteractionsView) => () => void;
  // Keeps the session current with the story `api` shows, also while no panel is mounted.
  listen: (api: SessionApi) => void;
}

// What the panel and its tab title know of the play of one preview frame.
export const createInteractionsSession = (): InteractionsSession => {
  const store = createPanelStore<PanelState>(INITIAL_PANEL_STATE);
  let renderTracker: RenderTracker = {};
  let log: LogItem[] = [getInternalRenderLogItem(CallStates.ACTIVE)];
  const calls = new Map<Call['id'], Omit<Call, 'status'>>([
    [INTERNAL_RENDER_CALL_ID, getInternalRenderCall('')],
  ]);
  let view = NO_VIEW;
  const list = (state: PanelState) => getPanelState(state, { log, calls, ...view });
  const recordCall = ({ status, ...call }: Call) => {
    calls.set(call.id, call);
  };

  const listen = (api: SessionApi) => {
    // The router reads the selected ref from the path, as it does for the manager state.
    const getSelection = () => {
      const { storyId, path } = api.getUrlState();
      return { storyId, refId: parsePath(path).refId };
    };
    // Play errors carry no story or render ID, and StoryRender sends them right after `errored`.
    const isCurrentPlayError = (senderRefId?: string) => {
      const { storyId, refId } = getSelection();
      return (
        senderRefId === refId &&
        renderTracker.refId === refId &&
        renderTracker.event?.newPhase === 'errored' &&
        renderTracker.event.storyId === storyId
      );
    };
    api.on(
      STORY_RENDER_PHASE_CHANGED,
      function (this: { refId?: string }, event: RenderPhaseEvent) {
        const { storyId, refId } = getSelection();
        if (this.refId !== refId) {
          return;
        }
        const { tracker, isCurrentRender, isRerender } = trackRenderPhase(
          renderTracker,
          event,
          storyId,
          refId
        );
        renderTracker = tracker;
        if (isCurrentRender) {
          if (event.newPhase === 'rendering') {
            log = [getInternalRenderLogItem(CallStates.ACTIVE)];
            // The new log can only reference this story's calls and retained calls, which the
            // instrumenter brings back without resending them.
            calls.forEach((call, id) => {
              if (call.storyId !== event.storyId && !call.retain) {
                calls.delete(id);
              }
            });
            calls.set(INTERNAL_RENDER_CALL_ID, getInternalRenderCall(event.storyId));
          }
          store.setState((state) => list(getRenderPhaseState(state, event.newPhase, isRerender)));
        }
      }
    );
    api.on(
      PLAY_FUNCTION_THREW_EXCEPTION,
      function (this: { refId?: string }, caughtException: PanelState['caughtException']) {
        if (isCurrentPlayError(this.refId)) {
          store.setState((state) => ({ ...state, caughtException, hasException: true }));
        }
      }
    );
    api.on(
      UNHANDLED_ERRORS_WHILE_PLAYING,
      function (this: { refId?: string }, unhandledErrors: PanelState['unhandledErrors']) {
        if (isCurrentPlayError(this.refId)) {
          store.setState((state) => ({ ...state, unhandledErrors, hasException: true }));
        }
      }
    );
    api.on(EVENTS.CALL, recordCall);
    api.on(EVENTS.SYNC, (payload: SyncPayload) => {
      if (payload.storyId && payload.storyId !== api.getUrlState().storyId) {
        return;
      }
      log = [getInternalRenderLogItem(CallStates.DONE), ...payload.logItems];
      if (view.toggles) {
        pruneToggles(view.toggles, log);
      }
      store.setState((state) =>
        list({
          ...state,
          controlStates: payload.controlStates,
          pausedAt: payload.pausedAt,
          revision: state.revision + 1,
        })
      );
    });
    api.on(STORY_THREW_EXCEPTION, (e: { name: string; message: string; stack: string }) => {
      log = [getInternalRenderLogItem(CallStates.ERROR)];
      const { storyId = '' } = api.getUrlState();
      recordCall(getInternalRenderCall(storyId, { ...e, callId: INTERNAL_RENDER_CALL_ID }));
      store.setState((state) =>
        list({
          ...state,
          hasException: true,
          caughtException: undefined,
          unhandledErrors: undefined,
          controlStates: INITIAL_CONTROL_STATES,
          pausedAt: undefined,
        })
      );
    });
    api.on(FORCE_REMOUNT, ({ storyId }: { storyId: string }) => {
      // A remount keeps the last play's errors until it plays, which a failed render skips.
      if (storyId === api.getUrlState().storyId) {
        store.setState((state) => ({
          ...state,
          caughtException: undefined,
          unhandledErrors: undefined,
          hasException: false,
        }));
      }
    });
  };

  return {
    store,
    getCalls: () => calls,
    recordCall,
    setView: (next) => {
      view = next;
      store.setState(list);
      return () => {
        if (view === next) {
          view = NO_VIEW;
        }
      };
    },
    listen,
  };
};

const sessions = new WeakMap<object, InteractionsSession>();

// The channel of one preview frame, if `api` is bound to one instead of to the page.
const getFrameChannel = (api: SessionApi) => {
  const channel = api.getChannel?.();
  return channel && channel !== addons.getChannel() ? channel : undefined;
};

// One session for the page, and one for each frame a scope binds its API to: a story that is given
// another frame starts with an empty session.
export const getInteractionsSession = (api: SessionApi): InteractionsSession => {
  const frame = getFrameChannel(api);
  const key = frame ?? api;
  let session = sessions.get(key);
  if (!session) {
    session = createInteractionsSession();
    const on: SessionApi['on'] = (type, listener) => {
      frame?.on(type, listener);
      return () => frame?.off(type, listener);
    };
    // The events of one frame name no ref: whichever Storybook it shows, they are its own.
    const getUrlState = () => ({ storyId: api.getUrlState().storyId, path: '' });
    session.listen(frame ? { on, getUrlState } : api);
    sessions.set(key, session);
  }
  return session;
};
