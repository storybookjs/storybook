// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import React from 'react';

import { STORY_PREPARED } from '../../core-events/index.ts';
import { type Theme, ThemeProvider, ensure, themes } from 'storybook/theming/emotion';

import Panel from './Panel.tsx';

const mocks = vi.hoisted(() => {
  const channelHandlers: Record<string, (data?: unknown) => void> = {};
  return {
    channelHandlers,
    getCurrentStoryData: vi.fn<() => unknown>(),
    getElements: vi.fn<() => unknown>(),
    getPanelViews: vi.fn<() => unknown>(),
    state: { layout: { panelPosition: 'bottom' }, selectedPanel: undefined as string | undefined },
    getSelectedPanel: vi.fn<() => string | null>(() => null),
  };
});

vi.mock('storybook/manager-api', () => ({
  useChannel: (handlers: Record<string, (data?: unknown) => void>) => {
    Object.assign(mocks.channelHandlers, handlers);
  },
  useStorybookApi: () => ({
    getCurrentStoryData: mocks.getCurrentStoryData,
    getElements: (type: string) =>
      type === 'panel-view' ? mocks.getPanelViews() : mocks.getElements(),
    getSelectedPanel: mocks.getSelectedPanel,
    getShortcutKeys: () => ({}),
    setSelectedPanel: () => {},
  }),
  useStorybookState: () => mocks.state,
}));

// Generic fixtures exercise the container's filtering contract without tying
// the tests to an internal demo addon.
const flaggedPanel = {
  title: 'Flagged',
  paramKey: 'flag',
  render: () => null,
  disabled: (parameters: Record<string, unknown> | undefined) =>
    !(parameters?.flag as { enabled?: boolean } | undefined)?.enabled,
};
const staticallyDisabledPanel = { title: 'Disabled', render: () => null, disabled: true };
const plainPanel = { title: 'Plain', render: () => null };

const prepareStory = (story: unknown) => {
  mocks.getCurrentStoryData.mockReturnValue(story);
  act(() => {
    mocks.channelHandlers[STORY_PREPARED]?.();
  });
};

// Tab titles from the real AddonPanel's DOM. Asserted via DOM presence rather
// than role queries: happy-dom computes StatelessTab as display:none, which
// excludes it from the accessibility tree that getByRole matches against.
const tabTitles = () =>
  Array.from(document.querySelectorAll('[role="tab"]')).map((el) => el.textContent);
const selectedTabTitles = () =>
  Array.from(document.querySelectorAll('[role="tab"][aria-selected="true"]')).map(
    (el) => el.textContent
  );

const theme: Theme = ensure(themes.light);
const renderPanel = () =>
  render(
    <ThemeProvider theme={theme}>
      <Panel />
    </ThemeProvider>
  );

describe('Panel container', () => {
  beforeEach(() => {
    mocks.getCurrentStoryData.mockReturnValue(undefined);
    mocks.getSelectedPanel.mockReturnValue(null);
    mocks.getPanelViews.mockReturnValue({});
    mocks.state.selectedPanel = undefined;
    mocks.getElements.mockReturnValue({
      'storybook/internal/flagged': flaggedPanel,
      'storybook/internal/static': staticallyDisabledPanel,
      'storybook/internal/plain': plainPanel,
    });
  });

  afterEach(() => {
    cleanup();
    mocks.channelHandlers = {};
  });

  it('hides panels disabled for undefined parameters before a story is prepared, keeps others', () => {
    renderPanel();

    expect(tabTitles()).toEqual(['Plain']);
    // The "Storybook add-ons" empty state means "no addons installed", not
    // "story loading": surviving panels must be visible and mounted from boot.
    expect(screen.queryByText('Storybook add-ons')).toBeNull();
  });

  it('hides the parameter-gated panel for a prepared story without flag parameters', () => {
    renderPanel();

    prepareStory({ type: 'story', parameters: {} });

    expect(tabTitles()).toContain('Plain');
    expect(tabTitles()).not.toContain('Flagged');
  });

  it('shows the parameter-gated panel for a prepared story with flag enabled', () => {
    renderPanel();

    prepareStory({ type: 'story', parameters: { flag: { enabled: true } } });

    expect(tabTitles()).toContain('Flagged');
  });

  // The Controls panel, and third-party panels like it, read the current story through the API
  // in their render function rather than through a hook. They see a prepared story only because
  // the container re-renders every panel on STORY_PREPARED.
  it('re-renders every panel when a story is prepared', () => {
    const storyReadingPanel = {
      title: 'Story',
      render: () => (
        <output>
          {(mocks.getCurrentStoryData() as { id?: string } | undefined)?.id ?? 'none'}
        </output>
      ),
    };
    mocks.getElements.mockReturnValue({ 'storybook/internal/story': storyReadingPanel });
    renderPanel();

    expect(screen.getByRole('status').textContent).toBe('none');

    prepareStory({ type: 'story', id: 'first', parameters: {} });
    expect(screen.getByRole('status').textContent).toBe('first');

    prepareStory({ type: 'story', id: 'second', parameters: {} });
    expect(screen.getByRole('status').textContent).toBe('second');
  });

  it('selects the first visible panel when the selected panel is disabled for the story', () => {
    mocks.getElements.mockReturnValue({
      'storybook/internal/flagged': flaggedPanel,
      'storybook/internal/plain': { title: 'Plain', render: () => <output>plain</output> },
      'storybook/internal/other': { title: 'Other', render: () => <div>other</div> },
    });
    mocks.getSelectedPanel.mockReturnValue('storybook/internal/flagged');
    renderPanel();

    prepareStory({ type: 'story', parameters: {} });

    expect(selectedTabTitles()).toEqual(['Plain']);
    expect(screen.getByRole('status').textContent).toBe('plain');
  });

  it('keeps statically disabled panels hidden before and after a story is prepared', () => {
    renderPanel();

    expect(tabTitles()).not.toContain('Disabled');

    prepareStory({ type: 'story', parameters: {} });

    expect(tabTitles()).not.toContain('Disabled');
    expect(tabTitles()).toContain('Plain');
  });

  it('replaces the tabs with the first registered panel view', () => {
    const view = vi.fn(({ panels }) => <output>{Object.keys(panels).join()}</output>);
    mocks.getPanelViews.mockReturnValue({
      first: { id: 'first', render: view },
      second: { id: 'second', render: () => <div>second</div> },
    });
    mocks.state.selectedPanel = 'not-a-panel';
    renderPanel();

    expect(tabTitles()).toEqual([]);
    expect(screen.getByRole('status').textContent).toBe('storybook/internal/plain');
    expect(screen.queryByText('second')).toBeNull();
    expect(view.mock.calls[0][0]).toMatchObject({
      selectedPanel: 'not-a-panel',
      panelPosition: 'bottom',
    });
  });

  it('shows the tabs when the panel view throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getPanelViews.mockReturnValue({
      broken: {
        id: 'broken',
        render: () => {
          throw new Error('broken view');
        },
      },
    });
    renderPanel();

    expect(tabTitles()).toEqual(['Plain']);
  });
});
