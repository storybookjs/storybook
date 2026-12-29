import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { TooltipNote } from 'storybook/internal/components';
import { PRELOAD_ENTRIES, SIDEBAR_OPEN_CONTEXT_MENU } from 'storybook/internal/core-events';

import { Collection } from 'react-aria-components/Collection';
import { Tree as AriaTree } from 'react-aria-components/Tree';
import { Virtualizer } from 'react-aria-components/Virtualizer';

import {
  addStoryRows,
  getAncestorIds,
  hoistSingleStoryComponents,
  indexToTree,
  isBranch,
  isStoryRow,
  storyRowId,
  type TreeEntry,
} from '../../utils/tree.ts';
import { TreeNode, type ReportRowFocus, type TreeNodeProps } from './TreeNode.tsx';

import {
  Addon_TypesEnum,
  type StatusValue,
  type StatusesByStoryIdAndTypeId,
} from 'storybook/internal/types';

import { shortcutToHumanString, useStorybookApi, type IndexHash } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import { getGroupDualStatus, shouldShowChangeStatus } from '../../utils/status.tsx';
import { useLayout } from '../layout/LayoutProvider.tsx';
import type { ContextMenuTrigger } from './ContextMenu.tsx';
import { hasContextMenu, hasProviderMenuEntriesFor } from './ContextMenu.tsx';
import {
  ContextMenuStoreContext,
  createContextMenuStore,
  type ContextMenuStore,
} from './ContextMenuStore.tsx';
import { DEFAULT_REF_ID } from './Sidebar.tsx';
import { ScrollAreaContext } from './SidebarScrollArea.tsx';
import {
  createStatusStore,
  StatusStoreContext,
  type RowStatus,
  type StatusStore,
} from './StatusStore.tsx';
import {
  TREE_ROW_HEIGHT,
  flattenRows,
  treeHeight,
  scrollTopWithin,
  treeTopWithin,
} from './treeGeometry.ts';
import {
  INDENT_LINE_OPACITY_VAR,
  SelectionLineStoreContext,
  createSelectionLineStore,
  type SelectionLine,
  type SelectionLineStore,
} from './TreeIndentLines.tsx';
import { TreeRowLayout } from './TreeRowLayout.ts';
import { TreeStickyRows, getStickyRowIds } from './TreeStickyRows.tsx';
import type { SidebarLabelContext } from './types.ts';
import { useDeferredTree } from './useDeferredTree.ts';
import { useExpanded } from './useExpanded.ts';

// The tree takes its natural height and scrolls with the sidebar's one scroll area. The
// virtualizer still only renders the rows near the visible area: react-aria's scroll view tracks
// an ancestor scroller as well as its own element.
const StyledAriaTree = styled(AriaTree)({
  listStyle: 'none',
  padding: 0,
  margin: 0,
  outline: 'none',
});

const TreeWrapper = styled.div({
  position: 'relative',
  // Contain the z-index of the overlays, so that UI outside the tree still paints above them.
  isolation: 'isolate',
  // Show the indent lines only while the pointer is over the tree, or while a row holds keyboard
  // focus. The selection line ignores this.
  '&:hover, &:has(:focus-visible)': {
    [INDENT_LINE_OPACITY_VAR]: 1,
  },
});

// Without CSS anchor positioning the note cannot follow the focused row, so it only renders
// where that works. `anchors-visible` keeps it off screen while the row is scrolled past the
// visible band; the render gate on keyboard focus hides it the rest of the time.
const supportsAnchorPositioning =
  typeof CSS !== 'undefined' &&
  !!CSS.supports?.('anchor-name: --sb-probe') &&
  !!CSS.supports?.('position-visibility: anchors-visible');

const FocusTooltipNote = styled(TooltipNote)({
  marginBlockStart: 8,
  marginInlineEnd: -4,
  position: 'fixed',
  zIndex: 2,
  positionAnchor: '--focused-treenode',
  positionArea: 'span-x-start y-end',
  positionVisibility: 'anchors-visible',
});

interface TreeProps {
  allStatuses?: StatusesByStoryIdAndTypeId;
  /** Active inclusive status filters; passed as a prop so Tree doesn't subscribe to all state. */
  includedStatusFilters?: StatusValue[];
  refId: string;
  data: IndexHash;
  selectedStoryId: string | null;
  onSelectStoryId: (storyId: string) => void;
}

