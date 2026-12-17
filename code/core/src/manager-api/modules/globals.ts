import { logger } from 'storybook/internal/client-logger';
import {
  GLOBALS_UPDATED,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  UPDATE_GLOBALS,
} from 'storybook/internal/core-events';
import type {
  GlobalTypes,
  Globals,
  GlobalsUpdatedPayload,
  SetGlobalsPayload,
} from 'storybook/internal/types';

import { dequal as deepEqual } from 'dequal';

import { getEventMetadata } from '../lib/events.ts';
import type { ModuleFn } from '../lib/types.tsx';

export interface SubState {
  globals?: Globals;
  userGlobals?: Globals;
  storyGlobals?: Globals;
  globalTypes?: GlobalTypes;
}

export interface SubAPI {
  /**
   * Returns the current globals, which is the user globals overlaid with the story globals
   *
   * @returns {Globals} The current globals.
   */
  getGlobals: () => Globals;
  /**
   * Returns the current globals, as set by the user (a story may have override values)
   *
   * @returns {Globals} The current user globals.
   */
  getUserGlobals: () => Globals /**
   * /** Returns the current globals, as set by the story
   *
   * @returns {Globals} The current story globals.
   */;
  getStoryGlobals: () => Globals /**
   * Returns the globalTypes, as defined at the project level.
   *
   * @returns {GlobalTypes} The globalTypes.
   */;
  getGlobalTypes: () => GlobalTypes;
  /**
   * Updates the current globals with the provided new globals.
   *
   * @param {Globals} newGlobals - The new globals to update with.
   * @returns {void}
   */
  updateGlobals: (newGlobals: Globals) => void;
}

/** What the manager knows of the globals in the frame of one composed Storybook. */
interface RefFrameGlobals {
  declared: Set<string>;
  /** The values the document started with, which it goes back to when the host has no choice. */
  initial: Globals;
  known: Globals;
  storyGlobals: Globals;
  /** The values sent for each global, oldest first, that the frame did not report back yet. */
  pending: Map<string, unknown[]>;
  /** The globals this document got from the host. */
  pushed: Set<string>;
  warnedAboutOwnGlobals: boolean;
}

interface GlobalsReport {
  globals: Globals;
  storyGlobals: Globals;
  userGlobals: Globals;
}

