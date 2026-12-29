// @vitest-environment happy-dom
import React from 'react';

import { act, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { ScrollAreaContext } from './SidebarScrollArea.tsx';
import { treeHeight, TREE_ROW_HEIGHT, SECTION_GAP, flattenRows } from './treeGeometry.ts';
import { useDeferredTree } from './useDeferredTree.ts';

afterEach(() => vi.unstubAllGlobals());

function Block({ defer }: { defer: boolean }) {
  const placeholder = useDeferredTree(defer);
  return placeholder ? <div ref={placeholder}>waiting</div> : <div>mounted</div>;
}

function setup() {
  const observe = vi.fn();
  const disconnect = vi.fn();
  let notify!: (entries: { isIntersecting: boolean }[]) => void;
  const root = document.createElement('div');
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: typeof notify, options: IntersectionObserverInit) {
        expect(options.root).toBe(root);
        notify = callback;
      }
      observe = observe;
      disconnect = disconnect;
    }
  );
  const tree = (defer: boolean) => (
    <ScrollAreaContext.Provider value={{ current: root }}>
      <Block defer={defer} />
    </ScrollAreaContext.Provider>
  );
  const view = render(tree(true));
  expect(observe).toHaveBeenCalledWith(view.getByText('waiting'));
  return {
    view,
    tree,
    disconnect,
    intersect: (isIntersecting: boolean) => act(() => notify([{ isIntersecting }])),
  };
}

it('reserves space until near the scroller and then stops observing', () => {
  const { view, disconnect, intersect } = setup();
  intersect(false);
  expect(view.container.textContent).toBe('waiting');
  intersect(true);
  expect(view.container.textContent).toBe('mounted');
  expect(disconnect).toHaveBeenCalledOnce();
});

it('mounts a selected or focused tree immediately and keeps it mounted', () => {
  const { view, tree, disconnect } = setup();
  view.rerender(tree(false));
  expect(view.container.textContent).toBe('mounted');
  view.rerender(tree(true));
  expect(view.container.textContent).toBe('mounted');
  expect(disconnect).toHaveBeenCalledOnce();
});

it('disconnects a tree removed before first use', () => {
  const { view, disconnect } = setup();
  view.unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});

it('renders without an intersection observer', () => {
  vi.stubGlobal('IntersectionObserver', undefined);
  expect(render(<Block defer />).container.textContent).toBe('mounted');
});

it('reserves the full row height including inter-section gaps', () => {
  const rows = flattenRows([], new Set());
  expect(treeHeight(rows)).toBe(0);
  expect(
    treeHeight({ ...rows, offsets: [0, TREE_ROW_HEIGHT, TREE_ROW_HEIGHT * 2 + SECTION_GAP] })
  ).toBe(3 * TREE_ROW_HEIGHT + SECTION_GAP);
});
