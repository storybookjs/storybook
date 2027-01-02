import { useLayoutEffect, useRef } from 'react';

import { type API, useStorybookApi, useStorybookState } from 'storybook/manager-api';

import { readStored, writeStored } from './storage.ts';

const STORAGE_KEY = 'sidebar-shown';

interface Visibility {
  nav: boolean;
  panel: boolean;
}

const prefersSidebar = () => readStored<boolean>(STORAGE_KEY) === true;

export const hideSidebarUnlessPreferred = (api: API) => {
  if (!prefersSidebar()) {
    api.setSizes({ navSize: 0 });
  }
};

/**
 * Tells what a change of visibility means for the sidebar. Leaving full screen shows the sidebar
 * and the panel together, also when the sidebar was hidden before, so that is no choice of the user.
 */
export const interpretChange = (
  previous: Visibility,
  next: Visibility
): 'none' | 'preference' | 'left-fullscreen' => {
  if (previous.nav === next.nav) {
    return 'none';
  }
  if (previous.panel === next.panel) {
    return 'preference';
  }
  return next.nav ? 'left-fullscreen' : 'none';
};

/** Keeps the sidebar hidden, or shown once the user brought it back. */
export const SidebarPreference = () => {
  const api = useStorybookApi();
  const { layout } = useStorybookState();
  const nav = layout.navSize > 0;
  const panel = api.getIsPanelShown();
  const previous = useRef<Visibility>({ nav, panel });

  useLayoutEffect(() => {
    const change = interpretChange(previous.current, { nav, panel });
    previous.current = { nav, panel };
    if (change === 'preference') {
      writeStored(STORAGE_KEY, nav);
    } else if (change === 'left-fullscreen' && !prefersSidebar()) {
      previous.current = { nav: false, panel };
      api.setSizes({ navSize: 0 });
    }
  }, [api, nav, panel]);

  return null;
};
