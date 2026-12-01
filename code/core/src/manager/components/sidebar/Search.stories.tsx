import React from 'react';

import type { Decorator } from '@storybook/react-vite';

import { PRELOAD_ENTRIES } from 'storybook/internal/core-events';
import type { API_LeafEntry, API_Provider, StoryIndex } from 'storybook/internal/types';

import type { API, State } from 'storybook/manager-api';
import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';

import { destroyAnnouncer } from '@react-aria/live-announcer';

import preview from '../../../../../.storybook/preview.tsx';
import { transformStoryIndexToStoriesHash } from '../../../manager-api/lib/stories.ts';
import { defaultShortcuts } from '../../settings/defaultShortcuts.tsx';
import { LayoutProvider } from '../layout/LayoutProvider.tsx';
import { MobileMenuDrawer } from '../mobile/navigation/MobileMenuDrawer.tsx';
import { IconSymbols } from './IconSymbols.tsx';
import { Search } from './Search.tsx';
import type { SearchProps } from './Search.tsx';
import { SearchResults } from './SearchResults.tsx';
import { noResults } from './SearchResults.stories.tsx';
import { DEFAULT_REF_ID } from './Sidebar.tsx';
import { index } from './mockdata.large.ts';

const refId = DEFAULT_REF_ID;
const data = { [refId]: { id: refId, url: '/', index, previewInitialized: true, allStatuses: {} } };
const dataset = { hash: data, entries: Object.entries(data) };
const lastViewed = Object.values(index)
  .filter((item, i) => item.type === 'story' && i % 20 === 0)
  .map((story) => ({ storyId: story.id, refId }));
const recentlyOpened = [
  'emails-buildnotification--with-changes',
  'emails-introduction',
  'webapp-components-radar--radar',
  'tooltip-tooltipbuildlist--default',
].map((storyId) => ({ storyId, refId }));

const composedData = {
  ...data,
  composed: {
    id: 'composed',
    title: 'Composed',
    url: '/composed',
    index,
    previewInitialized: true,
    allStatuses: {},
  },
};
const composedDataset = { hash: composedData, entries: Object.entries(composedData) };

const selectStory = fn().mockName('api::selectStory');
const emit = fn().mockName('api::emit');
const clearLastViewed = fn().mockName('clearLastViewed');

const withApi: Decorator = (storyFn) => (
  <ManagerContext.Provider
    value={
      {
        api: {
          getShortcutKeys: () => ({ search: ['/'] }),
          selectStory,
          resolveStory: (storyId: string) => index[storyId],
          resolveLeafEntry: (storyId: string) => index[storyId],
          emit,
        },
      } as unknown as React.ContextType<typeof ManagerContext>
    }
  >
    {storyFn()}
  </ManagerContext.Provider>
);

const renderOpenResults: SearchProps['children'] = ({
  query,
  results,
  isRecentlyOpened,
  isSearchResultRendered,
  closeMenu,
  getMenuProps,
  getItemProps,
  highlightedIndex,
}) =>
  isSearchResultRendered ? (
    <SearchResults
      query={query}
      results={results}
      isRecentlyOpened={isRecentlyOpened}
      closeMenu={closeMenu}
      getMenuProps={getMenuProps}
      getItemProps={getItemProps}
      highlightedIndex={highlightedIndex}
      clearLastViewed={clearLastViewed}
    />
  ) : null;

const meta = preview.meta({
  component: Search,
  title: 'Sidebar/Search',
  parameters: { layout: 'fullscreen' },
  globals: { sb_theme: 'side-by-side' },
  decorators: [
    (storyFn) => (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding: 20,
          maxWidth: '230px',
        }}
      >
        <IconSymbols />
        {storyFn()}
      </div>
    ),
  ],
});
export default meta;

const baseProps: Omit<SearchProps, 'children'> = {
  dataset,
  lastViewed: [],
};

export const Simple = meta.story(() => <Search {...baseProps}>{() => null}</Search>);

export const FilledIn = meta.story(() => (
  <Search {...baseProps} initialQuery="Foo bar">
    {() => <SearchResults {...noResults} />}
  </Search>
));

