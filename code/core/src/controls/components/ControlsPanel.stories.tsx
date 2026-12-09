import React from 'react';

import {
  STORY_CODE_UPDATED,
  STORY_FINISHED,
  STORY_PREPARED,
  type StoryCodeState,
} from 'storybook/internal/core-events';

import { forgetCaret } from 'storybook/internal/components';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { SNIPPET_RENDERED } from '../../docs-tools/shared.ts';
import { buildQueryState } from '../../shared/open-service/query-state.ts';
import type { QueryState } from '../../shared/open-service/types.ts';
import { ControlsPanel } from './ControlsPanel.tsx';

const refId = 'my-ref';
const storyData = {
  type: 'story',
  id: `${refId}_example-button--primary`,
  refId,
  args: { label: 'Submit' },
  initialArgs: { label: 'Submit' },
  argTypes: { label: { name: 'label', control: { type: 'text' } } },
};
const serviceStoryData = {
  type: 'story',
  prepared: true,
  id: 'example-button--primary',
  args: { variant: 'primary' },
  initialArgs: { variant: 'primary' },
  // Custom argTypes reach the panel via the STORY_PREPARED channel (read through `useArgTypes`),
  // and are merged with the service's extracted component docgen.
  argTypes: { variant: { name: 'variant', control: { type: 'radio' } } },
  parameters: { __isArgsStory: true },
};

// Reproduces the #34553 condition: the story comes from a composed ref, so the host's
// global `previewInitialized` stays false while the ref's own flag is true.
const managerContext: any = {
  state: {
    path: storyData.id,
    previewInitialized: false,
    refs: { [refId]: { id: refId, previewInitialized: true } },
  },
  api: {
    getCurrentStoryData: fn(() => storyData).mockName('api::getCurrentStoryData'),
    getCurrentParameter: fn(() => ({})).mockName('api::getCurrentParameter'),
    getGlobals: fn(() => ({})).mockName('api::getGlobals'),
    getStoryGlobals: fn(() => ({})).mockName('api::getStoryGlobals'),
    getUserGlobals: fn(() => ({})).mockName('api::getUserGlobals'),
    updateGlobals: fn().mockName('api::updateGlobals'),
    updateStoryArgs: fn().mockName('api::updateStoryArgs'),
    resetStoryArgs: fn().mockName('api::resetStoryArgs'),
    on: fn().mockName('api::on'),
    off: fn().mockName('api::off'),
    emit: fn().mockName('api::emit'),
  },
};

const serviceManagerContext: any = {
  ...managerContext,
  state: {
    ...managerContext.state,
    path: serviceStoryData.id,
    previewInitialized: true,
  },
  api: {
    ...managerContext.api,
    getCurrentStoryData: fn(() => serviceStoryData).mockName('api::getCurrentStoryData'),
  },
};

// Same story, but not yet prepared. Used by the build-mode story to prove docgen is fetched
// immediately, without waiting for prepare or render.
const serviceUnpreparedStoryData = {
  ...serviceStoryData,
  prepared: false,
};

const serviceUnpreparedManagerContext: any = {
  ...serviceManagerContext,
  api: {
    ...serviceManagerContext.api,
    getCurrentStoryData: fn(() => serviceUnpreparedStoryData).mockName('api::getCurrentStoryData'),
  },
};

// A real (tiny) channel backing `api.on`/`off`/`emit`, so a story's `play` can emit story lifecycle
// events (STORY_FINISHED / STORY_PREPARED) and drive the dev-only docgen gate in `ControlsPanel`.
function createApiChannel() {
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  return {
    on: fn((type: string, cb: (...args: any[]) => void) => {
      const set = listeners.get(type) ?? new Set();
      set.add(cb);
      listeners.set(type, set);
    }).mockName('api::on'),
    off: fn((type: string, cb: (...args: any[]) => void) => {
      listeners.get(type)?.delete(cb);
    }).mockName('api::off'),
    emit: fn((type: string, ...args: any[]) => {
      listeners.get(type)?.forEach((cb) => cb.apply({ type, args }, args));
    }).mockName('api::emit'),
    /** As the manager hears an event from the frame of the composed Storybook `refId`. */
    emitFrom: (refId: string, type: string, ...args: any[]) => {
      listeners.get(type)?.forEach((cb) => cb.apply({ type, args, refId }, args));
    },
  };
}

const serviceRenderChannel = createApiChannel();
const serviceRenderManagerContext: any = {
  ...serviceManagerContext,
  api: {
    ...serviceManagerContext.api,
    ...serviceRenderChannel,
  },
};

// A prepared story whose annotation argTypes carry no controls — its controls come entirely from
// docgen. Used to prove the gate shows the loading skeleton (not the "No controls" empty state) while
// docgen is still pending.
const serviceNoControlsStoryData = {
  ...serviceStoryData,
  argTypes: {},
};

const serviceNoControlsManagerContext: any = {
  ...serviceManagerContext,
  api: {
    ...serviceManagerContext.api,
    getCurrentStoryData: fn(() => serviceNoControlsStoryData).mockName('api::getCurrentStoryData'),
  },
};

