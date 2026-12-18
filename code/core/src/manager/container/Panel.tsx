import type { FC } from 'react';
import React, { useEffect, useMemo, useState } from 'react';

import { Addon_TypesEnum } from 'storybook/internal/types';

import { useChannel, useStorybookApi, useStorybookState } from 'storybook/manager-api';

import { STORY_PREPARED, STORY_UNCHANGED } from '../../core-events/index.ts';
import { ensurePanel } from '../../manager-api/modules/addons.ts';
import { focusableUIElements } from '../../manager-api/modules/layout.ts';
import { AddonPanel } from '../components/panel/Panel.tsx';

const Panel: FC<any> = (props) => {
  const api = useStorybookApi();
  const state = useStorybookState();
  const [story, setStory] = useState(api.getCurrentStoryData());

  useChannel(
    {
      [STORY_PREPARED]: () => {
        setStory(api.getCurrentStoryData());
      },
      // A frame that still shows the selected story does not prepare it again.
      [STORY_UNCHANGED]: () => {
        setStory(api.getCurrentStoryData());
      },
    },
    []
  );

  // A composed Storybook can prepare its story before its index is there to hold the entry.
  const current = api.getCurrentStoryData();
  useEffect(() => {
    if (!story && current?.prepared) {
      setStory(current);
    }
  }, [story, current]);

  const { parameters, type } = story ?? {};

  const panelActions = useMemo(
    () => ({
      onSelect: (panel: string) => api.setSelectedPanel(panel),
      toggleVisibility: async () => {
        const wasPanelShown = api.getIsPanelShown();
        api.togglePanel();
        if (wasPanelShown) {
          const success = await api.focusOnUIElement(focusableUIElements.showAddonPanel);
          // Fallback to body for predictable behavior.
          if (success === false) {
            document.body.focus();
          }
        }
      },
      togglePosition: () => api.togglePanelPosition(),
    }),
    [api]
  );

  const panels = useMemo(() => {
    const allPanels = api.getElements(Addon_TypesEnum.PANEL);

    if (!allPanels) {
      return allPanels;
    }

    // With no story entry yet (index not loaded), the filter still runs with
    // undefined parameters — the same input disabled callbacks already get
    // when an entry exists but is not prepared (e.g. switching docs to story).
    if (story && type !== 'story') {
      return allPanels;
    }

    const filteredPanels: typeof allPanels = {};
    Object.entries(allPanels).forEach(([id, p]) => {
      const { paramKey }: any = p;
      if (paramKey && parameters && parameters[paramKey] && parameters[paramKey].disable) {
        return;
      }
      if (p.disabled === true || (typeof p.disabled === 'function' && p.disabled(parameters))) {
        return;
      }
      filteredPanels[id] = p;
    });

    return filteredPanels;
  }, [api, story]);

  return (
    <AddonPanel
      panels={panels}
      selectedPanel={ensurePanel(panels, api.getSelectedPanel())}
      panelPosition={state.layout.panelPosition}
      actions={panelActions}
      shortcuts={api.getShortcutKeys()}
      {...props}
    />
  );
};

export default Panel;
