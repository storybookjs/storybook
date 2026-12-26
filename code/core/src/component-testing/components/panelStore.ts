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

export type Interaction = Call & {
  childCallIds?: Call['id'][];
  isHidden: boolean;
  isCollapsed: boolean;
  toggleCollapsed: () => void;
};

export interface PanelState {
  status: PlayStatus;
  controlStates: ControlStates;
  log: LogItem[];
  interactionsCount: number;
  hasException: boolean;
  // An equal log can reference changed calls, e.g. an expect retried by waitFor.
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
  log: [],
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
}: {
  log: LogItem[];
  calls: Map<Call['id'], Call>;
  collapsed: Set<Call['id']>;
  setCollapsed: Dispatch<SetStateAction<Set<string>>>;
}): Interaction[] => {
  const statuses = new Map<Call['id'], Call['status']>();
  const childCallMap = new Map<Call['id'], Call['id'][]>();
  return log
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
        statuses.get(call.ancestors.slice(-1)[0]) === CallStates.ACTIVE
          ? CallStates.ACTIVE
          : call.status;
      statuses.set(call.id, status);
      return {
        ...call,
        status,
        childCallIds: childCallMap.get(call.id),
        isCollapsed: collapsed.has(call.id),
        toggleCollapsed: () =>
          setCollapsed((ids) => {
            const next = new Set(ids);
            if (!next.delete(call.id)) {
              next.add(call.id);
            }
            return next;
          }),
      };
    });
};

export const getPanelState = (
  state: PanelState,
  log: LogItem[],
  calls: Map<Call['id'], Call>
): PanelState => {
  const visible =
    state.status === 'rendering'
      ? log.filter(({ callId }) => callId === INTERNAL_RENDER_CALL_ID)
      : log;
  let controlStates = INITIAL_CONTROL_STATES;
  let interactionsCount = 0;
  for (const { callId } of visible) {
    if (callId !== INTERNAL_RENDER_CALL_ID) {
      controlStates = state.controlStates;
      if (calls.get(callId)?.method !== 'step') {
        interactionsCount++;
      }
    }
  }
  return { ...state, log: visible, controlStates, interactionsCount };
};