const serviceGetDocgen = Object.assign(
  fn((_input?: { id: string }) => ({
    id: 'example-button',
    name: 'Button',
    path: './Button.stories.tsx',
    jsDocTags: {},
    stories: [],
    argTypes: {
      variant: {
        name: 'variant',
        description: 'Visual style',
        type: { name: 'enum', value: ['primary', 'secondary'] },
      },
    },
  })).mockName('docgenService::docgen'),
  {
    get: fn((input?: { id: string }) => serviceGetDocgen(input)).mockName(
      'docgenService::docgen.get'
    ),
    subscribe: fn((_input: { id: string }, callback: (state: QueryState<unknown>) => void) => {
      callback(
        buildQueryState(serviceGetDocgen(_input), {
          status: 'success',
          error: undefined,
          loadStatus: 'idle',
        })
      );
      return fn();
    }).mockName('docgenService::docgen.subscribe'),
    loaded: fn((input: { id: string }) => Promise.resolve(serviceGetDocgen(input))).mockName(
      'docgenService::docgen.loaded'
    ),
  }
);

const docgenService: any = { queries: { docgen: serviceGetDocgen } };

const meta = {
  component: ControlsPanel,
  args: { saveStory: fn(), createStory: fn() },
  // A caret put in a story's code is the page's, and the stories share one; each starts untouched.
  beforeEach: () => forgetCaret(serviceStoryData.id),
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={managerContext}>{storyFn()}</ManagerContext.Provider>
    ),
  ],
} satisfies Meta<typeof ControlsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Regression test for #34553: controls for a story from a composed ref must render even
 * though the host's global `previewInitialized` flag never flips. Before the fix the panel
 * read only that global flag, so it stayed in its loading state and showed skeletons forever.
 */
export const RefStoryControlsLoad: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('label')).toBeInTheDocument();
  },
};

export const ServiceDocgenControlsLoad: Story = {
  args: { docgenService },
  // Build mode (no dev render gate), so docgen loads and merges into the table immediately.
  beforeEach: () => {
    const original = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    return () => {
      globalThis.CONFIG_TYPE = original;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={serviceManagerContext}>{storyFn()}</ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('radio', { name: 'primary' })).toBeInTheDocument();
    await expect(serviceGetDocgen).toHaveBeenCalledWith({ id: 'example-button' });
  },
};

/**
 * In dev, the panel must not query docgen until the story has finished (STORY_FINISHED) — even when
 * the story is already prepared. Querying earlier would make the docgen worker's CPU-bound extraction
 * compete with the dev server's bundling and the preview's render during the slowest part of first
 * render. Until then the panel shows the story's own annotation argTypes (here, the `variant` radio),
 * or a loading skeleton when the story has none — never the "No controls" empty state.
 */
