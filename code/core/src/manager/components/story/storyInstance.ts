import { Channel, type ChannelEvent } from 'storybook/internal/channels';
import {
  CONFIG_ERROR,
  FORCE_REMOUNT,
  GLOBALS_UPDATED,
  MANAGER_INERT_ATTRIBUTE_CHANGED,
  PREVIEW_KEYDOWN,
  RESET_STORY_ARGS,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_ERRORED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
  STORY_THREW_EXCEPTION,
  STORY_UNCHANGED,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import type {
  ArgTypes,
  Args,
  GlobalTypes,
  Globals,
  Parameters,
  StoryId,
} from 'storybook/internal/types';

import { isEqual } from 'es-toolkit/predicate';

import {
  createInstanceChannel,
  getPreviewFrame,
  sendToPreviewFrame,
  subscribeToPreviewFrame,
} from '../../../channels/postmessage/frames.ts';
import type { ChannelHandler } from '../../../channels/types.ts';
import {
  PLAY_TURN_ENDED,
  PLAY_TURN_REQUESTED,
  type PlayTurnToken,
  UNSELECT_STORY,
  getPlayTurnToken,
} from '../../../shared/constants/preview-instance.ts';

export type StoryInstanceStatus = 'booting' | 'prepared' | 'rendered' | 'error';

// One convergence step waits this long for an answer, then moves on.
export const CONVERGE_STEP_TIMEOUT_MS = 2000;
// How long a re-used frame stays hidden at most.
export const CONVERGE_TIMEOUT_MS = 5000;
// A loaded document that sends no event by then is reported as an error.
export const BOOT_ANSWER_TIMEOUT_MS = 10_000;
// How long after `completed` a preview may take to start `afterEach`.
export const COMPLETED_GRACE_MS = 100;
const MAX_CONVERGE_RESTARTS = 2;
const NO_ANSWER_ERROR = 'The preview did not answer';

const IDLE_PHASES = new Set(['finished', 'errored', 'aborted']);
const LATE_PHASES = new Set(['afterEach', 'finished']);
const RENDER_START_PHASES = new Set(['loading', 'rendering']);
const REVEAL_PHASES = new Set([
  'playing',
  'played',
  'completing',
  'completed',
  'finished',
  'errored',
]);

type ConvergenceStep = 'globals' | 'stray-globals' | 'reset' | 'args' | 'quiet' | 'render';

interface Convergence {
  step: ConvergenceStep;
  restarts: number;
  sawRenderStart: boolean;
  sawSelection: boolean;
  unanswered: Set<ConvergenceStep>;
  onQuiet?: () => void;
  quietTimer?: ReturnType<typeof setTimeout>;
  stepTimer?: ReturnType<typeof setTimeout>;
  timer: ReturnType<typeof setTimeout>;
}

export interface StoryInstanceState {
  status: StoryInstanceStatus;
  phase?: string;
  args?: Args;
  globals?: Globals;
  initialArgs?: Args;
  argTypes?: ArgTypes;
  parameters?: Parameters;
  storyGlobals?: Globals;
  globalTypes?: GlobalTypes;
  error?: string;
}

export interface StoryInstance {
  id: string;
  // Hears the frame's events after the instance took them in, and sends to that frame only.
  channel: Channel;
  getState: () => StoryInstanceState;
  subscribe: (listener: () => void) => () => void;
  // Sent to the preview once the story is prepared.
  setArgs: (args: Args) => void;
  // A patch stands until `setArgs` changes the same arg.
  updateArgs: (patch: Args) => void;
  resetArgs: (argNames?: string[]) => void;
  setStory: (storyId: StoryId) => void;
  getStoryId: () => StoryId;
  // Includes args that were sent and not reported back yet.
  getArgs: () => Args;
  getInitialArgs: () => Args | undefined;
  // A key left out goes back to its initial value; `undefined` leaves the preview's globals alone.
  setGlobals: (globals: Globals | undefined) => void;
  // A patch stands until `setGlobals` changes the same global.
  updateGlobals: (patch: Globals) => void;
  // False while a re-used frame is brought to this instance's story, args and globals.
  isRevealed: () => boolean;
  isIdle: () => boolean;
  // Also true while a play waits for its turn.
  isPlaying: () => boolean;
  // A preview that stays silent after this is reported as an error.
  frameLoaded: () => void;
  // Only an idle preview is told; returns whether it was.
  unselect: () => boolean;
  // A story that is missing or slow to load does not count as a failure.
  didConvergeFail: () => boolean;
  connect: () => () => void;
}

const INITIAL_STATE: StoryInstanceState = { status: 'booting' };

// What a holder leaves with a pooled frame it releases, and takes up again if it gets it back.
export interface StorySession {
  instance: StoryInstance;
  disconnect: () => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isManagerInert = (): boolean =>
  globalThis.document?.getElementById('root')?.hasAttribute('inert') === true;

// A document of this origin that started a preview is slow, not dead, while it says nothing.
const isPreviewBooting = (instanceId: string): boolean => {
  try {
    const frameWindow = getPreviewFrame(instanceId)?.element.contentWindow;
    return !!frameWindow && '__STORYBOOK_PREVIEW__' in frameWindow;
  } catch {
    return false;
  }
};

const describeError = (error: unknown): string => {
  if (typeof error === 'string') {
    return error;
  }
  const { message, title, description } = (error ?? {}) as Record<string, unknown>;
  const text = [title, message ?? description].filter((part) => typeof part === 'string');
  return text.length ? text.join(': ') : 'The preview reported an error';
};

export function createStoryInstance({
  instanceId,
  storyId: initialStoryId,
  adopt,
  onKeydown,
}: {
  instanceId: string;
  storyId: StoryId;
  // A warm frame: its document will not prepare a story or announce its globals again.
  adopt?: {
    shows: StoryId | undefined;
    previewSender?: string;
    globals?: Globals;
    initialGlobals?: Globals;
    globalTypes?: GlobalTypes;
    getPrepared?: (storyId: StoryId) => unknown;
  };
  onKeydown?: (payload: unknown) => void;
}): StoryInstance {
  const listeners = new Set<() => void>();
  const everWanted = new Set<string>();
  const everWantedGlobals = new Set<string>();
  let initialGlobals: Globals | undefined = adopt?.initialGlobals;
  let documentGlobals: Globals | undefined = adopt?.globals;
  let previewSender = adopt?.previewSender;
  let syncedGlobals: Globals | undefined;
  let storyId = initialStoryId;
  let state: StoryInstanceState = {
    ...INITIAL_STATE,
    ...(adopt?.globals && { globals: adopt.globals }),
    ...(adopt?.globalTypes && { globalTypes: adopt.globalTypes }),
  };
  let wantedArgs: Args = {};
  let wantedGlobals: Globals | undefined;
  // The wanted values add the update patches to these.
  let ownerArgs: Args = {};
  let ownerGlobals: Globals | undefined;
  let patchedArgs: Args = {};
  let patchedGlobals: Globals = {};
  const resetArgNames = new Set<string>();
  // The document was booted for another holder or another story.
  let isForeignDocument = !!adopt;
  let shows = adopt?.shows;
  let revealed = !adopt;
  let framePhase: string | undefined;
  let openRenders = 0;
  let isErrorCounted = false;
  // A rerender can finish while the play of an earlier render still runs: only its turn says it ended.
  const openTurns = new Set<PlayTurnToken>();
  let convergence: Convergence | undefined;
  let syncedArgs: Args | undefined;
  let hasUnreportedArgs = false;
  // Restored when a re-selected story turns out to be unchanged.
  let stateBeforePreparing: StoryInstanceState | undefined;
  let isPrepared = false;
  let reportedInitialArgs: Args | undefined;
  let hasAnswered = false;
  let bootTimer: ReturnType<typeof setTimeout> | undefined;
  // A preview from before the `afterEach` and `finished` phases ends a render on `completed`.
  let terminalPhase: 'completed' | 'finished' | undefined;
  let pendingCompletions = 0;
  let completedTimer: ReturnType<typeof setTimeout> | undefined;
  let hasUnansweredStep = false;
  let emit: ((type: string, payload: object | boolean) => void) | undefined;
  let receive: ChannelHandler | undefined;

  const consumerChannel = new Channel({
    transport: {
      send: (event, options) => {
        if (emit) {
          sendToPreviewFrame(instanceId, event, options);
        }
      },
      setHandler: (handler) => {
        receive = handler;
      },
    },
  });

  const notify = () => Array.from(listeners).forEach((listener) => listener());

  const setState = (patch: Partial<StoryInstanceState>) => {
    state = { ...state, ...patch };
    notify();
  };

  // A panel edit can undo an unconfirmed write or restore a value the story changed itself.
  const keysToSend = (wanted: Args, sent: Args, reported?: Args, patch?: Args) =>
    Object.keys(wanted).filter((key) => {
      if (patch && key in patch && reported) {
        return (
          !isEqual(wanted[key], reported[key]) || (key in sent && !isEqual(wanted[key], sent[key]))
        );
      }
      return !isEqual(wanted[key], sent[key]);
    });

  const sendArgs = (reference: Args, resettable: string[], patch?: Args) => {
    const changed = keysToSend(wantedArgs, reference, state.args, patch);
    if (changed.length) {
      const updatedArgs = Object.fromEntries(changed.map((key) => [key, wantedArgs[key]]));
      emit?.(UPDATE_STORY_ARGS, { storyId, updatedArgs });
    }
    const removed = resettable.filter((key) => !(key in wantedArgs));
    if (removed.length) {
      emit?.(RESET_STORY_ARGS, { storyId, argNames: removed });
    }
    hasUnreportedArgs ||= !!emit && changed.length + removed.length > 0;
    syncedArgs = wantedArgs;
  };

  const composeArgs = () => {
    if (!resetArgNames.size && !Object.keys(patchedArgs).length) {
      return ownerArgs;
    }
    const kept = Object.entries(ownerArgs).filter(([key]) => !resetArgNames.has(key));
    return { ...Object.fromEntries(kept), ...patchedArgs };
  };

  const composeGlobals = () =>
    Object.keys(patchedGlobals).length ? { ...ownerGlobals, ...patchedGlobals } : ownerGlobals;

  const changedKeys = (
    next: Record<string, unknown> = {},
    previous: Record<string, unknown> = {}
  ) =>
    Array.from(new Set([...Object.keys(next), ...Object.keys(previous)])).filter(
      (key) => key in next !== key in previous || !isEqual(next[key], previous[key])
    );

  const wantArgs = (patch?: Args) => {
    wantedArgs = composeArgs();
    Object.keys(wantedArgs).forEach((key) => everWanted.add(key));
    if (isPrepared) {
      sendArgs(syncedArgs ?? {}, Object.keys(syncedArgs ?? {}), patch);
    }
  };

  const wantGlobals = (patch?: Globals) => {
    wantedGlobals = composeGlobals();
    Object.keys(wantedGlobals ?? {}).forEach((key) => everWantedGlobals.add(key));
    sendGlobals(patch);
  };

  const isQuiet = (phase: string | undefined) =>
    !!phase && (IDLE_PHASES.has(phase) || (terminalPhase === 'completed' && phase === 'completed'));

  // One render can start beside another, or right after it: the frame rests when all of them ended.
  const isFrameQuiet = () =>
    !openTurns.size && openRenders === 0 && (!framePhase || isQuiet(framePhase));

  const endRender = (count = 1) => {
    openRenders = Math.max(0, openRenders - count);
  };

  const countRenders = (newPhase: string) => {
    if (newPhase === 'preparing') {
      openRenders = 0;
      isErrorCounted = false;
    } else if (newPhase === 'loading') {
      openRenders += 1;
    } else if (newPhase === 'aborted') {
      endRender();
    } else if (newPhase === 'finished') {
      if (!isErrorCounted) {
        endRender();
      }
      isErrorCounted = false;
    } else if (newPhase === 'errored' && terminalPhase !== 'finished') {
      endRender();
      isErrorCounted = true;
    } else if (newPhase === 'completed' && terminalPhase === 'completed') {
      endRender();
    }
  };

  // A preview does not report a global it does not know, so later sends compare to what was sent.
  const sendGlobals = (patch?: Globals) => {
    const reference = syncedGlobals ?? state.globals ?? (isForeignDocument ? {} : undefined);
    if (!wantedGlobals || !reference || convergence) {
      return;
    }
    const wanted = wantedGlobals;
    const changed = keysToSend(wanted, reference, state.globals, patch);
    const removed = syncedGlobals
      ? Object.keys(syncedGlobals).filter((key) => !(key in wanted))
      : Array.from(everWantedGlobals).filter(
          (key) => !(key in wanted) && !isEqual(reference[key], initialGlobals?.[key])
        );
    syncedGlobals = wanted;
    if (changed.length || removed.length) {
      emit?.(UPDATE_GLOBALS, {
        globals: Object.fromEntries([
          ...changed.map((key) => [key, wanted[key]]),
          ...removed.map((key) => [key, initialGlobals?.[key]]),
        ]),
      });
    }
  };

  // A frame that boots or is taken over while the manager is inert has missed that broadcast.
  const sendInert = () => {
    if (isManagerInert()) {
      emit?.(MANAGER_INERT_ATTRIBUTE_CHANGED, true);
    }
  };

  const stopConvergence = () => {
    clearTimeout(convergence?.stepTimer);
    clearTimeout(convergence?.quietTimer);
    clearTimeout(convergence?.timer);
    convergence = undefined;
  };

  const reveal = (hasFailed = !!convergence?.unanswered.size) => {
    if (!convergence) {
      return;
    }
    hasUnansweredStep = hasFailed;
    stopConvergence();
    revealed = true;
    notify();
    sendGlobals();
    sendInert();
  };

  const waitFor = (step: ConvergenceStep, onTimeout: () => void) => {
    if (convergence) {
      const current = convergence;
      clearTimeout(current.stepTimer);
      clearTimeout(current.quietTimer);
      current.onQuiet = undefined;
      current.step = step;
      current.stepTimer = setTimeout(() => {
        if (step !== 'quiet') {
          current.unanswered.add(step);
        }
        onTimeout();
      }, CONVERGE_STEP_TIMEOUT_MS);
    }
  };

  const answered = (...steps: ConvergenceStep[]) =>
    steps.forEach((step) => convergence?.unanswered.delete(step));

  // Also runs `next` when waiting takes too long.
  const whenQuiet = (next: () => void) => {
    if (!convergence) {
      return;
    }
    if (isFrameQuiet()) {
      next();
      return;
    }
    const current = convergence;
    waitFor('quiet', () => {
      current.onQuiet = undefined;
      next();
    });
    current.onQuiet = next;
  };

  // A render that was waiting for the last one starts right after it: look again a moment later.
  const checkQuiet = () => {
    const current = convergence;
    if (!current?.onQuiet || !isFrameQuiet()) {
      return;
    }
    clearTimeout(current.quietTimer);
    current.quietTimer = setTimeout(() => {
      const { onQuiet } = current;
      if (convergence === current && onQuiet && isFrameQuiet()) {
        clearTimeout(current.stepTimer);
        current.onQuiet = undefined;
        onQuiet();
      }
    }, 0);
  };

  const readPrepared = (payload: Record<string, unknown>) => ({
    initialArgs: isRecord(payload.initialArgs) ? payload.initialArgs : undefined,
    argTypes: isRecord(payload.argTypes) ? (payload.argTypes as ArgTypes) : undefined,
    parameters: isRecord(payload.parameters) ? payload.parameters : undefined,
  });

  // A warm frame does not prepare its story again, so listeners hear what it said when it did.
  const showPrepared = (patch: Partial<StoryInstanceState> = {}) => {
    const payload = adopt?.getPrepared?.(storyId);
    const recalled = isRecord(payload) && payload.id === storyId ? payload : undefined;
    const known = recalled && readPrepared(recalled);
    if (known) {
      reportedInitialArgs = known.initialArgs ?? {};
    }
    setState({ status: 'prepared', ...known, ...patch });
    if (recalled) {
      receive?.({
        type: STORY_PREPARED,
        from: instanceId,
        args: [{ ...recalled, args: state.args ?? recalled.args }],
      });
    }
  };

  const select = () => {
    if (!convergence) {
      return;
    }
    clearTimeout(convergence.stepTimer);
    convergence.step = 'render';
    convergence.onQuiet = undefined;
    convergence.sawRenderStart = false;
    if (shows === storyId && syncedArgs) {
      isPrepared = true;
      showPrepared();
      emit?.(FORCE_REMOUNT, { storyId });
      sendArgs(syncedArgs, Object.keys(syncedArgs));
    } else {
      emit?.(SET_CURRENT_STORY, { storyId, viewMode: 'story' });
    }
    shows = storyId;
  };

  // Retargeting a frame whose render is still pending makes the preview reload its document.
  const selectWhenQuiet = () => whenQuiet(select);

  const seedArgs = (reference: Args) => {
    const changed = Object.keys(wantedArgs).filter(
      (key) => !isEqual(wantedArgs[key], reference[key])
    );
    syncedArgs = wantedArgs;
    if (!changed.length) {
      selectWhenQuiet();
      return;
    }
    emit?.(UPDATE_STORY_ARGS, {
      storyId,
      updatedArgs: Object.fromEntries(changed.map((key) => [key, wantedArgs[key]])),
    });
    hasUnreportedArgs = true;
    waitFor('args', selectWhenQuiet);
  };

  const resetArgs = () => {
    emit?.(RESET_STORY_ARGS, { storyId });
    hasUnreportedArgs = true;
    waitFor('reset', selectWhenQuiet);
  };

  const resetStrayGlobals = (userGlobals: Globals, initialGlobals: Globals) => {
    const wanted = wantedGlobals ?? {};
    const stray = Object.keys(userGlobals).filter(
      (key) => !(key in wanted) && !isEqual(userGlobals[key], initialGlobals[key])
    );
    if (!stray.length) {
      resetArgs();
      return;
    }
    emit?.(UPDATE_GLOBALS, {
      globals: Object.fromEntries(stray.map((key) => [key, initialGlobals[key]])),
    });
    waitFor('stray-globals', resetArgs);
  };

  // Whether the document, as it last reported, has the wanted globals and no others of a holder.
  const hasWantedGlobals = (wanted: Globals) => {
    const reported = documentGlobals;
    return (
      !!reported &&
      !!initialGlobals &&
      Object.keys(wanted).every((key) => isEqual(wanted[key], reported[key])) &&
      Object.keys(reported).every(
        (key) => key in wanted || isEqual(reported[key], initialGlobals?.[key])
      )
    );
  };

  // Every globals update re-renders the story: send to a resting frame, and only on a change.
  const convergeGlobals = () => {
    if (!wantedGlobals || hasWantedGlobals(wantedGlobals)) {
      resetArgs();
      return;
    }
    emit?.(UPDATE_GLOBALS, { globals: wantedGlobals });
    waitFor('globals', resetArgs);
  };

  // Globals, then args, then the story; then the frame is revealed.
  const converge = (restarts = 0) => {
    stopConvergence();
    convergence = {
      step: 'globals',
      restarts,
      sawRenderStart: false,
      sawSelection: false,
      unanswered: new Set(),
      timer: setTimeout(() => reveal(!convergence?.sawSelection), CONVERGE_TIMEOUT_MS),
    };
    hasUnansweredStep = false;
    revealed = false;
    isPrepared = false;
    syncedArgs = undefined;
    hasUnreportedArgs = false;
    syncedGlobals = wantedGlobals;
    stateBeforePreparing = undefined;
    state = {
      status: 'booting',
      ...(state.globals && { globals: state.globals }),
      ...(state.globalTypes && { globalTypes: state.globalTypes }),
    };
    notify();

    whenQuiet(convergeGlobals);
  };

  const fail = (error: unknown) => {
    isPrepared = false;
    setState({ status: 'error', error: describeError(error) });
    reveal(false);
    hasUnansweredStep = false;
  };

  const onAnswer = () => {
    if (hasAnswered) {
      return;
    }
    hasAnswered = true;
    clearTimeout(bootTimer);
    bootTimer = undefined;
    if (state.error === NO_ANSWER_ERROR) {
      setState({ status: 'booting', error: undefined });
    }
  };

  const clearPendingCompletions = () => {
    clearTimeout(completedTimer);
    completedTimer = undefined;
    pendingCompletions = 0;
  };

  const trackRenderEnd = (newPhase: string) => {
    if (newPhase === 'preparing') {
      clearPendingCompletions();
    } else if (LATE_PHASES.has(newPhase)) {
      clearPendingCompletions();
      terminalPhase = 'finished';
    } else if (newPhase === 'completed' && !terminalPhase) {
      // Older previews can finish several queued renders before the grace period expires.
      pendingCompletions += 1;
      completedTimer ??= setTimeout(() => {
        completedTimer = undefined;
        terminalPhase = 'completed';
        endRender(pendingCompletions);
        pendingCompletions = 0;
        checkQuiet();
        notify();
      }, COMPLETED_GRACE_MS);
    }
  };

  const forgetDocument = () => {
    clearPendingCompletions();
    terminalPhase = undefined;
    framePhase = undefined;
    openRenders = 0;
    isErrorCounted = false;
    openTurns.clear();
  };

  return {
    id: instanceId,
    channel: consumerChannel,
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setArgs: (args) => {
      changedKeys(args, ownerArgs).forEach((key) => {
        delete patchedArgs[key];
        resetArgNames.delete(key);
      });
      ownerArgs = args;
      wantArgs();
    },
    updateArgs: (patch) => {
      Object.keys(patch).forEach((key) => resetArgNames.delete(key));
      patchedArgs = { ...patchedArgs, ...patch };
      wantArgs(patch);
    },
    resetArgs: (argNames) => {
      const names = argNames ?? Object.keys({ ...ownerArgs, ...patchedArgs });
      names.forEach((name) => {
        delete patchedArgs[name];
        if (name in ownerArgs) {
          resetArgNames.add(name);
        }
      });
      wantedArgs = composeArgs();
      if (isPrepared) {
        emit?.(RESET_STORY_ARGS, { storyId, argNames });
        hasUnreportedArgs ||= !!emit;
        syncedArgs = wantedArgs;
      }
    },
    setStory: (nextStoryId) => {
      if (nextStoryId === storyId) {
        return;
      }
      storyId = nextStoryId;
      isForeignDocument = true;
      patchedArgs = {};
      resetArgNames.clear();
      wantedArgs = composeArgs();
      everWanted.clear();
      Object.keys(wantedArgs).forEach((key) => everWanted.add(key));
      if (emit) {
        converge();
      } else {
        revealed = false;
        notify();
      }
    },
    getStoryId: () => storyId,
    getArgs: () =>
      state.args && !hasUnreportedArgs ? state.args : { ...state.args, ...wantedArgs },
    getInitialArgs: () => reportedInitialArgs,
    setGlobals: (globals) => {
      changedKeys(globals, ownerGlobals).forEach((key) => delete patchedGlobals[key]);
      ownerGlobals = globals;
      wantGlobals();
    },
    updateGlobals: (patch) => {
      patchedGlobals = { ...patchedGlobals, ...patch };
      wantGlobals(patch);
    },
    isRevealed: () => revealed,
    isIdle: () => !convergence && !openTurns.size && openRenders === 0 && isQuiet(state.phase),
    isPlaying: () => !!openTurns.size || framePhase === 'playing',
    frameLoaded: () => {
      if (!emit || hasAnswered || bootTimer) {
        return;
      }
      const wait = () => {
        bootTimer = setTimeout(() => {
          bootTimer = undefined;
          if (isPreviewBooting(instanceId)) {
            wait();
            return;
          }
          isPrepared = false;
          setState({ status: 'error', error: NO_ANSWER_ERROR });
        }, BOOT_ANSWER_TIMEOUT_MS);
      };
      wait();
    },
    unselect: () => {
      if (!emit || convergence) {
        return false;
      }
      emit(UNSELECT_STORY, {});
      shows = undefined;
      return true;
    },
    didConvergeFail: () => hasUnansweredStep,
    connect: () => {
      const { channel, dispose } = createInstanceChannel(instanceId);
      const stopHearing = subscribeToPreviewFrame(instanceId, onAnswer);
      const stopRelaying = subscribeToPreviewFrame(instanceId, (event) => receive?.(event));
      emit = (type, payload) => channel.emit(type, payload);

      channel.on(STORY_PREPARED, (payload: unknown) => {
        if (!isRecord(payload) || payload.id !== storyId || !isRecord(payload.args)) {
          return;
        }
        const { args } = payload;
        const initialArgs = isRecord(payload.initialArgs) ? payload.initialArgs : {};
        reportedInitialArgs = initialArgs;
        isPrepared = true;
        hasUnreportedArgs = false;
        stateBeforePreparing = undefined;
        setState({ status: 'prepared', args, ...readPrepared(payload), error: undefined });
        // A foreign document can carry args of an earlier holder, in its URL or in its store.
        const candidates = isForeignDocument ? Object.keys(args) : Array.from(everWanted);
        sendArgs(
          args,
          candidates.filter((key) => key in args && !isEqual(args[key], initialArgs[key]))
        );
        sendInert();
      });
      channel.on(STORY_UNCHANGED, (id: unknown) => {
        if (id !== storyId) {
          return;
        }
        isPrepared = true;
        if (stateBeforePreparing) {
          const { status, phase, error } = stateBeforePreparing;
          stateBeforePreparing = undefined;
          setState({ status, phase, error });
        }
        sendArgs(
          syncedArgs ?? state.args ?? {},
          syncedArgs ? Object.keys(syncedArgs) : Array.from(everWanted)
        );
        // The frame had the story selected already: only a remount shows how it renders now.
        if (convergence?.step === 'render') {
          convergence.sawRenderStart = false;
          showPrepared({ error: undefined });
          emit?.(FORCE_REMOUNT, { storyId });
        }
      });
      channel.on(STORY_ARGS_UPDATED, (payload: unknown) => {
        if (isRecord(payload) && payload.storyId === storyId && isRecord(payload.args)) {
          hasUnreportedArgs = false;
          setState({ args: payload.args });
          answered('reset', 'args');
          if (convergence?.step === 'reset') {
            seedArgs(payload.args);
          } else if (convergence?.step === 'args') {
            selectWhenQuiet();
          }
        }
      });
      channel.on(GLOBALS_UPDATED, (payload: unknown) => {
        if (!isRecord(payload)) {
          return;
        }
        if (isRecord(payload.initialGlobals)) {
          ({ initialGlobals } = payload);
        }
        // Older previews report their globals without telling the user's apart.
        const userGlobals = isRecord(payload.userGlobals) ? payload.userGlobals : payload.globals;
        if (!isRecord(userGlobals)) {
          return;
        }
        documentGlobals = userGlobals;
        setState({
          globals: userGlobals,
          storyGlobals: isRecord(payload.storyGlobals) ? payload.storyGlobals : undefined,
        });
        answered('globals', 'stray-globals');
        if (convergence?.step === 'globals') {
          resetStrayGlobals(
            userGlobals,
            isRecord(payload.initialGlobals) ? payload.initialGlobals : {}
          );
        } else if (convergence?.step === 'stray-globals') {
          resetArgs();
        }
      });
      channel.on(SET_GLOBALS, function onSetGlobals(this: ChannelEvent, payload: unknown) {
        if (!isRecord(payload) || !isRecord(payload.globals)) {
          return;
        }
        // Hot updates announce globals on the existing channel. A reload creates a new sender.
        const isNewDocument = !previewSender || this.from !== previewSender;
        if (isNewDocument) {
          forgetDocument();
          previewSender = this.from;
        }
        syncedGlobals = undefined;
        documentGlobals = payload.globals;
        setState({
          globals: payload.globals,
          ...(isNewDocument && { phase: undefined, storyGlobals: undefined }),
          globalTypes: isRecord(payload.globalTypes)
            ? (payload.globalTypes as GlobalTypes)
            : undefined,
        });
        if (isNewDocument && convergence) {
          if (convergence.restarts < MAX_CONVERGE_RESTARTS) {
            shows = undefined;
            converge(convergence.restarts + 1);
          }
        } else if (isNewDocument && isForeignDocument) {
          shows = undefined;
          converge();
        } else {
          sendGlobals();
        }
      });
      channel.on(STORY_RENDER_PHASE_CHANGED, (payload: unknown) => {
        if (!isRecord(payload) || typeof payload.newPhase !== 'string') {
          return;
        }
        const { newPhase } = payload;
        framePhase = newPhase;
        countRenders(newPhase);
        trackRenderEnd(newPhase);
        if (payload.storyId === storyId) {
          if (newPhase === 'preparing') {
            if (isPrepared) {
              stateBeforePreparing = state;
            }
            isPrepared = false;
            setState({ status: 'booting', phase: newPhase, error: undefined });
          } else if (newPhase === 'errored') {
            setState({ status: 'error', phase: newPhase });
          } else {
            setState({ phase: newPhase });
          }
          if (convergence?.step === 'render') {
            convergence.sawSelection = true;
            if (RENDER_START_PHASES.has(newPhase)) {
              convergence.sawRenderStart = true;
            } else if (convergence.sawRenderStart && REVEAL_PHASES.has(newPhase)) {
              reveal();
            }
          }
        }
        checkQuiet();
      });
      channel.on(STORY_RENDERED, (id: unknown) => {
        if (id === storyId) {
          if (!convergence) {
            shows = storyId;
          }
          setState({ status: 'rendered', error: undefined });
        }
      });
      // A story that waits for its turn to play is mounted: it can be shown.
      channel.on(PLAY_TURN_REQUESTED, (payload: unknown) => {
        const token = getPlayTurnToken(payload);
        if (token !== undefined) {
          openTurns.add(token);
        }
        notify();
        if (
          isRecord(payload) &&
          payload.storyId === storyId &&
          convergence?.step === 'render' &&
          convergence.sawRenderStart
        ) {
          reveal();
        }
      });
      channel.on(PLAY_TURN_ENDED, (payload: unknown) => {
        const token = getPlayTurnToken(payload);
        if (token !== undefined && openTurns.delete(token)) {
          checkQuiet();
          notify();
        }
      });
      channel.on(PREVIEW_KEYDOWN, (payload: unknown) => {
        if (revealed) {
          onKeydown?.(payload);
        }
      });
      channel.on(STORY_MISSING, () => fail(`Story "${storyId}" was not found`));
      channel.on(CONFIG_ERROR, fail);
      const onRenderError = (error: unknown) => {
        setState({ status: 'error', error: describeError(error) });
        if (convergence?.step === 'render') {
          reveal(false);
        }
      };
      channel.on(STORY_ERRORED, onRenderError);
      channel.on(STORY_THREW_EXCEPTION, onRenderError);

      if (isForeignDocument) {
        converge();
      }

      return () => {
        stopConvergence();
        clearTimeout(bootTimer);
        clearPendingCompletions();
        bootTimer = undefined;
        stopHearing();
        stopRelaying();
        dispose();
        emit = undefined;
        isPrepared = false;
        syncedArgs = undefined;
        hasUnreportedArgs = false;
        syncedGlobals = undefined;
        stateBeforePreparing = undefined;
      };
    },
  };
}
