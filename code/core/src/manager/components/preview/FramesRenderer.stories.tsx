import { useState } from 'react';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn } from 'storybook/test';

import preview from '../../../../../.storybook/preview.tsx';
import { FramesRenderer } from './FramesRenderer.tsx';
import { Preview } from './Preview.tsx';

// Use the `Icons` composed ref that this Storybook already references, so the active ref frame
// renders a real story instead of a non-existent URL.
const refId = 'icons';
const refUrl = 'https://main--64b56e737c0aeefed9d5e675.chromatic.com';
const storyId = 'icons-accessibilityicon--default';

// getStoryHrefs returns the composed ref's iframe URL whenever a refId is passed, so we can
// assert the local preview frame is requested without one (mirrors manager-api/url.ts).
const getStoryHrefs = fn((id: string, opts?: { refId?: string }) => ({
  managerHref: '',
  previewHref: opts?.refId
    ? `${refUrl}/iframe.html?id=${id}&refId=${opts.refId}`
    : `iframe.html?id=${id}`,
})).mockName('api::getStoryHrefs');

const api: any = {
  getStoryHrefs,
  getIsFullscreen: fn(() => false),
  getIsNavShown: fn(() => true),
  getNavAvailability: fn(() => 'shown'),
  getCurrentParameter: fn(() => undefined),
  getGlobals: fn(() => ({})),
  getStoryGlobals: fn(() => ({})),
  getUserGlobals: fn(() => ({})),
  getUrlState: fn(() => ({ viewMode: 'story' })),
  updateGlobals: fn(),
  setAddonShortcut: fn(),
  on: fn(),
  off: fn(),
  emit: fn(),
};

const managerContext: any = {
  state: { storyId },
  api,
};

const meta = preview.meta({
  component: FramesRenderer,
  args: {
    api,
    refId,
    storyId,
    viewMode: 'story',
    scale: 1,
    baseUrl: 'iframe.html',
    queryParams: {},
    entry: { type: 'story', id: storyId } as any,
    refs: {
      [refId]: { id: refId, url: refUrl, type: 'lazy', title: 'Icons' },
    } as any,
  },
  decorators: [
    (Story) => (
      <ManagerContext.Provider value={managerContext}>
        <Story />
      </ManagerContext.Provider>
    ),
  ],
  parameters: { layout: 'fullscreen' },
});

/**
 * Regression test for #34553: when a composed-ref story is the initial selection, the local
 * preview frame must still point at the host's own iframe URL. Otherwise the local frame
 * stays stuck on the ref's Storybook (it is only set once) and host stories never render.
 */
export const RefStoryKeepsLocalPreviewOnHost = meta.story({
  play: async ({ canvasElement }) => {
    const localFrame = canvasElement.querySelector<HTMLIFrameElement>('#storybook-preview-iframe');
    await expect(localFrame).not.toBeNull();

    const src = localFrame?.getAttribute('src') ?? '';
    await expect(src).not.toContain(refUrl);
    await expect(src).toContain(`iframe.html?id=${storyId}`);
  },
});

export const ChangeBackgroundVersion = meta.story({
  render: function ChangeVersion(args) {
    const [changed, setChanged] = useState(false);
    const ref = args.refs[refId];
    return (
      <>
        <button onClick={() => setChanged(true)}>Change background version</button>
        <FramesRenderer
          {...args}
          refId={changed ? '' : refId}
          refs={changed ? { [refId]: { ...ref, url: refUrl + '/v2' } } : args.refs}
        />
      </>
    );
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const frame = canvasElement.querySelector('#storybook-ref-icons');
    await expect(frame).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Change background version' }));
    await expect(frame).not.toBeInTheDocument();
  },
});

export const RemovedRef = meta.story({
  args: { refs: {} },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('#storybook-preview-iframe')).toHaveAttribute(
      'src',
      'iframe.html?id=*'
    );
  },
});

export const EmptyRefUrl = meta.story({
  args: { refs: { [refId]: { id: refId, url: '', previewInitialized: false } } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('#storybook-ref-icons')).toBeNull();
    await expect(canvasElement.querySelector('#storybook-preview-iframe')).toHaveAttribute(
      'src',
      'iframe.html?id=*'
    );
  },
});

