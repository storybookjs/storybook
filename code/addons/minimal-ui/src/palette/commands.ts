import { FORCE_REMOUNT } from 'storybook/internal/core-events';
import type { Addon_BaseType } from 'storybook/internal/types';

import { type API, type API_KeyCollection, type State, types } from 'storybook/manager-api';

export interface Command {
  id: string;
  label: string;
  keys?: API_KeyCollection;
  run: () => void;
}

const getPanelName = ({ experimental_name: name, title }: Addon_BaseType) =>
  name ?? (typeof title === 'string' ? title : undefined);

/** The commands that make sense for what Storybook shows now. */
export const getCommands = (api: API, state: State): Command[] => {
  const keys = api.getShortcutKeys();
  const { storyId, refId, viewMode } = state;
  const isStory = viewMode === 'story' && !!storyId;
  const isPanelShown = api.getIsPanelShown();

  return [
    {
      id: 'next-story',
      label: 'Go to next story',
      keys: keys.nextStory,
      run: () => api.jumpToStory(1),
    },
    {
      id: 'previous-story',
      label: 'Go to previous story',
      keys: keys.prevStory,
      run: () => api.jumpToStory(-1),
    },
    {
      id: 'next-component',
      label: 'Go to next component',
      keys: keys.nextComponent,
      run: () => api.jumpToSubtree(1),
    },
    {
      id: 'previous-component',
      label: 'Go to previous component',
      keys: keys.prevComponent,
      run: () => api.jumpToSubtree(-1),
    },
    {
      id: 'sidebar',
      label: api.getIsNavShown() ? 'Hide sidebar' : 'Show sidebar',
      keys: keys.toggleNav,
      run: () => api.toggleNav(),
    },
    ...(isStory
      ? [
          {
            id: 'panel',
            label: isPanelShown ? 'Hide addons' : 'Show addons',
            keys: keys.togglePanel,
            run: () => api.togglePanel(),
          },
          {
            id: 'panel-position',
            label: 'Move addons to the other side',
            keys: keys.panelPosition,
            run: () => api.togglePanelPosition(),
          },
          ...Object.entries(api.getElements(types.PANEL)).flatMap(([id, panel]) => {
            const name = getPanelName(panel);
            return name
              ? {
                  id: `open-${id}`,
                  label: `Open ${name}`,
                  run: () => {
                    api.togglePanel(true);
                    api.setSelectedPanel(id);
                  },
                }
              : [];
          }),
          {
            id: 'remount',
            label: 'Reload story',
            keys: keys.remount,
            run: () => api.emit(FORCE_REMOUNT, { storyId }),
          },
          {
            id: 'isolation',
            label: 'Open story in a new tab',
            keys: keys.openInIsolation,
            run: () => {
              const { previewHref } = api.getStoryHrefs(storyId, { refId });
              window.open(previewHref, '_blank', 'noopener,noreferrer');
            },
          },
        ]
      : []),
    {
      id: 'toolbar',
      label: state.layout.showToolbar ? 'Hide toolbar' : 'Show toolbar',
      keys: keys.toolbar,
      run: () => api.toggleToolbar(),
    },
    {
      id: 'full-screen',
      label: api.getIsFullscreen() ? 'Leave full screen' : 'Go full screen',
      keys: keys.fullScreen,
      run: () => api.toggleFullscreen(),
    },
    ...Object.entries(api.getAddonsShortcuts()).map(([id, { label, action }]) => ({
      id,
      label,
      keys: (keys as unknown as Record<string, API_KeyCollection>)[id],
      run: () => action(),
    })),
    {
      id: 'shortcuts',
      label: 'See keyboard shortcuts',
      keys: keys.shortcutsPage,
      run: () => api.navigate('/settings/shortcuts'),
    },
  ];
};