const nestedEntries: StoryIndex['entries'] = {
  'custom-guide--docs': {
    type: 'docs',
    id: 'custom-guide--docs',
    title: 'Components/Button/Guide',
    name: 'Docs',
    importPath: './guide.mdx',
    storiesImports: [],
  },
  'components-button-icon--primary': {
    type: 'story',
    subtype: 'story',
    id: 'components-button-icon--primary',
    title: 'Components/Button/Icon',
    name: 'Primary',
    importPath: './icon.stories.ts',
  },
  'components-button--docs': {
    type: 'docs',
    id: 'components-button--docs',
    title: 'Components/Button',
    name: 'Docs',
    importPath: './button.stories.ts',
    storiesImports: [],
  },
  'components-button--primary': {
    type: 'story',
    subtype: 'story',
    id: 'components-button--primary',
    title: 'Components/Button',
    name: 'Primary',
    importPath: './button.stories.ts',
  },
};
const provider = { getConfig: () => ({}) } as API_Provider<API>;
const nestedIndex = transformStoryIndexToStoriesHash(
  { v: 5, entries: nestedEntries },
  { provider, docsOptions: {}, filters: {}, allStatuses: {} }
);
// The entry that selecting each component opens, as the stories API resolves it
const openedEntryIds: Record<string, string> = {
  'components-button': 'components-button--docs',
  'components-button-icon': 'components-button-icon--primary',
};
const selectNestedStory = fn().mockName('api::selectStory');
const emitNested = fn().mockName('api::emit');
const nestedApi: Partial<API> = {
  selectStory: selectNestedStory,
  resolveStory: (id) => nestedIndex[id],
  resolveLeafEntry: (id) => nestedIndex[openedEntryIds[id] ?? id] as API_LeafEntry,
  emit: emitNested,
  getShortcutKeys: () => defaultShortcuts,
};

export const ComponentWithSubcomponents = meta.story({
  // A single canvas keeps keyboard focus and searchbox queries unambiguous.
  globals: { sb_theme: 'light' },
  beforeEach: () => {
    selectNestedStory.mockClear();
    emitNested.mockClear();
  },
  decorators: [
    (Story) => (
      <ManagerContext.Provider
        value={{
          api: nestedApi as API,
          state: { index: nestedIndex } as State,
        }}
      >
        <Story />
      </ManagerContext.Provider>
    ),
  ],
  render: () => {
    const ref = {
      id: refId,
      url: '/',
      index: nestedIndex,
      previewInitialized: true,
      allStatuses: {},
    };

    return (
      <Search
        dataset={{ hash: { [refId]: ref }, entries: [[refId, ref]] }}
        lastViewed={[]}
        initialQuery="Button"
      >
        {({
          query,
          results,
          isRecentlyOpened,
          closeMenu,
          getMenuProps,
          getItemProps,
          highlightedIndex,
        }) => (
          <SearchResults
            query={query}
            results={results}
            isRecentlyOpened={isRecentlyOpened}
            closeMenu={closeMenu}
            getMenuProps={getMenuProps}
            getItemProps={getItemProps}
            highlightedIndex={highlightedIndex}
          />
        )}
      </Search>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('searchbox');
    await userEvent.click(input);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-id="components-button"]')).toBeInTheDocument()
    );
    await userEvent.click(canvasElement.querySelector('[data-id="components-button"]')!);
    await expect(selectNestedStory).toHaveBeenLastCalledWith('components-button', undefined, {
      ref: false,
      scrollTo: undefined,
    });

    selectNestedStory.mockClear();
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, 'Icon');
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() =>
      expect(canvas.getByRole('option', { selected: true })).toHaveAttribute(
        'data-id',
        'components-button-icon'
      )
    );
    await userEvent.keyboard('{Enter}');
    await expect(selectNestedStory).toHaveBeenLastCalledWith('components-button-icon', undefined, {
      ref: false,
      scrollTo: undefined,
    });

    selectNestedStory.mockClear();
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, 'Button');
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() =>
      expect(canvas.getByRole('option', { selected: true })).toHaveAttribute(
        'data-id',
        'components-button'
      )
    );
    await userEvent.keyboard('{Enter}');
    await expect(selectNestedStory).toHaveBeenLastCalledWith('components-button', undefined, {
      ref: false,
      scrollTo: undefined,
    });
  },
});

export const SubcomponentResults = ComponentWithSubcomponents.extend({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('searchbox'));

    const resultIds = () =>
      canvas.getAllByRole('option').map((option) => option.getAttribute('data-id'));

    // Subcomponents and hoisted nested docs are their own results, but the component's own
    // entries are folded into the component result.
    await waitFor(() =>
      expect(resultIds()).toEqual(
        expect.arrayContaining([
          'components-button',
          'components-button-icon',
          'custom-guide--docs',
        ])
      )
    );
    await expect(resultIds()).not.toContain('components-button--docs');
    await expect(resultIds()).not.toContain('components-button--primary');
    await expect(resultIds()).not.toContain('components-button-icon--primary');
  },
});

