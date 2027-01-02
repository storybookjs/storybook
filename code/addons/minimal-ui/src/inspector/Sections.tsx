import React, { type FC } from 'react';

import { Collapsible } from 'storybook/internal/components';
import type { Addon_BaseType, Addon_Collection } from 'storybook/internal/types';

import { ChevronSmallDownIcon, ChevronSmallRightIcon } from '@storybook/icons';

import { styled } from 'storybook/theming/emotion';

import { INSPECTOR_ID } from '../constants.ts';
import { PanelTitle } from '../panelNames.tsx';
import { PanelErrorBoundary } from './PanelErrorBoundary.tsx';
import { StoryHeader } from './StoryHeader.tsx';
import { PanelSlot } from './panelHosts.tsx';

const WIDE = '@container (min-width: 760px)';

const Container = styled.div(({ theme }) => ({
  containerType: 'inline-size',
  minHeight: '100%',
  fontSize: theme.typography.size.s2,
  color: theme.color.defaultText,
  background: theme.background.content,
}));

const Columns = styled.div({
  [WIDE]: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    alignItems: 'start',
    gap: 10,
    padding: 10,
  },
});

const Column = styled.div({
  [WIDE]: { display: 'flex', flexDirection: 'column', gap: 10 },
});

const Card = styled.section(({ theme }) => ({
  borderBottom: `1px solid ${theme.appBorderColor}`,
  [WIDE]: {
    border: `1px solid ${theme.appBorderColor}`,
    borderRadius: theme.appBorderRadius,
    overflow: 'hidden',
  },
}));

const Padded = styled.div({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 10,
  padding: 15,
  '& > button': { alignSelf: 'flex-start' },
});

const Heading = styled.h3(({ theme }) => ({
  margin: 0,
  fontSize: theme.typography.size.s2,
  fontWeight: theme.typography.weight.bold,
}));

const Toggle = styled.button(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  width: '100%',
  padding: '12px 15px 12px 10px',
  border: 0,
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  textAlign: 'start',
  cursor: 'pointer',
  '&:hover': { background: theme.background.hoverable },
  '&:focus-visible': { outline: `2px solid ${theme.color.secondary}`, outlineOffset: -2 },
}));

/** Some panels only have absolutely positioned parts, which need a height to show in. */
const OpenPanel = styled.div({ position: 'relative', minHeight: 80 });

interface SectionsProps {
  panels: Addon_Collection<Addon_BaseType>;
  getHost: (id: string) => HTMLElement;
  onSelectPanel: (id: string) => void;
}

/**
 * Lists the current story and all of its panels. A panel that has a short version shows it, the
 * others are closed until the user opens them.
 */
export const Sections: FC<SectionsProps> = ({ panels, getHost, onSelectPanel }) => {
  const entries = Object.entries(panels);
  const sections = entries.flatMap(([id, { title, experimental_summary: Summary }]) =>
    Summary ? (
      <Card key={id}>
        <Padded>
          <Heading>
            <PanelTitle title={title} />
          </Heading>
          <PanelErrorBoundary panelId={id}>
            <Summary openPanel={() => onSelectPanel(id)} />
          </PanelErrorBoundary>
        </Padded>
      </Card>
    ) : (
      []
    )
  );
  const closedSections = entries.flatMap(([id, { title, experimental_summary }]) =>
    experimental_summary ? (
      []
    ) : (
      <Card key={id}>
        <Collapsible
          initialCollapsed
          storageKey={`${INSPECTOR_ID}/${id}`}
          summary={({ isCollapsed, toggleProps }) => (
            <Heading>
              <Toggle type="button" {...toggleProps}>
                {isCollapsed ? <ChevronSmallRightIcon /> : <ChevronSmallDownIcon />}
                <PanelTitle title={title} />
              </Toggle>
            </Heading>
          )}
        >
          <OpenPanel>
            <PanelSlot host={getHost(id)} />
          </OpenPanel>
        </Collapsible>
      </Card>
    )
  );
  const [firstSection, ...otherSections] = sections;

  return (
    <Container>
      <Columns>
        <Column>
          <Card aria-label="Current story">
            <Padded>
              <StoryHeader />
            </Padded>
          </Card>
          {firstSection}
        </Column>
        <Column>{otherSections}</Column>
        <Column>{closedSections}</Column>
      </Columns>
    </Container>
  );
};
