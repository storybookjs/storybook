import React from 'react';

import { FORCE_REMOUNT } from 'storybook/internal/core-events';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn } from 'storybook/test';

import { EVENTS } from '../../instrumenter/EVENTS.ts';
import { InteractionsSummary } from './InteractionsSummary.tsx';
import { INITIAL_PANEL_STATE, type PanelState, panelStore } from './panelStore.ts';

const api = { emit: fn().mockName('api::emit') };

const setPanelState = (state: Partial<PanelState>) => () => {
  panelStore.setState({ ...INITIAL_PANEL_STATE, ...state });
  return () => panelStore.setState(INITIAL_PANEL_STATE);
};

const atTheEnd = { ...INITIAL_PANEL_STATE.controlStates, start: true, back: true };

const meta = {
  component: InteractionsSummary,
  args: { openPanel: fn() },
  parameters: { refId: undefined },
  decorators: [
    (Story, { parameters }) => (
      <ManagerContext.Provider
        value={{ api, state: { storyId: 'button--primary', refId: parameters.refId } } as any}
      >
        <Story />
      </ManagerContext.Provider>
    ),
  ],
} satisfies Meta<typeof InteractionsSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Passed: Story = {
  beforeEach: setPanelState({
    status: 'completed',
    interactionsCount: 3,
    controlStates: atTheEnd,
  }),
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('img', { name: 'Story status: Pass' })).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Go back' }));
    await expect(api.emit).toHaveBeenCalledWith(EVENTS.BACK, { storyId: 'button--primary' });
    await userEvent.click(canvas.getByRole('button', { name: 'Rerun' }));
    await expect(api.emit).toHaveBeenCalledWith(FORCE_REMOUNT, { storyId: 'button--primary' });

    await userEvent.click(canvas.getByRole('button', { name: 'View 3 interactions' }));
    await expect(args.openPanel).toHaveBeenCalledOnce();
  },
};

export const Failed: Story = {
  beforeEach: setPanelState({
    status: 'errored',
    interactionsCount: 1,
    hasException: true,
    controlStates: atTheEnd,
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Story status: Fail' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'View 1 interaction' })).toBeVisible();
  },
};

export const Running: Story = {
  beforeEach: setPanelState({ status: 'playing' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Story status: Runs' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'View interactions' })).toBeVisible();
  },
};

export const WithoutInteractions: Story = {
  beforeEach: setPanelState({ status: 'completed' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('This story has no interactions')).toBeVisible();
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument();
  },
};

/** The controls of the instrumenter don't reach a story in a composed Storybook. */
export const ComposedStory: Story = {
  parameters: { refId: 'icons' },
  beforeEach: setPanelState({ status: 'completed', interactionsCount: 2 }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('button')).toHaveLength(1);
    await expect(canvas.getByRole('button', { name: 'View 2 interactions' })).toBeVisible();
  },
};
