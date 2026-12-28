import React, { useEffect, useState } from 'react';

import { Addon_TypesEnum } from 'storybook/internal/types';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { type Combo, ManagerContext } from 'storybook/manager-api';
import { expect, waitFor } from 'storybook/test';

import { STORY_PREPARED, STORY_UNCHANGED } from '../../core-events/index.ts';
import { LayoutProvider } from '../components/layout/LayoutProvider.tsx';
import { defaultShortcuts } from '../settings/defaultShortcuts.tsx';
import Panel from './Panel.tsx';

type Listener = () => void;

/** A manager API with only what the container reads, and a story the play function sets. */
const createManager = () => {
  const listeners = new Map<string, Set<Listener>>();
  const stateListeners = new Set<Listener>();
  let story: unknown;

  const api = {
    getCurrentStoryData: () => story,
    getElements: () => ({
      story: {
        type: Addon_TypesEnum.PANEL,
        title: 'Story',
        render: () => (
          <output key="story">{(story as { id?: string } | undefined)?.id ?? 'none'}</output>
        ),
      },
      flagged: {
        type: Addon_TypesEnum.PANEL,
        title: 'Flagged',
        paramKey: 'flag',
        render: () => null,
        disabled: (parameters?: Record<string, { enabled?: boolean }>) =>
          !parameters?.flag?.enabled,
      },
    }),
    getSelectedPanel: () => 'story',
    setSelectedPanel: () => {},
    getShortcutKeys: () => defaultShortcuts,
    on: (type: string, listener: Listener) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    off: (type: string, listener: Listener) => {
      listeners.get(type)?.delete(listener);
    },
    emit: (type: string) => listeners.get(type)?.forEach((listener) => listener()),
  };

  return {
    api,
    /** Changes the entry without an event; `render` re-renders the manager as a state change does. */
    setStory: (next: unknown, { render = false } = {}) => {
      story = next;
      if (render) {
        stateListeners.forEach((listener) => listener());
      }
    },
    prepare: (next: unknown) => {
      story = next;
      api.emit(STORY_PREPARED);
    },
    onStateChange: (listener: Listener) => {
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },
  };
};

let manager = createManager();

const Manager = () => {
  const [state, setState] = useState({ layout: { panelPosition: 'bottom' }, changes: 0 });
  useEffect(
    () =>
      manager.onStateChange(() =>
        setState((current) => ({ ...current, changes: current.changes + 1 }))
      ),
    []
  );
  return (
    <ManagerContext.Provider value={{ api: manager.api, state } as unknown as Combo}>
      <LayoutProvider>
        <div data-state-changes={state.changes} style={{ position: 'relative', height: 200 }}>
          <Panel />
        </div>
      </LayoutProvider>
    </ManagerContext.Provider>
  );
};

const tabTitles = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll('[role="tab"]')).map((tab) => tab.textContent);

const meta = {
  title: 'Addon Panel',
  component: Panel,
  render: () => <Manager />,
  beforeEach: () => {
    manager = createManager();
  },
} satisfies Meta<typeof Panel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AllAddons = () => <div>By default all addon panels are rendered</div>;

/*
TODO: this story currently breaks the whole Storybook UI (including the manager).
Current findings:
- Only happens when actions below are disabled, not when a11y is.
- Is related to panels and addon tabs.
- Commenting out code/ui/components/src/tabs/tabs.tsx#L186 fixes the issue.
- ... this line: {list.map(({ id, active, render }) => render({ key: id, active }))}
- The error is most likely the shenanigans we do at code/ui/components/src/tabs/tabs.tsx#childrenToList

export const FilteredAddons = () => <div>By default all addon panels are rendered</div>;
FilteredAddons.parameters = {
  a11y: { disable: true },
  actions: { disable: true },
};
*/

const flagged = { flag: { enabled: true } };

export const TakesTheStoryAFrameStillShows: Story = {
  play: async ({ canvasElement }) => {
    manager.prepare({ type: 'story', id: 'other', prepared: true, parameters: {} });
    await waitFor(() => expect(tabTitles(canvasElement)).toEqual(['Story']));

    manager.setStory({ type: 'story', id: 'shown', prepared: true, parameters: flagged });
    manager.api.emit(STORY_UNCHANGED);

    await waitFor(() => expect(tabTitles(canvasElement)).toEqual(['Story', 'Flagged']));
  },
};

export const TakesAStoryPreparedBeforeItsEntry: Story = {
  play: async ({ canvasElement }) => {
    manager.prepare(undefined);
    await waitFor(() => expect(canvasElement.querySelector('output')).toHaveTextContent('none'));

    manager.setStory(
      { type: 'story', id: 'late', prepared: true, parameters: flagged },
      { render: true }
    );

    await waitFor(() => expect(canvasElement.querySelector('output')).toHaveTextContent('late'));
    expect(tabTitles(canvasElement)).toEqual(['Story', 'Flagged']);
  },
};

export const KeepsThePanelsOfAStoryUntilTheNextIsPrepared: Story = {
  play: async ({ canvasElement }) => {
    manager.prepare({ type: 'story', id: 'first', prepared: true, parameters: {} });
    await waitFor(() => expect(tabTitles(canvasElement)).toEqual(['Story']));

    const second = { type: 'story', id: 'second', prepared: true, parameters: flagged };
    manager.setStory(second, { render: true });
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-state-changes="1"]')).toBeInTheDocument()
    );
    expect(tabTitles(canvasElement)).toEqual(['Story']);

    manager.prepare(second);
    await waitFor(() => expect(tabTitles(canvasElement)).toEqual(['Story', 'Flagged']));
  },
};