function useTreeData({ data, selectedStoryId }: TreeProps) {
  // Rewrite the dataset: place the single child story in place of its component, and give every
  // story with tests a "Story" child row that opens it, because its own row toggles the tests.
  const hoistedData = useMemo(() => addStoryRows(hoistSingleStoryComponents(data)), [data]);

  // The row that stands for the selected story: its "Story" child row when the story has tests.
  const selectedRowId = useMemo(() => {
    if (!selectedStoryId) {
      return null;
    }
    const rowId = storyRowId(selectedStoryId);
    return isStoryRow(hoistedData[rowId]) ? rowId : selectedStoryId;
  }, [hoistedData, selectedStoryId]);

  // Switch to a tree structure from now on.
  const tree = useMemo(() => indexToTree(hoistedData), [hoistedData]);

  // Track expanded nodes, keep it in sync with props and enable keyboard shortcuts.
  const [expanded, setExpanded] = useExpanded({
    data: hoistedData,
    selectedStoryId: selectedRowId,
  });

  const rows = useMemo(() => flattenRows(tree, expanded), [tree, expanded]);
  return { hoistedData, selectedRowId, tree, expanded, setExpanded, rows };
}

// React Aria virtualizes rows within a tree, but mounting a virtualizer for every project
// still forces layout on the shared scroll area. Reserve the exact height until first use.
export const Tree = React.memo(function Tree({ defer, ...props }: TreeProps & { defer?: boolean }) {
  const model = useTreeData(props);
  const placeholder = useDeferredTree(!!defer && !props.selectedStoryId);
  if (placeholder) {
    return (
      <div
        ref={placeholder}
        data-deferred-tree={props.refId}
        style={{ height: treeHeight(model.rows) }}
      />
    );
  }
  return <MountedTree {...props} {...model} />;
});

