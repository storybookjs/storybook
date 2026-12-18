import { Channel, type Listener } from 'storybook/internal/channels';
import { logger } from 'storybook/internal/client-logger';
import { STORY_CHANGED } from 'storybook/internal/core-events';
import type { API_LeafEntry, API_StoryEntry, Parameters, StoryId } from 'storybook/internal/types';

import type { API, State } from 'storybook/manager-api';

import { PARAM_KEY as CONTROLS_PARAM_KEY } from '../../../controls/constants.ts';
import type { StoryInstance, StoryInstanceState } from './storyInstance.ts';

export interface InstanceScopeSnapshot {
  instance?: StoryInstance;
  storyId?: StoryId;
  refId?: string;
  state?: StoryInstanceState;
}

export interface InstanceScope {
  // Binds the scope to the instance until the returned function is called.
  attach: (instance: StoryInstance, options?: { refId?: string }) => () => void;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => InstanceScopeSnapshot;
  on: (type: string, listener: Listener) => () => void;
  off: (type: string, listener: Listener) => void;
  once: (type: string, listener: Listener) => void;
  emit: (type: string, ...args: unknown[]) => void;
}

const UNBOUND: InstanceScopeSnapshot = {};

// Listeners outlive the instance: a pooled story gets another one with every frame it is given.
export function createInstanceScope(): InstanceScope {
  const subscribers = new Set<() => void>();
  const listeners: [type: string, listener: Listener][] = [];
  let snapshot = UNBOUND;
  let unbind: (() => void) | undefined;
  let shown: { instance: StoryInstance; storyId: StoryId } | undefined;

  const publish = (next: InstanceScopeSnapshot) => {
    snapshot = next;
    Array.from(subscribers).forEach((subscriber) => subscriber());
  };

  // A preview says so when its story changes, but not when a frame that shows it gets a new holder.
  const announce = (instance: StoryInstance, storyId: StoryId) => {
    const isNewHolder = !!shown && shown.instance !== instance;
    const isChange = isNewHolder || (!!shown && shown.storyId !== storyId);
    shown = { instance, storyId };
    if (isChange) {
      const event = { type: STORY_CHANGED, args: [storyId], newHolder: isNewHolder };
      listeners
        .filter(([type]) => type === STORY_CHANGED)
        .forEach(([, listener]) => listener.apply(event, event.args));
    }
  };

  const off: InstanceScope['off'] = (type, listener) => {
    const index = listeners.findIndex(([t, l]) => t === type && l === listener);
    if (index !== -1) {
      listeners.splice(index, 1);
      snapshot.instance?.channel.off(type, listener);
    }
  };

  const on: InstanceScope['on'] = (type, listener) => {
    listeners.push([type, listener]);
    snapshot.instance?.channel.on(type, listener);
    return () => off(type, listener);
  };

  return {
    attach: (instance, { refId } = {}) => {
      if (snapshot.instance) {
        logger.warn('A preview instance scope holds one story: the second one is left out of it.');
        return () => {};
      }
      const read = () => {
        const state = instance.getState();
        const storyId = instance.getStoryId();
        if (state !== snapshot.state || storyId !== snapshot.storyId) {
          publish({ instance, storyId, refId, state });
          announce(instance, storyId);
        }
      };
      const unsubscribe = instance.subscribe(read);
      listeners.forEach(([type, listener]) => instance.channel.on(type, listener));
      publish({ instance, storyId: instance.getStoryId(), refId, state: instance.getState() });
      announce(instance, instance.getStoryId());

      const detach = () => {
        if (unbind !== detach) {
          return;
        }
        unbind = undefined;
        unsubscribe();
        listeners.forEach(([type, listener]) => instance.channel.off(type, listener));
        publish(UNBOUND);
      };
      unbind = detach;
      return detach;
    },
    subscribe: (subscriber) => {
      subscribers.add(subscriber);
      return () => subscribers.delete(subscriber);
    },
    getSnapshot: () => snapshot,
    on,
    off,
    once: (type, listener) => {
      const first: Listener = (...args) => {
        off(type, first);
        listener(...args);
      };
      on(type, first);
    },
    emit: (type, ...args) => snapshot.instance?.channel.emit(type, ...args),
  };
}

// Saving from the Controls panel writes the story of the page, not the one of a frame.
const withoutSaveFromUI = (parameters: Parameters): Parameters => ({
  ...parameters,
  [CONTROLS_PARAM_KEY]: { ...parameters[CONTROLS_PARAM_KEY], disableSaveFromUI: true },
});

const getStoryPath = ({ storyId, refId }: InstanceScopeSnapshot) =>
  storyId ? `/story/${refId ? `${refId}_` : ''}${storyId}` : '';