export const ServiceDocgenWaitsForStoryFinishedInDev: Story = {
  args: { docgenService },
  beforeEach: () => {
    serviceGetDocgen.mockClear();
    serviceGetDocgen.get.mockClear();
    serviceGetDocgen.subscribe.mockClear();
    const original = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'DEVELOPMENT';
    return () => {
      globalThis.CONFIG_TYPE = original;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={serviceManagerContext}>{storyFn()}</ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    // No STORY_FINISHED is emitted, so the gate stays closed and the panel shows the story's own
    // annotation controls. Wait for that row to render (a stable signal that the gate hook mounted),
    // then assert synchronously that docgen was never queried — a `waitFor` on the negative passes
    // before mount settles and would miss a next-tick subscription regression.
    await expect(await canvas.findByText('variant')).toBeInTheDocument();
    expect(serviceGetDocgen.subscribe).not.toHaveBeenCalled();
  },
};

/**
 * Regression test: while the dev gate is closed and the story has no annotation controls (its
 * controls come entirely from docgen), the panel must show the loading skeleton — not the "No
 * controls" empty state. Previously it flashed that empty state for the whole gate window before
 * docgen resolved and filled the table.
 */
export const ServiceDocgenSkeletonWhileGatedWithoutControls: Story = {
  args: { docgenService },
  beforeEach: () => {
    serviceGetDocgen.mockClear();
    serviceGetDocgen.get.mockClear();
    serviceGetDocgen.subscribe.mockClear();
    const original = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'DEVELOPMENT';
    return () => {
      globalThis.CONFIG_TYPE = original;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={serviceNoControlsManagerContext}>
        {storyFn()}
      </ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    // The empty state debounces for 100ms before rendering, so wait past it, then assert it never
    // appears while the gate is closed and docgen hasn't been queried.
    await new Promise((resolve) => setTimeout(resolve, 250));
    await expect(canvas.queryByText('This story has no controls')).not.toBeInTheDocument();
    await expect(serviceGetDocgen.subscribe).not.toHaveBeenCalled();
  },
};

/**
 * Once the story finishes in dev (STORY_FINISHED), the gate opens and the panel subscribes to docgen,
 * merging the extracted argTypes into the table.
 */
export const ServiceDocgenLoadsAfterStoryFinishedInDev: Story = {
  args: { docgenService },
  beforeEach: () => {
    serviceGetDocgen.mockClear();
    serviceGetDocgen.get.mockClear();
    serviceGetDocgen.subscribe.mockClear();
    const original = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'DEVELOPMENT';
    return () => {
      globalThis.CONFIG_TYPE = original;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={serviceRenderManagerContext}>
        {storyFn()}
      </ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    // Before the story finishes: the gate is closed, so only annotation controls render. Anchor on
    // that row, then assert synchronously that docgen wasn't queried (deferred, no subscription).
    await expect(await canvas.findByText('variant')).toBeInTheDocument();
    expect(serviceGetDocgen.subscribe).not.toHaveBeenCalled();
    // Simulate the preview reporting the story as finished.
    serviceRenderChannel.emit(STORY_FINISHED, { storyId: serviceStoryData.id });
    await expect(await canvas.findByRole('radio', { name: 'primary' })).toBeInTheDocument();
    await expect(serviceGetDocgen).toHaveBeenCalledWith({ id: 'example-button' });
  },
};

/**
 * Regression test: opening the dev gate must keep the table mounted. The panel used to swap its
 * annotation-only table for a new docgen-backed one, so every control lost its local state (an open
 * color picker, a focused input) the moment docgen arrived.
 */
export const ServiceDocgenKeepsControlsMountedWhenGateOpens: Story = {
  args: { docgenService },
  beforeEach: () => {
    serviceGetDocgen.mockClear();
    serviceGetDocgen.get.mockClear();
    serviceGetDocgen.subscribe.mockClear();
    const original = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'DEVELOPMENT';
    return () => {
      globalThis.CONFIG_TYPE = original;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={serviceRenderManagerContext}>
        {storyFn()}
      </ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    const rowBeforeDocgen = await canvas.findByText('variant', { selector: 'span' });
    serviceRenderChannel.emit(STORY_FINISHED, { storyId: serviceStoryData.id });
    await expect(await canvas.findByRole('radio', { name: 'primary' })).toBeInTheDocument();
    await expect(canvas.getByText('variant', { selector: 'span' })).toBe(rowBeforeDocgen);
  },
};

/**
 * With STORYBOOK_DOCGEN_STORY_PREPARED="true" the dev gate opens earlier, at STORY_PREPARED instead of
 * STORY_FINISHED, so the panel subscribes to docgen as soon as the story module is delivered.
 */
export const ServiceDocgenLoadsAfterStoryPreparedInDev: Story = {
  args: { docgenService },
  beforeEach: () => {
    serviceGetDocgen.mockClear();
    serviceGetDocgen.get.mockClear();
    serviceGetDocgen.subscribe.mockClear();
    const originalConfig = globalThis.CONFIG_TYPE;
    const originalFlag = globalThis.DOCGEN_STORY_PREPARED;
    globalThis.CONFIG_TYPE = 'DEVELOPMENT';
    globalThis.DOCGEN_STORY_PREPARED = true;
    return () => {
      globalThis.CONFIG_TYPE = originalConfig;
      globalThis.DOCGEN_STORY_PREPARED = originalFlag;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={serviceRenderManagerContext}>
        {storyFn()}
      </ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    // Before any lifecycle event: the gate is closed, only annotation controls render. Anchor on that
    // row, then assert synchronously that docgen wasn't queried (deferred, no subscription).
    await expect(await canvas.findByText('variant')).toBeInTheDocument();
    expect(serviceGetDocgen.subscribe).not.toHaveBeenCalled();
    // STORY_FINISHED must not open the gate while waiting for STORY_PREPARED. Give a potential
    // erroneous subscription time to land, then assert it never happened.
    serviceRenderChannel.emit(STORY_FINISHED, { storyId: serviceStoryData.id });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(serviceGetDocgen.subscribe).not.toHaveBeenCalled();
    // STORY_PREPARED opens it.
    serviceRenderChannel.emit(STORY_PREPARED, { id: serviceStoryData.id });
    await expect(await canvas.findByRole('radio', { name: 'primary' })).toBeInTheDocument();
    await expect(serviceGetDocgen).toHaveBeenCalledWith({ id: 'example-button' });
  },
};

/**
 * In a static build docgen is precomputed JSON with no bundling to contend with, so the panel
 * subscribes to docgen immediately without waiting for the story to prepare or render.
 */
export const ServiceDocgenLoadsImmediatelyInBuild: Story = {
  args: { docgenService },
  beforeEach: () => {
    serviceGetDocgen.mockClear();
    serviceGetDocgen.get.mockClear();
    serviceGetDocgen.subscribe.mockClear();
    const original = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    return () => {
      globalThis.CONFIG_TYPE = original;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={serviceUnpreparedManagerContext}>
        {storyFn()}
      </ManagerContext.Provider>
    ),
  ],
  play: async () => {
    await waitFor(() => expect(serviceGetDocgen).toHaveBeenCalledWith({ id: 'example-button' }));
  },
};

// A panel with more controls than fit, plus one edited arg so the "save from controls" bar
// renders. The bar is absolutely positioned at the bottom of the panel, so the scrollable
// content must reserve room for it — otherwise the last control sits under the bar (#34531).
const PROP_COUNT = 12;
const overlapArgTypes = Object.fromEntries(
  Array.from({ length: PROP_COUNT }, (_, i) => [
    `prop${i + 1}`,
    { name: `prop${i + 1}`, control: { type: 'text' } },
  ])
);
const overlapStoryData = {
  type: 'story',
  id: `${refId}_example-button--primary`,
  refId,
  argTypes: overlapArgTypes,
  initialArgs: Object.fromEntries(
    Array.from({ length: PROP_COUNT }, (_, i) => [`prop${i + 1}`, ''])
  ),
  // The first arg differs from its initial value, so the panel is in the "unsaved changes" state.
  args: Object.fromEntries(
    Array.from({ length: PROP_COUNT }, (_, i) => [`prop${i + 1}`, i === 0 ? 'edited' : ''])
  ),
};
const overlapContext: any = {
  state: {
    path: overlapStoryData.id,
    previewInitialized: false,
    refs: { [refId]: { id: refId, previewInitialized: true } },
  },
  api: { ...managerContext.api, getCurrentStoryData: fn(() => overlapStoryData) },
};

/**
 * Regression test for #34531: when the controls overflow the panel, the "save from controls"
 * bar must not cover the last control. The save bar only renders in development, with unsaved
 * arg changes — reproduced here inside a short, scrollable host that mimics the addon panel.
 */
export const SaveBarDoesNotCoverLastControl: Story = {
  // The save bar only renders in development builds; set it for this story and restore after,
  // so the mutation can't leak into other stories.
  beforeEach: () => {
    const original = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'DEVELOPMENT';
    return () => {
      globalThis.CONFIG_TYPE = original;
    };
  },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={overlapContext}>
        {/* relative parent = the bar's positioning context; inner div = the scroll container */}
        <div style={{ position: 'relative', height: 200 }}>
          <div data-testid="panel-scroll" style={{ height: '100%', overflowY: 'auto' }}>
            {storyFn()}
          </div>
        </div>
      </ManagerContext.Provider>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(`prop${PROP_COUNT}`);

    const scroller = canvasElement.querySelector<HTMLElement>('[data-testid="panel-scroll"]');
    const saveBar = canvasElement.querySelector<HTMLElement>('#save-from-controls');
    await expect(scroller).not.toBeNull();
    await expect(saveBar).not.toBeNull();

    // Scroll to the very bottom, where the last control would sit under the bar without the fix.
    scroller!.scrollTop = scroller!.scrollHeight;
    await new Promise((r) => requestAnimationFrame(() => r(null)));

    const rows = canvasElement.querySelectorAll('.docblock-argstable tbody tr');
    const lastRow = rows[rows.length - 1];
    const lastRowRect = lastRow.getBoundingClientRect();
    const barRect = saveBar!.getBoundingClientRect();

    // The last control's bottom must clear the top of the save bar.
    await expect(lastRowRect.bottom).toBeLessThanOrEqual(barRect.top + 1);
  },
};

const describedStoryData = { ...serviceStoryData, name: 'Primary' };
const describedDocs = {
  description: { story: 'One of the group is `pressed` at a time.' },
  source: { originalSource: '{ args: { variant: "primary" } }' },
};
const describedChannel = createApiChannel();
const describedManagerContext: any = {
  ...serviceManagerContext,
  api: {
    ...serviceManagerContext.api,
    ...describedChannel,
    getCurrentStoryData: fn(() => describedStoryData).mockName('api::getCurrentStoryData'),
    getCurrentParameter: fn((key: string) => (key === 'docs' ? describedDocs : {})).mockName(
      'api::getCurrentParameter'
    ),
  },
};
const withDescribedStory: Story['decorators'] = [
  (storyFn) => (
    <ManagerContext.Provider value={describedManagerContext}>{storyFn()}</ManagerContext.Provider>
  ),
];

// A `core/story-docs` service that has the story docs of the described story.
const storyDocsPayload = {
  id: 'example-button',
  name: 'Button',
  path: './Button.stories.tsx',
  stories: { [describedStoryData.id]: { id: describedStoryData.id, name: 'Primary' } },
};
const liveSnippet = { markup: '<Button variant="primary" />' };
const storyDocsService: any = {
  queries: {
    storyDocs: { get: fn(() => storyDocsPayload), loaded: fn(async () => storyDocsPayload) },
    liveSnippet: {
      get: fn(() => liveSnippet),
      subscribe: fn((_input: unknown, callback: (state: QueryState<unknown>) => void) => {
        callback(
          buildQueryState(liveSnippet, { status: 'success', error: undefined, loadStatus: 'idle' })
        );
        return fn();
      }),
    },
  },
};

/** The first panel of a story page: what the story's file says of it, its code, its controls. */
export const DescriptionAndCodeAboveControls: Story = {
  args: { storyDocsService },
  decorators: withDescribedStory,
  play: async ({ canvas }) => {
    const description = await canvas.findByTestId('story-description');
    const code = await canvas.findByTestId('story-code');
    const controls = await canvas.findByText('variant');

    await expect(description).toHaveTextContent('One of the group is pressed at a time.');
    await expect(code).toHaveTextContent('<Button variant="primary" />');
    await expect(description.compareDocumentPosition(code)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await expect(code.compareDocumentPosition(controls)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await expect(canvas.getByRole('button', { name: 'Copy code' })).toBeVisible();
  },
};

/**
 * Where no service reads the stories, the code is what the story's renderer emits while it
 * renders, and the story's source as written until then.
 */
export const CodeEmittedByTheRenderer: Story = {
  decorators: withDescribedStory,
  play: async ({ canvas }) => {
    const code = await canvas.findByTestId('story-code');
    await expect(code).toHaveTextContent('{ args: { variant: "primary" } }');

    describedChannel.emit(SNIPPET_RENDERED, {
      id: describedStoryData.id,
      source: '<Button variant="primary">Emitted</Button>',
    });
    await waitFor(() => expect(code).toHaveTextContent('Emitted'));

    describedChannel.emit(SNIPPET_RENDERED, { id: 'another--story', source: '<Other />' });
    await expect(code).toHaveTextContent('Emitted');

    // A composed Storybook speaks only for its own stories.
    describedChannel.emitFrom('composed', SNIPPET_RENDERED, { source: '<Planted />' });
    await expect(code).toHaveTextContent('Emitted');
  },
};

/**
 * A snippet only the preview can make, as with a `docs.source.transform`, takes the place of the
 * service's when it comes. The code does not wait for it: the story may never render.
 */
export const CodeOnlyThePreviewHas: Story = {
  args: { storyDocsService },
  decorators: withDescribedStory,
  play: async ({ canvas }) => {
    const code = await canvas.findByTestId('story-code');
    await expect(code).toHaveTextContent('<Button variant="primary" />');
    describedChannel.emit(SNIPPET_RENDERED, {
      id: describedStoryData.id,
      source: '<Button variant="primary" /> // transformed',
      previewOnly: true,
    });
    await waitFor(() => expect(code).toHaveTextContent('// transformed'));
  },
};

// A `core/story-docs` service that is still to answer, and then has no markup of the story.
let answer = () => {};
const answeringService: any = {
  queries: {
    storyDocs: {
      get: fn(() => undefined),
      loaded: fn(() => new Promise<void>((resolve) => (answer = resolve))),
    },
    liveSnippet: {
      get: fn(() => ({})),
      subscribe: fn((_input: unknown, callback: (state: QueryState<unknown>) => void) => {
        callback(buildQueryState({}, { status: 'success', error: undefined, loadStatus: 'idle' }));
        return fn();
      }),
    },
  },
};

/**
 * The code waits for the service to answer and for nothing the story does: its place is kept
 * until then, and a service without markup of the story leaves its source as written.
 */
export const CodeWaitsOnlyForTheService: Story = {
  args: { storyDocsService: answeringService },
  decorators: withDescribedStory,
  play: async ({ canvas }) => {
    const code = await canvas.findByTestId('story-code');
    await expect(code).toHaveTextContent(/^$/);

    answer();
    await waitFor(() => expect(code).toHaveTextContent('{ args: { variant: "primary" } }'));
  },
};

const dynamicContext: any = {
  ...describedManagerContext,
  api: {
    ...describedManagerContext.api,
    getCurrentParameter: fn((key: string) =>
      key === 'docs'
        ? { ...describedDocs, source: { ...describedDocs.source, type: 'dynamic' } }
        : {}
    ).mockName('api::getCurrentParameter'),
  },
};

/**
 * A story that asks for its snippet, as every story of a renderer that prints its HTML does, shows
 * its source as written once the service has no markup of it: the renderer prints nothing where the
 * service reads how stories are drawn, so the code waits for nothing more.
 */
export const CodeOfAStoryThatAsksForItsSnippet: Story = {
  args: { storyDocsService: answeringService },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={dynamicContext}>{storyFn()}</ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    const code = await canvas.findByTestId('story-code');
    answer();
    await waitFor(() => expect(code).toHaveTextContent('{ args: { variant: "primary" } }'));
    await expect(code).not.toHaveAttribute('aria-busy');
  },
};

const withoutCodeContext: any = {
  ...describedManagerContext,
  api: {
    ...describedManagerContext.api,
    getCurrentParameter: fn((key: string) =>
      key === 'docs' ? { ...describedDocs, codePanel: false } : {}
    ).mockName('api::getCurrentParameter'),
  },
};

/** `parameters.docs.codePanel: false` leaves the code out of the panel. */
export const CodeLeftOut: Story = {
  args: { storyDocsService },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={withoutCodeContext}>{storyFn()}</ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('story-description')).toBeVisible();
    await expect(await canvas.findByText('variant')).toBeInTheDocument();
    await expect(canvas.queryByTestId('story-code')).not.toBeInTheDocument();
  },
};

const controlsDisabledContext: any = {
  ...describedManagerContext,
  api: {
    ...describedManagerContext.api,
    getCurrentParameter: fn((key: string) =>
      key === 'docs' ? describedDocs : key === 'controls' ? { disable: true } : {}
    ).mockName('api::getCurrentParameter'),
  },
};

/** `parameters.controls.disable` takes the controls out of the panel, and leaves the code. */
export const ControlsDisabled: Story = {
  args: { storyDocsService },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={controlsDisabledContext}>{storyFn()}</ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByTestId('story-code')).toHaveTextContent(
      '<Button variant="primary" />'
    );
    await expect(canvasElement.querySelector('.docblock-argstable')).toBeNull();
  },
};

const refDocs = { source: { originalSource: '{ render: () => <Button /> }' } };
const refStoryContext: any = {
  ...managerContext,
  api: {
    ...managerContext.api,
    getCurrentStoryData: fn(() => ({ ...storyData, name: 'Primary', prepared: true })).mockName(
      'api::getCurrentStoryData'
    ),
    getCurrentParameter: fn((key: string) => (key === 'docs' ? refDocs : {})).mockName(
      'api::getCurrentParameter'
    ),
  },
};

/**
 * A story of a composed Storybook has its story docs in that Storybook, so it never waits for this
 * Storybook's service: until its renderer emits a snippet, its code is its source as written.
 */
export const RefStoryCode: Story = {
  args: { storyDocsService },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={refStoryContext}>{storyFn()}</ManagerContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('story-code')).toHaveTextContent(
      '{ render: () => <Button /> }'
    );
    await expect(storyDocsService.queries.liveSnippet.subscribe).not.toHaveBeenCalled();
  },
  beforeEach: () => {
    storyDocsService.queries.liveSnippet.subscribe.mockClear();
  },
};

