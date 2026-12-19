import React, { useState } from 'react';

import {
  type API_PreparedStoryIndex,
  type API_Provider,
  type Addon_Collection,
  type Addon_TestProviderType,
  Addon_TypesEnum,
  type StatusValue,
  type StatusesByStoryIdAndTypeId,
} from 'storybook/internal/types';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { type ComponentEntry, type IndexHash, ManagerContext } from 'storybook/manager-api';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';

import {
  PRELOAD_ENTRIES,
  SIDEBAR_OPEN_CONTEXT_MENU,
  STORIES_COLLAPSE_ALL,
} from 'storybook/internal/core-events';

import { transformStoryIndexToStoriesHash } from '../../../manager-api/lib/stories.ts';
import { defaultShortcuts } from '../../settings/defaultShortcuts.tsx';
import { storyRowId } from '../../utils/tree.ts';
import { IconSymbols } from './IconSymbols.tsx';
import { index } from './mockdata.large.ts';
import { mockDataset } from './mockdata.ts';
import { DEFAULT_REF_ID } from './Sidebar.tsx';
import { SidebarScrollArea } from './SidebarScrollArea.tsx';
import { Tree } from './Tree.tsx';
import { TREE_INDENT_STEP, TREE_ROW_HEIGHT } from './treeGeometry.ts';

const managerContext: any = {
  state: {
    docsOptions: {
      defaultName: 'Docs',
      autodocs: 'tag',
      docsMode: false,
    },
  },
  api: {
    on: fn().mockName('api::on'),
    off: fn().mockName('api::off'),
    once: fn().mockName('api::once'),
    emit: fn().mockName('api::emit'),
    getShortcutKeys: fn(() => defaultShortcuts).mockName('api::getShortcutKeys'),
    getCurrentStoryData: fn().mockName('api::getCurrentStoryData'),
    getElements: fn(
      () =>
        ({
          'component-tests': {
            type: Addon_TypesEnum.experimental_TEST_PROVIDER,
            id: 'component-tests',
            render: () => 'Component tests',
            sidebarContextMenu: () => <div>TEST_PROVIDER_CONTEXT_CONTENT</div>,
          },
          'visual-tests': {
            type: Addon_TypesEnum.experimental_TEST_PROVIDER,
            id: 'visual-tests',
            render: () => 'Visual tests',
            sidebarContextMenu: () => null,
          },
        }) satisfies Addon_Collection<Addon_TestProviderType>
    ),
    getData: fn().mockName('api::getData'),
    resolveLeafEntry: fn().mockName('api::resolveLeafEntry'),
    getStoryHrefs: fn((storyId: string, options?: { refId?: string; viewMode?: string }) => ({
      managerHref: `?path=/${options?.viewMode ?? 'story'}/${options?.refId ? `${options.refId}_` : ''}${storyId}`,
      previewHref: '',
    })).mockName('api::getStoryHrefs'),
  },
};

const meta = {
  component: Tree,
  title: 'Sidebar/Tree',
  excludeStories: /.*Data$/,
  globals: {
    sb_theme: 'light',
    viewport: { value: 'sized' },
  },
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        sized: {
          name: 'Sized',
          styles: {
            width: '380px',
            height: '90%',
          },
        },
      },
    },
    chromatic: { viewports: [380] },
  },
  decorators: [
    // The sidebar gives every tree one shared scroll area; a tree does not scroll itself. A story
    // that needs the rows to overflow sets `parameters.scrollAreaHeight` to bound it.
    (storyFn, { parameters }) => (
      <ManagerContext.Provider value={managerContext}>
        <IconSymbols />
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            height: parameters.scrollAreaHeight,
          }}
        >
          <SidebarScrollArea>{storyFn()}</SidebarScrollArea>
        </div>
      </ManagerContext.Provider>
    ),
  ],
} satisfies Meta<typeof Tree>;

export default meta;

// @ts-expect-error (non strict)
const storyId = Object.values(index).find((story) => story.type === 'story').id;

type Story = StoryObj<Meta<typeof Tree>>;

export const Full: Story = {
  args: {
    refId: DEFAULT_REF_ID,
  },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
};

/**
 * The virtualizer must place every row exactly where the tree's row geometry puts it: rows are
 * 28px tall, and a row that starts a new top-level section carries the section gap as top
 * padding. Estimated heights would let unmeasured rows drift from that geometry after deep links,
 * misplacing the sticky rows, the indent lines, and scroll targeting.
 */
export const RowHeightsAndSectionGaps: Story = {
  args: {
    refId: DEFAULT_REF_ID,
  },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    // The first branch is open because it holds the selected story. Collapsing it moves every row
    // below it, which must land on the new geometry.
    const firstRow = canvasElement.querySelector<HTMLElement>('[data-item-id]')!;
    await waitFor(() => {
      expect(getComputedStyle(firstRow).pointerEvents).not.toBe('none');
    });
    await userEvent.click(firstRow);
    await waitFor(() => {
      expect(firstRow).toHaveAttribute('aria-expanded', 'false');
    });

    // Only the rows near the viewport are rendered, so each check below looks at the rendered
    // ones. React-aria stops virtualizing when NODE_ENV is 'test', so the Vitest run renders every
    // row and only builds with virtualization on (Chromatic) exercise the partial rendering.
    await waitFor(() => {
      const rows = Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-item-id]'))
        .map((el) => ({ el, top: el.getBoundingClientRect().top }))
        .sort((a, b) => a.top - b.top);
      expect(rows.length).toBeGreaterThan(2);
      let sawSectionGap = false;
      for (let i = 1; i < rows.length; i += 1) {
        // The section gap is padding inside the section-starting row's own box, so it widens the
        // step from that row to the next one.
        const gap = parseFloat(getComputedStyle(rows[i - 1].el).paddingBlockStart);
        sawSectionGap ||= gap > 0;
        // Within a device pixel: a zoomed browser snaps the rows' transforms to device pixels.
        expect(rows[i].top - rows[i - 1].top).toBeCloseTo(TREE_ROW_HEIGHT + gap, 0);
      }
      expect(sawSectionGap).toBe(true);
    });

    // The tree's reported height must reach exactly to its last row, or the next block in the
    // sidebar's shared scroll area would overlap the tree. The last row renders only once the
    // scroll area reaches the end of the tree.
    const scroller = canvasElement.querySelector<HTMLElement>(
      '[data-testid="sidebar-scroll-area"]'
    )!;
    scroller.scrollTop = scroller.scrollHeight;
    await waitFor(() => {
      const treeBottom = canvasElement
        .querySelector('[role="treegrid"]')!
        .getBoundingClientRect().bottom;
      const lastRowBottom = Math.max(
        ...Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-item-id]')).map(
          (el) => el.getBoundingClientRect().bottom
        )
      );
      expect(Math.round(treeBottom - lastRowBottom)).toBe(0);
    });
  },
};

/**
 * Escape pressed on a focused row must reach ancestors unconsumed. The mobile menu drawer hosts
 * the tree in a modal that closes on an unconsumed Escape, and react-aria would otherwise swallow
 * the key on every press to clear a selection that is controlled and never empty.
 */
