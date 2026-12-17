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

import { Channel } from '../../../channels/main.ts';
import {
  createInstanceChannel,
  getPreviewFrame,
  sendToPreviewFrame,
  subscribeToPreviewFrame,
} from '../../../channels/postmessage/frames.ts';
import type { ChannelHandler } from '../../../channels/types.ts';
import { PLAY_TURN_REQUESTED, UNSELECT_STORY } from '../../../shared/constants/preview-instance.ts';

export type StoryInstanceStatus = 'booting' | 'prepared' | 'rendered' | 'error';

/** How long one step of a convergence waits for the preview to answer before it moves on. */
export const CONVERGE_STEP_TIMEOUT_MS = 2000;
/** How long a re-used frame stays hidden at most. */
export const CONVERGE_TIMEOUT_MS = 5000;
/** How long a loaded document may take to send its first event before the instance reports an error. */
export const BOOT_ANSWER_TIMEOUT_MS = 10_000;
/** How long after `completed` a preview may take to start its `afterEach` phase. */
export const COMPLETED_GRACE_MS = 100;
const MAX_CONVERGE_RESTARTS = 2;
const NO_ANSWER_ERROR = 'The preview did not answer';

const IDLE_PHASES = new Set(['finished', 'errored', 'aborted']);
const LATE_PHASES = new Set(['afterEach', 'finished']);
const RENDER_START_PHASES = new Set(['loading', 'rendering']);
const PLAY_END_PHASES = new Set(['preparing', 'played', 'errored', 'aborted', 'finished']);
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
  /** The preview acknowledged the selection of the story. */
  sawSelection: boolean;
  /** Steps the preview left without an answer so far. */
  unanswered: Set<ConvergenceStep>;
  /** What follows once no render of the frame is pending. */
  onQuiet?: () => void;
  quietTimer?: ReturnType<typeof setTimeout>;
  stepTimer?: ReturnType<typeof setTimeout>;
  timer: ReturnType<typeof setTimeout>;
}

export interface StoryInstanceState {
  status: StoryInstanceStatus;
  /** The render phase the preview last reported. */
  phase?: string;
  /** The args the preview last reported. */
  args?: Args;
  /** The user globals the preview last reported. */
  globals?: Globals;
  /** What the preview last reported of the story it prepared, and of its document's globals. */
  initialArgs?: Args;
  argTypes?: ArgTypes;
  parameters?: Parameters;
  storyGlobals?: Globals;
  globalTypes?: GlobalTypes;
  error?: string;
}

export interface StoryInstance {
  /** The id of the frame this instance talks to. */
  id: string;
  /** Hears the events of the frame after the instance took them in, and sends to that frame only. */
  channel: Channel;
  getState: () => StoryInstanceState;
  subscribe: (listener: () => void) => () => void;
  /** The args this instance should have. Sent to its preview once the story is prepared. */
  setArgs: (args: Args) => void;
  /** Changes some args and keeps the others. Stands until `setArgs` changes the same arg. */
  updateArgs: (patch: Args) => void;
  /** Takes the named args, or all of them, back to the initial args of the story. */
  resetArgs: (argNames?: string[]) => void;
  /** Shows another story in the same document. */
  setStory: (storyId: StoryId) => void;
  getStoryId: () => StoryId;
  /** The args the preview last reported, with the ones it was sent and did not report yet. */
  getArgs: () => Args;
  /** The initial args of the story, as the preview last reported them. */
  getInitialArgs: () => Args | undefined;
  /**
   * The user globals this instance should have. A key that is no longer among them goes back to its
   * initial value. `undefined` leaves the preview's globals alone.
   */
  setGlobals: (globals: Globals | undefined) => void;
  /** Changes some user globals and keeps the others. Stands until `setGlobals` changes the same one. */
  updateGlobals: (patch: Globals) => void;
  /** False while a re-used frame is being brought to this instance's story, args and globals. */
  isRevealed: () => boolean;
  /** True when the story's last render ended, so the frame can show another story. */
  isIdle: () => boolean;
  /** True while a story in the frame runs its play function, or waits for its turn to. */
  isPlaying: () => boolean;
  /** The frame's document loaded: a preview that then stays silent is reported as an error. */
  frameLoaded: () => void;
  /** Tells an idle preview to unmount its story. Returns whether it was told. */
  unselect: () => boolean;
  /**
   * True when the last convergence ended with a step the preview never answered, or without the
   * preview acknowledging the story. A story that is missing or slow to load does not count.
   */
  didConvergeFail: () => boolean;
  /** Starts listening to the registered frame. Returns the disconnect function. */
  connect: () => () => void;
}

