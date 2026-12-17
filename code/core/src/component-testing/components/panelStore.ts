import { type Dispatch, type SetStateAction, useSyncExternalStore } from 'react';

import { isEqual } from 'es-toolkit/predicate';

import {
  type Call,
  CallStates,
  type ControlStates,
  type LogItem,
} from '../../instrumenter/types.ts';
import { INTERNAL_RENDER_CALL_ID } from '../constants.ts';
import type { SerializedError } from './InteractionsPanel.tsx';
import type { PlayStatus } from './StatusBadge.tsx';

type Update<T> = T | ((state: T) => T);

export interface PanelStore<T> {
  getState: () => T;
  setState: (update: Update<T>) => void;
  subscribe: (listener: () => void) => () => void;
}

/** A call of the instrumenter log, as the panel lists it. */
export type Interaction = Call & {
  childCallIds?: Call['id'][];
  isHidden: boolean;
  isCollapsed: boolean;
  toggleCollapsed: () => void;
};

export interface PanelState {
  status: PlayStatus;
  controlStates: ControlStates;
  interactions: Interaction[];
  interactionsCount: number;
  hasException: boolean;
  /**
   * Incremented on every sync from the instrumenter. A sync can carry a log equal to the previous
   * one while a call it references has new arguments (an `expect` retried by `waitFor`), and the
   * store would otherwise drop it as an equal state.
   */
  revision: number;
  pausedAt?: Call['id'];
  caughtException?: Error;
  unhandledErrors?: SerializedError[];
}

export const INITIAL_CONTROL_STATES: ControlStates = {
  detached: false,
  start: false,
  back: false,
  goto: false,
  next: false,
  end: false,
};

export const INITIAL_PANEL_STATE: PanelState = {
  status: 'rendering',
  controlStates: INITIAL_CONTROL_STATES,
  interactions: [],
  interactionsCount: 0,
  hasException: false,
  revision: 0,
  pausedAt: undefined,
  caughtException: undefined,
  unhandledErrors: undefined,
};

// TODO(Storybook 12): Workaround. Delete this store once the manager adopts a UniversalStore or
// OSA based alternative for addon-local state.
// Context: https://github.com/storybookjs/storybook/pull/37391
/**
 * A store for state that only this addon's panel and tab title read. A write to the shared addon
 * state goes through the manager store and re-renders the whole manager, and this state changes
 * several times on every story render.
 */
export const createPanelStore = <T>(initialState: T): PanelStore<T> => {
  let state = initialState;
  const listeners = new Set<() => void>();

  return {
    getState: () => state,
    // Handlers rebuild the state from the instrumenter log on most story events, often to the same
    // value. An equal state is not published, so subscribers keep their memoized output.
    setState: (update) => {
      const next = typeof update === 'function' ? (update as (state: T) => T)(state) : update;
      if (next === state || isEqual(next, state)) {
        return;
      }
      state = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

export const usePanelState = (store: PanelStore<PanelState>) =>
  useSyncExternalStore(store.subscribe, store.getState, store.getState);

export const getInteractions = ({
  log,
  calls,
  collapsed,
  setCollapsed,
  toggles,
}: {
  log: LogItem[];
  calls: Map<Call['id'], Call>;
  collapsed: Set<Call['id']>;
  setCollapsed: Dispatch<SetStateAction<Set<string>>>;
  toggles?: Map<Call['id'], () => void>;
}): Interaction[] => {
  const callsById = new Map<Call['id'], Call>();
  const childCallMap = new Map<Call['id'], Call['id'][]>();
  const getToggleCollapsed = (id: Call['id']) => {
    const cached = toggles?.get(id);
    if (cached) {
      return cached;
    }
    const toggle = () =>
      setCollapsed((ids) => {
        if (ids.has(id)) {
          ids.delete(id);
        } else {
          ids.add(id);
        }
        return new Set(ids);
      });
    toggles?.set(id, toggle);
    return toggle;
  };

  const interactions = log
    .map(({ callId, ancestors, status }) => {
      let isHidden = false;
      ancestors.forEach((ancestor) => {
        if (collapsed.has(ancestor)) {
          isHidden = true;
        }
        childCallMap.set(ancestor, (childCallMap.get(ancestor) || []).concat(callId));
      });
      return { ...calls.get(callId)!, status, isHidden };
    })
    .map((call) => {
      const status =
        call.status === CallStates.ERROR &&
        call.ancestors &&
        callsById.get(call.ancestors.slice(-1)[0])?.status === CallStates.ACTIVE
          ? CallStates.ACTIVE
          : call.status;
      callsById.set(call.id, { ...call, status });
      return {
        ...call,
        status,
        childCallIds: childCallMap.get(call.id),
        isCollapsed: collapsed.has(call.id),
        toggleCollapsed: getToggleCollapsed(call.id),
      };
    });

  return interactions;
};

/** Drops the cached collapse toggles of the calls that are no longer in the log. */
export const pruneToggles = (toggles: Map<Call['id'], () => void>, log: LogItem[]) => {
  const live = new Set(log.map((item) => item.callId));
  toggles.forEach((_, id) => {
    if (!live.has(id)) {
      toggles.delete(id);
    }
  });
};

export const getPanelState = (
  state: PanelState,
  options: Parameters<typeof getInteractions>[0]
): PanelState =>
  getInteractions(options).reduce(
    (acc, interaction) => {
      if (interaction.id === INTERNAL_RENDER_CALL_ID) {
        acc.interactions.push(interaction);
      } else if (state.status !== 'rendering') {
        acc.controlStates = state.controlStates;
        acc.interactions.push(interaction);
        if (interaction.method !== 'step') {
          acc.interactionsCount++;
        }
      }
      return acc;
    },
    {
      ...state,
      controlStates: INITIAL_CONTROL_STATES,
      interactions: [] as Interaction[],
      interactionsCount: 0,
    }
  );
