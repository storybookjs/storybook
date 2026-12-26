import React, { useMemo, useRef } from 'react';

import type {
  API_LoadedRefData,
  StatusesByStoryIdAndTypeId,
  StoryIndex,
} from 'storybook/internal/types';

import { useStorybookApi, type State } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import { focusableUIElements, isPagesViewMode } from '../../../manager-api/modules/layout.ts';
import { MEDIA_DESKTOP_BREAKPOINT } from '../../constants.ts';
import { useLandmark } from '../../hooks/useLandmark.ts';
import { useLayout } from '../layout/LayoutProvider.tsx';
import { ChecklistWidget } from './ChecklistWidget.tsx';
import { Explorer } from './Explorer.tsx';
import { Filter } from './Filter.tsx';
import type { HeadingProps } from './Heading.tsx';
import { Heading } from './Heading.tsx';
import { IconSymbols } from './IconSymbols.tsx';
import ReviewWidget, { useActiveReviewStoryCount } from './ReviewWidget.tsx';
import { Search } from './Search.tsx';
import { SearchResults } from './SearchResults.tsx';
import { ShowChangesButton } from './ShowChangesButton.tsx';
import { SidebarBottom } from './SidebarBottom.tsx';
import { SCROLLBAR_GUTTER, SidebarScrollArea } from './SidebarScrollArea.tsx';
import type { CombinedDataset, Selection } from './types.ts';
import { useLastViewed } from './useLastViewed.ts';

export const DEFAULT_REF_ID = 'storybook_internal';

const ScrollRegion = styled.div({
  flex: '1 1 auto',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  // Reach into the end padding, so that the scrollbar sits by the sidebar's edge while the
  // content, which leaves the gutter free, ends in line with the search field.
  marginInlineEnd: -SCROLLBAR_GUTTER,
});

const Container = styled.header(({ theme }) => ({
  position: 'absolute',
  zIndex: 1,
  left: 0,
  top: 0,
  bottom: 0,
  right: 0,
  width: '100%',
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  background: theme.background.content,

  [MEDIA_DESKTOP_BREAKPOINT]: {
    background: theme.background.app,
  },
}));

const Stack = styled.div({
  display: 'flex',
  flexDirection: 'column',
  gap: 16,
  padding: '16px 12px 20px 12px',
  // Fill the sidebar height. The virtualized tree scrolls itself and needs a bounded height.
  flex: '1 1 auto',
  minHeight: 0,
});

// Like a composed Storybook's ref, the main entry carries both indexes: `filteredIndex` for the
// tree and the search results, and `index`, which ignores the filters, for "Recently opened".
const useCombination = (
  index: SidebarProps['index'],
  filteredIndex: SidebarProps['filteredIndex'],
  indexError: SidebarProps['indexError'],
  previewInitialized: SidebarProps['previewInitialized'],
  allStatuses: StatusesByStoryIdAndTypeId,
  refs: SidebarProps['refs']
): CombinedDataset => {
  const hash = useMemo(
    () => ({
      [DEFAULT_REF_ID]: {
        index,
        filteredIndex,
        indexError,
        previewInitialized,
        allStatuses,
        title: null,
        id: DEFAULT_REF_ID,
        url: 'iframe.html',
      },
      ...refs,
    }),
    [refs, index, filteredIndex, indexError, previewInitialized, allStatuses]
  );
  // @ts-expect-error (non strict)
  return useMemo(() => ({ hash, entries: Object.entries(hash) }), [hash]);
};