export const EscapeReachesAncestors: Story = {
  args: {
    refId: DEFAULT_REF_ID,
  },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  decorators: [
    (storyFn) => (
      <div
        style={{ display: 'contents' }}
        data-testid="escape-recorder"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.currentTarget.dataset.escapeArrived = String(!event.nativeEvent.defaultPrevented);
          }
        }}
      >
        {storyFn()}
      </div>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-item-id]')!;
    await waitFor(() => {
      expect(getComputedStyle(row).pointerEvents).not.toBe('none');
    });
    await userEvent.click(row);
    // The virtualizer can re-render on selection and drop focus to <body>, where Escape would
    // bypass the tree entirely and prove nothing.
    await waitFor(() => {
      const active = canvasElement.ownerDocument.activeElement;
      expect(active?.closest('[data-item-id]')).toBeTruthy();
    });
    await userEvent.keyboard('{Escape}');
    expect(canvas.getByTestId('escape-recorder').dataset.escapeArrived).toBe('true');
  },
};
export const Dark: Story = {
  ...Full,
  globals: { sb_theme: 'dark' },
};

export const SingleStoryComponents: Story = {
  args: {
    refId: DEFAULT_REF_ID,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The hoisted single-story component renders exactly one row — the story replaces the
    // component instead of appearing alongside a phantom component row.
    await canvas.findAllByText('🔥 Single');
    await expect(canvasElement.querySelectorAll('[data-item-id="single"]').length).toBe(0);
    await expect(canvasElement.querySelectorAll('[data-item-id="single--single"]').length).toBe(1);
  },
  render: (args) => {
    const [selectedId, setSelectedId] = useState('tooltip-tooltipbuildlist--default');
    return (
      <Tree
        {...args}
        // @ts-expect-error (non strict)
        data={{
          ...{
            single: {
              type: 'component',
              name: 'Single',
              id: 'single',
              parent: null,
              depth: 0,
              children: ['single--single'],
              renderLabel: () => <span>🔥 Single</span>,
            },
            'single--single': {
              type: 'story',
              subtype: 'story',
              id: 'single--single',
              title: 'Single',
              name: 'Single',
              tags: [],
              prepared: true,
              args: {},
              argTypes: {},
              initialArgs: {},
              depth: 1,
              parent: 'single',
              renderLabel: () => <span>🔥 Single</span>,
              importPath: './single.stories.js',
            },
          },
          ...Object.keys(index).reduce((acc, key) => {
            if (key === 'tooltip-tooltipselect--default') {
              acc['tooltip-tooltipselect--tooltipselect'] = {
                ...index[key],
                id: 'tooltip-tooltipselect--tooltipselect',
                name: 'TooltipSelect',
              };
              return acc;
            }
            if (key === 'tooltip-tooltipselect') {
              acc[key] = {
                ...(index[key] as ComponentEntry),
                children: ['tooltip-tooltipselect--tooltipselect'],
              };
              return acc;
            }
            if (key.startsWith('tooltip')) {
              acc[key] = index[key];
            }
            return acc;
          }, {} as IndexHash),
        }}
        selectedStoryId={selectedId}
        onSelectStoryId={setSelectedId}
      />
    );
  },
};

export const DocsOnlySingleStoryComponents = {
  render: () => {
    const [selectedId, setSelectedId] = useState('tooltip-tooltipbuildlist--default');
    return (
      <Tree
        refId={DEFAULT_REF_ID}
        data={{
          'single--docs': {
            type: 'docs',
            id: 'single--docs',
            title: 'Single',
            name: 'Single',
            tags: [],
            prepared: true,
            depth: 0,
            importPath: './single.stories.js',
          },
          ...Object.keys(index).reduce((acc, key) => {
            if (key === 'tooltip-tooltipselect--default') {
              acc['tooltip-tooltipselect--tooltipselect'] = {
                ...index[key],
                id: 'tooltip-tooltipselect--tooltipselect',
                name: 'TooltipSelect',
              };
              return acc;
            }
            if (key === 'tooltip-tooltipselect') {
              acc[key] = {
                ...(index[key] as ComponentEntry),
                children: ['tooltip-tooltipselect--tooltipselect'],
              };
              return acc;
            }
            if (key.startsWith('tooltip')) {
              acc[key] = index[key];
            }
            return acc;
          }, {} as IndexHash),
        }}
        selectedStoryId={selectedId}
        onSelectStoryId={setSelectedId}
      />
    );
  },
};

/** A component whose stories are all hidden (`!dev`) shows as a single docs page. */
export const ComponentWithOnlyDocsLeft: Story = {
  render: () => (
    <Tree
      refId={DEFAULT_REF_ID}
      data={{
        'docs-only': {
          type: 'component',
          name: 'Docs Only',
          id: 'docs-only',
          depth: 0,
          children: ['docs-only--docs'],
          tags: [],
        },
        'docs-only--docs': {
          type: 'docs',
          id: 'docs-only--docs',
          title: 'Docs Only',
          name: 'Docs',
          tags: ['autodocs'],
          prepared: true,
          depth: 1,
          parent: 'docs-only',
          importPath: './docs-only.stories.js',
        },
      }}
      selectedStoryId={null}
      onSelectStoryId={fn().mockName('onSelectStoryId')}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-item-id="docs-only--docs"]')).not.toBeNull()
    );
    const docsItem = canvasElement.querySelector('[data-item-id="docs-only--docs"]');

    await expect(docsItem).toHaveAttribute('data-nodetype', 'document');
    await expect(docsItem).toHaveTextContent('Docs Only');
    await expect(canvasElement.querySelector('[data-item-id="docs-only"]')).toBeNull();
  },
};

const noConfigProvider: Parameters<typeof transformStoryIndexToStoriesHash>[1]['provider'] = {
  getConfig: () => ({}),
} as API_Provider<unknown>;

export const ComponentsWithSubcomponents: Story = {
  render: () => {
    const [hideSubcomponents, setHideSubcomponents] = useState(false);
    const [selectedId, setSelectedId] = useState('components-with-children--primary');
    const entries: API_PreparedStoryIndex['entries'] = Object.fromEntries(
      [
        ['components-with-children--primary', 'Components/With children'],
        ['components-with-children-child--primary', 'Components/With children/Child'],
        ['components-no-children--primary', 'Components/No children'],
        ['components-group-child--primary', 'Components/Group/Child'],
      ].map(([id, title]) => [
        id,
        {
          id,
          title,
          type: 'story',
          subtype: 'story',
          name: 'Primary',
          importPath: `./${id}.stories.ts`,
          tags: [],
        },
      ])
    );
    const data = transformStoryIndexToStoriesHash(
      { v: 5, entries },
      {
        provider: noConfigProvider,
        docsOptions: { docsMode: false },
        filters: {
          subcomponents: (entry) =>
            !hideSubcomponents || entry.title !== 'Components/With children/Child',
        },
        allStatuses: {},
      }
    );

    return (
      <div style={{ width: '100%' }}>
        <label>
          <input
            type="checkbox"
            checked={hideSubcomponents}
            onChange={(event) => setHideSubcomponents(event.target.checked)}
          />
          Hide subcomponents
        </label>
        <Tree
          refId={DEFAULT_REF_ID}
          data={data}
          selectedStoryId={selectedId}
          onSelectStoryId={setSelectedId}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector(`[data-item-id="${id}"]`);
    const component = () => row('components-with-children')?.querySelector('use');

    await waitFor(() => expect(component()).toHaveAttribute('xlink:href', '#icon--component'));
    await expect(row('components-group')?.querySelector('use')).toHaveAttribute(
      'xlink:href',
      '#icon--group'
    );
    await expect(row('components-with-children-child')).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('checkbox', { name: 'Hide subcomponents' }));
    await waitFor(() => expect(row('components-with-children-child')).not.toBeInTheDocument());
    await expect(component()).toHaveAttribute('xlink:href', '#icon--component');
  },
};