// A `core/story-docs` service whose `markup` of the described story is live: it follows the args.
const liveServiceOf = (markup: string): any => {
  const liveMarkup = { markup, live: true };
  return {
    queries: {
      ...storyDocsService.queries,
      liveSnippet: {
        get: fn(() => liveMarkup),
        subscribe: fn((_input: unknown, callback: (state: QueryState<unknown>) => void) => {
          callback(
            buildQueryState(liveMarkup, { status: 'success', error: undefined, loadStatus: 'idle' })
          );
          return fn();
        }),
      },
    },
  };
};
const liveStoryDocsService = liveServiceOf(liveSnippet.markup);
const storyId = describedStoryData.id;

// The preview that the manager frames, as far as the code of a story goes. The panel reads and
// tells it through the frame, so the stories give it a frame of its own.
let saidByPreview: StoryCodeState | undefined;
const framedPreview = {
  storyCode: fn(async () => saidByPreview).mockName('preview::storyCode'),
  updateStoryCode: fn(async () => {}).mockName('preview::updateStoryCode'),
  resetStoryCode: fn(async () => {}).mockName('preview::resetStoryCode'),
};
const previewSays = (said: Omit<StoryCodeState, 'storyId'>) => () => {
  saidByPreview = { storyId, ...said };
  describedChannel.emit.mockClear();
  Object.values(framedPreview).forEach((method) => method.mockClear());
};
const withFramedPreview: Story['decorators'] = [
  (storyFn) => (
    <ManagerContext.Provider value={describedManagerContext}>
      <iframe
        id="storybook-preview-iframe"
        title="preview"
        hidden
        ref={(frame) => {
          if (frame?.contentWindow) {
            Object.assign(frame.contentWindow, { __STORYBOOK_PREVIEW__: framedPreview });
          }
        }}
      />
      {storyFn()}
    </ManagerContext.Provider>
  ),
];
// Someone clicks in the code once it can be typed in, and the editor takes its place.
const editorOf = (canvasElement: HTMLElement) =>
  waitFor(() => {
    const content = canvasElement.querySelector<HTMLElement>('.cm-content[contenteditable=true]');
    if (!content) {
      // A click puts the focus in the code.
      const shown = canvasElement.querySelector<HTMLElement>(
        '[data-testid="story-code"] pre[tabindex]'
      );
      shown?.focus();
      shown?.click();
      throw new Error('The editor is not there, or not as it should be');
    }
    return content;
  });

