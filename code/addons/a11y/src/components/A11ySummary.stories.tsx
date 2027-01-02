import React from 'react';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn } from 'storybook/test';

import preview from '../../../../.storybook/preview.tsx';
import { results } from '../results.mock.ts';
import { type A11yState, a11yStore, initialA11yState } from '../store.ts';
import { A11ySummary } from './A11ySummary.tsx';

const setA11yState = (state: Partial<A11yState>) => () => {
  a11yStore.setState({ ...initialA11yState, ...state });
  return () => a11yStore.setState(initialA11yState);
};

const meta = preview.meta({
  component: A11ySummary,
  args: { openPanel: fn() },
  parameters: { storyTest: 'todo' },
  decorators: [
    (Story, { parameters: { storyTest } }) => {
      const api = { on: fn(), off: fn(), getCurrentParameter: () => ({ test: storyTest }) };
      return (
        <ManagerContext.Provider value={{ state: {}, api } as any}>
          <Story />
        </ManagerContext.Provider>
      );
    },
  ],
});

export const Problems = meta.story({
  beforeEach: setA11yState({ status: 'ran', results }),
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      `${results.violations.length} violation`
    );
    await expect(canvas.getByRole('status')).toHaveTextContent(
      `${results.incomplete.length} inconclusive`
    );
    await userEvent.click(canvas.getByRole('button', { name: 'View test results' }));
    await expect(args.openPanel).toHaveBeenCalledOnce();
  },
});

export const NoProblems = meta.story({
  beforeEach: setA11yState({
    status: 'ran',
    results: { ...results, violations: [], incomplete: [] },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('No problems found');
  },
});

export const Scanning = meta.story({
  beforeEach: setA11yState({ status: 'running' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Scanning…');
  },
});

export const ScanFailed = meta.story({
  beforeEach: setA11yState({ status: 'error', error: new Error('axe failed') }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('The scan failed');
  },
});

export const TurnedOff = meta.story({
  parameters: { storyTest: 'off' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Turned off for this story');
  },
});