export const WithContextContent: Story = {
  ...DocsOnlySingleStoryComponents,
  parameters: {
    chromatic: { viewports: [1280] },
    viewport: {
      options: {
        desktop: {
          name: 'Desktop',
          styles: {
            width: '100%',
            height: '100%',
          },
        },
      },
    },
  },
  globals: {
    viewport: { value: 'desktop' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const link = await canvas.findByText('TooltipBuildList');
    await userEvent.hover(link);

    const contextButton = await canvas.findAllByTestId('context-menu');
    await userEvent.click(contextButton[0]);

    const popover = screen.getByRole('dialog');
    await expect(popover).toBeVisible();
    expect(popover).toHaveTextContent('TEST_PROVIDER_CONTEXT_CONTENT');

    // Focus stays on the popover container on open — autofocusing the first item makes
    // screen readers announce it twice. The first Tab reaches the first actionable item.
    await waitFor(() => expect(popover).toHaveFocus());
    await userEvent.tab();
    await expect(within(popover).getByText('Open in editor').closest('button')).toHaveFocus();
  },
};

const dualSlotStoryId = storyId;
const dualSlotParentId = (index[dualSlotStoryId] as any).parent as string;

const getAncestorChain = (startId: string): IndexHash => {
  const chain: IndexHash = {};
  let currentId: string | null = startId;
  while (currentId && index[currentId]) {
    chain[currentId] = index[currentId];
    currentId = ((index[currentId] as any)?.parent as string | null) ?? null;
  }
  return chain;
};

const dualSlotData: IndexHash = {
  ...getAncestorChain(dualSlotParentId),
  [dualSlotParentId]: {
    ...(index[dualSlotParentId] as ComponentEntry),
    children: [dualSlotStoryId],
  },
  [dualSlotStoryId]: index[dualSlotStoryId],
};

function makeDualSlotStory(
  allStatuses: StatusesByStoryIdAndTypeId,
  includedStatusFilters?: StatusValue[]
): Story {
  return {
    args: {
      refId: DEFAULT_REF_ID,
      allStatuses,
      includedStatusFilters,
    },
    render: (args) => {
      const [selectedId, setSelectedId] = useState(dualSlotStoryId);
      return (
        <Tree
          {...args}
          data={dualSlotData}
          selectedStoryId={selectedId}
          onSelectStoryId={setSelectedId}
        />
      );
    },
  };
}

export const WithChangeDetectionOnly: Story = makeDualSlotStory({
  [dualSlotStoryId]: {
    'storybook/change-detection': {
      storyId: dualSlotStoryId,
      typeId: 'storybook/change-detection',
      value: 'status-value:new',
      title: 'Change Detection',
      description: 'Story is new',
      sidebarContextMenu: false,
    },
  },
});

export const WithChangeDetectionAndTestStatus: Story = makeDualSlotStory(
  {
    [dualSlotStoryId]: {
      'storybook/change-detection': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/change-detection',
        value: 'status-value:modified',
        title: 'Change Detection',
        description: 'Story is modified',
        sidebarContextMenu: false,
      },
      'storybook/vitest': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/vitest',
        value: 'status-value:error',
        title: 'Vitest',
        description: 'Test failed',
      },
    },
  },
  // The modified branch icon renders only while the modified status filter is active. Activate the
  // filter, so that both slots (change and test) are visible.
  ['status-value:modified']
);

WithChangeDetectionAndTestStatus.play = async ({ canvasElement }) => {
  // Each slot renders its own labelled badge on the leaf row: the change status and the test
  // status. Addons and end-to-end tests look the badges up by these test ids and labels.
  const leafRow = canvasElement.querySelector(`[data-item-id="${dualSlotStoryId}"]`)!;
  await waitFor(() => {
    expect(
      leafRow.querySelector('[data-testid="tree-change-status-button"]')?.getAttribute('aria-label')
    ).toBe('Change status: Modified');
    expect(
      leafRow.querySelector('[data-testid="tree-status-button"]')?.getAttribute('aria-label')
    ).toBe('Test status: Error');
  });
};

/**
 * Ctrl+Shift+U flow: the tree opens the menu for the selected story when the shortcut's channel
 * event fires and prepends a "Go to story" navigation item, one Tab away from the focused popover
 * container. Statuses stay on the rows; the menu carries navigation and provider entries.
 */
export const ContextMenuKeyboardEntry: Story = {
  ...makeDualSlotStory({
    [dualSlotStoryId]: {
      'storybook/change-detection': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/change-detection',
        value: 'status-value:modified',
        title: 'Change Detection',
        description: 'Story is modified',
        sidebarContextMenu: false,
      },
      'storybook/vitest': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/vitest',
        value: 'status-value:error',
        title: 'Vitest',
        description: 'Test failed',
      },
    },
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('marketing hero');

    // Simulate the global shortcut by invoking the handler the tree registered for the
    // shortcut's channel event. Registrations accumulate across stories in the mocked
    // api, so take the latest — earlier ones belong to unmounted trees.
    const registrations = managerContext.api.on.mock.calls.filter(
      ([event]: [string]) => event === SIDEBAR_OPEN_CONTEXT_MENU
    );
    const handler = registrations.at(-1)?.[1];
    await expect(handler).toBeDefined();
    handler();

    const popover = await screen.findByRole('dialog');

    // Opening via keyboard autofocuses the first actionable item ("Go to story") so it can be
    // operated without a Tab first. Pointer opens keep focus on the container instead (see the
    // SomeContextContent story).
    await waitFor(() =>
      expect(within(popover).getByText('Go to story').closest('button')).toHaveFocus()
    );

    // Status links were removed from the context menu; statuses stay on the row itself.
    expect(within(popover).queryByText('Vitest')).not.toBeInTheDocument();
    expect(within(popover).queryByText('Change Detection')).not.toBeInTheDocument();
  },
};

/**
 * Pressing Enter on the ⋯ trigger counts as keyboard entry, just like Ctrl+Shift+U: the menu opens
 * with the "Go to story" navigation item and autofocuses it. A mouse click on the same trigger
 * opens with pointer entry and leaves focus on the container (see WithContextContent).
 */
export const ContextMenuEnterOnTrigger: Story = {
  ...makeDualSlotStory({
    [dualSlotStoryId]: {
      'storybook/vitest': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/vitest',
        value: 'status-value:error',
        title: 'Vitest',
        description: 'Test failed',
      },
    },
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('marketing hero');

    // Give the row keyboard focus, which reveals its ⋯ trigger, then ArrowRight onto the trigger
    // and activate it with Enter. A pointer press alone leaves the trigger hidden, so the first
    // ArrowRight only makes the focus a keyboard one. Tab would leave the tree: react-aria keeps a
    // collection a single tab stop.
    const row = canvasElement.querySelector<HTMLElement>(`[data-item-id="${dualSlotStoryId}"]`)!;
    await userEvent.click(row);
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(row).toHaveAttribute('data-focus-visible', 'true'));
    await userEvent.keyboard('{ArrowRight}');
    const trigger = within(row).getByTestId('context-menu');
    await waitFor(() => expect(trigger).toHaveFocus());
    await userEvent.keyboard('{Enter}');

    const popover = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(within(popover).getByText('Go to story').closest('button')).toHaveFocus()
    );
  },
};

