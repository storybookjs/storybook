import type { FC, ReactElement, ReactNode } from 'react';
import React, {
  Component,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { Listener } from 'storybook/internal/channels';
import {
  DOCS_PREPARED,
  SET_STORIES,
  SHARED_STATE_CHANGED,
  SHARED_STATE_SET,
  STORY_CHANGED,
  STORY_PREPARED,
} from 'storybook/internal/core-events';
import type { RouterData } from 'storybook/internal/router';
import type {
  API_ComponentEntry,
  API_ComposedRef,
  API_DocsEntry,
  API_GroupEntry,
  API_HashEntry,
  API_IndexHash,
  API_LeafEntry,
  API_OptionsData,
  API_ProviderData,
  API_Refs,
  API_RootEntry,
  API_StateMerger,
  API_StoryEntry,
  API_TestEntry,
  ArgTypes,
  Args,
  GlobalTypes,
  Globals,
  Parameters,
  StoryId,
} from 'storybook/internal/types';

import { isEqual } from 'es-toolkit/predicate';

import { createContext } from './context.ts';
import getInitialState from './initial-state.ts';
import { types } from './lib/addons.ts';
import { noArrayMerge } from './lib/merge.ts';
import type { ModuleFn } from './lib/types.tsx';
import * as addons from './modules/addons.ts';
import * as channel from './modules/channel.ts';
import * as globals from './modules/globals.ts';
import { createWorkspaceGlobals } from './modules/workspace-globals.ts';
import * as layout from './modules/layout.ts';
import * as notifications from './modules/notifications.ts';
import * as openInEditor from './modules/open-in-editor.tsx';
import * as provider from './modules/provider.ts';
import * as refs from './modules/refs.ts';
import * as settings from './modules/settings.ts';
import * as shortcuts from './modules/shortcuts.ts';
import * as stories from './modules/stories.ts';
import * as url from './modules/url.ts';
import * as version from './modules/versions.ts';
import * as whatsnew from './modules/whatsnew.tsx';
import type { Options } from './store.ts';
import Store from './store.ts';

export * from './lib/request-response.ts';
export * from './lib/platform.ts';
export * from './lib/shortcut.ts';

const { ActiveTabs } = layout;

export { default as merge } from './lib/merge.ts';
export type { Options as StoreOptions, Listener as ChannelListener };
export { ActiveTabs };

export const ManagerContext = createContext({ api: undefined!, state: getInitialState({}!) });

export type State = layout.SubState &
  stories.SubState &
  refs.SubState &
  notifications.SubState &
  version.SubState &
  url.SubState &
  shortcuts.SubState &
  settings.SubState &
  globals.SubState &
  whatsnew.SubState &
  RouterData &
  API_OptionsData &
  Other;

export type API = addons.SubAPI &
  channel.SubAPI &
  provider.SubAPI &
  stories.SubAPI &
  refs.SubAPI &
  globals.SubAPI &
  layout.SubAPI &
  notifications.SubAPI &
  shortcuts.SubAPI &
  settings.SubAPI &
  version.SubAPI &
  url.SubAPI &
  whatsnew.SubAPI &
  openInEditor.SubAPI &
  Other;

interface Other {
  [key: string]: any;
}

export interface Combo {
  api: API;
  state: State;
}

export type ManagerProviderProps = RouterData &
  API_ProviderData<API> & {
    children: ReactNode | FC<Combo>;
  };

// This is duplicated from storybook/preview-api for the reasons mentioned in lib-addons/types.js
export const combineParameters = (...parameterSets: Parameters[]) =>
  noArrayMerge({}, ...parameterSets);

class ManagerProvider extends Component<ManagerProviderProps, State> {
  api: API = {} as API;

  modules: ReturnType<ModuleFn>[];
  private navigateGlobals?: ReturnType<typeof createWorkspaceGlobals>['navigate'];

  // Addon register callbacks run in the constructor (before mount) so manager-side listeners exist
  // before the preview iframe emits its first events. React's this.setState is a no-op before mount,
  // so store writes during registration are applied directly to this.state until this flips true.
  mounted = false;

  static displayName = 'Manager';

  constructor(props: ManagerProviderProps) {
    super(props);
    const {
      location,
      path,
      refId,
      viewMode = props.docsOptions.docsMode ? 'docs' : props.viewMode,
      singleStory,
      storyId,
      docsOptions,
      navigate,
    } = props;

    const store = new Store({
      getState: () => this.state,
      setState: (stateChange: Partial<State>, callback) => {
        if (!this.mounted) {
          // Before mount (e.g. during addon registration in the constructor) React's setState is a
          // no-op, so apply the patch directly to this.state and resolve synchronously. This ensures
          // register-time writes (like setFilters) land in the first render.
          this.state = { ...this.state, ...stateChange };
          callback(this.state);
          return;
        }

        this.setState(stateChange, () => callback(this.state));
      },
    });

    const routeData = { location, path, viewMode, singleStory, storyId, refId };
    const optionsData: API_OptionsData = { docsOptions };

    this.state = store.getInitialState(getInitialState({ ...routeData, ...optionsData }));

    const apiData = {
      navigate,
      store,
      provider: props.provider,
    };

    const workspaceGlobals = globalThis.STORYBOOK_PROJECTS_URL
      ? createWorkspaceGlobals(
          { store, provider: props.provider, fullAPI: this.api },
          globalThis.STORYBOOK_SHARED_GLOBALS ?? [],
          url.getCustomQueryParams(location).globals
        )
      : undefined;
    this.navigateGlobals = workspaceGlobals?.navigate;
    this.modules = [
      provider,
      channel,
      addons,
      layout,
      notifications,
      settings,
      shortcuts,
      stories,
      refs,
      workspaceGlobals ? { init: () => workspaceGlobals } : globals,
      url,
      version,
      whatsnew,
      openInEditor,
    ].map((m) =>
      m.init({ ...routeData, ...optionsData, ...apiData, state: this.state, fullAPI: this.api })
    );

    // Create our initial state by combining the initial state of all modules, then overlaying any saved state
    const state = getInitialState(this.state, ...this.modules.map((m) => m.state!));

    // Get our API by combining the APIs exported by each module
    const api: API = Object.assign(this.api, { navigate }, ...this.modules.map((m) => m.api));

    this.state = state;
    this.api = api;

    // Run addon register callbacks before the first render mounts the preview iframe, so manager-side
    // listeners (e.g. open-service) exist before preview JS can emit sync-request.
    props.provider.handleAPI(this.api);
  }

  componentDidUpdate(_: ManagerProviderProps, previous: State) {
    if (!this.navigateGlobals) return;
    const { refId, customQueryParams } = this.state;
    const switched = previous.refId !== refId;
    if (switched || previous.customQueryParams?.globals !== customQueryParams?.globals) {
      this.navigateGlobals(customQueryParams?.globals, switched);
    }
  }

  componentDidMount() {
    this.mounted = true;
  }

  static getDerivedStateFromProps(props: ManagerProviderProps, state: State): State {
    const locationSearchChanged = state.location?.search !== props.location?.search;
    // In-page navigation (e.g. to a docs heading) only changes the hash, and consumers like
    // getUrlState() and the sidebar's "last viewed" tracking need to observe it.
    const locationHashChanged = state.location?.hash !== props.location?.hash;
    const pathChanged = state.path !== props.path;

    if (pathChanged || locationSearchChanged || locationHashChanged) {
      return {
        ...state,
        location: props.location,
        path: props.path,
        refId: props.refId,
        viewMode: props.viewMode,
        storyId: props.storyId!,
        customQueryParams: url.getCustomQueryParams(props.location),
      };
    }
    return null!;
  }

  shouldComponentUpdate(nextProps: ManagerProviderProps, nextState: State): boolean {
    const prevProps = this.props;
    const prevState = this.state;
    return prevProps.path !== nextProps.path || !isEqual(prevState, nextState);
  }

  initModules = () => {
    // Now every module has had a chance to set its API, call init on each module which gives it
    // a chance to do things that call other modules' APIs.
    this.modules.forEach((module: any) => {
      if ('init' in module) {
        module.init();
      }
    });
  };

  render() {
    const { children } = this.props;
    const value = {
      state: this.state,
      api: this.api,
    };

    return (
      <EffectOnMount effect={this.initModules}>
        <ManagerContext.Provider value={value}>
          <ManagerConsumer>{children}</ManagerConsumer>
        </ManagerContext.Provider>
      </EffectOnMount>
    );
  }
}

// EffectOnMount exists to work around a bug in Reach Router where calling
// navigate inside of componentDidMount (as could happen when we call init on any
// of our modules) does not cause Reach Router's LocationProvider to update with
// the correct path. Calling navigate inside on an effect does not have the
// same problem. See https://github.com/reach/router/issues/404
const EffectOnMount: FC<{
  children: ReactElement;
  effect: () => void;
}> = ({ children, effect }) => {
  React.useEffect(effect, []);
  return children;
};

interface ManagerConsumerProps<P = unknown> {
  filter?: (combo: Combo) => P;
  children: FC<P> | ReactNode;
}

const defaultFilter = (c: Combo) => c;

function ManagerConsumer<P = Combo>({
  // @ts-expect-error (Converted from ts-ignore)
  filter = defaultFilter,
  children,
}: ManagerConsumerProps<P>): ReactElement {
  const managerContext = useContext(ManagerContext);
  const renderer = useRef(children);
  const filterer = useRef(filter);

  if (typeof renderer.current !== 'function') {
    return <Fragment>{renderer.current}</Fragment>;
  }

  const comboData = filterer.current(managerContext);

  const comboDataArray = useMemo(() => {
    // @ts-expect-error (No overload matches this call)
    return [...Object.entries(comboData).reduce((acc, keyval) => acc.concat(keyval), [])];
  }, [managerContext.state]);

  return useMemo(() => {
    const Child: any = renderer.current as FC<P>;

    return <Child {...comboData} />;
  }, comboDataArray);
}

export function useStorybookState(): State {
  const { state } = useContext(ManagerContext);
  return state;
}
export function useStorybookApi(): API {
  const { api } = useContext(ManagerContext);
  return api;
}

export type {
  API_IndexHash as IndexHash,
  API_RootEntry as RootEntry,
  API_GroupEntry as GroupEntry,
  API_ComponentEntry as ComponentEntry,
  API_DocsEntry as DocsEntry,
  API_StoryEntry as StoryEntry,
  API_TestEntry as TestEntry,
  API_HashEntry as HashEntry,
  API_LeafEntry as LeafEntry,
  API_ComposedRef as ComposedRef,
  API_Refs as Refs,
};
export { ManagerConsumer as Consumer, ManagerProvider as Provider };

export interface API_EventMap {
  [eventId: string]: Listener;
}

function orDefault<S>(fromStore: S, defaultState: S): S {
  if (typeof fromStore === 'undefined') {
    return defaultState;
  }
  return fromStore;
}

export const useChannel = (eventMap: API_EventMap, deps: any[] = []) => {
  const api = useStorybookApi();
  useEffect(() => {
    Object.entries(eventMap).forEach(([type, listener]) => api.on(type, listener));
    return () => {
      Object.entries(eventMap).forEach(([type, listener]) => api.off(type, listener));
    };
  }, deps);

  return api.emit;
};

export function useStoryPrepared(storyId?: StoryId) {
  const api = useStorybookApi();
  return api.isPrepared(storyId!);
}

export function useParameter<S>(parameterKey: string, defaultValue?: S) {
  const api = useStorybookApi();
  const [parameter, setParameter] = useState(api.getCurrentParameter<S>(parameterKey));

  const handleParameterChange = useCallback(() => {
    const newParameter = api.getCurrentParameter<S>(parameterKey);
    setParameter(newParameter);
  }, [api, parameterKey]);

  useChannel(
    {
      [STORY_PREPARED]: handleParameterChange,
      [DOCS_PREPARED]: handleParameterChange,
    },
    [handleParameterChange]
  );

  return orDefault<S>(parameter, defaultValue!);
}

// cache for taking care of HMR
globalThis.STORYBOOK_ADDON_STATE = {};
const { STORYBOOK_ADDON_STATE } = globalThis;

// shared state
export function useSharedState<S>(stateId: string, defaultState?: S) {
  const api = useStorybookApi();
  const existingState = api.getAddonState<S>(stateId) || STORYBOOK_ADDON_STATE[stateId];
  const state = orDefault<S>(
    existingState,
    STORYBOOK_ADDON_STATE[stateId] ? STORYBOOK_ADDON_STATE[stateId] : defaultState
  );
  let quicksync = false;

  if (state === defaultState && defaultState !== undefined) {
    STORYBOOK_ADDON_STATE[stateId] = defaultState;
    quicksync = true;
  }

  useEffect(() => {
    if (quicksync) {
      // @ts-expect-error (Argument of type 'S | undefined' is not assignable)
      api.setAddonState<S>(stateId, defaultState);
    }
  }, [quicksync]);

  const setState = useCallback(
    async (s: S | API_StateMerger<S>, options?: Options) => {
      await api.setAddonState<S>(stateId, s, options);
      const result = api.getAddonState(stateId);

      STORYBOOK_ADDON_STATE[stateId] = result;
      return result;
    },
    [api, stateId]
  );

  const allListeners = useMemo(() => {
    const stateChangeHandlers = {
      [`${SHARED_STATE_CHANGED}-client-${stateId}`]: setState,
      [`${SHARED_STATE_SET}-client-${stateId}`]: setState,
    };
    const stateInitializationHandlers = {
      [SET_STORIES]: async () => {
        const currentState = api.getAddonState(stateId);
        if (currentState) {
          STORYBOOK_ADDON_STATE[stateId] = currentState;
          api.emit(`${SHARED_STATE_SET}-manager-${stateId}`, currentState);
        } else if (STORYBOOK_ADDON_STATE[stateId]) {
          // this happens when HMR
          await setState(STORYBOOK_ADDON_STATE[stateId]);
          api.emit(`${SHARED_STATE_SET}-manager-${stateId}`, STORYBOOK_ADDON_STATE[stateId]);
        } else if (defaultState !== undefined) {
          // if not HMR, yet the defaults are from the manager
          await setState(defaultState);
          // initialize STORYBOOK_ADDON_STATE after first load, so its available for subsequent HMR
          STORYBOOK_ADDON_STATE[stateId] = defaultState;
          api.emit(`${SHARED_STATE_SET}-manager-${stateId}`, defaultState);
        }
      },
      [STORY_CHANGED]: () => {
        const currentState = api.getAddonState(stateId);

        if (currentState !== undefined) {
          api.emit(`${SHARED_STATE_SET}-manager-${stateId}`, currentState);
        }
      },
    };

    return {
      ...stateChangeHandlers,
      ...stateInitializationHandlers,
    };
  }, [stateId]);

  const emit = useChannel(allListeners);

  const stateSetter = useCallback(
    async (newStateOrMerger: S | API_StateMerger<S>, options?: Options) => {
      await setState(newStateOrMerger, options);
      const result = api.getAddonState(stateId);
      emit(`${SHARED_STATE_CHANGED}-manager-${stateId}`, result);
    },
    [api, emit, setState, stateId]
  );

  return [state, stateSetter] as [
    S,
    (newStateOrMerger: S | API_StateMerger<S>, options?: Options) => void,
  ];
}

export function useAddonState<S>(addonId: string, defaultState?: S) {
  return useSharedState<S>(addonId, defaultState);
}

export function useArgs(): [Args, (newArgs: Args) => void, (argNames?: string[]) => void, Args] {
  const { getCurrentStoryData, updateStoryArgs, resetStoryArgs } = useStorybookApi();

  const data = getCurrentStoryData();
  const args = data?.type === 'story' ? data.args : {};
  const initialArgs = data?.type === 'story' ? data.initialArgs : {};

  const updateArgs = useCallback(
    (newArgs: Args) => updateStoryArgs(data as API_StoryEntry, newArgs),
    [data, updateStoryArgs]
  );
  const resetArgs = useCallback(
    (argNames?: string[]) => resetStoryArgs(data as API_StoryEntry, argNames),
    [data, resetStoryArgs]
  );

  return [args!, updateArgs, resetArgs, initialArgs!];
}

export function useGlobals(): [
  globals: Globals,
  updateGlobals: (newGlobals: Globals) => void,
  storyGlobals: Globals,
  userGlobals: Globals,
] {
  const api = useStorybookApi();
  return [api.getGlobals(), api.updateGlobals, api.getStoryGlobals(), api.getUserGlobals()];
}

export function useGlobalTypes(): GlobalTypes {
  return useStorybookApi().getGlobalTypes();
}

function useCurrentStory(): API_StoryEntry | API_TestEntry | API_DocsEntry {
  const { getCurrentStoryData } = useStorybookApi();

  return getCurrentStoryData();
}

export function useArgTypes(): ArgTypes {
  const current = useCurrentStory();
  return (current?.type === 'story' && current.argTypes) || {};
}

export { addons } from './lib/addons.ts';

// We need to rename this so it's not compiled to a straight re-export
// Our globalization plugin can't handle an import and export of the same name in different lines
const typesX = types;

export { typesX as types };

/* deprecated */
export { type Addon, type AddonStore } from './lib/addons.ts';
