import React, { useEffect } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, screen, waitFor, within } from 'storybook/test';

import { writeStored } from '../storage.ts';
import { PaletteOverlay } from './PaletteOverlay.tsx';
import { setPaletteOpen } from './store.ts';

const component = (id: string, name: string, parent: string, children: string[]) => ({
  type: 'component',
  id,
  name,
  parent,
  children,
  importPath: `./src/${name}.stories.tsx`,
});

const entry = (type: 'story' | 'docs', id: string, name: string) => ({
  type,
  id,
  name,
  parent: id.split('--')[0],
  importPath: './src/Example.stories.tsx',
});

const folder = (id: string, name: string, parent: string, children: string[]) => ({
  type: 'group',
  id,
  name,
  parent,
  children,
});

const index = {
  library: {
    type: 'root',
    id: 'library',
    name: 'Library',
    children: ['button', 'calendar', 'forms'],
  },
  button: component('button', 'Button', 'library', [
    'button--docs',
    'button--primary',
    'button--secondary',
  ]),
  'button--docs': entry('docs', 'button--docs', 'Docs'),
  'button--primary': entry('story', 'button--primary', 'Primary'),
  'button--secondary': entry('story', 'button--secondary', 'Secondary'),
  calendar: component('calendar', 'Calendar', 'library', ['calendar--month', 'calendar--week']),
  'calendar--month': entry('story', 'calendar--month', 'Month'),
  'calendar--week': entry('story', 'calendar--week', 'Week'),
  forms: folder('forms', 'Forms', 'library', ['forms-dates', 'forms-text']),
  'forms-dates': folder('forms-dates', 'Dates', 'forms', ['datefield']),
  datefield: component('datefield', 'DateField', 'forms-dates', ['datefield--empty']),
  'datefield--empty': entry('story', 'datefield--empty', 'Empty'),
  'forms-text': folder('forms-text', 'Text', 'forms', ['textfield']),
  textfield: component('textfield', 'TextField', 'forms-text', ['textfield--error']),
  'textfield--error': entry(
    'story',
    'textfield--error',
    'With a validation message that is far too long for the width of its column'
  ),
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

const getColumn = (name: string) => within(screen.getByRole('listbox', { name }));

export const BeforeTyping: Story = {
  play: async () => {
    await waitFor(async () => expect(await getInput()).toHaveFocus());
    await expect(await getActiveOption()).toHaveTextContent('PrimaryOpen now');
    await expect(
      getColumn('Components in Library').getByRole('option', { name: 'Button 2 stories' })
    ).toHaveAttribute('aria-selected', 'true');
    await expect(getColumn('Stories in Button').getAllByRole('option')).toHaveLength(3);
  },
};

export const MovesBetweenColumns: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), '{ArrowLeft}');
    await expect(await getActiveOption()).toHaveTextContent('Button');
    await expect(await screen.findByText('Components in Library, 3 items')).toBeInTheDocument();
    await userEvent.keyboard('{ArrowRight}');
    await expect(await getActiveOption()).toHaveTextContent('Primary');
    await userEvent.keyboard('{ArrowLeft}{ArrowDown}{ArrowRight}{ArrowDown}');
    await expect(await getActiveOption()).toHaveTextContent('Week');
    await userEvent.keyboard('{Enter}');
    await expect(api.selectStory).toHaveBeenCalledWith('calendar--week', undefined, {
      ref: undefined,
    });
  },
};

export const DeepFolders: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), '{ArrowLeft}{End}{ArrowRight}{End}{ArrowRight}');
    await expect(getColumn('Components in Forms').getAllByRole('option')).toHaveLength(2);
    await expect(await getActiveOption()).toHaveTextContent('With a validation message');
    await waitFor(async () => expect(await getActiveOption()).toBeVisible());
  },
};

export const NarrowWindow: Story = {
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ userEvent }) => {
    await waitFor(async () => expect(await getActiveOption()).toBeVisible());
    await expect(screen.getAllByRole('listbox')).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Back from Button' }));
    await expect(await getInput()).toHaveFocus();
    await expect(await getActiveOption()).toHaveTextContent('Button');
    await expect(screen.getAllByRole('listbox')).toHaveLength(1);

    await userEvent.click(screen.getByRole('option', { name: 'Calendar 2 stories' }));
    await expect(screen.getByRole('button', { name: 'Back from Calendar' })).toBeVisible();
    await expect(getColumn('Stories in Calendar').getAllByRole('option')).toHaveLength(2);
    await userEvent.click(screen.getByRole('option', { name: 'Week' }));
    await expect(api.selectStory).toHaveBeenCalledWith('calendar--week', undefined, {
      ref: undefined,
    });
  },
};

export const RecentlyOpened: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), '{Home}{Home}');
    await expect(await getActiveOption()).toHaveTextContent('Recently opened');
    await userEvent.keyboard('{ArrowRight}');
    await expect(getColumn('Recently opened').getAllByRole('option')).toHaveLength(2);
    await expect(await getActiveOption()).toHaveTextContent('MonthCalendar');
  },
};

export const RunsListedCommand: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('option', { name: 'Commands' }));
    await userEvent.click(getColumn('Commands').getByRole('option', { name: /^Show sidebar/ }));
    await expect(api.toggleNav).toHaveBeenCalled();
  },
};

export const OpensPressedStory: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('option', { name: 'Calendar 2 stories' }));
    await expect(api.selectStory).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('option', { name: 'Month' }));
    await expect(api.selectStory).toHaveBeenCalledWith('calendar--month', undefined, {
      ref: undefined,
    });
  },
};

export const ShowsWhereResultIs: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(await getInput(), 'week');
    await expect(screen.getByRole('listbox', { name: 'Results' })).toBeInTheDocument();
    await userEvent.keyboard('{Backspace>4/}');
    await expect(await getActiveOption()).toHaveTextContent('Week');
    await expect(getColumn('Stories in Calendar').getAllByRole('option')).toHaveLength(2);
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