/**
 * Focus the dual-slot row with a click and open its context menu through the shortcut, the way
 * the dismissal stories below start.
 *
 * The menu opens through the shortcut rather than through the ⋯ button: a synthetic hover does
 * not match `:hover`, so the button stays hidden and cannot take focus, and the popover would
 * then have no element to hand focus back to.
 */
const openDualSlotRowMenu = async (canvasElement: HTMLElement) => {
  const row = canvasElement.querySelector<HTMLElement>(`[data-item-id="${dualSlotStoryId}"]`)!;
  await waitFor(() => expect(getComputedStyle(row).pointerEvents).not.toBe('none'));
  await userEvent.click(row);
  await waitFor(() => expect(row).toHaveFocus());
  const openMenuHandler = managerContext.api.on.mock.calls
    .filter(([event]: [string]) => event === SIDEBAR_OPEN_CONTEXT_MENU)
    .at(-1)?.[1];
  openMenuHandler();
  const popover = await screen.findByRole('dialog');
  await waitFor(() =>
    expect(within(popover).getByText('Go to story').closest('button')).toHaveFocus()
  );
  return { row, trigger: within(row).getByTestId('context-menu') };
};

/**
 * Dismissing the context menu with a click outside returns the row to its resting state.
 * react-aria hands focus back to the row as the popover closes, but the pointer stays the input
 * modality, so the row shows no keyboard focus: no ring, and the status icon takes the ⋯ slot back
 * once the pointer leaves. Focus is handed back exactly once.
 */
export const ContextMenuOutsideDismiss: Story = {
  ...makeDualSlotStory({
    [dualSlotStoryId]: {
      'storybook/vitest': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/vitest',
        value: 'status-value:error',
        title: 'Vitest',
        description: 'Test failed',
      },
    },
  }),
  play: async ({ canvasElement }) => {
    const { row, trigger } = await openDualSlotRowMenu(canvasElement);

    // A focus loop shows as the row taking focus over and over. The stack overflow it ends in does
    // not reach a window error listener, so the loop is counted instead.
    let rowFocusCount = 0;
    const countRowFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && row.contains(event.target)) {
        rowFocusCount += 1;
      }
    };
    const doc = canvasElement.ownerDocument;
    doc.addEventListener('focusin', countRowFocus, true);
    try {
      const outside = canvasElement.querySelector<HTMLElement>(
        '[data-testid="sidebar-scroll-area"]'
      )!;
      await userEvent.click(outside);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await userEvent.unhover(row);

      await waitFor(() => expect(row).toHaveFocus());
      await expect(rowFocusCount).toBe(1);
      await waitFor(() => expect(getComputedStyle(trigger).display).toBe('none'));
      await expect(within(row).getByTestId('tree-status-button')).toBeVisible();
      await expect(row).not.toHaveAttribute('data-focus-visible');
      await expect(getComputedStyle(row, '::before').boxShadow).toBe('none');
    } finally {
      doc.removeEventListener('focusin', countRowFocus, true);
    }
  },
};

/**
 * Escape closes the context menu and returns keyboard users to the row, which shows its keyboard
 * focus: the ring, and the ⋯ trigger in place of the status icon.
 */
export const ContextMenuEscapeDismiss: Story = {
  ...ContextMenuOutsideDismiss,
  play: async ({ canvasElement }) => {
    const { row, trigger } = await openDualSlotRowMenu(canvasElement);

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await waitFor(() => expect(row).toHaveFocus());
    await expect(row).toHaveAttribute('data-focus-visible', 'true');
    await expect(getComputedStyle(row, '::before').boxShadow).not.toBe('none');
    await expect(getComputedStyle(trigger).display).toBe('inline-flex');
    await expect(within(row).getByTestId('tree-status-button')).not.toBeVisible();
  },
};

/**
 * The pill advertising the row's context-menu shortcut follows keyboard focus only: the pointer
 * never asks for a shortcut hint, and an unanchored pill would otherwise sit at the viewport
 * origin for every click.
 */
export const FocusTooltipShowsShortcut: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`);
    const first = await canvas.findByText('marketing hero');
    // A pointer click focuses the row without making the focus keyboard-visible: no pill.
    await userEvent.click(first);
    await waitFor(() =>
      expect(row('images--marketing-hero')).toHaveAttribute('data-focused', 'true')
    );
    expect(canvas.queryByText('Actions')).toBeNull();

    // ArrowRight on a leaf row moves nothing but promotes the focus to a keyboard focus: the
    // pill then appears, anchored to the focused row.
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() =>
      expect(row('images--marketing-hero')).toHaveAttribute('data-focus-visible', 'true')
    );
    const note = canvas.getByText('Actions');
    await expect(note).toBeVisible();

    // A fresh pointer click on a different row drops the keyboard-focus flag and hides the pill.
    await userEvent.click(await canvas.findByText('brand'));
    await waitFor(() => expect(row('images--brand')).toHaveAttribute('data-focused', 'true'));
    expect(canvas.queryByText('Actions')).toBeNull();
  },
};

/**
 * A pointer press leaves DOM focus on the row, so the ⋯ button follows the pointer and keyboard
 * focus only: it must not stay on after every click.
 */
export const PointerClickKeepsContextMenuHidden: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`);
    const menuButton = (id: string) =>
      row(id)!.querySelector<HTMLElement>('[data-testid="context-menu"]')!;

    const first = await canvas.findByText('marketing hero');
    await userEvent.click(first);
    // Move the pointer onto another row: unhover alone leaves it where the click landed.
    await userEvent.hover(row('images--brand')!);
    await waitFor(() =>
      expect(row('images--marketing-hero')).toHaveAttribute('data-focused', 'true')
    );
    await waitFor(() =>
      expect(getComputedStyle(menuButton('images--marketing-hero')).display).toBe('none')
    );

    // Keyboard focus shows it.
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(row('images--brand')).toHaveAttribute('data-focus-visible', 'true'));
    expect(getComputedStyle(menuButton('images--brand')).display).not.toBe('none');
  },
};

/**
 * Opening the row menu retires the trigger's own tooltip: it is redundant next to the open menu,
 * and a tooltip held open across the menu's focus churn is what lingered at the viewport origin.
 * The menu opens through the shortcut event, so no pointer press closes the tooltip on the way.
 * The tooltip opens through keyboard focus on the trigger: the test environment's pointer does
 * not hover.
 */
export const ContextMenuOpenClosesTooltip: Story = {
  ...makeDualSlotStory({
    [dualSlotStoryId]: {
      'storybook/vitest': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/vitest',
        value: 'status-value:error',
        title: 'Vitest',
        description: 'Test failed',
      },
    },
  }),
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector<HTMLElement>(`[data-item-id="${dualSlotStoryId}"]`)!;
    await waitFor(() => expect(getComputedStyle(row).pointerEvents).not.toBe('none'));
    // Keyboard focus on the row reveals the trigger (the first ArrowRight only makes the focus a
    // keyboard one, as the trigger is still hidden); the next ArrowRight focuses the trigger, which
    // opens its tooltip.
    await userEvent.click(row);
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(row).toHaveAttribute('data-focus-visible', 'true'));
    await userEvent.keyboard('{ArrowRight}');
    const trigger = within(row).getByTestId('context-menu');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(await screen.findByTestId('tooltip')).toBeVisible();

    const openMenuHandler = managerContext.api.on.mock.calls
      .filter(([event]: [string]) => event === SIDEBAR_OPEN_CONTEXT_MENU)
      .at(-1)?.[1];
    openMenuHandler();
    await screen.findByRole('dialog');
    await waitFor(() => expect(screen.queryByTestId('tooltip')).not.toBeInTheDocument());
  },
};