export const PreloadsTheEntryThatSelectingOpens = ComponentWithSubcomponents.extend({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const preload = (id: string) => [
      PRELOAD_ENTRIES,
      { ids: [id], source: 'search', options: { target: refId } },
    ];
    // The first entry under Button is the hoisted Guide docs, which selecting Button does not open
    const notOpened = [PRELOAD_ENTRIES, expect.objectContaining({ ids: ['custom-guide--docs'] })];

    await userEvent.click(canvas.getByRole('searchbox'));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() =>
      expect(canvas.getByRole('option', { selected: true })).toHaveAttribute(
        'data-id',
        'components-button'
      )
    );
    await waitFor(() =>
      expect(emitNested).toHaveBeenCalledWith(...preload('components-button--docs'))
    );

    emitNested.mockClear();
    await userEvent.hover(canvasElement.querySelector('[data-id="components-button"]')!);
    await expect(emitNested).toHaveBeenCalledWith(...preload('components-button--docs'));
    await expect(emitNested).not.toHaveBeenCalledWith(...notOpened);
  },
});

export const LastViewed = meta.story({
  render: () => (
    <Search {...baseProps} lastViewed={lastViewed}>
      {({
        query,
        results,
        isRecentlyOpened,
        closeMenu,
        getMenuProps,
        getItemProps,
        highlightedIndex,
      }) => (
        <SearchResults
          query={query}
          results={results}
          isRecentlyOpened={isRecentlyOpened}
          closeMenu={closeMenu}
          getMenuProps={getMenuProps}
          getItemProps={getItemProps}
          highlightedIndex={highlightedIndex}
        />
      )}
    </Search>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('option')).toHaveLength(50);
  },
});

const escapeAbove = fn().mockName('escapeAbove');

/**
 * Escape never leaves the field: with a query it clears the query, with an empty field it hands
 * focus to the explorer. Only an Escape from the explorer reaches the ancestors, where the mobile
 * menu drawer closes on it. Without this ladder the drawer closed on the first press, or kept the
 * focus trapped in the empty field (the drawer's focus scope returns it there after a blur).
 */
export const EscapeWithQueryStaysInSearch = meta.story({
  render: () => (
    <div
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          escapeAbove();
        }
      }}
    >
      <Search {...baseProps} initialQuery="Foo">
        {() => null}
      </Search>
    </div>
  ),
  play: async ({ canvasElement }) => {
    escapeAbove.mockClear();
    const input = within(canvasElement).getByRole('searchbox');
    await userEvent.click(input);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(input).toHaveValue(''));
    expect(escapeAbove).not.toHaveBeenCalled();

    const explorer = canvasElement.querySelector('#storybook-explorer-menu');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(explorer).toHaveFocus());
    expect(escapeAbove).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(escapeAbove).toHaveBeenCalledOnce());
  },
});

/**
 * Fuse matches fuzzily, and matches each space-separated token of the query on its own. A name that
 * contains the query or one of its tokens highlights those occurrences only. A name that Fuse only
 * matched fuzzily, such as through a typo, keeps the ranges Fuse reports.
 */
export const HighlightsSearchResults = meta.story({
  render: () => (
    <Search {...baseProps} initialQuery="buid error">
      {({
        query,
        results,
        isRecentlyOpened,
        closeMenu,
        getMenuProps,
        getItemProps,
        highlightedIndex,
      }) => (
        <SearchResults
          query={query}
          results={results}
          isRecentlyOpened={isRecentlyOpened}
          closeMenu={closeMenu}
          getMenuProps={getMenuProps}
          getItemProps={getItemProps}
          highlightedIndex={highlightedIndex}
        />
      )}
    </Search>
  ),
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole('searchbox');
    const findTitles = (name: string) =>
      waitFor(() => {
        const titles = [...canvasElement.querySelectorAll('.search-result-item--label')]
          .map((label) => label.firstElementChild)
          .filter((title) => title?.textContent === name);
        expect(titles.length).toBeGreaterThan(0);
        return titles;
      });
    const highlightsOf = (title: Element | null) =>
      [...(title?.querySelectorAll('mark') ?? [])].map((mark) => mark.textContent);

    await userEvent.click(input);
    (await findTitles('Build Error')).forEach((title) =>
      expect(highlightsOf(title)).toEqual(['Error'])
    );

    await userEvent.clear(input);
    await userEvent.type(input, 'onbording');
    (await findTitles('Default Onboarding')).forEach((title) =>
      expect(highlightsOf(title).length).toBeGreaterThan(0)
    );
  },
});

export const ShortcutsDisabled = meta.story(() => (
  <Search {...baseProps} enableShortcuts={false}>
    {() => null}
  </Search>
));

