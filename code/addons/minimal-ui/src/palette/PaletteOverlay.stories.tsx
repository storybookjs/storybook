import React, { useEffect } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, screen, waitFor, within } from 'storybook/test';

import { writeStored } from '../storage.ts';
import { PaletteOverlay } from './PaletteOverlay.tsx';
import { setPaletteOpen } from './store.ts';

const component = (id: string, name: string, parent: string) => ({
  type: 'component',
  id,
  name,
  parent,
  importPath: `./src/${name}.stories.tsx`,
});

const entry = (type: 'story' | 'docs', id: string, name: string) => ({
  type,
  id,
  name,
  parent: id.split('--')[0],
  importPath: './src/Example.stories.tsx',
});

const index = {
  library: { type: 'root', id: 'library', name: 'Library' },
  button: component('button', 'Button', 'library'),
  'button--docs': entry('docs', 'button--docs', 'Docs'),
  'button--primary': entry('story', 'button--primary', 'Primary'),
  'button--secondary': entry('story', 'button--secondary', 'Secondary'),
  calendar: component('calendar', 'Calendar', 'library'),
  'calendar--month': entry('story', 'calendar--month', 'Month'),
  'calendar--week': entry('story', 'calendar--week', 'Week'),
};

const api = {
  selectStory: fn().mockName('api::selectStory'),
  jumpToStory: fn().mockName('api::jumpToStory'),
  jumpToSubtree: fn().mockName('api::jumpToSubtree'),
  toggleNav: fn().mockName('api::toggleNav'),
  togglePanel: fn().mockName('api::togglePanel'),
  setSelectedPanel: fn().mockName('api::setSelectedPanel'),
  openInEditor: fn().mockName('api::openInEditor'),
  getIsNavShown: () => false,
  getIsPanelShown: () => true,
  getIsFullscreen: () => false,
  getAddonsShortcuts: () => ({}),
  getElements: () => ({ controls: { title: () => null, experimental_name: 'Controls' } }),
  getShortcutKeys: () => ({
    nextStory: ['alt', 'ArrowRight'],
    prevStory: ['alt', 'ArrowLeft'],
    nextComponent: ['alt', 'ArrowDown'],
    prevComponent: ['alt', 'ArrowUp'],
    toggleNav: ['alt', 'S'],
    togglePanel: ['alt', 'A'],
    search: ['control', 'K'],
  }),
};

const state = {
  index,
  refs: {},
  storyId: 'button--primary',
  refId: undefined,
  viewMode: 'story',
  layout: { showToolbar: true },
};

const meta = {
  component: PaletteOverlay,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => {
      useEffect(() => () => setPaletteOpen(false), []);
      return (
        <ManagerContext.Provider value={{ api, state } as any}>
          <div style={{ height: 620 }}>
            <Story />
          </div>
        </ManagerContext.Provider>
      );
    },
  ],
  beforeEach: () => {
    writeStored('recent', ['button--primary', 'calendar--month', 'calendar--week']);
    setPaletteOpen(true);
    return () => writeStored('recent', []);
  },
} satisfies Meta<typeof PaletteOverlay>;

export default meta;
type Story = StoryObj<typeof meta>;

const getInput = () => screen.findByRole('combobox');

const getActiveOption = async () => {
  const id = (await getInput()).getAttribute('aria-activedescendant');
  return document.getElementById(id!);
};

export const BeforeTyping: Story = {
  play: async () => {
    await waitFor(async () => expect(await getInput()).toHaveFocus());
    const recent = screen.getByRole('group', { name: 'Recently opened' });
    await expect(within(recent).getAllByRole('option')).toHaveLength(2);
    await expect(await getActiveOption()).toHaveTextContent('Month');
  },
};

export const Searching: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), 'button');
    await expect(await getActiveOption()).toHaveTextContent('Button');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Documentation' })).toBeVisible()
    );
    await expect(screen.getByText('2 stories')).toBeVisible();
  },
};

export const OpensResultWithKeyboard: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), 'secondary{Enter}');
    await expect(api.selectStory).toHaveBeenCalledWith('button--secondary', undefined, {
      ref: undefined,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  },
};

export const MovesBetweenTilesAndCommands: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), '{ArrowRight}');
    await expect(await getActiveOption()).toHaveTextContent('Week');
    await userEvent.keyboard('{ArrowDown}');
    await expect(await getActiveOption()).toHaveTextContent('Go to next story');
    await userEvent.keyboard('{ArrowUp}');
    await expect(await getActiveOption()).toHaveTextContent('Month');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    await expect(await getActiveOption()).toHaveTextContent('Show sidebar');
  },
};

export const RunsCommand: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), 'open controls{Enter}');
    await expect(api.togglePanel).toHaveBeenCalledWith(true);
    await expect(api.setSelectedPanel).toHaveBeenCalledWith('controls');
  },
};

export const FilteredByKind: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('switch', { name: 'Doc' }));
    const options = screen.getAllByRole('option');
    await expect(options).toHaveLength(1);
    await expect(options[0]).toHaveTextContent('Docs');
  },
};

export const ClosesWithItsShortcut: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), '{Control>}k{/Control}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  },
};

export const NothingFound: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), 'zzzzz');
    await waitFor(() => expect(screen.getByText('No results found')).toBeVisible());
    await expect(screen.queryByRole('option')).not.toBeInTheDocument();
  },
};