export const WithTestStatusOnly: Story = makeDualSlotStory({
  [dualSlotStoryId]: {
    'storybook/vitest': {
      storyId: dualSlotStoryId,
      typeId: 'storybook/vitest',
      value: 'status-value:warning',
      title: 'Vitest',
      description: 'Test warning',
    },
  },
});

export const WithRelatedStatus: Story = {
  ...makeDualSlotStory({
    [dualSlotStoryId]: {
      'storybook/change-detection': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/change-detection',
        value: 'status-value:affected',
        title: 'Change Detection',
        description: 'Story is related',
        sidebarContextMenu: false,
      },
    },
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // affected status is always hidden — no change-status icon should render
    await expect(canvas.queryByTestId('tree-change-status-button')).toBeNull();
  },
};

export const BranchWithChangeDetectionPriority: Story = makeDualSlotStory({
  [dualSlotStoryId]: {
    'storybook/change-detection': {
      storyId: dualSlotStoryId,
      typeId: 'storybook/change-detection',
      value: 'status-value:new',
      title: 'Change Detection',
      description: 'Story is new',
      sidebarContextMenu: false,
    },
    'storybook/vitest': {
      storyId: dualSlotStoryId,
      typeId: 'storybook/vitest',
      value: 'status-value:error',
      title: 'Vitest',
      description: 'Test failed',
    },
  },
});

BranchWithChangeDetectionPriority.render = (args) => {
  const [selectedId, setSelectedId] = useState(dualSlotParentId);
  return (
    <Tree
      {...args}
      data={dualSlotData}
      selectedStoryId={selectedId}
      onSelectStoryId={setSelectedId}
    />
  );
};

/**
 * A modified story with the modified filter active.
 * The change-status icon should be visible.
 */
export const WithModified: Story = {
  ...makeDualSlotStory(
    {
      [dualSlotStoryId]: {
        'storybook/change-detection': {
          storyId: dualSlotStoryId,
          typeId: 'storybook/change-detection',
          value: 'status-value:modified',
          title: 'Change Detection',
          description: 'Story is modified',
          sidebarContextMenu: false,
        },
      },
    },
    ['status-value:modified']
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // modified filter is active — icon must be visible on the story's own leaf row AND the
    // parent branch roll-up
    const buttons = await canvas.findAllByTestId('tree-change-status-button');
    await expect(buttons.length).toBeGreaterThanOrEqual(2);
    const leafRow = canvasElement.querySelector(`[data-item-id="${dualSlotStoryId}"]`);
    await expect(
      leafRow?.querySelector('[data-testid="tree-change-status-button"]')
    ).not.toBeNull();
  },
};

/**
 * A new story with no filters set.
 * The new status icon is always visible (not gated on a filter).
 */
