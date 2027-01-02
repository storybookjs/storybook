import React, { type ReactNode, useMemo, useRef } from 'react';

import {
  Button,
  EmptyTabContent,
  Link,
  StatelessTab,
  StatelessTabList,
  StatelessTabPanel,
  StatelessTabsView,
} from 'storybook/internal/components';
import type { Addon_BaseType } from 'storybook/internal/types';

import { BottomBarIcon, CloseIcon, DocumentIcon, SidebarAltIcon } from '@storybook/icons';

import type { State } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import { focusableUIElements } from '../../../manager-api/modules/layout.ts';
import { useLandmark } from '../../hooks/useLandmark.ts';
import { AddonErrorBoundary } from '../error-boundary/AddonErrorBoundary.tsx';
import { useLayout } from '../layout/LayoutProvider.tsx';

export interface SafeTabProps {
  title: Addon_BaseType['title'];
  id: string;
  children: Addon_BaseType['render'];
}

const panelErrorMessage = (
  <EmptyTabContent
    title="This addon has errors"
    description="Check your browser logs and addon code to pinpoint what went wrong. This issue was not caused by Storybook."
  />
);

const Aside = styled.aside({
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
});

// Ensures we don't cause difficult-to-debug hooks violations
// whether addon authors pass a React component ctor or anonymous function.
function renderChild(RenderProp: Addon_BaseType['render']) {
  return <RenderProp active={true} />;
}

// Avoids crashes due to rules of hooks.
const PreRenderAddons = ({ panels }: { panels: Record<string, Addon_BaseType> }) => {
  return Object.entries(panels).map(([k, v]) => (
    <StatelessTabPanel key={k} name={k} hasScrollbar={false}>
      <AddonErrorBoundary name="addon panel" fallback={panelErrorMessage}>
        {renderChild(v.render)}
      </AddonErrorBoundary>
    </StatelessTabPanel>
  ));
};

export const AddonPanel = React.memo<{
  selectedPanel?: string;
  actions: { onSelect: (id: string) => void } & Record<string, any>;
  panels: Record<string, Addon_BaseType>;
  shortcuts: State['shortcuts'];
  panelPosition?: 'bottom' | 'right';
  absolute?: boolean;
  /** Renders another view of the panels in place of the tabs. */
  renderView?: (tools: ReactNode) => ReactNode;
}>(({ panels, shortcuts, actions, selectedPanel = null, panelPosition = 'right', renderView }) => {
  const { isDesktop, setMobilePanelOpen } = useLayout();

  const emptyState = (
    <EmptyTabContent
      title="Storybook add-ons"
      description={
        <>Integrate your tools with Storybook to connect workflows and unlock advanced features.</>
      }
      footer={
        <Link href={'https://storybook.js.org/addons?ref=ui'} target="_blank" withArrow>
          <DocumentIcon /> Explore integrations catalog
        </Link>
      }
    />
  );

  const tools = useMemo(
    () => (
      <ActionsWrapper>
        {isDesktop ? (
          <>
            <Button
              key="position"
              padding="small"
              variant="ghost"
              onClick={actions.togglePosition}
              ariaLabel={
                panelPosition === 'bottom'
                  ? 'Move addon panel to right'
                  : 'Move addon panel to bottom'
              }
              ariaDescription="Changes the location of the addon panel to the bottom or right of the screen, but does not have any effect on its content."
              shortcut={shortcuts.panelPosition}
            >
              {panelPosition === 'bottom' ? <SidebarAltIcon /> : <BottomBarIcon />}
            </Button>
            <Button
              key="visibility"
              padding="small"
              variant="ghost"
              onClick={actions.toggleVisibility}
              ariaLabel="Hide addon panel"
              shortcut={shortcuts.togglePanel}
            >
              <CloseIcon />
            </Button>
          </>
        ) : (
          <Button
            padding="small"
            variant="ghost"
            onClick={() => setMobilePanelOpen(false)}
            ariaLabel="Close addon panel"
          >
            <CloseIcon />
          </Button>
        )}
      </ActionsWrapper>
    ),
    [actions, isDesktop, panelPosition, setMobilePanelOpen, shortcuts]
  );

  const asideRef = useRef<HTMLElement>(null);
  const { landmarkProps } = useLandmark(
    { 'aria-labelledby': 'storybook-panel-heading', role: 'region' },
    asideRef
  );

  const tabs = (
    <StatelessTabsView
      id={focusableUIElements.storyPanelRoot}
      showToolsWhenEmpty
      emptyState={emptyState}
      selected={selectedPanel ?? undefined}
      onSelectionChange={(id) => actions.onSelect(id)}
      tools={tools}
    >
      <StatelessTabList aria-label="Available addons">
        {Object.entries(panels).map(([k, v]) => (
          <StatelessTab key={k} name={k}>
            {typeof v.title === 'function' ? <v.title /> : v.title}
          </StatelessTab>
        ))}
      </StatelessTabList>
      {Object.keys(panels).length ? <PreRenderAddons panels={panels} /> : null}
    </StatelessTabsView>
  );

  return (
    <Aside ref={asideRef} id={focusableUIElements.addonPanel} {...landmarkProps}>
      <h2 id="storybook-panel-heading" className="sb-sr-only">
        Addon panel
      </h2>
      {renderView ? (
        <AddonErrorBoundary name="panel view" fallback={tabs}>
          <PanelViewRoot id={focusableUIElements.storyPanelRoot}>{renderView(tools)}</PanelViewRoot>
        </AddonErrorBoundary>
      ) : (
        tabs
      )}
    </Aside>
  );
});

AddonPanel.displayName = 'AddonPanel';

const PanelViewRoot = styled.div({ height: '100%' });

const ActionsWrapper = styled.div({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
});