export const CustomShortcuts = meta.story({
  render: () => <Search {...baseProps}>{() => null}</Search>,
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider
        value={
          {
            api: {
              getShortcutKeys: () => ({ search: ['control', 'shift', 's'] }),
            } as API,
          } as any
        }
      >
        {storyFn()}
      </ManagerContext.Provider>
    ),
  ],
});

export const RecentlyOpened = meta.story({
  decorators: [withApi],
  beforeEach: () => {
    destroyAnnouncer();
  },
  render: () => (
    <Search {...baseProps} lastViewed={recentlyOpened}>
      {renderOpenResults}
    </Search>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('switch', { name: 'Recently opened' });
    await expect(toggle).not.toBeChecked();
    await expect(canvas.queryByRole('option')).not.toBeInTheDocument();
    await expect(canvas.getByText('/')).not.toBeVisible();

    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();
    await expect(canvas.getByRole('searchbox')).not.toHaveFocus();
    await expect(canvas.getByText('Recently opened')).toBeVisible();
    await expect(canvas.getByRole('listbox', { name: 'Recently opened' })).toBeVisible();
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({
        text: 'Showing 4 recently opened items',
        level: 'polite',
      })
    );
    const options = canvas.getAllByRole('option');
    await expect(options).toHaveLength(4);
    await expect(options[0]).toHaveAccessibleName('BuildNotification / with changes Emails');
    await expect(options[1]).toHaveAccessibleName('Introduction Emails');
    await expect(options[2]).toHaveAccessibleName('Radar Webapp components');
    await expect(options[3]).toHaveAccessibleName('TooltipBuildList / default tooltip');

    await userEvent.click(toggle);
    await expect(toggle).not.toBeChecked();
    await expect(canvas.queryByRole('option')).not.toBeInTheDocument();
  },
});

export const RecentlyOpenedOpensTheStory = RecentlyOpened.extend({
  play: async ({ canvasElement }) => {
    selectStory.mockClear();
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('switch', { name: 'Recently opened' });

    await userEvent.click(toggle);
    await userEvent.click(
      canvas.getByRole('option', { name: 'TooltipBuildList / default tooltip' })
    );

    await expect(selectStory).toHaveBeenCalledWith('tooltip-tooltipbuildlist--default', undefined, {
      ref: false,
      scrollTo: undefined,
    });
    await expect(toggle).toBeChecked();
    await expect(canvas.getAllByRole('option')).toHaveLength(4);
  },
});

export const RecentlyOpenedSearch = RecentlyOpened.extend({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('switch', { name: 'Recently opened' });
    const searchbox = canvas.getByRole('searchbox');

    await userEvent.click(toggle);
    await userEvent.type(searchbox, 'default');
    await waitFor(() => expect(canvas.getAllByRole('option')).toHaveLength(1));
    await expect(canvas.getByRole('option')).toHaveTextContent('TooltipBuildList / defaulttooltip');
    await expect(canvas.getByText('Recently opened')).toBeVisible();

    await userEvent.click(toggle);
    await expect(toggle).not.toBeChecked();
    await waitFor(() => expect(canvas.getAllByRole('option').length).toBeGreaterThan(1));
    await expect(canvas.queryByText('Recently opened')).not.toBeInTheDocument();

    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.getAllByRole('option')).toHaveLength(1));

    await userEvent.type(searchbox, 'zzz');
    await expect(await canvas.findByText('No recently opened items found')).toBeVisible();
  },
});

export const RecentlyOpenedClosesOnEscape = RecentlyOpened.extend({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('switch', { name: 'Recently opened' });

    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();
    await userEvent.keyboard('{Escape}');
    await expect(toggle).not.toBeChecked();
    await expect(canvas.queryByRole('option')).not.toBeInTheDocument();

    await userEvent.click(toggle);
    await userEvent.click(canvas.getByRole('searchbox'));
    await userEvent.keyboard('{Escape}');
    await expect(toggle).not.toBeChecked();
    await expect(canvas.queryByRole('option')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(canvasElement.querySelector('#storybook-explorer-menu')).toHaveFocus()
    );
  },
});

export const RecentlyOpenedWithoutHistory = meta.story({
  decorators: [withApi],
  render: () => (
    <Search {...baseProps} lastViewed={[{ storyId: 'removed--story', refId }]}>
      {renderOpenResults}
    </Search>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('switch', { name: 'Recently opened' })
    ).not.toBeInTheDocument();
  },
});