// Code that cannot be typed in says so.
const onlyShown = async (canvasElement: HTMLElement) => {
  const code = await within(canvasElement).findByTestId('story-code');
  await expect(code).toHaveTextContent('<Button variant="primary" />');
  await expect(within(code).getByRole('textbox')).toHaveAttribute('aria-readonly', 'true');
};

/**
 * Code that is how the story is drawn is an editor once the story's preview says it can be edited.
 * What is typed is given to that preview through its frame, never over the channel.
 */
export const TypedCodeGoesToThePreview: Story = {
  args: { storyDocsService: liveStoryDocsService },
  decorators: withFramedPreview,
  beforeEach: previewSays({}),
  play: async ({ canvasElement }) => {
    await userEvent.type(await editorOf(canvasElement), '/* typed */ ');

    await waitFor(() =>
      expect(framedPreview.updateStoryCode).toHaveBeenCalledWith({
        storyId,
        code: '/* typed */ <Button variant="primary" />',
      })
    );
    await expect(describedChannel.emit).not.toHaveBeenCalled();
  },
};

const clearArgsApi = () => {
  describedManagerContext.api.updateStoryArgs.mockClear();
  describedManagerContext.api.resetStoryArgs.mockClear();
};
// The controls of an element come once the story's code and the reader of it are there.
const tableTitle = (canvasElement: HTMLElement) =>
  waitFor(
    () => {
      const title = canvasElement.querySelector('thead th:first-of-type code');
      if (!title) {
        throw new Error('The controls are not of an element');
      }
      return title;
    },
    { timeout: 5000 }
  );

