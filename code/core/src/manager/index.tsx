import type { ComponentProps, FC } from 'react';
import React, { useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';

import { ProviderDoesNotExtendBaseProviderError } from 'storybook/internal/manager-errors';
import { Location, LocationProvider, useNavigate } from 'storybook/internal/router';
import type { Addon_PageType } from 'storybook/internal/types';

import { HelmetProvider } from 'react-helmet-async';
import { Provider as ManagerProvider, types } from 'storybook/manager-api';
import type { Combo } from 'storybook/manager-api';
import { ThemeProvider, ensure as ensureTheme } from 'storybook/theming/emotion';

import { App } from './App.tsx';
import type { Layout } from './components/layout/Layout.tsx';
import { LayoutProvider } from './components/layout/LayoutProvider.tsx';
import Provider from './provider.ts';
import { settingsPageAddon } from './settings/index.tsx';

// @ts-expect-error (Converted from ts-ignore)
ThemeProvider.displayName = 'ThemeProvider';
// @ts-expect-error (Converted from ts-ignore)
HelmetProvider.displayName = 'HelmetProvider';

export interface RootProps {
  provider: Provider;
  history?: History;
}

export const Root: FC<RootProps> = ({ provider }) => (
  <HelmetProvider key="helmet.Provider">
    <LocationProvider key="location.provider">
      <Main provider={provider} />
    </LocationProvider>
  </HelmetProvider>
);

export const Main: FC<{ provider: Provider }> = ({ provider }) => {
  const navigate = useNavigate();

  return (
    <Location key="location.consumer">
      {(locationData) => (
        <ManagerProvider
          key="manager"
          provider={provider}
          {...locationData}
          navigate={navigate}
          docsOptions={globalThis.DOCS_OPTIONS || {}}
        >
          {(combo: Combo) => {
            const { state, api } = combo;
            const setManagerLayoutState = useCallback<
              ComponentProps<typeof Layout>['setManagerLayoutState']
            >(
              (sizes) => {
                api.setSizes(sizes);
              },
              [api]
            );

            const pages: Addon_PageType[] = useMemo(
              () => [settingsPageAddon, ...Object.values(api.getElements(types.experimental_PAGE))],
              [Object.keys(api.getElements(types.experimental_PAGE)).join()]
            );

            // A new theme object would change the emotion theme context on every store commit,
            // which re-renders every styled component in the manager and strongly
            // degrades frontend performance.
            const theme = useMemo(() => ensureTheme(state.theme), [state.theme]);

            return (
              <ThemeProvider key="theme.provider" theme={theme}>
                <LayoutProvider>
                  <App
                    key="app"
                    pages={pages}
                    overlays={Object.values(api.getElements(types.experimental_OVERLAY))}
                    managerLayoutState={{
                      ...state.layout,
                      viewMode: state.viewMode,
                    }}
                    setManagerLayoutState={setManagerLayoutState}
                  />
                </LayoutProvider>
              </ThemeProvider>
            );
          }}
        </ManagerProvider>
      )}
    </Location>
  );
};

export function renderStorybookUI(domNode: HTMLElement, provider: Provider) {
  if (!(provider instanceof Provider)) {
    throw new ProviderDoesNotExtendBaseProviderError();
  }

  const root = createRoot(domNode);
  root.render(<Root key="root" provider={provider} />);
}

export { Provider };
