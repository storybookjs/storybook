import React, { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';

import { Button, ToggleButton } from 'storybook/internal/components';
import { REVIEW_STATUS_TYPE_ID } from 'storybook/internal/types';

import { CloseIcon, SearchIcon, TimeIcon } from '@storybook/icons';

import { announce } from '@react-aria/live-announcer';

import type { DownshiftState, StateChangeOptions } from 'downshift';
import Downshift from 'downshift';
import type { FuseOptions } from 'fuse.js';
import Fuse from 'fuse.js';
import { shortcutToHumanString, useStorybookApi } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import { isOwnEntry } from '../../../manager-api/lib/stories.ts';
import { useLandmark } from '../../hooks/useLandmark.ts';
import { getGroupStatus, getMostCriticalStatusValue } from '../../utils/status.tsx';
import { recentlyOpenedItem, scrollIntoView, searchItem } from '../../utils/tree.ts';
import { useLayout } from '../layout/LayoutProvider.tsx';
import { DEFAULT_REF_ID } from './Sidebar.tsx';
import type {
  CombinedDataset,
  DownshiftItem,
  SearchChildrenFn,
  SearchItem,
  SearchResult,
  StoryRef,
} from './types.ts';
import { isExpandType, isSearchResult } from './types.ts';

import { resolveHighlightRanges } from './SearchResults.utils.ts';

const DEFAULT_MAX_SEARCH_RESULTS = 50;

const options = {
  shouldSort: true,
  tokenize: true,
  findAllMatches: true,
  includeScore: true,
  includeMatches: true,
  threshold: 0.2,
  location: 0,
  distance: 100,
  maxPatternLength: 32,
  minMatchCharLength: 1,
  keys: [
    { name: 'name', weight: 0.6 },
    { name: 'path', weight: 0.3 },
    { name: 'anchors.title', weight: 0.1 },
  ],
} as FuseOptions<SearchItem>;

const SearchBar = styled.div({
  display: 'flex',
  flexDirection: 'row',
});

const ScreenReaderLabel = styled.label({
  position: 'absolute',
  left: -10000,
  top: 'auto',
  width: 1,
  height: 1,
  overflow: 'hidden',
});

const SearchField = styled.div<{ isMobile: boolean }>(({ theme, isMobile }) => ({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  padding: isMobile ? 4 : 2,
  flexGrow: 1,
  height: isMobile ? 36 : 32,
  width: '100%',
  containerType: 'inline-size',
  boxShadow: `${theme.button.border} 0 0 0 1px inset`,
  borderRadius: theme.appBorderRadius + 2,

  '&:has(input:focus), &:has(input:active)': {
    background: theme.background.app,
    outline: `2px solid ${theme.color.secondary}`,
    outlineOffset: 2,
  },
}));

const IconWrapper = styled.div(({ theme, onClick }) => ({
  cursor: onClick ? 'pointer' : 'default',
  flex: '0 0 28px',
  height: '100%',
  pointerEvents: onClick ? 'auto' : 'none',
  color: theme.textMutedColor,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}));

const Input = styled.input<{ isMobile: boolean }>(({ theme, isMobile }) => ({
  appearance: 'none',
  height: 28,
  width: '100%',
  padding: 0,
  border: 0,
  background: 'transparent',
  fontSize: isMobile ? '16px' : `${theme.typography.size.s1 + 1}px`,
  fontFamily: 'inherit',
  transition: 'all 150ms',
  color: theme.color.defaultText,
  outline: 0,

  '&::placeholder': {
    color: theme.textMutedColor,
    opacity: 1,
  },
  '&:valid ~ code, &:focus ~ code': {
    display: 'none',
  },
  '&:invalid ~ svg': {
    display: 'none',
  },
  '&:valid ~ svg': {
    display: 'block',
  },
  '&::-ms-clear': {
    display: 'none',
  },
  '&::-webkit-search-decoration, &::-webkit-search-cancel-button, &::-webkit-search-results-button, &::-webkit-search-results-decoration':
    {
      display: 'none',
    },
}));

const FocusKey = styled.code<{ $hideWhenNarrow: boolean }>(({ theme, $hideWhenNarrow }) => ({
  margin: 5,
  marginTop: 6,
  height: 16,
  fontFamily: theme.typography.fonts.base,
  lineHeight: '16px',
  textAlign: 'center',
  fontSize: '11px',
  color: theme.base === 'light' ? theme.color.dark : theme.textMutedColor,
  userSelect: 'none',
  pointerEvents: 'none',
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  flexShrink: 0,

  ...($hideWhenNarrow && {
    '@container (max-width: 239px)': {
      display: 'none',
    },
  }),
}));

const FocusKeyCmd = styled.span({
  fontSize: '14px',
});

const Actions = styled.div({
  display: 'flex',
  alignItems: 'center',
  gap: 2,
});

// Fill the remaining sidebar height. The virtualized tree inside scrolls itself.
const FocusContainer = styled.div({
  outline: 0,
  flex: '1 1 auto',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
});

export type SearchProps = {
  children: SearchChildrenFn;
  dataset: CombinedDataset;
  enableShortcuts?: boolean;
  lastViewed: StoryRef[];
  initialQuery?: string;
  searchFieldContent?: ReactNode;
  belowSearchContent?: ReactNode;
};

export const Search = React.memo<SearchProps>(function Search({
  children,
  dataset,
  enableShortcuts = true,
  lastViewed,
  initialQuery = '',
  searchFieldContent,
  belowSearchContent,
}) {
  const api = useStorybookApi();
  const inputRef = useRef<HTMLInputElement>(null);
  // The explorer's focus target (also focusableUIElements.storyListMenu).
  const menuRef = useRef<HTMLDivElement>(null);
  const [inputPlaceholder, setPlaceholder] = useState('Find components');
  const [allComponents, showAllComponents] = useState(false);
  const [isRecentlyOpenedPressed, setRecentlyOpenedPressed] = useState(false);
  const searchShortcut = api ? shortcutToHumanString(api.getShortcutKeys().search) : '/';

  const recentlyOpened = useMemo(() => {
    const results: SearchResult[] = [];
    const ids = new Set<string>();

    for (const storyRef of lastViewed) {
      const ref = dataset.hash[storyRef.refId];
      const item = ref && recentlyOpenedItem(storyRef, ref);
      if (!item) {
        continue;
      }

      const key = `${storyRef.refId}::${item.id}`;
      if (!ids.has(key)) {
        ids.add(key);
        results.push({ item, matches: [], score: 0 });
      }
      if (results.length === DEFAULT_MAX_SEARCH_RESULTS) {
        break;
      }
    }

    return results;
  }, [dataset, lastViewed]);

  const isRecentlyOpenedShown = isRecentlyOpenedPressed && recentlyOpened.length > 0;

  const makeFuse = useCallback(() => {
    const list: SearchItem[] = [];

    for (const [refId, { index, allStatuses }] of dataset.entries) {
      if (!index) {
        continue;
      }

      const groupStatus = getGroupStatus(index || {}, allStatuses ?? {});
      const datasetValues = Object.values(index);

      for (const datasetValue of datasetValues) {
        const storyStatuses = allStatuses?.[datasetValue.id];
        const ownStatusValues = Object.values(storyStatuses ?? {})
          .filter((status) => status.typeId !== REVIEW_STATUS_TYPE_ID)
          .map((status) => status.value);
        // A story can carry review statuses only. Such a story has no status of its own, so use
        // the group status instead of the 'unknown' placeholder value.
        const mostCriticalStatusValue = ownStatusValues.length
          ? getMostCriticalStatusValue(ownStatusValues)
          : null;

        const status = mostCriticalStatusValue ?? groupStatus.get(datasetValue.id);

        if (datasetValue.type !== 'docs' || !globalThis?.FEATURES?.experimentalSearchDocsHeadings) {
          list.push({
            ...searchItem(datasetValue, dataset.hash[refId]),
            status,
          });
          continue;
        }

        const { anchors, ...baseSearchItem } = searchItem(datasetValue, dataset.hash[refId]);

        list.push({
          ...baseSearchItem,
          status,
        });

        anchors?.forEach((anchor) => {
          const namePostfix = baseSearchItem.path?.[0] === anchor.title ? '' : ` / ${anchor.title}`;

          list.push({
            ...baseSearchItem,
            anchors: [anchor],
            // Fuse requires unique ids, so suffix the entry id with the anchor's DOM id
            id: `${datasetValue.id}#${anchor.id}`,
            name: `${datasetValue.name}${namePostfix}`,
            status,
          });
        });
      }
    }

    return new Fuse(list, options);
  }, [dataset]);

  const getResults = useCallback(
    (input: string) => {
      const fuse = makeFuse();

      if (!input) {
        return [];
      }

      let results: DownshiftItem[] = [];
      const resultIds: Set<string> = new Set();

      const distinctResults = (fuse.search(input) as SearchResult[]).filter(({ item }) => {
        if (!(item.type === 'component' || item.type === 'docs' || item.type === 'story')) {
          return false;
        }
        // A matching result already stands for the entries under it, except for subcomponents and
        // docs hoisted from a nested title (e.g. `Components/Button/Guide`), which are results of
        // their own.
        const isNested =
          item.type === 'component' ||
          (item.type === 'docs' && !!item.parent && !isOwnEntry({ id: item.parent }, item));
        if (item.parent && resultIds.has(item.parent) && !isNested) {
          return false;
        }
        resultIds.add(item.id);
        return true;
      });

      if (distinctResults.length) {
        results = distinctResults
          .slice(0, allComponents ? 1000 : DEFAULT_MAX_SEARCH_RESULTS)
          .map((result) => ({
            ...result,
            matches: resolveHighlightRanges(result.matches, input),
          }));
        if (distinctResults.length > DEFAULT_MAX_SEARCH_RESULTS && !allComponents) {
          results.push({
            showAll: () => showAllComponents(true),
            totalCount: distinctResults.length,
            moreCount: distinctResults.length - DEFAULT_MAX_SEARCH_RESULTS,
          });
        }
      }

      return results;
    },
    [allComponents, makeFuse]
  );

  const onSelect = useCallback(
    (selectedItem: DownshiftItem | null) => {
      if (!selectedItem) {
        return;
      }
      if (isSearchResult(selectedItem)) {
        const { id: rawId, refId } = selectedItem.item;
        const [storyId, anchor] = rawId.split('#');

        api?.selectStory(storyId, undefined, {
          // @ts-expect-error (non strict)
          ref: refId !== DEFAULT_REF_ID && refId,
          scrollTo: anchor,
        });

        // @ts-expect-error (non strict)
        inputRef.current.blur();
        showAllComponents(false);
        return;
      }
      if (isExpandType(selectedItem)) {
        selectedItem.showAll();
      }
    },
    [api]
  );

  const onInputValueChange = useCallback((inputValue: string, stateAndHelpers: any) => {
    showAllComponents(false);
  }, []);

  const stateReducer = useCallback(
    (state: DownshiftState<DownshiftItem>, changes: StateChangeOptions<DownshiftItem>) => {
      switch (changes.type) {
        case Downshift.stateChangeTypes.changeInput: {
          return { ...changes, selectedItem: null };
        }

        case Downshift.stateChangeTypes.blurInput:
        case Downshift.stateChangeTypes.touchEnd: {
          return {
            ...changes,
            // Prevent clearing the input on blur
            inputValue: state.inputValue,
            // Return to the tree view after selecting an item
            isOpen: !!state.inputValue && !state.selectedItem,
          };
        }

        case Downshift.stateChangeTypes.mouseUp: {
          // Prevent clearing the input on refocus
          return state;
        }

        case Downshift.stateChangeTypes.keyDownEscape: {
          if (state.inputValue) {
            // Clear the inputValue, but don't return to the tree view
            return { ...changes, inputValue: '', isOpen: true, selectedItem: null };
          }
          // When pressing escape a second time return to the tree view
          // The onKeyDown handler will also blur the input in this case
          return { ...changes, inputValue: '', isOpen: false, selectedItem: null };
        }

        case Downshift.stateChangeTypes.clickItem:
        case Downshift.stateChangeTypes.keyDownEnter: {
          if (isSearchResult(changes.selectedItem)) {
            // Return to the tree view, but keep the input value
            return { ...changes, inputValue: state.inputValue };
          }
          if (isExpandType(changes.selectedItem)) {
            // Downshift should completely ignore this
            return state;
          }
          return changes;
        }

        default:
          return changes;
      }
    },
    []
  );
  const { isMobile } = useLayout();

  const searchLandmarkRef = useRef<HTMLDivElement>(null);
  const { landmarkProps } = useLandmark({ role: 'search' }, searchLandmarkRef);

  return (
    <Downshift<DownshiftItem>
      initialInputValue={initialQuery}
      stateReducer={stateReducer}
      // @ts-expect-error (Converted from ts-ignore)
      itemToString={(result) => result?.item?.name || ''}
      scrollIntoView={(e) => scrollIntoView(e)}
      onSelect={onSelect}
      onInputValueChange={onInputValueChange}
    >
      {({
        isOpen,
        openMenu,
        closeMenu,
        inputValue,
        getInputProps,
        getItemProps,
        getLabelProps,
        getMenuProps,
        getRootProps,
        highlightedIndex,
        reset,
      }) => {
        const input = inputValue ? inputValue.trim() : '';
        let view: 'tree' | 'recent' | 'search' | 'pinned' = 'tree';
        if (isRecentlyOpenedShown) {
          view = 'pinned';
        } else if (isOpen) {
          view = input ? 'search' : 'recent';
        }

        const findRecentlyOpened = () =>
          input
            ? (new Fuse(
                recentlyOpened.map(({ item }) => item),
                options
              ).search(input) as SearchResult[])
            : recentlyOpened;
        const results: DownshiftItem[] =
          view === 'search' ? getResults(input) : findRecentlyOpened();

        const closeResults = () => {
          setRecentlyOpenedPressed(false);
          closeMenu();
        };
        const closeResultsOnEscape = (event: React.KeyboardEvent) => {
          if (event.key === 'Escape' && view !== 'tree') {
            event.stopPropagation();
            closeResults();
          }
        };

        const inputId = 'storybook-explorer-searchfield';
        const inputProps = getInputProps({
          id: inputId,
          ref: inputRef,
          required: true,
          type: 'search',
          placeholder: inputPlaceholder,
          onFocus: () => {
            openMenu();
            setPlaceholder('Type to find...');
          },
          onBlur: () => setPlaceholder('Find components'),
          onKeyDown: (e) => {
            if (e.key !== 'Escape') {
              return;
            }
            // Escape never leaves the field. With a query it clears the query (see stateReducer).
            // With an empty field it hands focus to the explorer: the stateReducer then returns
            // to the tree view, and the next Escape, from the explorer, reaches the ancestors.
            // The mobile menu drawer closes on any Escape that reaches it, so a press from the
            // field would close it on the first press. A plain blur would not do either: the
            // drawer's focus scope returns the focus to the field, which reopens the results.
            e.stopPropagation();
            // @ts-expect-error (non strict)
            if (inputValue.length === 0) {
              setRecentlyOpenedPressed(false);
              menuRef.current?.focus();
            }
          },
        });

        const labelProps = getLabelProps({
          htmlFor: inputId,
        });

        return (
          <>
            <ScreenReaderLabel {...labelProps}>Search for components</ScreenReaderLabel>
            <SearchBar ref={searchLandmarkRef} {...landmarkProps} onKeyDown={closeResultsOnEscape}>
              <SearchField
                {...getRootProps({ refKey: '' }, { suppressRefError: true })}
                isMobile={isMobile}
                className="search-field"
              >
                <IconWrapper>
                  <SearchIcon />
                </IconWrapper>
                <Input {...inputProps} isMobile={isMobile} />
                {!isMobile && enableShortcuts && !isOpen && (
                  <FocusKey $hideWhenNarrow={recentlyOpened.length > 0}>
                    {searchShortcut === '⌘ K' ? (
                      <>
                        <FocusKeyCmd>⌘</FocusKeyCmd>K
                      </>
                    ) : (
                      searchShortcut
                    )}
                  </FocusKey>
                )}
                <Actions>
                  {input && (
                    <Button
                      padding="small"
                      variant="ghost"
                      ariaLabel="Clear search"
                      onClick={() => {
                        reset({ inputValue: '' });
                        closeMenu();
                        inputRef.current?.focus();
                      }}
                    >
                      <CloseIcon />
                    </Button>
                  )}
                  {recentlyOpened.length > 0 && (
                    <ToggleButton
                      padding="small"
                      variant="ghost"
                      ariaLabel="Recently opened"
                      pressed={isRecentlyOpenedShown}
                      onClick={() => {
                        if (!isRecentlyOpenedShown) {
                          const { length } = findRecentlyOpened();
                          announce(
                            `Showing ${length} recently opened ${length === 1 ? 'item' : 'items'}`,
                            'polite'
                          );
                          setRecentlyOpenedPressed(true);
                        } else if (input) {
                          setRecentlyOpenedPressed(false);
                          openMenu();
                        } else {
                          closeResults();
                        }
                      }}
                    >
                      <TimeIcon />
                    </ToggleButton>
                  )}
                  {searchFieldContent}
                </Actions>
              </SearchField>
            </SearchBar>
            {view === 'tree' && belowSearchContent}
            {/* Programmatically focusable (focusableUIElements.storyListMenu). */}
            <FocusContainer
              tabIndex={-1}
              id="storybook-explorer-menu"
              ref={menuRef}
              onKeyDown={closeResultsOnEscape}
            >
              {children({
                query: input,
                results,
                isRecentlyOpened: view === 'pinned' || view === 'recent',
                isNavVisible: view === 'tree' && document.activeElement !== inputRef.current,
                isNavReachable: view === 'tree' || view === 'recent',
                isSearchResultRendered: view !== 'tree',
                closeMenu: closeResults,
                getMenuProps,
                getItemProps,
                highlightedIndex,
              })}
            </FocusContainer>
          </>
        );
      }}
    </Downshift>
  );
});