/**
 * A story drawn by its args has their controls until someone puts the caret in its code. Then they
 * are of one of its elements, the first that is the story's component. A control shows what the
 * tag says, and setting it writes into the code, through the preview's frame. It sets no arg.
 */
export const ControlsOfAnElement: Story = {
  args: { storyDocsService: liveStoryDocsService, docgenService },
  decorators: withFramedPreview,
  beforeEach: () => {
    previewSays({})();
    clearArgsApi();
  },
  play: async ({ canvas, canvasElement }) => {
    // In dev the props of the component come once the story has finished.
    describedChannel.emit(STORY_FINISHED, { storyId });
    describedChannel.emit.mockClear();

    // The story's args have the controls until someone puts the caret in its code.
    await expect(await canvas.findByRole('radio', { name: 'primary' })).toBeChecked();
    await expect(canvasElement.querySelector('thead th:first-of-type')).toHaveTextContent('Name');

    await editorOf(canvasElement);
    await expect(await tableTitle(canvasElement)).toHaveTextContent('<Button>');
    await expect(await canvas.findByRole('radio', { name: 'primary' })).toBeChecked();

    await userEvent.click(canvas.getByRole('radio', { name: 'secondary' }));
    await waitFor(() =>
      expect(framedPreview.updateStoryCode).toHaveBeenCalledWith({
        storyId,
        code: '<Button variant="secondary" />',
      })
    );
    await expect(describedManagerContext.api.updateStoryArgs).not.toHaveBeenCalled();
    await expect(describedChannel.emit).not.toHaveBeenCalled();
  },
};