function MountedTree({
  allStatuses,
  includedStatusFilters,
  refId,
  selectedStoryId,
  onSelectStoryId: onSelectStoryIdProp,
  hoistedData,
  selectedRowId,
  tree,
  expanded,
  setExpanded,
  rows,
}: TreeProps & ReturnType<typeof useTreeData>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const treeWrapperRef = useRef<HTMLDivElement>(null);
  // The sidebar's one scroll area, shared with every other tree block.
  const scrollerRef = useContext(ScrollAreaContext);
  const api = useStorybookApi();
  const { isMobile } = useLayout();
  const labelContext = useMemo<SidebarLabelContext>(
    () => ({ isMobile, location: 'sidebar' }),
    [isMobile]
  );
  const isModifiedFilterActive = (includedStatusFilters ?? []).includes('status-value:modified');
  // Whether any test provider is registered: gates the context menu on group/component rows.
  const hasTestProviders =
    Object.keys(api.getElements(Addon_TypesEnum.experimental_TEST_PROVIDER)).length > 0;

  // Keep the selection callback identity stable for the same reason: it feeds the memoized
  // row renderer.
  const onSelectStoryIdRef = useRef(onSelectStoryIdProp);
  onSelectStoryIdRef.current = onSelectStoryIdProp;
  const onSelectStoryId = useCallback((id: string) => onSelectStoryIdRef.current(id), []);

  // The row that holds focus, and whether the keyboard put it there. Each row reports its own
  // focus (see RowFocusReporter), because the sticky copies and the context-menu shortcut render
  // outside the react-aria tree and cannot read its focus state.
  const [rowFocus, setRowFocus] = useState<{ id: string; keyboard: boolean } | null>(null);
  // The context-menu shortcut acts on the focused row. React-aria keeps focus on a row that a
  // pointer press focused, so it is not always the row the user is looking at.
  const focusedItemId = rowFocus?.id ?? null;
  const focusedItemIdRef = useRef<string | null>(null);
  focusedItemIdRef.current = focusedItemId;
  // A pointer press never makes focus visible, so the indent lines mark the keyboard's row only.
  const keyboardFocusedItemId = rowFocus?.keyboard ? rowFocus.id : null;

  const reportRowFocus = useCallback<ReportRowFocus>((itemId, keyboard) => {
    setRowFocus((current) => {
      // A row clears the focus only while it still holds it, so the row losing focus cannot
      // undo the report of the row gaining it.
      if (keyboard === null) {
        return current?.id === itemId ? null : current;
      }
      return current?.id === itemId && current.keyboard === keyboard
        ? current
        : { id: itemId, keyboard };
    });
  }, []);

  const groupDualStatus = useMemo(
    () => getGroupDualStatus(hoistedData, allStatuses ?? {}),
    [hoistedData, allStatuses]
  );

  // What each row shows, with the change status already masked by the modified filter. Rows read
  // this from the store, so toggling the filter reaches only the rows whose own icon changes.
  const rowStatuses = useMemo(() => {
    const result = new Map<string, RowStatus>();
    for (const [itemId, { change, test }] of groupDualStatus) {
      result.set(itemId, {
        change: shouldShowChangeStatus(change.value, isModifiedFilterActive)
          ? change.value
          : 'status-value:unknown',
        test: test.value,
      });
    }
    return result;
  }, [groupDualStatus, isModifiedFilterActive]);

  // Seeded on the first render, so no row renders once without its status and again with it.
  const statusStoreRef = useRef<StatusStore | null>(null);
  statusStoreRef.current ??= createStatusStore(rowStatuses);
  // Later updates land before paint, so a row never shows one frame of its previous status.
  useLayoutEffect(() => {
    statusStoreRef.current!.setState(rowStatuses);
  }, [rowStatuses]);

  // Read once per render and handed down to the rows: each row used to read it for its label and
  // its ⋯ button, which added up to thousands of calls. The store hands out the same object until
  // the shortcuts change, so the memoized row renderer stays stable.
  const shortcutKeys = api.getShortcutKeys();
  const contextMenuShortcut = useMemo(
    () => (shortcutKeys?.contextMenu ? shortcutToHumanString(shortcutKeys.contextMenu) : undefined),
    [shortcutKeys]
  );

  // The note that tells the user which shortcut opens the actions of the focused row. Rows compute
  // the same availability for their own ⋯ button (see TreeNode). Gated on keyboard focus so a
  // pointer-focused row never renders an anchorless note at the viewport origin.
  const focusedItemShortcutLabel = useMemo(() => {
    if (!supportsAnchorPositioning || !keyboardFocusedItemId || !contextMenuShortcut) {
      return null;
    }

    const item = hoistedData[keyboardFocusedItemId];
    if (!item) {
      return null;
    }

    if (!hasContextMenu(item, hasProviderMenuEntriesFor(api, item, hasTestProviders))) {
      return null;
    }

    const itemStatus = groupDualStatus.get(keyboardFocusedItemId);
    const changeStatus = itemStatus?.change.value ?? 'status-value:unknown';
    const testStatus = itemStatus?.test.value ?? 'status-value:unknown';

    return changeStatus !== 'status-value:unknown' || testStatus !== 'status-value:unknown'
      ? 'Status and actions'
      : 'Actions';
  }, [
    keyboardFocusedItemId,
    contextMenuShortcut,
    hoistedData,
    groupDualStatus,
    hasTestProviders,
    api,
  ]);

  // React-aria expects a Set for selectedKeys. Memoize so Tree's children see a stable ref.
  const selectedKeys = useMemo(
    () => (selectedRowId ? new Set([selectedRowId]) : EMPTY_KEYS),
    [selectedRowId]
  );

  // The children of this row share the selection line.
  const selectedParentId = useMemo(() => {
    const entry = selectedRowId ? hoistedData[selectedRowId] : undefined;
    return !entry || entry.type === 'root' ? null : (entry.parent ?? null);
  }, [selectedRowId, hoistedData]);

  // Stable handlers so children (especially TreeNode) can rely on prop identity.
  const handleExpandedChange = useCallback(
    (keys: Set<React.Key>) => {
      setExpanded({ ids: Array.from(keys).map(String) });
    },
    [setExpanded]
  );

  // react-aria's selectionBehavior="replace" makes selection follow focus, so onSelectionChange
  // fires as focus moves (arrow keys, Tab, programmatic focus) — not only on genuine activation.
  // Acting on those would expand/collapse a branch or navigate a story merely because focus
  // landed on the row. This flag is true only while a pointer press or Space keypress is being
  // handled on the tree, so handleSelectionChange can ignore focus-driven changes. Enter and
  // double-click activate through onAction, which fires regardless.
  const isActivatingRef = useRef(false);
  // The modality of the last input inside the tree. The ⋯ button opens its menu through
  // react-aria's press handling, which doesn't tell us whether it was a click or Enter/Space, so
  // the capture-phase listeners below record it: opening the menu via keyboard autofocuses the
  // first item, while a mouse click does not.
  const lastInputModalityRef = useRef<ContextMenuTrigger>('pointer');
  // True between a mouse double-click and the action react-aria raises for it. Each of its two
  // presses has already activated the row through the selection, so that action is a third
  // activation and must be dropped, or two rapid clicks on a branch end up toggling it three
  // times. A touch, pen or virtual press raises an action with no press of its own, so those
  // actions must go through: the flag is set by the dblclick event alone, and cleared by the
  // next click or input so that it can never be left armed.
  const isDoubleClickActionRef = useRef(false);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    let lowerFlag: ReturnType<typeof setTimeout> | null = null;
    const onInputStart = (event: PointerEvent | KeyboardEvent) => {
      lastInputModalityRef.current = event.type === 'pointerdown' ? 'pointer' : 'keyboard';
      isDoubleClickActionRef.current = false;
      // A pointer press or Space activates the row through react-aria's selection, which reports
      // the change while this very event is still being dispatched. The flag is raised for that
      // press alone and lowered once the dispatch is over, so no end of the press has to arrive:
      // a press the browser cancels, or one released over the preview, cannot leave it raised
      // for the next arrow key. A timer rather than a microtask: the browser runs microtasks
      // between the listeners of a native event, so a microtask would lower the flag before
      // react-aria's own listener, in the bubble phase, gets to read it. Enter, a double-click
      // and a touch open the row through the action and never read the flag.
      if (event.type === 'pointerdown' || (event as KeyboardEvent).key === ' ') {
        isActivatingRef.current = true;
        if (lowerFlag !== null) {
          clearTimeout(lowerFlag);
        }
        lowerFlag = setTimeout(() => {
          lowerFlag = null;
          isActivatingRef.current = false;
        }, 0);
      }
    };
    const onClick = () => {
      isDoubleClickActionRef.current = false;
    };
    const onDoubleClick = () => {
      isDoubleClickActionRef.current = true;
    };
    container.addEventListener('pointerdown', onInputStart, { capture: true });
    container.addEventListener('keydown', onInputStart, { capture: true });
    container.addEventListener('click', onClick, { capture: true });
    container.addEventListener('dblclick', onDoubleClick, { capture: true });
    return () => {
      container.removeEventListener('pointerdown', onInputStart, { capture: true });
      container.removeEventListener('keydown', onInputStart, { capture: true });
      container.removeEventListener('click', onClick, { capture: true });
      container.removeEventListener('dblclick', onDoubleClick, { capture: true });
      if (lowerFlag !== null) {
        clearTimeout(lowerFlag);
      }
    };
  }, []);

  // Use refs so the callbacks below can read the latest values without re-creating.
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const hoistedDataRef = useRef(hoistedData);
  hoistedDataRef.current = hoistedData;
  const setExpandedRef = useRef(setExpanded);
  setExpandedRef.current = setExpanded;
  const selectedStoryIdRef = useRef(selectedStoryId);
  selectedStoryIdRef.current = selectedStoryId;

  // A branch toggles its own expansion and nothing more: by design, opening a component no longer
  // navigates to its first story, as the previous sidebar did. A leaf navigates to its story or
  // docs page; the "Story" row of a story with tests navigates to that story. On mobile the tree
  // lives in the menu drawer, which closes once a story is chosen.
  const activateRow = useCallback(
    (itemId: string) => {
      const item = hoistedDataRef.current[itemId];
      if (item && isBranch(item)) {
        setExpanded({ ids: [itemId], append: true, value: !expandedRef.current.has(itemId) });
      } else {
        onSelectStoryId(isStoryRow(item) ? item.storyRowOf : itemId);
        if (isMobile) {
          api.setMobileNavigation(false);
        }
      }
    },
    [api, isMobile, onSelectStoryId, setExpanded]
  );

  // A pointer click and Space both reach the tree as a selection change.
  const handleSelectionChange = useCallback(
    (keys: 'all' | Set<React.Key>) => {
      if (keys === 'all') {
        return;
      }
      // Ignore selection changes that merely follow focus (arrow keys, Tab, programmatic focus):
      // only a pointer press or Space activates a row. Otherwise navigating past a branch would
      // toggle its expansion. See isActivatingRef.
      if (!isActivatingRef.current) {
        return;
      }
      const selectedKey = Array.from(keys)[0];
      if (typeof selectedKey === 'string') {
        activateRow(selectedKey);
      }
    },
    [activateRow]
  );

  // Enter, a touch or virtual press, and a mouse double-click reach the tree as an action. The
  // double-click's presses have activated the row already (see isDoubleClickActionRef).
  const handleAction = useCallback(
    (key: React.Key) => {
      if (isDoubleClickActionRef.current) {
        isDoubleClickActionRef.current = false;
        return;
      }
      activateRow(String(key));
    },
    [activateRow]
  );

  // The open menu lives in a store rather than in React state: the tree renders nothing from it,
  // and only the row that opens or closes its menu needs to re-render (see ContextMenuStore).
  const contextMenuStoreRef = useRef<ContextMenuStore | null>(null);
  contextMenuStoreRef.current ??= createContextMenuStore();

  // Open or close the context menu. Stable callbacks for children. When the caller does not name an
  // opener (the ⋯ button), take the last input modality, so that Enter and Space open the menu with
  // keyboard semantics and a mouse click opens it with pointer semantics.
  const openContextMenu = useCallback((itemId: string, openedBy?: ContextMenuTrigger) => {
    contextMenuStoreRef.current!.setState({
      itemId,
      openedBy: openedBy ?? lastInputModalityRef.current,
    });
  }, []);
  const closeContextMenu = useCallback(() => contextMenuStoreRef.current!.setState(null), []);

  // Expand all branch descendants of a root without expanding the root's own rows' siblings.
  const expandUnder = useCallback((rootId: string) => {
    const branches = getBranchDescendants(hoistedDataRef.current, rootId);
    setExpandedRef.current({ ids: branches, append: true, value: true });
  }, []);

  const collapseUnder = useCallback((rootId: string) => {
    const branches = getBranchDescendants(hoistedDataRef.current, rootId);
    setExpandedRef.current({ ids: branches, append: true, value: false });
  }, []);

  // Geometry of the visible rows, in render order.

  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // The ancestors of the top row, kept in view above the tree.
  const [stickyIds, setStickyIds] = useState<string[]>([]);
  const stickyIdsRef = useRef<string[]>([]);

  // The row under the pointer, tracked so a branch's first story preloads once per hover.
  const hoveredRowRef = useRef<{ id: string; sticky: boolean } | null>(null);

  // The rows that carry the selection line: every row of the selected parent's subtree, at the
  // level of its direct children. Distributed through a store, so only rows entering or leaving
  // the selection re-render when it moves.
  const selectionLine = useMemo<SelectionLine | null>(() => {
    const { ids, offsets, depths, indexById, subtreeBottoms } = rows;
    const parentIndex = selectedParentId === null ? undefined : indexById.get(selectedParentId);
    if (parentIndex === undefined) {
      return null;
    }
    const firstChildIndex = parentIndex + 1;
    if (depths[firstChildIndex] !== depths[parentIndex] + 1) {
      return null;
    }
    const bottom = subtreeBottoms.get(selectedParentId!) ?? 0;
    const rowIds = new Set<string>();
    for (let index = firstChildIndex; index < ids.length && offsets[index] < bottom; index += 1) {
      rowIds.add(ids[index]);
    }
    return { level: depths[firstChildIndex], rowIds };
  }, [rows, selectedParentId]);
  const selectionLineStoreRef = useRef<SelectionLineStore | null>(null);
  selectionLineStoreRef.current ??= createSelectionLineStore();
  useEffect(() => {
    selectionLineStoreRef.current!.setState(selectionLine);
  }, [selectionLine]);

  // Recompute the sticky rows on every scroll and whenever the geometry changes. A resize alone
  // can reveal rows, so the scroller is observed as well. The indent lines never take part: they
  // live in the scrolled content and in the sticky rows themselves.
  useEffect(() => {
    const scroller = scrollerRef?.current;
    const wrapper = treeWrapperRef.current;
    if (!scroller || !wrapper) {
      return;
    }
    let frame: number | null = null;
    const update = () => {
      frame = null;
      const stickyRowIds = getStickyRowIds(
        rowsRef.current,
        hoistedDataRef.current,
        scrollTopWithin(scroller, wrapper)
      );
      stickyIdsRef.current = stickyRowIds;
      setStickyIds((current) =>
        current.length === stickyRowIds.length &&
        current.every((id, index) => id === stickyRowIds[index])
          ? current
          : stickyRowIds
      );
    };
    const scheduleUpdate = () => {
      frame ??= requestAnimationFrame(update);
    };
    update();
    scroller.addEventListener('scroll', scheduleUpdate, { passive: true });
    const resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(scroller);
    // Content above this tree in the shared scroller (another block expanding, loading or
    // collapsing) moves the wrapper without resizing the scroller or firing a scroll. Observe
    // the scroller's direct children too, and refresh that set when blocks mount or unmount.
    const observeChildren = () => {
      for (const child of scroller.children) {
        resizeObserver.observe(child);
      }
    };
    observeChildren();
    const mutationObserver = new MutationObserver(() => {
      observeChildren();
      scheduleUpdate();
    });
    mutationObserver.observe(scroller, { childList: true });
    return () => {
      scroller.removeEventListener('scroll', scheduleUpdate);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    };
  }, [rows, scrollerRef]);

  // One delegated listener preloads the story a hovered row would open. It sits on the wrapper,
  // so it also sees the sticky rows, which are outside the scroller.
  useEffect(() => {
    const wrapper = treeWrapperRef.current;
    if (!wrapper) {
      return;
    }
    let preloadedId: string | null = null;
    const setHovered = (next: { id: string; sticky: boolean } | null) => {
      const previous = hoveredRowRef.current;
      if (previous?.id === next?.id && previous?.sticky === next?.sticky) {
        return;
      }
      hoveredRowRef.current = next;

      const item = next && !next.sticky ? hoistedDataRef.current[next.id] : undefined;
      if (!item || next!.id === preloadedId) {
        return;
      }
      // A component stands for the entry that selecting it opens. A root or group opens nothing.
      const entry =
        item.type === 'component'
          ? api.resolveLeafEntry(item.id, refId === DEFAULT_REF_ID ? undefined : refId)
          : item;
      if (entry?.type !== 'story' && entry?.type !== 'docs') {
        return;
      }
      preloadedId = next!.id;
      // The preview has then usually started to load by the time the user clicks.
      api.emit(PRELOAD_ENTRIES, {
        ids: [isStoryRow(entry) ? entry.storyRowOf : entry.id],
        source: 'hover',
        options: { target: refId },
      });
    };
    const onOver = (event: Event) => {
      const target = event.target as Element | null;
      const sticky = target?.closest?.('[data-sticky-item-id]');
      if (sticky) {
        setHovered({ id: sticky.getAttribute('data-sticky-item-id')!, sticky: true });
        return;
      }
      const row = target?.closest?.('[data-item-id]');
      setHovered(row ? { id: row.getAttribute('data-item-id')!, sticky: false } : null);
    };
    const onLeave = () => setHovered(null);
    wrapper.addEventListener('mouseover', onOver, { passive: true });
    wrapper.addEventListener('mouseleave', onLeave);
    return () => {
      wrapper.removeEventListener('mouseover', onOver);
      wrapper.removeEventListener('mouseleave', onLeave);
    };
  }, [api, refId]);

  // Scroll a row into view arithmetically: virtualized rows may not exist in the DOM, and the
  // sticky rows cover the top of the viewport, so the target lands below the stack it would
  // produce (its own ancestors). 'center-if-hidden' leaves a visible row alone and centers one
  // that is not; 'nearest' moves the row just inside the visible band.
  const scrollRowIntoView = useCallback(
    (itemId: string, block: 'center' | 'nearest' | 'center-if-hidden'): boolean => {
      const scroller = scrollerRef?.current;
      const wrapper = treeWrapperRef.current;
      if (!scroller || !wrapper) {
        return false;
      }
      const { offsets, indexById } = rowsRef.current;
      const index = indexById.get(itemId);
      if (index === undefined) {
        return false;
      }
      // Rows are placed inside this tree, and the scroll area holds every tree, so the row's place
      // in the scroll content starts at the top of this tree.
      const offset = treeTopWithin(scroller, wrapper) + offsets[index];
      // The sticky rows cover `stack` px at the top. The floating sidebar-bottom widget covers
      // `bottomInset` px at the bottom, reserved as the scroller's padding-bottom. A row is fully
      // visible only between them.
      const stack = getAncestorIds(hoistedDataRef.current, itemId).length * TREE_ROW_HEIGHT;
      const bottomInset = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
      const viewTop = scroller.scrollTop + stack;
      const viewBottom = scroller.scrollTop + scroller.clientHeight - bottomInset - TREE_ROW_HEIGHT;
      const hidden = offset < viewTop || offset > viewBottom;
      if (block === 'center' || (block === 'center-if-hidden' && hidden)) {
        const half = Math.max((scroller.clientHeight - bottomInset - TREE_ROW_HEIGHT) / 2, stack);
        scroller.scrollTop = offset - half;
        return true;
      }
      if (block === 'nearest') {
        if (offset < viewTop) {
          scroller.scrollTop = offset - stack;
        } else if (offset > viewBottom) {
          // Reveal the row just above the widget, rather than jumping it to the top.
          scroller.scrollTop = offset + TREE_ROW_HEIGHT + bottomInset - scroller.clientHeight;
        }
      }
      return true;
    },
    [scrollerRef]
  );

  // Keep the keyboard-focused row clear of the sticky rows and of the floating bottom widget.
  // React-aria scrolls a focused row inside the raw viewport only, so a row behind either overlay
  // counts as visible and no scroll happens. The user then has to keep pressing until focus clears
  // the stack. A pointer click must not jump-scroll the row it lands on, so this runs for keyboard
  // navigation only.
  useEffect(() => {
    if (focusedItemId && lastInputModalityRef.current === 'keyboard') {
      scrollRowIntoView(focusedItemId, 'nearest');
    }
  }, [focusedItemId, scrollRowIntoView]);

  // Open the context menu for the right row when the global shortcut fires. Prefer the focused
  // row, and fall back to the selected story when focus is outside the tree.
  useEffect(() => {
    let frame: number | null = null;
    const handler = () => {
      // Every tree receives the event, one per composed ref. Fall back to the selected story of
      // this tree only when no row anywhere holds DOM focus. Otherwise the tree that owns the
      // focused row and the tree that owns the selection would both open a menu.
      const focusInAnyTree = !!document.activeElement?.closest('[data-item-id]');
      const itemId =
        focusedItemIdRef.current ?? (focusInAnyTree ? null : selectedStoryIdRef.current);
      if (!itemId) {
        return;
      }
      // The popover anchors to the ⋯ button of the row and takes its position once, when it
      // opens. A row outside the viewport is therefore scrolled into view first, because a
      // virtualized row mounts only near the viewport, and the menu opens on the next frame.
      const openWhenVisible = () => {
        const scroller = containerRef.current;
        const row = scroller?.querySelector(`[data-item-id="${CSS.escape(itemId)}"]`);
        const rowRect = row?.getBoundingClientRect();
        const scrollerRect = scroller?.getBoundingClientRect();
        if (
          rowRect &&
          scrollerRect &&
          rowRect.top >= scrollerRect.top &&
          rowRect.bottom <= scrollerRect.bottom
        ) {
          openContextMenu(itemId, 'keyboard');
          return;
        }
        scrollRowIntoView(itemId, 'center');
        frame = requestAnimationFrame(() => {
          frame = null;
          openContextMenu(itemId, 'keyboard');
        });
      };
      // The selected story can sit under a branch the user folded since, in which case its row
      // does not exist. Open the branches first, and go on once the rows have rendered.
      const folded = getAncestorIds(hoistedDataRef.current, itemId).filter(
        (id) => !expandedRef.current.has(id)
      );
      if (folded.length === 0) {
        openWhenVisible();
        return;
      }
      setExpanded({ ids: folded, value: true, append: true });
      frame = requestAnimationFrame(() => {
        frame = null;
        openWhenVisible();
      });
    };
    api.on(SIDEBAR_OPEN_CONTEXT_MENU, handler);
    return () => {
      api.off(SIDEBAR_OPEN_CONTEXT_MENU, handler);
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    };
  }, [api, openContextMenu, scrollRowIntoView, setExpanded]);

  // Scroll the selected story into view when it changes. A row that is out of view is centered,
  // as the sidebar always has: a story reached through the URL, the search, or story creation
  // then shows among its neighbors, and an overlay anchored to its row (the onboarding tour's
  // tooltip) has room around it. A visible row, such as one the user just clicked, stays put. A
  // newly selected row may not be in the DOM yet, because its ancestors expand in the same commit
  // but render on the next one. The effect therefore retries on every expansion change, and
  // stops once the row exists.
  const lastScrolledIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedRowId || lastScrolledIdRef.current === selectedRowId) {
      return;
    }
    if (scrollRowIntoView(selectedRowId, 'center-if-hidden')) {
      lastScrolledIdRef.current = selectedRowId;
    }
  }, [selectedRowId, expanded, scrollRowIntoView]);

  // Center the selected story once, when the tree mounts with a selection already made (a deep
  // link). A selection that arrives after a selection-less mount is a click on a visible row,
  // where a center scroll would pull the row out from under the pointer.
  const needsInitialCenterRef = useRef(selectedRowId != null);
  useEffect(() => {
    if (!needsInitialCenterRef.current || !selectedRowId) {
      return;
    }
    if (scrollRowIntoView(selectedRowId, 'center')) {
      needsInitialCenterRef.current = false;
      lastScrolledIdRef.current = selectedRowId;
    }
  }, [selectedRowId, expanded, scrollRowIntoView]);

  // One dependencies array shared by every Collection level, so react-aria's cached nodes are
  // invalidated consistently — a drifted copy at one level renders stale rows. Deliberately
  // minimal: invalidating the collection re-renders every row in the tree, which takes seconds
  // on fully-expanded trees. The open context menu reaches rows through ContextMenuStore
  // instead, and the statuses through StatusStore. hasTestProviders is baked into cached row
  // elements, so it must invalidate them when a provider registers.
  const collectionDependencies = useMemo(
    () => [expanded, hasTestProviders],
    [expanded, hasTestProviders]
  );

  // Memoize renderNode's returned closure so Collection receives a stable children prop
  // as long as the relevant inputs are stable.
  const nodeRenderer = useMemo(
    () =>
      renderNode({
        api,
        refId,
        onSelectStoryId,
        expanded,
        sectionStartIds: rows.sectionStartIds,
        labelContext,
        shortcutKeys,
        openContextMenu,
        closeContextMenu,
        hasTestProviders,
        onRowFocus: reportRowFocus,
        collectionDependencies,
        hoistedDataRef,
        expandUnder,
        collapseUnder,
      }),
    [
      api,
      refId,
      onSelectStoryId,
      expanded,
      rows.sectionStartIds,
      labelContext,
      shortcutKeys,
      openContextMenu,
      closeContextMenu,
      hasTestProviders,
      reportRowFocus,
      collectionDependencies,
      expandUnder,
      collapseUnder,
    ]
  );

  const treeLayout = useMemo(() => new TreeRowLayout(), []);
  treeLayout.setRows(rows);
  const treeLayoutOptions = useMemo(() => ({ rows }), [rows]);

  const collapseStickyRow = useCallback(
    (itemId: string) => setExpanded({ ids: [itemId], append: true, value: false }),
    [setExpanded]
  );

  // The react-aria tree re-renders every visible row whenever it renders, and it renders whenever
  // it receives new props. The element is therefore built only from the inputs the tree reads, so
  // that this component's own state (the focused row, the sticky rows) leaves the rows alone.
  const ariaTree = useMemo(
    () => (
      <Virtualizer layout={treeLayout} layoutOptions={treeLayoutOptions}>
        <StyledAriaTree
          ref={containerRef}
          aria-label="Stories"
          selectionMode="single"
          // With the default 'toggle' behavior react-aria treats Enter as a no-op while a
          // selection exists; 'replace' keeps Enter firing onAction on every row.
          selectionBehavior="replace"
          // The selection mirrors the current story, so it is never empty and clearing it
          // must not be offered.
          disallowEmptySelection
          // Stop react-aria from consuming Escape to clear the selection, which swallowed
          // the key before ancestors (like the mobile menu drawer) could act on it.
          escapeKeyBehavior="none"
          expandedKeys={expanded}
          onExpandedChange={handleExpandedChange}
          selectedKeys={selectedKeys}
          onSelectionChange={handleSelectionChange}
          onAction={handleAction}
        >
          <Collection items={tree} dependencies={collectionDependencies}>
            {nodeRenderer}
          </Collection>
        </StyledAriaTree>
      </Virtualizer>
    ),
    [
      treeLayout,
      treeLayoutOptions,
      expanded,
      handleExpandedChange,
      selectedKeys,
      handleSelectionChange,
      handleAction,
      tree,
      collectionDependencies,
      nodeRenderer,
    ]
  );

  return (
    <StatusStoreContext.Provider value={statusStoreRef.current}>
      <ContextMenuStoreContext.Provider value={contextMenuStoreRef.current}>
        <SelectionLineStoreContext.Provider value={selectionLineStoreRef.current}>
          <TreeWrapper ref={treeWrapperRef}>
            {/* First child, so that it sticks from the top of this tree rather than from its end. */}
            <TreeStickyRows
              ids={stickyIds}
              data={hoistedData}
              api={api}
              labelContext={labelContext}
              scrollerRef={scrollerRef}
              wrapperRef={treeWrapperRef}
              rowsRef={rowsRef}
              accentId={keyboardFocusedItemId}
              selectionLine={selectionLine}
              onCollapse={collapseStickyRow}
              openContextMenu={openContextMenu}
              hasTestProviders={hasTestProviders}
            />
            {ariaTree}
          </TreeWrapper>
          {focusedItemShortcutLabel && (
            <FocusTooltipNote note={focusedItemShortcutLabel} shortcut={contextMenuShortcut} />
          )}
        </SelectionLineStoreContext.Provider>
      </ContextMenuStoreContext.Provider>
    </StatusStoreContext.Provider>
  );
}

