import React, { useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';

import type { StatusValue } from 'storybook/internal/types';

import { darken, transparentize } from 'polished';
import { Button as AriaButton } from 'react-aria-components/Button';
import { TreeItem, TreeItemContent } from 'react-aria-components/Tree';
import type { API } from 'storybook/manager-api';
import { shortcutToHumanString, useStorybookState } from 'storybook/manager-api';
import { styled, useTheme } from 'storybook/theming/emotion';

import { getStatus } from '../../utils/status.tsx';
import { isBranch, isStoryRow, type TreeEntry } from '../../utils/tree.ts';
import {
  ContextMenu,
  hasContextMenu,
  hasProviderMenuEntriesFor,
  type ContextMenuTrigger,
} from './ContextMenu.tsx';

import { DEFAULT_REF_ID } from './Sidebar.tsx';
import { CollapseIcon } from './CollapseIcon.tsx';
import { IndentLines, useSelectionLineLevel } from './TreeIndentLines.tsx';
import { ContextMenuStoreContext } from './ContextMenuStore.tsx';
import { useRowStatus } from './StatusStore.tsx';
import { TypeIconWithSymbol } from './TypeIcon.tsx';
import type { SidebarLabelContext } from './types.ts';
import { iconSwap, truncatedLabel } from './treeRowStyles.ts';
import {
  SECTION_GAP,
  TREE_CONTENT_INSET,
  TREE_INDENT_STEP,
  TREE_ROW_HEIGHT,
} from './treeGeometry.ts';

const TreeRow = styled.div<{
  $level: number;
  $textColor: string | null;
  $startsSection: boolean;
  $isRoot: boolean;
}>(({ $level, theme, $textColor, $startsSection, $isRoot }) => ({
  // General layout.
  position: 'relative',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  background: 'transparent',
  minHeight: TREE_ROW_HEIGHT,
  overflow: 'hidden',
  cursor: 'pointer',

  // Indent based on tree level.
  paddingInlineStart: `calc(${$level} * ${TREE_INDENT_STEP}px)`,

  // Inter-section spacing, carried by the section-start row itself: the tree is virtualized
  // (rows are absolutely positioned), so sibling margins cannot create the gap.
  paddingBlockStart: $startsSection ? SECTION_GAP : 0,

  // Hover/selection/focus decorations paint on this inner surface, which excludes the
  // section-gap padding — painting them on the row itself would bleed into the gap.
  '&::before': {
    content: '""',
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: $startsSection ? SECTION_GAP : 0,
    borderRadius: 4,
    pointerEvents: 'none',
  },

  // Base colors.
  fontSize: theme.typography.size.s2,
  color: $textColor ?? ($isRoot ? theme.textMutedColor : theme.color.defaultText),

  // Hover colors. React-aria keeps data-focused on a row that a pointer press focused, long after
  // the pointer has left it, so the highlight follows the pointer and the keyboard focus ring
  // instead: data-focus-visible marks keyboard focus only.
  '&:hover, &[data-focus-visible]': {
    color: $textColor ?? theme.barHoverColor,
    outline: 'none',
    svg: { color: 'currentColor' },
  },
  '&:hover [data-indent-line], &[data-focus-visible] [data-indent-line]': {
    backgroundColor: transparentize(0.52, theme.color.secondary),
  },
  '&:hover::before, &[data-focus-visible]::before': {
    background: theme.background.hoverable,
  },

  // Selected colors.
  '&[data-selected="true"]': {
    color: theme.color.lightest,
    fontWeight: theme.typography.weight.bold,
    svg: { color: theme.color.lightest },
  },
  '&[data-selected="true"]::before': {
    background: theme.base === 'dark' ? darken(0.18, theme.color.secondary) : theme.color.secondary,
  },

  // Focus colors. Like the hover colors, the ring follows react-aria's data-focus-visible rather
  // than the browser's :focus-visible. react-aria moves focus onto rows by script, for example
  // when a popover closes, and browsers differ in whether scripted focus matches :focus-visible;
  // react-aria decides from the last input, so focus that follows a pointer press stays unmarked
  // everywhere. The ring is inset so neighboring rows and the scroller edges never crop it.
  '&:focus-visible': {
    outline: 'none',
  },
  '&[data-focus-visible]': {
    anchorName: '--focused-treenode',
    zIndex: 1,
  },
  '&[data-focus-visible]::before': {
    boxShadow: `inset 0 0 0 2px ${theme.color.secondary}, inset 0 0 0 4px ${theme.background.app}`,
  },

  /* ContextMenu and StatusIcon visibility.
   * ContextMenu button is shown on hover, on keyboard focus (of the row, through react-aria's
   * data-focus-visible as above, or of the button itself) and when already open; StatusIcon is
   * hidden when ContextMenu button is visible. A pointer press leaves DOM focus on the row, and
   * so does a context menu dismissed by pointer, so plain focus (or :focus-within) must not
   * reveal it, or the button would stay after every click. */
  '& [data-displayed="off"]': {
    display: 'none',
  },

  '&:hover [data-displayed="off"], &[data-focus-visible] [data-displayed="off"], &:has(:focus-visible) [data-displayed="off"]':
    {
      display: 'inline-flex',
    },

  '& span:has([data-displayed="on"]) + *': {
    display: 'none',
  },

  '&:hover span:has([data-displayed="off"]) + *, &[data-focus-visible] span:has([data-displayed="off"]) + *, &:has(:focus-visible) span:has([data-displayed="off"]) + *':
    {
      display: 'none',
    },

  // Show the expand/collapse icon instead of the type icon while the row is active.
  ...iconSwap(['&:hover', '&[data-focus-visible]']),
}));

const StyledContent = styled.div({
  // NOTE: we don't use gap because of the invisible SkipLink
  display: 'flex',
  minWidth: 28,
  minHeight: 28,
  padding: 2,
  paddingInlineStart: TREE_CONTENT_INSET,
  justifyContent: 'center',
  alignItems: 'center',
  flex: '1 0 0',
  position: 'relative',
});

const StyledLabel = styled.span(({ theme }) => ({
  ...truncatedLabel,
  marginInlineStart: 6,
  fontSize: theme.typography.size.s2,
}));

const LeafLink = styled.a({
  color: 'inherit',
  textDecoration: 'none',
  // Include the icon and empty row space without wrapping the row's menu button in a link.
  '&::after': { content: '""', position: 'absolute', inset: 0 },
});

const isBrowserLinkPress = (event: React.MouseEvent) =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

const keepBrowserPress = (event: React.MouseEvent) => {
  if (isBrowserLinkPress(event)) {
    event.stopPropagation();
  }
};

const handleLeafMouseDown = (event: React.MouseEvent<HTMLAnchorElement>) => {
  if (isBrowserLinkPress(event)) {
    event.stopPropagation();
    return;
  }

  // Keep ordinary pointer focus on the tree row without suppressing its selection handling.
  event.preventDefault();
  event.currentTarget.closest<HTMLElement>('[data-item-id]')?.focus({ preventScroll: true });
};

const handleLeafClick = (event: React.MouseEvent) => {
  if (isBrowserLinkPress(event)) {
    event.stopPropagation();
  } else {
    // The tree handles ordinary selection, including closing the mobile drawer.
    event.preventDefault();
  }
};

// Keep URL-state subscriptions in the link, so status, menu and label rows can stay memoized.
function StoryLink({
  api,
  refId,
  storyId,
  viewMode,
  children,
}: {
  api: API;
  refId?: string;
  storyId: string;
  viewMode: 'story' | 'docs';
  children: React.ReactNode;
}) {
  const {
    storyId: activeStoryId,
    refId: activeRefId,
    customQueryParams,
    location,
    refs,
  } = useStorybookState();
  const refAvailable = !refId || Boolean(refs?.[refId]);
  const pathname = location?.pathname;
  const sameStory = activeStoryId === storyId && activeRefId === refId;
  const href = useMemo(() => {
    // A ref being removed or refreshed must not take down the sidebar's render.
    if (!refAvailable) {
      return `?path=/${viewMode}/${refId}_${storyId}`;
    }

    // The manager builder inherits globals and only the current story's args. Forward the other
    // custom preview params too, as normal manager navigation does.
    const { args: _args, globals: _globals, ...queryParams } = customQueryParams ?? {};
    return api.getStoryHrefs(storyId, { refId, viewMode, queryParams, inheritArgs: sameStory })
      .managerHref;
  }, [api, refAvailable, storyId, refId, viewMode, customQueryParams, pathname, sameStory]);

  return (
    <LeafLink
      href={href}
      tabIndex={-1}
      // This native link is a pointer target, not another stop in react-aria's row arrow navigation.
      data-react-aria-prevent-focus
      onPointerDown={keepBrowserPress}
      onMouseDown={handleLeafMouseDown}
      onClick={handleLeafClick}
    >
      {children}
    </LeafLink>
  );
}

const MenuTriggerContainer = styled.span({
  position: 'relative',
  margin: -2,
});

// react-aria requires expandable rows to carry a `slot="chevron"` Button so assistive
// technology gets a dedicated expand/collapse target; row-level visuals stay in charge, so
// the button itself is chromeless and the row paints focus.
const ExpandToggleButton = styled(AriaButton)({
  all: 'unset',
  display: 'flex',
  alignItems: 'center',
  cursor: 'pointer',
});

const StatusIconContainer = styled.span({
  transition: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 24,
  height: 24,
  gap: 4,
  padding: 5,
  zIndex: 1,
});

// One badge per status kind. Each is a box of its own, with the test id and the label that
// addons and end-to-end tests look up ("Test status: Success", "Change status: New").
const StatusBadge = styled.span({
  display: 'inline-flex',
  alignItems: 'center',
});

/** "status-value:success" → "Success", the wording the badge labels have always used. */
const getStatusLabel = (status: StatusValue) =>
  status.split(':')[1].replace(/^./, (char) => char.toUpperCase());

export interface TreeNodeProps {
  /** The item for this TreeNode. */
  item: TreeEntry;
  /** refId of the composed Storybook, if the item isn't from the host instance. */
  refId: string;
  /** Passed to `renderLabel` and `renderAriaLabel`, so that every row reports the same context. */
  labelContext: SidebarLabelContext;
  /** Whether this node is currently expanded. */
  isExpanded: boolean;
  /** Whether this node has child rows. They are in the collection only while it is expanded. */
  hasChildItems?: boolean;
  /** Whether this row starts a new top-level section and carries the inter-section gap. */
  startsSection?: boolean;
  /** Callback to select a story by its ID. */
  onSelectStoryId: (itemId: string) => void;
  api: API;
  /**
   * Open the context menu for a given item ID. When `openedBy` is omitted the tree derives it
   * from the last input modality (keyboard vs pointer); pass it explicitly for the global shortcut.
   */
  openContextMenu?: (itemId: string, openedBy?: ContextMenuTrigger) => void;
  /** Close the currently-open context menu. */
  closeContextMenu?: () => void;
  /** Whether any test provider addon is registered (enables the menu on group rows). */
  hasTestProviders?: boolean;
  /** The current shortcuts, read once by the tree for every row. */
  shortcutKeys: ReturnType<API['getShortcutKeys']>;
  /** Reports this row's focus up to the tree while it holds it. */
  onRowFocus?: ReportRowFocus;
  /** For root nodes: whether all descendant branches are currently expanded. */
  isFullyExpanded?: boolean;
  /** For root nodes: expand or collapse all descendants. */
  onExpandCollapseAll?: () => void;
  children?: React.ReactNode;
}

const STATUS_ANNOUNCEMENTS: Record<StatusValue, string> = {
  'status-value:success': 'Tests passing',
  'status-value:error': 'Tests failing',
  'status-value:warning': 'Tests passing with warnings',
  'status-value:pending': 'Test status pending',
  'status-value:unknown': 'Test status unknown',
  'status-value:new': 'Has new stories',
  'status-value:modified': 'Has modified stories',
  'status-value:affected': 'Affected by other changes',
  'status-value:reviewing': 'Included in the active review',
};

/** Reports which row holds focus, and whether the keyboard put it there. */
export type ReportRowFocus = (itemId: string, keyboard: boolean | null) => void;

/**
 * Reports this row's focus up to the tree for as long as it holds it. The sticky copies and the
 * context-menu shortcut render outside the react-aria tree, so they cannot read its focus state;
 * react-aria hands each row its own `isFocused` and `isFocusVisible`, and only the rows whose
 * focus changes re-render.
 */
function RowFocusReporter({
  itemId,
  isFocused,
  isFocusVisible,
  onRowFocus,
}: {
  itemId: string;
  isFocused: boolean;
  isFocusVisible: boolean;
  onRowFocus?: ReportRowFocus;
}) {
  useEffect(() => {
    if (!isFocused || !onRowFocus) {
      return;
    }
    onRowFocus(itemId, isFocusVisible);
    return () => onRowFocus(itemId, null);
  }, [isFocused, isFocusVisible, itemId, onRowFocus]);
  return null;
}

// A custom label may read the manager through the API, for a global or the current story, as it
// did on every tree render before the row content was memoized. It subscribes on its own, so that
// rows without a custom label keep their memoized content.
function CustomRowLabel({
  item,
  api,
  labelContext,
}: Pick<TreeNodeProps, 'item' | 'api' | 'labelContext'>) {
  useStorybookState();
  return <>{item.renderLabel?.(item, api, labelContext) || item.name}</>;
}

interface TreeRowContentProps extends Pick<
  TreeNodeProps,
  | 'item'
  | 'refId'
  | 'api'
  | 'labelContext'
  | 'onSelectStoryId'
  | 'openContextMenu'
  | 'closeContextMenu'
  | 'shortcutKeys'
  | 'onRowFocus'
  | 'isFullyExpanded'
  | 'onExpandCollapseAll'
> {
  isFocused: boolean;
  isFocusVisible: boolean;
  leadingIcon: React.ReactNode;
  renderContextMenu: boolean;
  hasProviderMenuEntries: boolean;
  changeStatus: StatusValue;
  changeStatusIcon: React.ReactNode | null;
  testStatus: StatusValue;
  testStatusIcon: React.ReactNode | null;
}

// The visible part of a row. TreeNode itself renders into react-aria's hidden collection, where a
// re-render changes the collection and re-renders every visible row; this content reads the row's
// selection line and its context menu from their stores instead, and bails out whenever its props
// are unchanged, so a tree state change (selection, focus) costs the rows little.
const TreeRowContent = React.memo<TreeRowContentProps>(function TreeRowContent({
  item,
  refId,
  api,
  labelContext,
  onSelectStoryId,
  openContextMenu,
  closeContextMenu,
  shortcutKeys,
  onRowFocus,
  isFullyExpanded,
  onExpandCollapseAll,
  isFocused,
  isFocusVisible,
  leadingIcon,
  renderContextMenu,
  hasProviderMenuEntries,
  changeStatus,
  changeStatusIcon,
  testStatus,
  testStatusIcon,
}) {
  const selectionLineLevel = useSelectionLineLevel(item.id);
  const menuStore = useContext(ContextMenuStoreContext);
  const openedBy = useSyncExternalStore(menuStore.subscribe, () => {
    const menu = menuStore.getState();
    return menu?.itemId === item.id ? menu.openedBy : undefined;
  });
  const isContextMenuOpen = openedBy !== undefined;
  const stopRowPress = useCallback((event: React.SyntheticEvent) => event.stopPropagation(), []);

  // Toggles the context menu open/close, suitable as the `setIsOpen` parameter for the popover.
  // The entry method (pointer vs keyboard) is derived by the tree from the last input modality,
  // so Enter/Space on the ⋯ button count as keyboard entry while a mouse click counts as pointer.
  //
  // As the popover closes, react-aria hands focus back to the row, unless the dismissal moved it
  // elsewhere, such as onto another row or the search field. The row's styles follow react-aria's
  // input modality rather than DOM focus, so a pointer dismissal leaves the row focused but at
  // rest, and Escape shows the keyboard focus. Moving focus off the row here would fight the
  // tree's own focus management, which puts focus straight back on the row.
  const handleContextMenuOpenChange = useCallback(
    (open: boolean) => {
      if (open) {
        openContextMenu?.(item.id);
      } else {
        closeContextMenu?.();
      }
    },
    [openContextMenu, closeContextMenu, item.id]
  );

  const label = item.renderLabel ? (
    <CustomRowLabel item={item} api={api} labelContext={labelContext} />
  ) : (
    item.name
  );
  const storyId = isStoryRow(item) ? item.storyRowOf : item.id;

  return (
    <>
      <RowFocusReporter
        itemId={item.id}
        isFocused={isFocused}
        isFocusVisible={isFocusVisible}
        onRowFocus={onRowFocus}
      />
      <IndentLines level={item.depth} selectionLevel={selectionLineLevel} />
      <StyledContent>
        {leadingIcon}
        <StyledLabel>
          {(item.type === 'story' || item.type === 'docs') && !isBranch(item) ? (
            <StoryLink
              api={api}
              refId={refId === DEFAULT_REF_ID ? undefined : refId}
              storyId={storyId}
              viewMode={item.type}
            >
              {label}
            </StoryLink>
          ) : (
            label
          )}
        </StyledLabel>
        {renderContextMenu && (
          // react-aria selects rows on pointerdown; the press that opens the menu must not
          // also activate the row underneath (navigate, or fold the branch under the menu).
          <MenuTriggerContainer
            onPointerDown={stopRowPress}
            onMouseDown={stopRowPress}
            onTouchStart={stopRowPress}
          >
            <ContextMenu
              context={item}
              isOpen={isContextMenuOpen}
              setIsOpen={handleContextMenuOpenChange}
              onSelectStoryId={onSelectStoryId}
              api={api}
              openedBy={openedBy}
              hasProviderMenuEntries={hasProviderMenuEntries}
              shortcutKeys={shortcutKeys}
              isFullyExpanded={isFullyExpanded}
              onExpandCollapseAll={onExpandCollapseAll}
            />
          </MenuTriggerContainer>
        )}
        {(changeStatusIcon || testStatusIcon) && (
          <StatusIconContainer role="status" aria-live="off">
            {changeStatusIcon && (
              <StatusBadge
                role="img"
                aria-label={`Change status: ${getStatusLabel(changeStatus)}`}
                data-testid="tree-change-status-button"
              >
                {changeStatusIcon}
              </StatusBadge>
            )}
            {testStatusIcon && (
              <StatusBadge
                role="img"
                aria-label={`Test status: ${getStatusLabel(testStatus)}`}
                data-testid="tree-status-button"
              >
                {testStatusIcon}
              </StatusBadge>
            )}
          </StatusIconContainer>
        )}
      </StyledContent>
    </>
  );
});

export const TreeNode = React.memo<TreeNodeProps>(function TreeNode({
  item,
  refId,
  labelContext,
  isExpanded,
  hasChildItems = false,
  startsSection = false,
  api,
  onSelectStoryId,
  openContextMenu,
  closeContextMenu,
  hasTestProviders = false,
  shortcutKeys,
  onRowFocus,
  isFullyExpanded,
  onExpandCollapseAll,
  children,
}) {
  const theme = useTheme();
  const rowStatus = useRowStatus(item.id);

  // Get all status icons for this node.
  const { changeStatus, changeStatusIcon, testStatus, testStatusIcon, statusTextColor } = useMemo<{
    changeStatus: StatusValue;
    changeStatusIcon: React.ReactNode | null;
    testStatus: StatusValue;
    testStatusIcon: React.ReactNode | null;
    statusTextColor: string | null;
  }>(() => {
    const { icon: changeStatusIcon, textColor: changeTextColor } = getStatus(
      theme,
      rowStatus.change
    );
    const { icon: testStatusIcon, textColor: testTextColor } = getStatus(theme, rowStatus.test);

    return {
      changeStatus: rowStatus.change,
      changeStatusIcon,
      testStatus: rowStatus.test,
      testStatusIcon,
      statusTextColor: testTextColor ?? changeTextColor,
    };
  }, [rowStatus, theme]);

  const itemIsBranch = isBranch(item);

  // The row type that addons and end-to-end tests select on. A test entry reports its subtype, and
  // a docs entry reports 'document'.
  const nodeType =
    'subtype' in item && item.subtype === 'test'
      ? 'test'
      : item.type === 'docs'
        ? 'document'
        : item.type;

  const hasProviderMenuEntries = useMemo(
    () => hasProviderMenuEntriesFor(api, item, hasTestProviders),
    [api, item, hasTestProviders]
  );

  const renderContextMenu = useMemo(
    () => hasContextMenu(item, hasProviderMenuEntries),
    [item, hasProviderMenuEntries]
  );
  // Compute final aria-label including test status and keyboard shortcut discovery.
  const ariaLabel = useMemo(() => {
    let label = item.renderAriaLabel?.(item, api, labelContext) || item.name;

    if (testStatus !== 'status-value:unknown') {
      label += `. ${STATUS_ANNOUNCEMENTS[testStatus]}`;
    }

    if (changeStatus !== 'status-value:unknown') {
      label += `. ${STATUS_ANNOUNCEMENTS[changeStatus]}`;
    }

    // The context-menu shortcut may be absent, e.g. when shortcuts are disabled.
    if (renderContextMenu && shortcutKeys?.contextMenu) {
      const shortcut = shortcutToHumanString(shortcutKeys.contextMenu);
      label += `. Press ${shortcut} for more actions`;
    }
    return label;
  }, [item, api, labelContext, renderContextMenu, changeStatus, testStatus, shortcutKeys]);

  const leadingIcon = useMemo(() => {
    if (item.type === 'root') {
      return (
        <ExpandToggleButton slot="chevron" aria-label={isExpanded ? 'Collapse' : 'Expand'}>
          <CollapseIcon isExpanded={isExpanded} />
        </ExpandToggleButton>
      );
    }

    if (itemIsBranch) {
      return (
        <ExpandToggleButton slot="chevron" aria-label={isExpanded ? 'Collapse' : 'Expand'}>
          <span className="hover-only">{<CollapseIcon isExpanded={isExpanded} />}</span>
          <span className="static-only">
            <TypeIconWithSymbol item={item} />
          </span>
        </ExpandToggleButton>
      );
    }

    return <TypeIconWithSymbol item={item} />;
  }, [item, itemIsBranch, isExpanded]);

  return (
    <TreeItem
      // React-aria renders every item into its hidden collection, and only the visible ones as
      // rows. `render` runs for a row only, so the other items skip the row's styles.
      render={(props) => (
        <TreeRow
          {...props}
          $level={item.depth}
          $textColor={statusTextColor}
          $startsSection={startsSection}
          $isRoot={item.type === 'root'}
        />
      )}
      textValue={item.name}
      hasChildItems={hasChildItems}
      aria-label={ariaLabel}
      // The collection key must be the raw entry id: selection, expansion, and the delegated
      // DOM handlers all resolve keys against the index hash. Each ref renders its own tree
      // (its own collection), so ids need no cross-ref disambiguation.
      id={item.id}
      key={item.id}
      // Addons and end-to-end tests select rows by these attributes.
      className={item.type === 'root' ? 'sidebar-subheading' : 'sidebar-item'}
      data-item-id={item.id}
      data-ref-id={refId}
      data-nodetype={nodeType}
    >
      <TreeItemContent>
        {({ isFocused, isFocusVisible }) => (
          <TreeRowContent
            item={item}
            refId={refId}
            api={api}
            labelContext={labelContext}
            onSelectStoryId={onSelectStoryId}
            openContextMenu={openContextMenu}
            closeContextMenu={closeContextMenu}
            shortcutKeys={shortcutKeys}
            onRowFocus={onRowFocus}
            isFullyExpanded={isFullyExpanded}
            onExpandCollapseAll={onExpandCollapseAll}
            isFocused={isFocused}
            isFocusVisible={isFocusVisible}
            leadingIcon={leadingIcon}
            renderContextMenu={renderContextMenu}
            hasProviderMenuEntries={hasProviderMenuEntries}
            changeStatus={changeStatus}
            changeStatusIcon={changeStatusIcon}
            testStatus={testStatus}
            testStatusIcon={testStatusIcon}
          />
        )}
      </TreeItemContent>
      {children}
    </TreeItem>
  );
});