export const TrailingSlashVersion = meta.story({
  render: function ChangeStory(args) {
    const [id, setId] = useState(storyId);
    const url = refUrl + '/';
    const hrefs = (story: string, opts?: { refId?: string }) =>
      opts?.refId
        ? { managerHref: '', previewHref: url + '/iframe.html?id=' + story }
        : getStoryHrefs(story, opts);
    return (
      <>
        <button onClick={() => setId('second')}>Select another story</button>
        <FramesRenderer
          {...args}
          api={{ ...api, getStoryHrefs: hrefs }}
          storyId={id}
          refs={{ [refId]: { ...args.refs[refId], url } }}
        />
      </>
    );
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const frame = canvasElement.querySelector('#storybook-ref-icons');
    await expect(frame).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Select another story' }));
    await expect(canvasElement.querySelector('#storybook-ref-icons')).toBe(frame);
  },
});

export const PreviewRecovery = meta.story({
  render: function RecoverPreview(args) {
    const [state, setState] = useState<'ready' | 'denied' | 'retrying' | 'config'>('ready');
    const ref = {
      ...args.refs[refId],
      previewInitialized: state === 'config',
      previewFailed: state === 'config',
      index: state === 'config' || state === 'retrying' ? {} : undefined,
      indexAccessDenied: state === 'denied',
      indexLoading: state === 'retrying' || state === 'config',
      indexError: state === 'retrying' ? new Error('Offline') : undefined,
    };
    return (
      <>
        <button onClick={() => setState('denied')}>Deny access</button>
        <button onClick={() => setState('retrying')}>Retry offline preview</button>
        <button onClick={() => setState('config')}>Retry configuration error</button>
        <button onClick={() => setState('ready')}>Recover</button>
        <FramesRenderer {...args} refs={{ [refId]: ref }} />
      </>
    );
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const frame = () => canvasElement.querySelector('#storybook-ref-icons');
    for (const name of ['Deny access', 'Retry offline preview', 'Retry configuration error']) {
      const before = frame();
      await expect(before).toBeInTheDocument();
      await userEvent.click(canvas.getByRole('button', { name }));
      await expect(frame()).toBeNull();
      await userEvent.click(canvas.getByRole('button', { name: 'Recover' }));
      await expect(frame()).toBeInTheDocument();
      await expect(frame()).not.toBe(before);
    }
  },
});

export const PreviewRetryLoader = meta.story({
  render: function RetryLoader(args) {
    const [phase, setPhase] = useState<'retry' | 'starting' | 'ready' | 'refresh'>('retry');
    const ready = phase === 'ready' || phase === 'refresh';
    const refs = {
      [refId]: {
        ...args.refs[refId],
        indexLoading: phase === 'retry' || phase === 'refresh',
        previewFailed: !ready,
        previewInitialized: ready,
      },
    };
    const previewApi = {
      ...api,
      getData: () => (phase === 'retry' ? undefined : args.entry),
      getShowToolbarWithCustomisations: () => false,
    };
    return (
      <ManagerContext.Provider
        value={{
          ...managerContext,
          api: previewApi,
          state: { storyId, refId, refs, viewMode: 'story', customQueryParams: {} },
        }}
      >
        <button onClick={() => setPhase('starting')}>Index loaded</button>
        <button onClick={() => setPhase('ready')}>Preview ready</button>
        <button onClick={() => setPhase('refresh')}>Refresh index</button>
        <Preview
          {...args}
          api={previewApi}
          refs={refs}
          path={`/story/${refId}_${storyId}`}
          description="Composed preview"
          options={{ showToolbar: false }}
          withLoader
          tools={[]}
          toolsExtra={[]}
          wrappers={[]}
        />
      </ManagerContext.Provider>
    );
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const frame = () => canvasElement.querySelector('#storybook-ref-icons');
    await expect(frame()).toBeNull();
    await expect(canvas.getByRole('progressbar')).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Index loaded' }));
    const replacement = frame();
    await expect(replacement).toBeInTheDocument();
    await expect(canvas.getByRole('progressbar')).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Preview ready' }));
    await expect(canvas.queryByRole('progressbar')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Refresh index' }));
    await expect(canvas.queryByRole('progressbar')).toBeNull();
    await expect(frame()).toBe(replacement);
  },
});