const INITIAL_STATE: StoryInstanceState = { status: 'booting' };

/** What a holder leaves with a pooled frame it releases, and takes up again if it gets it back. */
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
  /**
   * The frame is warm: `shows` is the story it rendered for its previous holder, `globals` and
   * `initialGlobals` are what its document last reported, when that is known. `getPrepared` gives
   * what the document said when it prepared a story, and `globalTypes` what it announced: it says
   * neither again.
   */
  adopt?: {
    shows: StoryId | undefined;
    globals?: Globals;
    initialGlobals?: Globals;
    globalTypes?: GlobalTypes;
    getPrepared?: (storyId: StoryId) => unknown;
  };
  /** Called with what the preview reports about a key pressed in a revealed frame. */
  onKeydown?: (payload: unknown) => void;
}): StoryInstance {
  const listeners = new Set<() => void>();
  const everWanted = new Set<string>();
  const everWantedGlobals = new Set<string>();
  let initialGlobals: Globals | undefined = adopt?.initialGlobals;
  // The user globals of the document, as it last reported them.
  let documentGlobals: Globals | undefined = adopt?.globals;
  // The wanted globals as last sent to the current document.
  let syncedGlobals: Globals | undefined;
  let storyId = initialStoryId;
  let state: StoryInstanceState = {
    ...INITIAL_STATE,
    ...(adopt?.globals && { globals: adopt.globals }),
    ...(adopt?.globalTypes && { globalTypes: adopt.globalTypes }),
  };
  let wantedArgs: Args = {};
  let wantedGlobals: Globals | undefined;
  // What `setArgs` and `setGlobals` asked for; the wanted values add the patches of the updates.
  let ownerArgs: Args = {};
  let ownerGlobals: Globals | undefined;
  let patchedArgs: Args = {};
  let patchedGlobals: Globals = {};
  const resetArgNames = new Set<string>();
  // The document was booted for another holder or another story.
  let isForeignDocument = !!adopt;
  let shows = adopt?.shows;
  let revealed = !adopt;
  // The last render phase of any story in the frame.
  let framePhase: string | undefined;
  // Renders of the frame that started and did not end yet.
  let openRenders = 0;
  let isErrorCounted = false;
  let wantsToPlay = false;
  let convergence: Convergence | undefined;
  // The wanted args as last sent to the current document.
  let syncedArgs: Args | undefined;
  // Args were sent that the preview did not report back yet.
  let hasUnreportedArgs = false;
  // Restored when a re-selected story turns out to be unchanged.
  let stateBeforePreparing: StoryInstanceState | undefined;
  let isPrepared = false;
  let reportedInitialArgs: Args | undefined;
  // The current document sent an event.
  let hasAnswered = false;
  let bootTimer: ReturnType<typeof setTimeout> | undefined;
  // A preview from before the `afterEach` and `finished` phases ends a render on `completed`.
  let endsOnCompleted = false;
  let sawLatePhase = false;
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

  const sendArgs = (reference: Args, resettable: string[]) => {
    const changed = Object.keys(wantedArgs).filter(
      (key) => !isEqual(wantedArgs[key], reference[key])
    );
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

  const wantArgs = () => {
    wantedArgs = composeArgs();
    Object.keys(wantedArgs).forEach((key) => everWanted.add(key));
    if (isPrepared) {
      sendArgs(syncedArgs ?? {}, Object.keys(syncedArgs ?? {}));
    }
  };

  const wantGlobals = () => {
    wantedGlobals = composeGlobals();
    Object.keys(wantedGlobals ?? {}).forEach((key) => everWantedGlobals.add(key));
    sendGlobals();
  };

  const isQuiet = (phase: string | undefined) =>
    !!phase && (IDLE_PHASES.has(phase) || (endsOnCompleted && phase === 'completed'));

  // One render can start beside another, or right after it: the frame rests when all of them ended.
  const isFrameQuiet = () => openRenders === 0 && (!framePhase || isQuiet(framePhase));

  const endRender = () => {
    openRenders = Math.max(0, openRenders - 1);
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
    } else if (newPhase === 'errored' && !sawLatePhase) {
      endRender();
      isErrorCounted = true;
    } else if (newPhase === 'completed' && endsOnCompleted) {
      endRender();
    }
  };

  // The first globals for a document are measured against what it reported, later ones against
  // what was sent: a preview does not report a global it does not know.
  const sendGlobals = () => {
    const reference = syncedGlobals ?? state.globals ?? (isForeignDocument ? {} : undefined);
    if (!wantedGlobals || !reference || convergence) {
      return;
    }
    const wanted = wantedGlobals;
    const changed = Object.keys(wanted).filter((key) => !isEqual(wanted[key], reference[key]));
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

  // Runs `next` once no render of the frame is pending, or when that takes too long.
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

  // A warm frame that has the story already does not prepare it for its new holder: the listeners
  // of the channel hear what it said when it did.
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

  // A preview renders its story again for every globals update, so it is sent to a resting frame,
  // and not at all when it would change nothing.
  const convergeGlobals = () => {
    if (!wantedGlobals || hasWantedGlobals(wantedGlobals)) {
      resetArgs();
      return;
    }
    emit?.(UPDATE_GLOBALS, { globals: wantedGlobals });
    waitFor('globals', resetArgs);
  };

  // Brings a warm frame to this instance's globals, args and story, in that order, then reveals it.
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

  const trackRenderEnd = (newPhase: string) => {
    clearTimeout(completedTimer);
    completedTimer = undefined;
    if (LATE_PHASES.has(newPhase)) {
      sawLatePhase = true;
      endsOnCompleted = false;
    } else if (newPhase === 'completed' && !sawLatePhase && !endsOnCompleted) {
      completedTimer = setTimeout(() => {
        completedTimer = undefined;
        endsOnCompleted = true;
        endRender();
        checkQuiet();
        notify();
      }, COMPLETED_GRACE_MS);
    }
  };

  const forgetDocument = () => {
    clearTimeout(completedTimer);
    completedTimer = undefined;
    endsOnCompleted = false;
    sawLatePhase = false;
    syncedGlobals = undefined;
    framePhase = undefined;
    openRenders = 0;
    isErrorCounted = false;
    wantsToPlay = false;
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
      wantArgs();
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
      wantGlobals();
    },
    isRevealed: () => revealed,
    isIdle: () => !convergence && isQuiet(state.phase),
    isPlaying: () => wantsToPlay || framePhase === 'playing',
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
      // The preview announces its globals when a document boots.
      channel.on(SET_GLOBALS, (payload: unknown) => {
        if (!isRecord(payload) || !isRecord(payload.globals)) {
          return;
        }
        forgetDocument();
        documentGlobals = payload.globals;
        setState({
          globals: payload.globals,
          storyGlobals: undefined,
          globalTypes: isRecord(payload.globalTypes)
            ? (payload.globalTypes as GlobalTypes)
            : undefined,
        });
        if (convergence) {
          if (convergence.restarts < MAX_CONVERGE_RESTARTS) {
            shows = undefined;
            converge(convergence.restarts + 1);
          }
        } else if (isForeignDocument) {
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
        if (PLAY_END_PHASES.has(newPhase)) {
          wantsToPlay = false;
        }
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
        wantsToPlay = true;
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
        clearTimeout(completedTimer);
        bootTimer = undefined;
        completedTimer = undefined;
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
