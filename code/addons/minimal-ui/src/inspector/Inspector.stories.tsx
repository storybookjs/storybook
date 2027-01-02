import React, { type FC, useEffect, useState } from 'react';

import { Button } from 'storybook/internal/components';
import type {
  Addon_BaseType,
  Addon_Collection,
  Addon_PanelSummaryProps,
} from 'storybook/internal/types';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext, types } from 'storybook/manager-api';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';

import { INSPECTOR_ID } from '../constants.ts';
import { Inspector } from './Inspector.tsx';

const onMount = fn().mockName('onMount');

const Counter = () => {
  const [count, setCount] = useState(0);
  useEffect(() => onMount(), []);
  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      Clicked {count} times
    </button>
  );
};

const ChecksSummary: FC<Addon_PanelSummaryProps> = ({ openPanel }) => (
  <>
    <div>No problems found</div>
    <Button ariaLabel={false} variant="ghost" padding="none" onClick={openPanel}>
      View all checks
    </Button>
  </>
);

const panels: Addon_Collection<Addon_BaseType> = {
  counter: { type: types.PANEL, title: 'Counter', render: () => <Counter /> },
  checks: {
    type: types.PANEL,
    title: 'Checks',
    experimental_summary: ChecksSummary,
    render: () => <div>Every check in full</div>,
  },
  named: {
    type: types.PANEL,
    title: () => (
      <div>
        Named <span>3</span>
      </div>
    ),
    render: () => <div>A panel whose title is a component</div>,
  },
};

const BrokenPanel = () => {
  throw new Error('This panel is broken on purpose');
};

const story = {
  type: 'story',
  id: 'button--primary',
  name: 'Primary',
  parent: 'button',
  importPath: './src/Button.stories.tsx',
};
const docs = { type: 'docs', id: 'button--docs', name: 'Docs', parent: 'button' };

const api = {
  getCurrentStoryData: () => story,
  openInEditor: fn().mockName('api::openInEditor'),
  selectStory: fn().mockName('api::selectStory'),
};

const state = { index: { [story.id]: story, [docs.id]: docs }, refs: {}, refId: undefined };

const meta = {
  component: Inspector,
  parameters: { layout: 'fullscreen' },
  args: {
    panels,
    selectedPanel: undefined,
    onSelectPanel: fn(),
    panelPosition: 'right',
    tools: null,
  },
  decorators: [
    (Story, { args }) => (
      <ManagerContext.Provider value={{ api, state } as any}>
        <div style={{ width: args.panelPosition === 'right' ? 400 : 1100, height: 500 }}>
          <Story />
        </div>
      </ManagerContext.Provider>
    ),
  ],
  render: function Render(args) {
    const [selectedPanel, onSelectPanel] = useState(args.selectedPanel);
    return <Inspector {...args} selectedPanel={selectedPanel} onSelectPanel={onSelectPanel} />;
  },
  beforeEach: () => {
    Object.keys(panels).forEach((id) =>
      sessionStorage.removeItem(`useCollapsible:${INSPECTOR_ID}/${id}`)
    );
  },
} satisfies Meta<typeof Inspector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnTheRight: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('tab')).toHaveLength(1);
    await expect(canvas.getByText('Button.stories.tsx')).toBeVisible();
    await expect(canvas.getByText('No problems found')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Counter' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  },
};

export const AtTheBottom: Story = {
  args: { panelPosition: 'bottom' },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Inspector',
      'Counter',
      'Checks',
      'Named 3',
    ]);
  },
};

export const KeepsPanelStateBetweenPlaces: Story = {
  args: { panelPosition: 'bottom' },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Counter' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Clicked 0 times' }));

    await userEvent.click(canvas.getByRole('tab', { name: 'Counter' }));
    await expect(await canvas.findByRole('button', { name: 'Clicked 1 times' })).toBeVisible();

    await userEvent.click(canvas.getByRole('tab', { name: 'Inspector' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Clicked 1 times' }));
    await expect(canvas.getByRole('button', { name: 'Clicked 2 times' })).toBeVisible();
    await expect(onMount).toHaveBeenCalledOnce();
  },
};

export const OpensPanelFromSummary: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'View all checks' }));
    await expect(await canvas.findByText('Every check in full')).toBeVisible();
    await expect(canvas.getByRole('tab', { name: 'Checks' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  },
};

export const OpensPanelFromMenu: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Addon panel/ }));
    const menu = await screen.findByRole('listbox');
    await userEvent.click(within(menu).getByRole('option', { name: 'Named' }));
    await waitFor(() =>
      expect(canvas.getByText('A panel whose title is a component')).toBeVisible()
    );
  },
};

export const WithBrokenPanel: Story = {
  args: {
    selectedPanel: 'broken',
    panels: { broken: { type: types.PANEL, title: 'Broken', render: BrokenPanel }, ...panels },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('This addon has errors')).toBeVisible();
    await userEvent.click(canvas.getByRole('tab', { name: 'Inspector' }));
    await expect(await canvas.findByText('No problems found')).toBeVisible();
  },
};

export const WithoutPanels: Story = {
  args: { panels: {} },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Button.stories.tsx')).toBeVisible();
  },
};