// The manager's API, with everything about the current story and its preview answered by the scope.
export function createScopedApi(host: API, scope: InstanceScope): API {
  let cached:
    | { entry?: API_LeafEntry; snapshot: InstanceScopeSnapshot; data: API_LeafEntry }
    | undefined;
  let ownParameters: { reported: Parameters; served: Parameters } | undefined;
  // What a scope without a frame has for a channel: it hears nothing and reaches no preview.
  const idleChannel = new Channel({});

  const getOwnParameters = (): Parameters | undefined => {
    const reported = scope.getSnapshot().state?.parameters;
    if (!reported) {
      return undefined;
    }
    if (ownParameters?.reported !== reported) {
      ownParameters = { reported, served: withoutSaveFromUI(reported) };
    }
    return ownParameters.served;
  };

  const isOwn = (storyId: StoryId, refId?: string) => {
    const snapshot = scope.getSnapshot();
    return storyId === snapshot.storyId && (refId || undefined) === (snapshot.refId || undefined);
  };

  // The frame each story object was read from: an edit made with it later goes to that frame or nowhere.
  const owners = new WeakMap<object, StoryInstance | undefined>();
  const getOwner = (story: object) =>
    owners.has(story) ? { instance: owners.get(story) } : undefined;
  const isAttached = (instance: StoryInstance | undefined): instance is StoryInstance =>
    !!instance && instance === scope.getSnapshot().instance;

  const getOwnData = (): API_LeafEntry | undefined => {
    const snapshot = scope.getSnapshot();
    const { storyId, refId, state } = snapshot;
    if (!storyId) {
      return undefined;
    }
    const entry = host.getData?.(storyId, refId);
    if (!cached || cached.entry !== entry || cached.snapshot !== snapshot) {
      const base = (entry ?? { type: 'story', subtype: 'story', id: storyId, name: storyId }) as
        | API_StoryEntry
        | API_LeafEntry;
      const data = {
        ...base,
        ...(refId && { refId }),
        prepared: !!state?.args,
        args: state?.args,
        initialArgs: state?.initialArgs,
        argTypes: state?.argTypes,
        parameters: getOwnParameters(),
      } as API_LeafEntry;
      cached = { entry, snapshot, data };
      owners.set(data, snapshot.instance);
    }
    return cached.data;
  };

  const getOwnParameter = (parameterName?: string) => {
    const parameters = getOwnParameters();
    if (!parameters) {
      return null;
    }
    return parameterName ? parameters[parameterName] : parameters;
  };

  const getUserGlobals = () => scope.getSnapshot().state?.globals ?? {};
  const getStoryGlobals = () => scope.getSnapshot().state?.storyGlobals ?? {};

  const scoped: Partial<API> = {
    getChannel: () => scope.getSnapshot().instance?.channel ?? idleChannel,
    on: scope.on,
    off: scope.off,
    once: scope.once,
    emit: scope.emit,
    getCurrentStoryData: () => getOwnData() as API_LeafEntry,
    getData: (storyId, refId) =>
      isOwn(storyId, refId) ? (getOwnData() as API_LeafEntry) : host.getData(storyId, refId),
    isPrepared: (storyId, refId) =>
      isOwn(storyId, refId) ? !!scope.getSnapshot().state?.args : host.isPrepared(storyId, refId),
    getParameters: (storyIdOrCombo, parameterName) => {
      const { storyId, refId } =
        typeof storyIdOrCombo === 'string'
          ? { storyId: storyIdOrCombo, refId: undefined }
          : storyIdOrCombo;
      return isOwn(storyId, refId)
        ? getOwnParameter(parameterName)
        : host.getParameters(storyIdOrCombo, parameterName);
    },
    getCurrentParameter: (parameterName) => getOwnParameter(parameterName) || undefined,
    updateStoryArgs: (story, updatedArgs) => {
      const owner = getOwner(story);
      if (owner) {
        return isAttached(owner.instance) ? owner.instance.updateArgs(updatedArgs) : undefined;
      }
      return isOwn(story.id, story.refId)
        ? scope.getSnapshot().instance?.updateArgs(updatedArgs)
        : host.updateStoryArgs(story, updatedArgs);
    },
    resetStoryArgs: (story, argNames) => {
      const owner = getOwner(story);
      if (owner) {
        return isAttached(owner.instance) ? owner.instance.resetArgs(argNames) : undefined;
      }
      return isOwn(story.id, story.refId)
        ? scope.getSnapshot().instance?.resetArgs(argNames)
        : host.resetStoryArgs(story, argNames);
    },
    getGlobals: () => ({ ...getUserGlobals(), ...getStoryGlobals() }),
    getUserGlobals,
    getStoryGlobals,
    getGlobalTypes: () => scope.getSnapshot().state?.globalTypes ?? {},
    updateGlobals: (newGlobals) => scope.getSnapshot().instance?.updateGlobals(newGlobals),
    getUrlState: () => {
      const snapshot = scope.getSnapshot();
      return {
        ...host.getUrlState(),
        storyId: snapshot.storyId,
        viewMode: 'story',
        path: getStoryPath(snapshot),
      };
    },
    // A shortcut belongs to the page: the tools of a frame do not take it over.
    setAddonShortcut: async (_addon, shortcut) => shortcut,
  };

  return { ...host, ...scoped };
}

export function createScopedState(host: State, snapshot: InstanceScopeSnapshot): State {
  const { storyId, refId, state } = snapshot;
  const userGlobals = state?.globals ?? {};
  const storyGlobals = state?.storyGlobals ?? {};

  const ref = refId ? host.refs?.[refId] : undefined;

  return {
    ...host,
    // A frame of a composed Storybook has initialized when it says so, whatever the page loaded.
    ...(ref && {
      refs: { ...host.refs, [ref.id]: { ...ref, previewInitialized: !!state?.globals } },
    }),
    storyId: storyId as StoryId,
    refId,
    viewMode: 'story',
    path: getStoryPath(snapshot),
    previewInitialized: !!state?.globals,
    globals: { ...userGlobals, ...storyGlobals },
    userGlobals,
    storyGlobals,
    globalTypes: state?.globalTypes ?? {},
  };
}