export const WithNew: Story = {
  ...makeDualSlotStory({
    [dualSlotStoryId]: {
      'storybook/change-detection': {
        storyId: dualSlotStoryId,
        typeId: 'storybook/change-detection',
        value: 'status-value:new',
        title: 'Change Detection',
        description: 'Story is new',
        sidebarContextMenu: false,
      },
    },
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // new status is always shown at both leaf and branch levels
    const buttons = await canvas.findAllByTestId('tree-change-status-button');
    await expect(buttons.length).toBeGreaterThanOrEqual(2);
    const leafRow = canvasElement.querySelector(`[data-item-id="${dualSlotStoryId}"]`);
    await expect(
      leafRow?.querySelector('[data-testid="tree-change-status-button"]')
    ).not.toBeNull();
  },
};

const constructorData = transformStoryIndexToStoriesHash(
  {
    v: 5,
    entries: Object.fromEntries(
      ['Primary', 'Secondary'].map((name) => {
        const id = `constructor--${name.toLowerCase()}`;
        return [
          id,
          {
            id,
            title: 'Constructor',
            type: 'story',
            subtype: 'story',
            name,
            importPath: './Constructor.stories.ts',
            tags: [],
          },
        ];
      })
    ),
  },
  { provider: noConfigProvider, docsOptions: { docsMode: false }, filters: {}, allStatuses: {} }
);

/**
 * A component titled Constructor gets the id `constructor`, a key every plain object inherits. Its
 * row, its stories and the status rolled up from them render like those of any other component.
 */
export const ComponentTitledConstructor: Story = {
  args: {
    refId: DEFAULT_REF_ID,
    allStatuses: {
      'constructor--primary': {
        'storybook/vitest': {
          storyId: 'constructor--primary',
          typeId: 'storybook/vitest',
          value: 'status-value:error',
          title: 'Vitest',
          description: 'Test failed',
        },
      },
    },
  },
  render: (args) => {
    const [selectedId, setSelectedId] = useState('constructor--primary');
    return (
      <Tree
        {...args}
        data={constructorData}
        selectedStoryId={selectedId}
        onSelectStoryId={setSelectedId}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const row = (id: string) => canvasElement.querySelector(`[data-item-id="${id}"]`);
    const testStatus = (id: string) => row(id)?.querySelector('[data-testid="tree-status-button"]');

    await waitFor(() => expect(row('constructor')).toHaveTextContent('Constructor'));
    await expect(testStatus('constructor')).toHaveAccessibleName('Test status: Error');
    await expect(testStatus('constructor--primary')).toHaveAccessibleName('Test status: Error');
    await expect(row('constructor--secondary')).toHaveTextContent('Secondary');
    await expect(testStatus('constructor--secondary')).toBeNull();
  },
};

// ─── Sticky ancestors of the topmost visible row (VSCode-style sticky scroll) ────────────────────

const stickyStoryId =
  'webapp-screens-marketing-featuresscreens-documentscreen-componentexample--base';
/** Ancestor chain of `stickyStoryId`, root-most first — the rows expected to pin when it is the topmost visible row. */
const stickyChainIds = [
  'webapp-screens',
  'webapp-screens-marketing',
  'webapp-screens-marketing-featuresscreens',
  'webapp-screens-marketing-featuresscreens-documentscreen',
  'webapp-screens-marketing-featuresscreens-documentscreen-componentexample',
];

const stickyIndex: IndexHash = {
  ...index,
  'webapp-screens': {
    ...index['webapp-screens'],
    renderLabel: (item) => <span>{`Custom ${item.name}`}</span>,
  },
};

export const StickyAncestors: Story = {
  // Short enough that the ancestors of the selected row must become sticky.
  parameters: { scrollAreaHeight: 320 },
  args: {
    refId: DEFAULT_REF_ID,
  },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(stickyStoryId);
    return (
      <div data-testid="sticky-harness">
        <Tree
          {...args}
          data={stickyIndex}
          selectedStoryId={selectedId}
          onSelectStoryId={setSelectedId}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    // The tree is the scroll container. The sticky ancestors render in an overlay above it.
    const scroller = canvasElement.querySelector<HTMLElement>(
      '[data-testid="sidebar-scroll-area"]'
    )!;
    const overlayIds = () =>
      [
        ...canvasElement.querySelectorAll('[data-testid="sticky-overlay"] [data-sticky-item-id]'),
      ].map((el) => el.getAttribute('data-sticky-item-id'));
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    // The tree centers the selected deep story on mount. The overlay then shows a suffix of its
    // ancestor chain, in order, and never the leaf itself.
    await waitFor(() => {
      const ids = overlayIds();
      expect(ids.length).toBeGreaterThan(0);
      expect(stickyChainIds.join(',')).toContain(ids.join(','));
      expect(ids).not.toContain(stickyStoryId);
    });

    await expect(
      canvasElement.querySelector('[data-sticky-item-id="webapp-screens"]')
    ).toHaveTextContent('Custom Webapp screens');

    // A sticky branch carries the icons of the scrolling rows: the type icon at rest and the
    // chevron on hover. A sticky root has no type icon and always shows the chevron.
    const stickyBranch = canvasElement.querySelector(
      `[data-sticky-item-id="${stickyChainIds[1]}"]`
    )!;
    expect(stickyBranch.querySelector('.static-only use')).not.toBeNull();
    expect(stickyBranch.querySelector('.hover-only svg')).not.toBeNull();
    const stickyRoot = canvasElement.querySelector('[data-sticky-item-id="webapp-screens"]')!;
    expect(stickyRoot.querySelector('use')).toBeNull();
    expect(stickyRoot.querySelector('[data-testid="sticky-collapse"] svg')).not.toBeNull();

    // Every row carries its own indent lines, and a sticky copy's align with the scrolling rows'.
    const treeLeft = canvasElement.querySelector('[role="treegrid"]')!.getBoundingClientRect().left;
    const stickyLine = stickyBranch.querySelector('[data-indent-line]')!;
    expect(Math.round(stickyLine.getBoundingClientRect().left - treeLeft)).toBe(13);
    const naturalLine = canvasElement.querySelector('[role="treegrid"] [data-indent-line]')!;
    expect(Math.round(naturalLine.getBoundingClientRect().left - treeLeft)).toBe(13);

    // The rows around the selected story mark their shared line, which stays visible while the
    // tree is not hovered.
    const selectionSpan = canvasElement.querySelector('[data-indent-line][data-selection-line]')!;
    expect(selectionSpan).not.toBeNull();
    // The line fades in, so wait for the opacity to settle instead of sampling mid-transition.
    await waitFor(() => expect(getComputedStyle(selectionSpan).opacity).toBe('1'));

    // The overlay membership must not change on a single-pixel scroll. It derives from the row
    // offsets alone, never from the rows that are already sticky.
    const stable = overlayIds().join();
    for (const delta of [-1, 1, -1]) {
      scroller.scrollTop += delta;
      await frame();
      expect(overlayIds().join()).toBe(stable);
    }

    // At the very top no row is sticky.
    scroller.scrollTop = 0;
    await waitFor(() => {
      expect(overlayIds()).toEqual([]);
    });

    // A branch becomes sticky as soon as a scroll hides part of it. Expand the first top-level
    // branch and move it 10px past the top of the viewport. A collapsed branch never becomes
    // sticky, because the next row is not one of its descendants.
    const firstRow = canvasElement.querySelector<HTMLElement>('[data-item-id]')!;
    const firstRowId = firstRow.getAttribute('data-item-id');
    // The virtualizer disables pointer events on rows briefly while scrolling.
    await waitFor(() => {
      expect(getComputedStyle(firstRow).pointerEvents).not.toBe('none');
    });
    await userEvent.click(firstRow);
    scroller.scrollTop = 10;
    await waitFor(() => {
      expect(overlayIds()).toEqual([firstRowId]);
    });

    // The sticky row hands its slot over one row before the header of the next section reaches
    // the stack, instead of covering that header.
    const subtreeBottom =
      canvasElement.querySelectorAll(`[data-item-id^="${firstRowId}"]`).length * TREE_ROW_HEIGHT;
    scroller.scrollTop = subtreeBottom - 2 * TREE_ROW_HEIGHT;
    await waitFor(() => {
      expect(overlayIds()).toEqual([firstRowId]);
    });
    scroller.scrollTop = subtreeBottom - TREE_ROW_HEIGHT;
    await waitFor(() => {
      expect(overlayIds()).toEqual([]);
    });
    scroller.scrollTop = 10;
    await waitFor(() => {
      expect(overlayIds()).toEqual([firstRowId]);
    });

    // A click on the sticky chevron collapses the node and moves its own row into the slot that
    // the sticky copy held.
    const stickyFirst = canvasElement.querySelector(`[data-sticky-item-id="${firstRowId}"]`)!;
    await userEvent.click(within(stickyFirst as HTMLElement).getByTestId('sticky-collapse'));
    await waitFor(() => {
      expect(overlayIds()).toEqual([]);
      expect(scroller.scrollTop).toBe(0);
      expect(
        canvasElement.querySelector(`[data-item-id="${firstRowId}"]`)?.getAttribute('aria-expanded')
      ).toBe('false');
    });

    // Keyboard entry falls back to the selected story when no row is focused, even though
    // its row sits far outside the viewport. (The scroll-into-view half of this behavior
    // is not observable here: under NODE_ENV=test react-aria sizes the scroll view as
    // Infinity and clamps its internal scroll offset to 0 on every render.)
    (canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur?.();
    const firstRowAfterCollapse = canvasElement.querySelector<HTMLElement>(
      `[data-item-id="${firstRowId}"]`
    )!;
    await waitFor(() => {
      expect(getComputedStyle(firstRowAfterCollapse).pointerEvents).not.toBe('none');
    });
    await userEvent.unhover(firstRowAfterCollapse);
    await waitFor(() => {
      expect(
        canvasElement.querySelector('[data-focused="true"]')?.getAttribute('data-item-id') ?? null
      ).toBeNull();
    });
    // The focus ref trails the DOM by one frame (the MutationObserver batches with rAF).
    await frame();
    const openMenuHandler = managerContext.api.on.mock.calls
      .filter(([event]: [string]) => event === SIDEBAR_OPEN_CONTEXT_MENU)
      .at(-1)?.[1];
    openMenuHandler();
    const popover = await screen.findByRole('dialog');
    expect(popover).toBeVisible();
    expect(within(popover).getByText('Go to story')).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};

export const StickyAncestorsDark: Story = {
  ...StickyAncestors,
  globals: { sb_theme: 'dark' },
};

/**
 * Arrow-up navigation moves focus through the ancestors of the selected row, up into the rows the
 * sticky stack covers.
 *
 * The scroll that keeps the focused row clear of the sticky rows needs a real scroll environment,
 * so `e2e-internal/sidebar-scrolling.spec.ts` covers it: react-aria's virtual scroll view reports
 * an unbounded size under NODE_ENV=test, which makes the geometry here unrepresentative.
 */
export const StickyKeyboardReveal: Story = {
  parameters: { scrollAreaHeight: 320 },
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(stickyStoryId);
    return (
      <div>
        <Tree
          {...args}
          data={stickyIndex}
          selectedStoryId={selectedId}
          onSelectStoryId={setSelectedId}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const overlay = () =>
      canvasElement.querySelector<HTMLElement>('[data-testid="sticky-overlay"]');
    const focusedRow = () =>
      canvasElement.querySelector<HTMLElement>('[data-item-id][data-focused="true"]');

    // On mount the tree centers the selected deep story, which makes its ancestors sticky.
    await waitFor(() => expect(overlay()).not.toBeNull());
    const leaf = canvasElement.querySelector<HTMLElement>(`[data-item-id="${stickyStoryId}"]`)!;
    // The virtualizer briefly disables pointer events on rows while it settles.
    await waitFor(() => expect(getComputedStyle(leaf).pointerEvents).not.toBe('none'));
    await userEvent.click(leaf);
    await waitFor(() => expect(focusedRow()?.getAttribute('data-item-id')).toBe(stickyStoryId));

    // Each ArrowUp moves focus to the row above, all the way into the rows the stack covers.
    const visited: string[] = [];
    let previous = stickyStoryId;
    for (let i = 0; i < 4; i += 1) {
      await userEvent.keyboard('{ArrowUp}');
      await waitFor(() => expect(focusedRow()?.getAttribute('data-item-id')).not.toBe(previous));
      previous = focusedRow()!.getAttribute('data-item-id')!;
      visited.push(previous);
    }
    expect(visited).toEqual([
      'webapp-screens-marketing-featuresscreens-documentscreen-componentexample',
      'webapp-screens-marketing-featuresscreens-documentscreen--base',
      'webapp-screens-marketing-featuresscreens-documentscreen',
      'webapp-screens-marketing-featuresscreens',
    ]);
  },
};

/**
 * Moving focus onto a collapsed branch with the arrow keys must leave it collapsed: focus is not
 * activation. react-aria's selectionBehavior="replace" makes selection follow focus, so without a
 * guard, arrowing past a branch would toggle it. Explicit activation (click, Enter, Space) still
 * expands it.
 */
export const ArrowFocusDoesNotToggleBranch: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`);
    const focusedId = () =>
      canvasElement
        .querySelector('[data-item-id][data-focused="true"]')
        ?.getAttribute('data-item-id') ?? null;

    // emails is an expanded root; its first child is a leaf, its second a collapsed branch.
    await canvas.findByText('Introduction');
    expect(row('emails-buildnotification')).toHaveAttribute('aria-expanded', 'false');

    // Focus the leaf, then arrow down onto the collapsed branch.
    await userEvent.click(row('emails-introduction')!);
    await waitFor(() => expect(focusedId()).toBe('emails-introduction'));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(focusedId()).toBe('emails-buildnotification'));

    // Focus landed on the branch but must not have expanded it.
    expect(row('emails-buildnotification')).toHaveAttribute('aria-expanded', 'false');

    // Pressing Enter on the focused branch still expands it.
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(row('emails-buildnotification')).toHaveAttribute('aria-expanded', 'true')
    );
  },
};

/**
 * A story with tests is a branch: its own row toggles the tests, as a component's row toggles its
 * stories. Its "Story" child row opens the story, as a component's "Docs" child opens the docs
 * page, and stands for the story in the selection, so the branch row toggles freely.
 */
export const StoryWithTests: Story = {
  args: { refId: DEFAULT_REF_ID, onSelectStoryId: fn() },
  render: (args) => {
    const [selectedId, setSelectedId] = useState('root-1-child-a2--grandchild-a1-1');
    return (
      <Tree
        {...args}
        data={mockDataset.withRoot as unknown as IndexHash}
        selectedStoryId={selectedId}
        onSelectStoryId={(id) => {
          args.onSelectStoryId(id);
          setSelectedId(id);
        }}
      />
    );
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`);
    const storyId = 'root-1-child-a2--grandchild-a1-1';
    const testId = 'root-1-child-a2--grandchild-a1-1:test1';

    const storyRow = await canvas.findByRole('row', { name: 'Story' });
    expect(storyRow).toHaveAttribute('data-item-id', storyRowId(storyId));
    await waitFor(() => expect(storyRow).toHaveAttribute('aria-selected', 'true'));
    expect(row(storyId)).toHaveAttribute('aria-selected', 'false');

    // Right after its story, before the tests.
    const ids = [...canvasElement.querySelectorAll('[data-item-id]')].map((el) =>
      el.getAttribute('data-item-id')
    );
    expect(ids.indexOf(storyRowId(storyId))).toBe(ids.indexOf(storyId) + 1);
    expect(ids.indexOf(testId)).toBe(ids.indexOf(storyId) + 2);

    // The story's own row carries the actions; the "Story" row has none of its own.
    expect(row(storyId)!.querySelector('[data-testid="context-menu"]')).not.toBeNull();
    expect(storyRow.querySelector('[data-testid="context-menu"]')).toBeNull();

    // The story's row toggles the tests, selected story or not.
    await userEvent.click(row(storyId)!);
    await waitFor(() => expect(row(storyId)).toHaveAttribute('aria-expanded', 'false'));
    await userEvent.click(row(storyId)!);
    await waitFor(() => expect(row(storyId)).toHaveAttribute('aria-expanded', 'true'));

    // A test row opens the test; the "Story" row opens the story.
    await userEvent.click(row(testId)!);
    await waitFor(() => expect(args.onSelectStoryId).toHaveBeenLastCalledWith(testId));
    await userEvent.click(row(storyRowId(storyId))!);
    await waitFor(() => expect(args.onSelectStoryId).toHaveBeenLastCalledWith(storyId));
  },
};

/**
 * Rapid clicks toggle a branch once per press and nothing more. React-aria raises an action for a
 * mouse double-click on top of the two presses, which have each toggled the branch through the
 * selection already; acting on it too made two rapid clicks toggle three times.
 */
export const DoubleClickTogglesOncePerPress: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`);
    await canvas.findByText('Introduction');
    const branch = row('emails-buildnotification')!;
    expect(branch).toHaveAttribute('aria-expanded', 'false');

    // Two presses: expanded, then collapsed again. The double-click action adds nothing.
    await userEvent.dblClick(branch);
    await waitFor(() => expect(branch).toHaveAttribute('aria-expanded', 'false'));

    // A single press still toggles, and a double-click from the expanded state lands expanded.
    await userEvent.click(branch);
    await waitFor(() => expect(branch).toHaveAttribute('aria-expanded', 'true'));
    await userEvent.dblClick(branch);
    await waitFor(() => expect(branch).toHaveAttribute('aria-expanded', 'true'));

    // Enter still toggles through the action.
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(branch).toHaveAttribute('aria-expanded', 'false'));
  },
};

/**
 * The context-menu shortcut falls back to the selected story when no row holds focus, and opens
 * its branch again when the user folded it since: a folded row has no DOM node to anchor the
 * menu to.
 */
export const ShortcutOpensMenuUnderFoldedBranch: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('marketing hero');
    // The selected story is the first one of the `images` component. Folding the component
    // unmounts its row.
    const component = canvasElement.querySelector<HTMLElement>('[data-item-id="images"]')!;
    await userEvent.click(component);
    await waitFor(() =>
      expect(canvasElement.querySelector(`[data-item-id="${storyId}"]`)).toBeNull()
    );
    (canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur?.();
    await userEvent.unhover(component);
    await waitFor(() => expect(canvasElement.querySelector('[data-focused="true"]')).toBeNull());

    const openMenuHandler = managerContext.api.on.mock.calls
      .filter(([event]: [string]) => event === SIDEBAR_OPEN_CONTEXT_MENU)
      .at(-1)?.[1];
    openMenuHandler();
    const popover = await screen.findByRole('dialog');
    expect(within(popover).getByText('Go to story')).toBeVisible();
    expect(component).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
  },
};

/**
 * Space activates the focused row like a click: it toggles a branch. React-aria reports the Space
 * press as a selection change, the same way it reports arrow-key focus moves, and the tree tells
 * the two apart by the press that is being handled.
 */
export const SpaceTogglesBranch: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Introduction');
    const branch = canvasElement.querySelector<HTMLElement>('[data-item-id="emails"]')!;
    expect(branch).toHaveAttribute('aria-expanded', 'true');

    // A click focuses the root and folds it. Space unfolds it again, and a second Space folds it.
    await userEvent.click(branch);
    await waitFor(() => expect(branch).toHaveAttribute('aria-expanded', 'false'));
    await userEvent.keyboard(' ');
    await waitFor(() => expect(branch).toHaveAttribute('aria-expanded', 'true'));
    await userEvent.keyboard(' ');
    await waitFor(() => expect(branch).toHaveAttribute('aria-expanded', 'false'));

    // An arrow key only moves focus: the branch stays folded and the next row is focused.
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() =>
      expect(
        canvasElement
          .querySelector('[data-item-id][data-focused="true"]')
          ?.getAttribute('data-item-id')
      ).not.toBe('emails')
    );
    expect(branch).toHaveAttribute('aria-expanded', 'false');
  },
};

/**
 * ArrowRight expands the focused branch and ArrowLeft collapses it. The rows of a branch join the
 * tree when it expands: they are indented under it and report their place in it to assistive
 * technology.
 */
export const ArrowKeysToggleBranch: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`);

    // emails is an expanded root; its first child is a leaf, its second a collapsed branch.
    await canvas.findByText('Introduction');
    expect(row('emails-buildnotification')).toHaveAttribute('aria-expanded', 'false');
    expect(row('emails-buildnotification--without-email')).toBeNull();

    await userEvent.click(row('emails-introduction')!);
    await userEvent.keyboard('{ArrowDown}{ArrowRight}');
    await waitFor(() =>
      expect(row('emails-buildnotification')).toHaveAttribute('aria-expanded', 'true')
    );
    const story = await waitFor(() => {
      const element = row('emails-buildnotification--without-email');
      expect(element).not.toBeNull();
      return element!;
    });
    expect(story).toHaveAttribute('aria-level', '3');
    expect(story).toHaveAttribute('aria-posinset', '2');
    expect(story).toHaveAttribute('aria-setsize', '3');
    expect(getComputedStyle(story).paddingInlineStart).toBe(`${2 * TREE_INDENT_STEP}px`);

    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() =>
      expect(row('emails-buildnotification')).toHaveAttribute('aria-expanded', 'false')
    );
    expect(row('emails-buildnotification--without-email')).toBeNull();
  },
};