export interface SidebarProps extends API_LoadedRefData {
  refs: State['refs'];
  allStatuses: StatusesByStoryIdAndTypeId;
  menu: any[];
  storyId?: string;
  refId?: string;
  anchor?: string;
  menuHighlighted?: boolean;
  enableShortcuts?: boolean;
  onMenuClick?: HeadingProps['onMenuClick'];
  indexJson?: StoryIndex;
  isDevelopment?: boolean;
}
export const Sidebar = React.memo(function Sidebar({
  // @ts-expect-error (non strict)
  storyId = null,
  refId = DEFAULT_REF_ID,
  anchor,
  index,
  filteredIndex = index,
  indexJson,
  indexError,
  allStatuses,
  previewInitialized,
  menu,
  menuHighlighted = false,
  enableShortcuts = true,
  isDevelopment = globalThis.CONFIG_TYPE === 'DEVELOPMENT',
  refs = {},
  onMenuClick,
}: SidebarProps) {
  const selected: Selection = useMemo(
    () => (storyId ? { storyId, refId, anchor } : null),
    [storyId, refId, anchor]
  );
  const dataset = useCombination(
    index,
    filteredIndex,
    indexError,
    previewInitialized,
    allStatuses,
    refs
  );
  const isLoading = !index && !indexError;
  const hasEntries = Object.keys(indexJson?.entries ?? {}).length > 0;
  const lastViewedProps = useLastViewed(selected);
  const { isMobile } = useLayout();
  const api = useStorybookApi();
  const { viewMode } = api.getUrlState();

  const headerRef = useRef<HTMLElement>(null);
  const { landmarkProps } = useLandmark(
    { 'aria-labelledby': 'global-site-h1', role: 'banner' },
    headerRef
  );

  const isPagesShown = isPagesViewMode(viewMode);
  const skipLinkHref = isPagesShown ? '#main-content-wrapper' : '#storybook-preview-wrapper';
  const activeReviewStoryCount = useActiveReviewStoryCount();
  const showReviewWidget = activeReviewStoryCount > 0;
  const showOnboardingChecklist =
    !isLoading &&
    globalThis.CONFIG_TYPE === 'DEVELOPMENT' &&
    globalThis.FEATURES?.sidebarOnboardingChecklist !== false &&
    !showReviewWidget;

  return (
    <Container
      className="container sidebar-container"
      id={focusableUIElements.sidebarRegion}
      ref={headerRef}
      {...landmarkProps}
    >
      <h1 id="global-site-h1" className="sb-sr-only">
        Storybook
      </h1>
      <IconSymbols />
      <Stack>
        <div>
          <Heading
            className="sidebar-header"
            menuHighlighted={menuHighlighted}
            menu={menu}
            skipLinkHref={skipLinkHref}
            isLoading={isLoading}
            onMenuClick={onMenuClick}
          />
          {!showOnboardingChecklist ? null : <ChecklistWidget />}
        </div>
        {!isLoading && showReviewWidget ? <ReviewWidget /> : null}
        <Search
          dataset={dataset}
          enableShortcuts={enableShortcuts}
          searchFieldContent={<Filter />}
          belowSearchContent={<ShowChangesButton />}
          {...lastViewedProps}
        >
          {({
            query,
            results,
            isNavVisible,
            isNavReachable,
            isSearchResultRendered,
            closeMenu,
            getMenuProps,
            getItemProps,
            highlightedIndex,
          }) => (
            <ScrollRegion>
              {
                <Explorer
                  dataset={dataset}
                  selected={selected}
                  isLoading={isLoading}
                  isBrowsing={isNavVisible}
                  isHidden={!isNavReachable}
                  hasEntries={hasEntries}
                />
              }
              {isSearchResultRendered && (
                // The search results need their own scroll container. The sidebar has no outer
                // scroller.
                <SidebarScrollArea>
                  <SearchResults
                    query={query}
                    results={results}
                    closeMenu={closeMenu}
                    getMenuProps={getMenuProps}
                    getItemProps={getItemProps}
                    highlightedIndex={highlightedIndex}
                    enableShortcuts={enableShortcuts}
                    isLoading={isLoading}
                    clearLastViewed={lastViewedProps.clearLastViewed}
                  />
                </SidebarScrollArea>
              )}
            </ScrollRegion>
          )}
        </Search>
      </Stack>
      {isMobile || isLoading ? null : <SidebarBottom isDevelopment={isDevelopment} />}
    </Container>
  );
});