// A `core/story-components` service that knows the `Icon` the story's file can name.
const answers = (data: unknown) =>
  fn((_input: unknown, callback: (state: QueryState<unknown>) => void) => {
    callback(buildQueryState(data, { status: 'success', error: undefined, loadStatus: 'idle' }));
    return fn();
  });
const storyComponentsService: any = {
  queries: {
    storyComponents: {
      subscribe: answers({ id: 'example-button', components: { Icon: 'icon-key' } }),
    },
    storyComponent: {
      subscribe: answers({ argTypes: { size: { name: 'size', type: { name: 'number' } } } }),
    },
  },
};

/**
 * With the caret in an element, the controls are of that one, whatever it is. The props of a
 * component that is not the story's own come from what the story's file can name.
 */
export const ControlsOfTheElementAtTheCaret: Story = {
  args: {
    storyDocsService: liveServiceOf('<Button variant="primary"><Icon name="add" /></Button>'),
    docgenService,
    storyComponentsService,
  },
  decorators: withFramedPreview,
  beforeEach: previewSays({}),
  play: async ({ canvas, canvasElement }) => {
    describedChannel.emit(STORY_FINISHED, { storyId });
    const editor = await editorOf(canvasElement);
    await expect(await tableTitle(canvasElement)).toHaveTextContent('<Button>');

    await userEvent.click(editor);
    getSelection()!.collapse(within(editor).getByText('Icon').firstChild, 1);

    await waitFor(() =>
      expect(canvasElement.querySelector('thead th:first-of-type code')).toHaveTextContent('<Icon>')
    );
    await expect(canvasElement.querySelector('textarea[name=name]')).toHaveValue('add');
    await expect(await canvas.findByRole('button', { name: 'Set number' })).toBeVisible();
    await expect(storyComponentsService.queries.storyComponents.subscribe).toHaveBeenCalledWith(
      { id: 'example-button' },
      expect.any(Function)
    );
  },
};

/**
 * A control writes into the code as it is now, also one that sets its first value with a button,
 * such as "Set number", after another control wrote into the code.
 */
export const ControlsWriteIntoTheCodeAsItIsNow: Story = {
  args: ControlsOfTheElementAtTheCaret.args,
  decorators: withFramedPreview,
  beforeEach: previewSays({}),
  play: async ({ canvas, canvasElement }) => {
    describedChannel.emit(STORY_FINISHED, { storyId });
    const editor = await editorOf(canvasElement);
    await userEvent.click(editor);
    getSelection()!.collapse(within(editor).getByText('Icon').firstChild, 1);
    await waitFor(() =>
      expect(canvasElement.querySelector('thead th:first-of-type code')).toHaveTextContent('<Icon>')
    );

    await userEvent.type(canvasElement.querySelector('textarea[name=name]')!, 'ed');
    await userEvent.click(await canvas.findByRole('button', { name: 'Set number' }));

    await waitFor(() =>
      expect(framedPreview.updateStoryCode).toHaveBeenLastCalledWith({
        storyId,
        code: '<Button variant="primary"><Icon name="added" size={0} /></Button>',
      })
    );
  },
};

