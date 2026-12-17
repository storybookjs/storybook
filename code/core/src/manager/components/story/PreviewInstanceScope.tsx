import React, {
  type FC,
  type ReactNode,
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import { type API, type Combo, ManagerContext } from 'storybook/manager-api';

import {
  type InstanceScope,
  createInstanceScope,
  createScopedApi,
  createScopedState,
} from './instanceScope.ts';

const HostContext = createContext<Combo | undefined>(undefined);
const ScopeContext = createContext<InstanceScope | undefined>(undefined);

// The API of the page, also inside a scope: what a `<Story>` navigates and reads the toolbar with.
export const useHostApi = (): API => {
  const host = useContext(HostContext);
  const { api } = useContext(ManagerContext);
  return host?.api ?? api;
};

// The scope a `<Story>` attaches its instance to, if it is rendered in one.
export const useInstanceScope = (): InstanceScope | undefined => useContext(ScopeContext);

// Binds the manager hooks of its children to the preview of the one live `<Story>` among them.
export const PreviewInstanceScope: FC<{ children: ReactNode }> = ({ children }) => {
  const outerHost = useContext(HostContext);
  const manager = useContext(ManagerContext);
  const host = outerHost ?? manager;
  const [scope] = useState(createInstanceScope);
  const snapshot = useSyncExternalStore(scope.subscribe, scope.getSnapshot);

  const api = useMemo(() => createScopedApi(host.api, scope), [host.api, scope]);
  const state = useMemo(() => createScopedState(host.state, snapshot), [host.state, snapshot]);
  const scoped = useMemo(() => ({ api, state }), [api, state]);

  return (
    <HostContext.Provider value={host}>
      <ScopeContext.Provider value={scope}>
        <ManagerContext.Provider value={scoped}>{children}</ManagerContext.Provider>
      </ScopeContext.Provider>
    </HostContext.Provider>
  );
};
