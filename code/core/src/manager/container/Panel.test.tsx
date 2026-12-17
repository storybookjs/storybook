// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import React from 'react';

import { STORY_PREPARED, STORY_UNCHANGED } from '../../core-events/index.ts';
import { type Theme, ThemeProvider, ensure, themes } from 'storybook/theming/emotion';

import Panel from './Panel.tsx';

const mocks = vi.hoisted(() => {
  const channelHandlers: Record<string, (data?: unknown) => void> = {};
  const getCurrentStoryData = vi.fn<() => unknown>();
  const getElements = vi.fn<() => unknown>();
  const getSelectedPanel = vi.fn<() => string | null>(() => null);
  const shortcuts = {};
  return {
    channelHandlers,
    getCurrentStoryData,
    getElements,
    getSelectedPanel,
    // One object for the lifetime of the manager, as the real API is.
    api: {
      getCurrentStoryData,
      getElements,
      getSelectedPanel,
      getShortcutKeys: () => shortcuts,
      setSelectedPanel: () => {},
    },
  };
});

vi.mock('storybook/manager-api', () => ({
  useChannel: (handlers: Record<string, (data?: unknown) => void>) => {
    Object.assign(mocks.channelHandlers, handlers);
  },
  useStorybookApi: () => mocks.api,
  useStorybookState: () => ({ layout: { panelPosition: 'bottom' } }),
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

  it('takes the story a frame still shows, which it does not prepare again', () => {
    renderPanel();
    prepareStory({ type: 'story', id: 'other', parameters: {} });
    expect(tabTitles()).not.toContain('Flagged');

    act(() => {
      mocks.getCurrentStoryData.mockReturnValue({
        type: 'story',
        id: 'shown',
        prepared: true,
        parameters: { flag: { enabled: true } },
      });
      mocks.channelHandlers[STORY_UNCHANGED]?.();
    });

    expect(tabTitles()).toContain('Flagged');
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

  // A composed Storybook renders its story while the manager is still fetching its index, so the
  // one STORY_PREPARED for a directly loaded story finds no entry.
  it('re-renders every panel when a story prepared earlier gets its entry', () => {
    const storyReadingPanel = {
      title: 'Story',
      render: () => (
        <output>
          {(mocks.getCurrentStoryData() as { id?: string } | undefined)?.id ?? 'none'}
        </output>
      ),
    };
    mocks.getElements.mockReturnValue({ 'storybook/internal/story': storyReadingPanel });
    const { rerender } = renderPanel();

    prepareStory(undefined);
    expect(screen.getByRole('status').textContent).toBe('none');

    mocks.getCurrentStoryData.mockReturnValue({
      type: 'story',
      id: 'late',
      prepared: true,
      parameters: {},
    });
    rerender(
      <ThemeProvider theme={theme}>
        <Panel />
      </ThemeProvider>
    );

    expect(screen.getByRole('status').textContent).toBe('late');
  });

  it('keeps the panels of the previous story until the next one is prepared', () => {
    const storyReadingPanel = {
      title: 'Story',
      render: () => (
        <output>
          {(mocks.getCurrentStoryData() as { id?: string } | undefined)?.id ?? 'none'}
        </output>
      ),
    };
    mocks.getElements.mockReturnValue({
      'storybook/internal/story': storyReadingPanel,
      'storybook/internal/flagged': flaggedPanel,
    });
    const { rerender } = renderPanel();
    prepareStory({ type: 'story', id: 'first', prepared: true, parameters: {} });
    expect(tabTitles()).toEqual(['Story']);

    mocks.getCurrentStoryData.mockReturnValue({
      type: 'story',
      id: 'second',
      prepared: true,
      parameters: { flag: { enabled: true } },
    });
    rerender(
      <ThemeProvider theme={theme}>
        <Panel />
      </ThemeProvider>
    );
    expect(tabTitles()).toEqual(['Story']);

    prepareStory({
      type: 'story',
      id: 'second',
      prepared: true,
      parameters: { flag: { enabled: true } },
    });
    expect(tabTitles()).toEqual(['Story', 'Flagged']);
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
});