/**
 * Code that was typed has the controls of its elements too. The code has no reset of its own
 * here: the one of the controls puts back the code with the args, and says so.
 */
export const EditedCode: Story = {
  args: { storyDocsService: liveStoryDocsService, docgenService },
  decorators: withFramedPreview,
  beforeEach: () => {
    previewSays({ code: '<Button variant="primary">Typed</Button>' })();
    clearArgsApi();
  },
  play: async ({ canvas, canvasElement }) => {
    const code = await canvas.findByTestId('story-code');
    describedChannel.emit(STORY_FINISHED, { storyId });

    await waitFor(() => expect(code).toHaveTextContent('<Button variant="primary">Typed</Button>'));
    await expect(await tableTitle(canvasElement)).toHaveTextContent('<Button>');
    await waitFor(() =>
      expect(canvasElement.querySelector('textarea[name=children]')).toHaveValue('Typed')
    );
    await expect(canvas.queryByRole('button', { name: 'Reset code' })).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Reset code and controls' }));
    await expect(describedManagerContext.api.resetStoryArgs).toHaveBeenCalled();
    await expect(framedPreview.resetStoryCode).toHaveBeenCalledWith({ storyId });
  },
};

const functionOfArgs = '(args) => <Button {...args} />';

/**
 * A function that takes the story's args has the controls of those, also once it was typed in:
 * the typed function gets the args.
 */
export const TypedFunctionOfTheArgs: Story = {
  args: { storyDocsService: liveServiceOf(functionOfArgs), docgenService },
  decorators: withFramedPreview,
  beforeEach: () => {
    previewSays({ code: `${functionOfArgs} /* typed */` })();
    clearArgsApi();
  },
  play: async ({ canvas, canvasElement }) => {
    describedChannel.emit(STORY_FINISHED, { storyId });

    await userEvent.click(await canvas.findByRole('radio', { name: 'secondary' }));

    await expect(describedManagerContext.api.updateStoryArgs).toHaveBeenCalledWith(
      describedStoryData,
      { variant: 'secondary' }
    );
    await expect(
      canvasElement.querySelector('thead th:first-of-type code')
    ).not.toBeInTheDocument();
    await expect(framedPreview.updateStoryCode).not.toHaveBeenCalled();
  },
};

/**
 * Typed code that takes no args and has no element either leaves the controls nothing to set:
 * they are read-only and say so.
 */
export const TypedCodeWithoutAnElement: Story = {
  args: { storyDocsService: liveStoryDocsService, docgenService },
  decorators: withFramedPreview,
  beforeEach: previewSays({ code: "'Only text'" }),
  play: async ({ canvas }) => {
    describedChannel.emit(STORY_FINISHED, { storyId });

    await expect(
      await canvas.findByText(
        'The edited code sets the props now. Reset to use the controls again.'
      )
    ).toBeVisible();
    await expect(await canvas.findByRole('radio', { name: 'primary' })).toBeDisabled();
  },
};

/** Why typed code does not draw the story stands under the code. */
export const TypedCodeWithAnError: Story = {
  args: { storyDocsService: liveStoryDocsService },
  decorators: withFramedPreview,
  beforeEach: previewSays({
    code: '<Button variant= />',
    error: { message: 'This does not compile.' },
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent('This does not compile.');
  },
};

/**
 * An event only says when to read the preview again. What it says is the code is not believed: a
 * frame that went to another origin can post one, and the next key would send that code on.
 */
export const CodeAnEventSaysIsNotBelieved: Story = {
  args: { storyDocsService: liveStoryDocsService },
  decorators: withFramedPreview,
  beforeEach: previewSays({}),
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    describedChannel.emit(STORY_CODE_UPDATED, { storyId, code: '<Planted />' });
    await waitFor(() => expect(framedPreview.storyCode).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 100));

    await expect(editor).toHaveTextContent('<Button variant="primary" />');
  },
};

/** Where the preview says the story cannot be edited, its code is only shown. */
export const CodeThePreviewDoesNotEdit: Story = {
  args: { storyDocsService: liveStoryDocsService },
  decorators: withFramedPreview,
  beforeEach: previewSays({ readOnly: true }),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(framedPreview.storyCode).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 100));

    await onlyShown(canvasElement);
  },
};

/** Code that is not live, as it is without live snippets, is only shown. */
export const CodeThatIsNotLive: Story = {
  args: { storyDocsService },
  decorators: withFramedPreview,
  beforeEach: previewSays({}),
  play: async ({ canvasElement }) => {
    await new Promise((resolve) => setTimeout(resolve, 100));

    await onlyShown(canvasElement);
    // Nothing is asked of the preview where nothing can be typed in.
    await expect(framedPreview.storyCode).not.toHaveBeenCalled();
  },
};

/** Without a preview in the frame, as when a link took the frame elsewhere, nothing is edited. */
export const CodeWithoutAPreviewToEditIn: Story = {
  args: { storyDocsService: liveStoryDocsService },
  decorators: withDescribedStory,
  play: async ({ canvasElement }) => {
    await new Promise((resolve) => setTimeout(resolve, 100));

    await onlyShown(canvasElement);
  },
};