export const EscapeAfterOpeningAResult = meta.story({
  decorators: [withApi],
  render: () => <Search {...baseProps}>{renderOpenResults}</Search>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const searchbox = canvas.getByRole('searchbox');

    await userEvent.type(searchbox, 'default');
    await userEvent.click((await canvas.findAllByRole('option'))[0]);
    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    await expect(searchbox).toHaveValue('');

    await userEvent.keyboard('{Escape}');
    await expect(searchbox).toHaveValue('');
  },
});

export const RecentlyOpenedClearWithKeyboard = RecentlyOpened.extend({
  play: async ({ canvasElement }) => {
    clearLastViewed.mockClear();
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('switch', { name: 'Recently opened' });
    const clear = () => canvas.getByRole('button', { name: 'Clear recently opened items' });

    await userEvent.click(toggle);
    await expect(clear()).not.toBeVisible();

    await userEvent.tab();
    await expect(clear()).toHaveFocus();
    await expect(clear()).toBeVisible();

    await userEvent.keyboard('{Enter}');
    await expect(clearLastViewed).toHaveBeenCalledOnce();
    await expect(toggle).not.toBeChecked();
  },
});

export const TouchOutsideKeepsTheQuery = meta.story({
  decorators: [withApi],
  render: () => <Search {...baseProps}>{renderOpenResults}</Search>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const searchbox = canvas.getByRole('searchbox');

    await userEvent.type(searchbox, 'default');
    await userEvent.click((await canvas.findAllByRole('option'))[0]);
    await userEvent.clear(searchbox);
    await userEvent.type(searchbox, 'radar');

    document.body.dispatchEvent(new Event('touchstart', { bubbles: true }));
    document.body.dispatchEvent(new Event('touchend', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect(searchbox).toHaveValue('radar');
  },
});

export const NewQueryAfterOpeningAResult = meta.story({
  decorators: [withApi],
  render: () => <Search {...baseProps}>{renderOpenResults}</Search>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const searchbox = canvas.getByRole('searchbox');

    await userEvent.type(searchbox, 'default');
    await userEvent.click((await canvas.findAllByRole('option'))[0]);
    await userEvent.click(searchbox);
    await userEvent.keyboard('{Backspace}');
    await userEvent.tab();

    await expect(searchbox).not.toHaveFocus();
    await expect(searchbox).toHaveValue('defaul');
    await waitFor(() => expect(canvas.getAllByRole('option').length).toBeGreaterThan(0));
  },
});

export const RecentlyOpenedPreloadsStories = meta.story({
  decorators: [withApi],
  render: () => (
    <Search
      dataset={composedDataset}
      lastViewed={[
        { storyId: 'tooltip-tooltipbuildlist--default', refId },
        { storyId: 'emails-buildnotification--with-changes', refId: 'composed' },
      ]}
    >
      {renderOpenResults}
    </Search>
  ),
  play: async ({ canvasElement }) => {
    emit.mockClear();
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole('switch', { name: 'Recently opened' }));
    await userEvent.hover(canvas.getByRole('option', { name: /BuildNotification/ }));
    await expect(emit).toHaveBeenCalledWith(PRELOAD_ENTRIES, {
      ids: ['emails-buildnotification--with-changes'],
      source: 'search',
      options: { target: 'composed' },
    });

    emit.mockClear();
    await userEvent.click(canvas.getByRole('searchbox'));
    await userEvent.keyboard('{ArrowDown}');
    await expect(emit).toHaveBeenCalledWith(PRELOAD_ENTRIES, {
      ids: ['tooltip-tooltipbuildlist--default'],
      source: 'search',
      options: { target: refId },
    });
  },
});

const drawerOpenChange = fn().mockName('onOpenChange');

const InMobileDrawer = () => {
  const [isOpen, setOpen] = React.useState(true);
  return (
    <LayoutProvider forceDesktop={false}>
      <MobileMenuDrawer
        isOpen={isOpen}
        onOpenChange={(open) => {
          drawerOpenChange(open);
          setOpen(open);
        }}
      >
        <Search {...baseProps} lastViewed={recentlyOpened}>
          {renderOpenResults}
        </Search>
      </MobileMenuDrawer>
    </LayoutProvider>
  );
};

export const RecentlyOpenedInMobileDrawer = meta.story({
  decorators: [withApi],
  render: () => <InMobileDrawer />,
  play: async () => {
    drawerOpenChange.mockClear();
    const toggle = await screen.findByRole('switch', { name: 'Recently opened' });

    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();

    await userEvent.keyboard('{Escape}');
    await expect(toggle).not.toBeChecked();
    await expect(screen.queryByRole('option')).not.toBeInTheDocument();
    await expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
    await expect(drawerOpenChange).not.toHaveBeenCalledWith(false);

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(drawerOpenChange).toHaveBeenCalledWith(false));
  },
});
