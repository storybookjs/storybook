import React from 'react';

import { Button } from 'storybook/internal/components';
import type { Addon_PanelSummaryProps } from 'storybook/internal/types';

import { ChevronSmallRightIcon } from '@storybook/icons';

import { useParameter } from 'storybook/manager-api';

import { PARAM_KEY } from '../constants.ts';
import type { A11yParameters } from '../params.ts';
import { type A11yState, useA11yState } from '../store.ts';

const count = (amount: number, one: string, many: string) =>
  `${amount} ${amount === 1 ? one : many}`;

export const getSummary = ({ status, results }: Pick<A11yState, 'status' | 'results'>): string => {
  switch (status) {
    case 'error':
      return 'The scan failed';
    case 'component-test-error':
      return 'Not scanned, because the component tests failed';
    case 'manual':
      return 'Not scanned yet';
    case 'initial':
    case 'running':
      return 'Scanning…';
  }
  const violations = results?.violations.length ?? 0;
  const inconclusive = results?.incomplete.length ?? 0;
  const problems = [
    ...(violations ? [count(violations, 'violation', 'violations')] : []),
    ...(inconclusive ? [`${inconclusive} inconclusive`] : []),
  ];
  return problems.join(', ') || 'No problems found';
};

export const A11ySummary = ({ openPanel }: Addon_PanelSummaryProps) => {
  const [state] = useA11yState();
  const { test } = useParameter<A11yParameters>(PARAM_KEY, {});

  return (
    <>
      <div role="status">{test === 'off' ? 'Turned off for this story' : getSummary(state)}</div>
      <Button ariaLabel={false} variant="ghost" padding="none" onClick={openPanel}>
        View test results <ChevronSmallRightIcon />
      </Button>
    </>
  );
};
