import React, { useMemo } from 'react';

import { Button } from 'storybook/internal/components';
import type { Addon_PanelSummaryProps } from 'storybook/internal/types';

import { ChevronSmallRightIcon } from '@storybook/icons';

import { useStorybookApi, useStorybookState } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import { createControls } from './createControls.ts';
import { usePanelState } from './panelStore.ts';
import { StatusBadge } from './StatusBadge.tsx';
import { PlaybackControls } from './Toolbar.tsx';

const Row = styled.div({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
});

export const InteractionsSummary = ({ openPanel }: Addon_PanelSummaryProps) => {
  const api = useStorybookApi();
  const { storyId, refId } = useStorybookState();
  const { status, controlStates, interactionsCount } = usePanelState();
  const controls = useMemo(() => createControls(api.emit, storyId), [api, storyId]);

  if (interactionsCount === 0 && status === 'completed') {
    return <div>This story has no interactions</div>;
  }

  return (
    <>
      <Row>
        <StatusBadge status={status} />
        {!refId && <PlaybackControls controls={controls} controlStates={controlStates} />}
      </Row>
      <Button ariaLabel={false} variant="ghost" padding="none" onClick={openPanel}>
        {interactionsCount === 0 && 'View interactions'}
        {interactionsCount === 1 && 'View 1 interaction'}
        {interactionsCount > 1 && `View ${interactionsCount} interactions`}{' '}
        <ChevronSmallRightIcon />
      </Button>
    </>
  );
};