/** The names of the globals a serialized `globals` URL param sets. */
const getParamKeys = (param: unknown) =>
  typeof param === 'string'
    ? param
        .split(';')
        .map((part) => part.split(/[:.[]/)[0])
        .filter(Boolean)
    : [];

export const init: ModuleFn<SubAPI, SubState> = ({ store, fullAPI, provider }) => {
  const api: SubAPI = {
    getGlobals() {
      return store.getState().globals!;
    },
    getUserGlobals() {
      return store.getState().userGlobals!;
    },
    getStoryGlobals() {
      return store.getState().storyGlobals!;
    },
    getGlobalTypes() {
      return store.getState().globalTypes!;
    },
    updateGlobals(newGlobals) {
      // Only emit the message to the local ref
      provider.channel?.emit(UPDATE_GLOBALS, {
        globals: newGlobals,
        options: {
          target: 'storybook-preview-iframe',
        },
      });
    },
  };

  const state: SubState = {
    globals: {},
    userGlobals: {},
    storyGlobals: {},
    globalTypes: {},
  };
  const updateGlobals = ({
    globals,
    storyGlobals,
    userGlobals,
  }: {
    globals: Globals;
    storyGlobals: Globals;
    userGlobals: Globals;
  }) => {
    const {
      globals: currentGlobals,
      userGlobals: currentUserGlobals,
      storyGlobals: currentStoryGlobals,
    } = store.getState();
    if (!deepEqual(globals, currentGlobals)) {
      store.setState({ globals });
    }
    if (!deepEqual(userGlobals, currentUserGlobals)) {
      store.setState({ userGlobals });
    }
    if (!deepEqual(storyGlobals, currentStoryGlobals)) {
      store.setState({ storyGlobals });
    }
  };

  const refFrames = new Map<string, RefFrameGlobals>();
  let hostInitialGlobals: Globals | undefined;
  let hostReport: GlobalsReport | undefined;
  let showsRefGlobals = false;

  const warnAboutOwnGlobals = (frame: RefFrameGlobals) => {
    const { userGlobals, globalTypes } = store.getState();
    const hostKeys = new Set([
      ...Object.keys(userGlobals ?? {}),
      ...Object.keys(globalTypes ?? {}),
    ]);
    if (frame.warnedAboutOwnGlobals || hostKeys.size === 0) {
      return;
    }
    frame.warnedAboutOwnGlobals = true;
    if (Array.from(frame.declared).some((key) => !hostKeys.has(key))) {
      logger.warn('received globals from a non-local ref. This is not currently supported.');
    }
  };

  // The globals the user chose on the host: the ones that differ from what the host started with.
  const getChosenGlobals = (): Globals => {
    const { userGlobals = {}, customQueryParams } = store.getState() as SubState & {
      customQueryParams?: Record<string, unknown>;
    };
    const initial = hostInitialGlobals;
    const keys = initial
      ? Object.keys(userGlobals).filter((key) => !deepEqual(userGlobals[key], initial[key]))
      : getParamKeys(customQueryParams?.globals).filter((key) => key in userGlobals);
    return Object.fromEntries(keys.map((key) => [key, userGlobals[key]]));
  };

  // While a composed Storybook is shown, the story globals are the ones of its story.
  const showGlobalsOfShownFrame = () => {
    const { refId, userGlobals = {} } = store.getState();
    const frame = refId ? refFrames.get(refId) : undefined;
    if (frame) {
      showsRefGlobals = true;
      updateGlobals({
        userGlobals,
        storyGlobals: frame.storyGlobals,
        globals: { ...userGlobals, ...frame.storyGlobals },
      });
    } else if (showsRefGlobals && !refId) {
      showsRefGlobals = false;
      updateGlobals({
        userGlobals,
        storyGlobals: hostReport?.storyGlobals ?? {},
        globals: hostReport?.globals ?? userGlobals,
      });
    }
  };

  // The frame of the composed Storybook on screen takes what the user chose on the host, and
  // keeps its own values for everything else.
  const syncShownRefFrame = () => {
    showGlobalsOfShownFrame();
    const { refId } = store.getState();
    const frame = refId ? refFrames.get(refId) : undefined;
    if (!frame) {
      return;
    }
    warnAboutOwnGlobals(frame);
    const chosen = getChosenGlobals();
    const wanted = Object.fromEntries(
      Array.from(frame.declared)
        .filter((key) => key in chosen || frame.pushed.has(key))
        .map((key) => [key, key in chosen ? chosen[key] : frame.initial[key]])
    );
    const changes = Object.fromEntries(
      Object.entries(wanted).filter(([key, value]) => !deepEqual(value, frame.known[key]))
    );
    Object.keys(wanted).forEach((key) =>
      key in chosen ? frame.pushed.add(key) : frame.pushed.delete(key)
    );
    if (Object.keys(changes).length === 0) {
      return;
    }
    frame.known = { ...frame.known, ...changes };
    Object.entries(changes).forEach(([key, value]) =>
      frame.pending.set(key, [...(frame.pending.get(key) ?? []), value])
    );
    provider.channel?.emit(UPDATE_GLOBALS, {
      globals: changes,
      options: { target: `storybook-ref-${refId}` },
    });
  };

  const handleRefGlobalsReport = (
    refId: string,
    { globals, userGlobals, storyGlobals, initialGlobals }: Partial<GlobalsUpdatedPayload>
  ) => {
    const frame = refFrames.get(refId);
    const reported = userGlobals ?? globals ?? {};
    const expected: Globals = {};
    frame?.pending.forEach((sent, key) => {
      // A report answers one send: the sends before it were answered, or overtaken.
      const answered = sent.findIndex((value) => deepEqual(value, reported[key]));
      const left = sent.slice(answered + 1);
      if (left.length) {
        frame.pending.set(key, left);
        expected[key] = left[left.length - 1];
      } else {
        frame.pending.delete(key);
      }
    });
    const known = { ...reported, ...expected };
    if (!frame || !deepEqual(known, frame.known)) {
      logger.warn(
        'received a GLOBALS_UPDATED from a non-local ref. This is not currently supported.'
      );
    }
    if (frame) {
      frame.known = known;
      frame.storyGlobals = storyGlobals ?? {};
      frame.initial = initialGlobals ?? frame.initial;
      showGlobalsOfShownFrame();
    }
  };

  provider.channel?.on(
    GLOBALS_UPDATED,
    function handleGlobalsUpdated(this: any, payload: GlobalsUpdatedPayload) {
      const { ref } = getEventMetadata(this, fullAPI)!;

      if (!ref) {
        const { globals, storyGlobals, userGlobals, initialGlobals } = payload;
        hostInitialGlobals = initialGlobals ?? hostInitialGlobals;
        hostReport = { globals, storyGlobals, userGlobals };
        const { refId } = store.getState();
        const shown = refId ? refFrames.get(refId) : undefined;
        updateGlobals(
          shown
            ? {
                userGlobals,
                storyGlobals: shown.storyGlobals,
                globals: { ...userGlobals, ...shown.storyGlobals },
              }
            : hostReport
        );
        syncShownRefFrame();
      } else {
        handleRefGlobalsReport(ref.id, payload);
      }
    }
  );

  // Emitted by the preview on initialization
  provider.channel?.on(
    SET_GLOBALS,
    function handleSetGlobals(this: any, { globals, globalTypes }: SetGlobalsPayload) {
      const { ref } = getEventMetadata(this, fullAPI)!;

      if (ref) {
        refFrames.set(ref.id, {
          declared: new Set([...Object.keys(globals ?? {}), ...Object.keys(globalTypes ?? {})]),
          initial: globals ?? {},
          known: globals ?? {},
          storyGlobals: {},
          pending: new Map(),
          pushed: new Set(),
          warnedAboutOwnGlobals: false,
        });
        syncShownRefFrame();
        return;
      }

      const currentUserGlobals = store.getState()?.userGlobals;
      store.setState({ globals, userGlobals: globals, globalTypes });
      hostReport = { globals, userGlobals: globals, storyGlobals: hostReport?.storyGlobals ?? {} };

      if (
        currentUserGlobals &&
        Object.keys(currentUserGlobals).length !== 0 &&
        !deepEqual(globals, currentUserGlobals)
      ) {
        api.updateGlobals(currentUserGlobals);
      } else {
        syncShownRefFrame();
      }
    }
  );

  provider.channel?.on(SET_CURRENT_STORY, () => syncShownRefFrame());

  return {
    api,
    state,
  };
};
