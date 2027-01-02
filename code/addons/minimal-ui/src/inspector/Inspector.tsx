import React, { type FC, useState } from 'react';

import {
  Select,
  StatelessTab,
  StatelessTabList,
  StatelessTabPanel,
  StatelessTabsView,
} from 'storybook/internal/components';
import type { Addon_PanelViewProps } from 'storybook/internal/types';

import { ChevronSmallDownIcon } from '@storybook/icons';

import { styled } from 'storybook/theming/emotion';

import { INSPECTOR_ID } from '../constants.ts';
import { PanelNameReaders, PanelTitle, getPanelName } from '../panelNames.tsx';
import { Sections } from './Sections.tsx';
import { PanelPortals, PanelSlot, usePanelHosts } from './panelHosts.tsx';

const Tools = styled.div({ display: 'flex', alignItems: 'center', gap: 6 });

/** Replaces the addon panel: one tab lists all panels at once, the others show a panel in full. */
export const Inspector: FC<Addon_PanelViewProps> = ({
  panels,
  selectedPanel,
  onSelectPanel,
  panelPosition,
  tools,
}) => {
  const getHost = usePanelHosts();
  const openPanel = selectedPanel && panels[selectedPanel] ? selectedPanel : undefined;
  const [lastPanel, setLastPanel] = useState(openPanel);
  if (openPanel && openPanel !== lastPanel) {
    setLastPanel(openPanel);
  }

  const ids = Object.keys(panels);
  const isNarrow = panelPosition === 'right';
  const tabs = isNarrow ? ids.filter((id) => id === lastPanel) : ids;

  return (
    <>
      <StatelessTabsView
        selected={openPanel ?? INSPECTOR_ID}
        onSelectionChange={onSelectPanel}
        tools={
          <Tools>
            {isNarrow && ids.length > 0 && (
              <Select
                ariaLabel="Addon panel"
                padding="small"
                options={ids.map((id) => ({
                  value: id,
                  title: getPanelName(id, panels[id]),
                }))}
                defaultOptions={openPanel}
                showSelectedOptionTitle={false}
                onSelect={(id) => onSelectPanel(String(id))}
              >
                Addons <ChevronSmallDownIcon />
              </Select>
            )}
            {tools}
          </Tools>
        }
      >
        <StatelessTabList aria-label="Addon panels">
          <StatelessTab name={INSPECTOR_ID}>Inspector</StatelessTab>
          {tabs.map((id) => (
            <StatelessTab key={id} name={id}>
              <PanelTitle title={panels[id].title} />
            </StatelessTab>
          ))}
        </StatelessTabList>
        <StatelessTabPanel name={INSPECTOR_ID}>
          {!openPanel && (
            <Sections panels={panels} getHost={getHost} onSelectPanel={onSelectPanel} />
          )}
        </StatelessTabPanel>
        {tabs.map((id) => (
          <StatelessTabPanel key={id} name={id} hasScrollbar={false}>
            {id === openPanel && <PanelSlot host={getHost(id)} />}
          </StatelessTabPanel>
        ))}
      </StatelessTabsView>
      <PanelNameReaders panels={panels} />
      <PanelPortals panels={panels} getHost={getHost} />
    </>
  );
};