// The virtualizer does not guarantee that the DOM order of the rows is their visual order.
const rowIdsFromTop = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-item-id]'))
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
    .map((element) => element.getAttribute('data-item-id'));

/**
 * The collapse-all shortcut can hide the row that holds focus. The tree then stays a tab stop, and
 * the keyboard picks up again at its first row.
 */
export const CollapseAllKeepsTreeInTabOrder: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`);
    const focusedId = () =>
      canvasElement
        .querySelector('[data-item-id][data-focused="true"]')
        ?.getAttribute('data-item-id') ?? null;

    await canvas.findByText('Introduction');
    await userEvent.click(row('emails-buildnotification')!);
    await waitFor(() => expect(row('emails-buildnotification--without-email')).not.toBeNull());
    await userEvent.click(row('emails-buildnotification--without-email')!);
    await waitFor(() => expect(focusedId()).toBe('emails-buildnotification--without-email'));

    const collapseAll = managerContext.api.on.mock.calls
      .filter(([event]: [string]) => event === STORIES_COLLAPSE_ALL)
      .at(-1)?.[1];
    collapseAll();
    await waitFor(() => expect(row('emails-buildnotification--without-email')).toBeNull());

    const tree = canvas.getByRole('treegrid');
    await waitFor(() => expect(tree).toHaveAttribute('tabindex', '0'));
    tree.focus();
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(focusedId()).toBe(rowIdsFromTop(canvasElement)[0]));
  },
};

/**
 * Tab enters the tree at its first row when the selected story is under a collapsed branch, and
 * the arrow keys move on from there.
 */
export const TabEntersTreeWhenSelectionIsCollapsed: Story = {
  args: { refId: DEFAULT_REF_ID },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <>
        <button type="button">Before the tree</button>
        <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const focusedId = () =>
      canvasElement
        .querySelector('[data-item-id][data-focused="true"]')
        ?.getAttribute('data-item-id') ?? null;

    await canvas.findByText('marketing hero');
    const collapseAll = managerContext.api.on.mock.calls
      .filter(([event]: [string]) => event === STORIES_COLLAPSE_ALL)
      .at(-1)?.[1];
    collapseAll();
    await waitFor(() =>
      expect(canvasElement.querySelector(`[data-item-id="${storyId}"]`)).toBeNull()
    );

    canvas.getByRole('button', { name: 'Before the tree' }).focus();
    await userEvent.tab();
    await waitFor(() => expect(focusedId()).toBe(rowIdsFromTop(canvasElement)[0]));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(focusedId()).toBe(rowIdsFromTop(canvasElement)[1]));
  },
};

/** Plain arrow keys must move focus between rows (react-aria keyboard navigation). */
export const KeyboardNavigation: Story = {
  args: {
    refId: DEFAULT_REF_ID,
  },
  render: (args) => {
    const [selectedId, setSelectedId] = useState(storyId);
    return (
      <Tree {...args} data={index} selectedStoryId={selectedId} onSelectStoryId={setSelectedId} />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await canvas.findByText('marketing hero');
    await userEvent.click(first);
    const focusedId = () =>
      canvasElement
        .querySelector('[data-item-id][data-focused="true"]')
        ?.getAttribute('data-item-id');
    await waitFor(() => expect(focusedId()).toBe('images--marketing-hero'));

    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(focusedId()).toBe('images--brand'));

    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() => expect(focusedId()).toBe('images--marketing-hero'));
  },
};

/**
 * Hovering a row asks the preview to load the story a press on it opens: a story, docs page or
 * test loads itself, and a story with tests and its "Story" row load the story. A press on a root
 * or group opens nothing, so hovering one loads nothing.
 */
export const HoverPreloadsFirstStory: Story = {
  args: {
    refId: DEFAULT_REF_ID,
    onSelectStoryId: fn(),
    data: mockDataset.withRoot as unknown as IndexHash,
    selectedStoryId: 'root-1-child-a2--grandchild-a1-1',
  },
  play: async ({ canvasElement }) => {
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-item-id="${id}"]`)!;
    const emit = managerContext.api.emit;
    emit.mockClear();
    const preloadedIds = () =>
      emit.mock.calls
        .filter(([event]: [string]) => event === PRELOAD_ENTRIES)
        .map(([, payload]: [string, { ids: string[] }]) => payload.ids);

    await userEvent.hover(row('root-1'));
    await userEvent.hover(row('group-1'));
    await userEvent.hover(row('root-3'));
    expect(preloadedIds()).toEqual([]);

    await userEvent.hover(row('root-1-child-a2--grandchild-a1-2'));
    await userEvent.hover(row('root-1-child-a2--grandchild-a1-1'));
    await userEvent.hover(row(storyRowId('root-1-child-a2--grandchild-a1-1')));
    await userEvent.hover(row('root-1-child-a2--grandchild-a1-1:test1'));
    await waitFor(() =>
      expect(preloadedIds()).toEqual([
        ['root-1-child-a2--grandchild-a1-2'],
        ['root-1-child-a2--grandchild-a1-1'],
        ['root-1-child-a2--grandchild-a1-1'],
        ['root-1-child-a2--grandchild-a1-1:test1'],
      ])
    );
    expect(emit).toHaveBeenLastCalledWith(PRELOAD_ENTRIES, {
      ids: ['root-1-child-a2--grandchild-a1-1:test1'],
      source: 'hover',
      options: { target: DEFAULT_REF_ID },
    });
  },
};