// Stable module-level constant so empty-state props don't bust React.memo equality checks.
const EMPTY_KEYS: Set<string> = new Set();

interface RenderNodeProps extends Pick<
  TreeNodeProps,
  'api' | 'refId' | 'onSelectStoryId' | 'labelContext' | 'shortcutKeys'
> {
  expanded: Set<string>;
  /** Section-start rows that carry the inter-section gap as padding. */
  sectionStartIds: Set<string>;
  openContextMenu: NonNullable<TreeNodeProps['openContextMenu']>;
  closeContextMenu: NonNullable<TreeNodeProps['closeContextMenu']>;
  hasTestProviders: boolean;
  onRowFocus: ReportRowFocus;
  /** Shared with every Collection level so react-aria invalidates its node cache consistently. */
  collectionDependencies: unknown[];
  /** Ref to the latest hoistedData, for computing per-root expand state without adding it as a dep. */
  hoistedDataRef: React.MutableRefObject<IndexHash>;
  /** Expand all branch descendants of a given root. */
  expandUnder: (rootId: string) => void;
  /** Collapse all branch descendants of a given root. */
  collapseUnder: (rootId: string) => void;
}

/** Returns all branch (non-leaf) descendant ids of a root, for bulk expand/collapse. */
function getBranchDescendants(data: IndexHash, rootId: string): string[] {
  const entry = data[rootId];
  if (!entry || !('children' in entry)) {
    return [];
  }
  const result: string[] = [];
  const stack = [...(entry.children ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    const child = data[id];
    if (!child) {
      continue;
    }
    if ('children' in child && child.children?.length) {
      result.push(id);
      stack.push(...child.children);
    }
  }
  return result;
}

function renderNode({
  expanded,
  sectionStartIds,
  openContextMenu,
  closeContextMenu,
  hasTestProviders,
  onRowFocus,
  collectionDependencies,
  hoistedDataRef,
  expandUnder,
  collapseUnder,
  ...props
}: RenderNodeProps) {
  const renderNodeLevel = (item: TreeEntry) => {
    let isFullyExpanded: boolean | undefined;
    let onExpandCollapseAll: (() => void) | undefined;

    if (item.type === 'root') {
      const branches = getBranchDescendants(hoistedDataRef.current, item.id);
      if (branches.length > 0) {
        isFullyExpanded = branches.every((id) => expanded.has(id));
        const targetExpand = !isFullyExpanded;
        const rootId = item.id;
        onExpandCollapseAll = () => {
          if (targetExpand) {
            expandUnder(rootId);
          } else {
            collapseUnder(rootId);
          }
        };
      }
    }

    const isExpanded = expanded.has(item.id);
    const hasChildItems = !!item.resolvedChildren?.length;

    return (
      <TreeNode
        {...props}
        key={item.id}
        item={item}
        isExpanded={isExpanded}
        hasChildItems={hasChildItems}
        startsSection={sectionStartIds.has(item.id)}
        openContextMenu={openContextMenu}
        closeContextMenu={closeContextMenu}
        hasTestProviders={hasTestProviders}
        onRowFocus={onRowFocus}
        isFullyExpanded={isFullyExpanded}
        onExpandCollapseAll={onExpandCollapseAll}
      >
        {/* A collapsed branch keeps its rows out of the collection. `hasChildItems` keeps it expandable. */}
        {hasChildItems && isExpanded && (
          <Collection items={item.resolvedChildren} dependencies={collectionDependencies}>
            {renderNodeLevel}
          </Collection>
        )}
      </TreeNode>
    );
  };
  return renderNodeLevel;
}
