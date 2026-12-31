import { readFile, stat } from 'node:fs/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';
import type { StoryIndex } from 'storybook/internal/types';

import {
  buildReverseIndex,
  createDeferred,
  createMockAdapter,
  createStoryIndex,
  installDependencyGraphMocks,
} from '../module-graph.test-helpers.ts';
import { ModuleGraphFailureError } from '../errors.ts';
import { ChangeDetectionResolverFactory } from './dependency-graph/resolver-factory.ts';
import { ModuleGraphEngine } from './module-graph-engine.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('./dependency-graph/resolver-factory.ts', { spy: true });
vi.mock('./dependency-graph/dependency-graph-builder.ts', { spy: true });
vi.mock('./dependency-graph/incremental-patcher.ts', { spy: true });

const workingDir = '/repo';

function setup(options?: {
  storyIndex?: StoryIndex;
  getIndex?: () => Promise<StoryIndex>;
  withoutStartupFailure?: boolean;
  previewFile?: string;
}) {
  const callbacks = {
    onSnapshot: vi.fn(),
    onBump: vi.fn(),
    onError: vi.fn(),
    onUnavailable: vi.fn(),
  };
  const adapterHandle = createMockAdapter({
    withoutStartupFailure: options?.withoutStartupFailure,
  });
  const getIndex =
    options?.getIndex ?? vi.fn(async () => options?.storyIndex ?? createStoryIndex([]));

  const service = new ModuleGraphEngine({
    getIndex,
    workingDir,
    previewFile: options?.previewFile,
    ...callbacks,
  });

  return { service, getIndex, callbacks, ...adapterHandle };
}

describe('ModuleGraphEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Fixture paths do not exist; real fs I/O would also not settle under fake timers.
    vi.mocked(stat).mockRejectedValue(new Error('ENOENT'));
    vi.mocked(logger.info).mockImplementation(() => undefined);
    vi.mocked(logger.warn).mockImplementation(() => undefined);
    vi.mocked(logger.error).mockImplementation(() => undefined);
    vi.mocked(logger.debug).mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('builds the graph, mirrors a snapshot, and exposes the reverse index via lookup', async () => {
    const reverseIndex = buildReverseIndex([
      ['/repo/src/Button.tsx', '/repo/src/Button.stories.tsx', 1],
    ]);
    installDependencyGraphMocks(reverseIndex);
    const storyIndex = createStoryIndex([
      { storyId: 'button--primary', importPath: './src/Button.stories.tsx', title: 'Button' },
    ]);
    const { service, callbacks, adapter } = setup({ storyIndex });

    expect(service.hasGraph()).toBe(false);

    service.start(adapter);
    await vi.runAllTimersAsync();

    expect(callbacks.onSnapshot).toHaveBeenCalledExactlyOnceWith(['./src/Button.stories.tsx']);
    expect(callbacks.onError).not.toHaveBeenCalled();
    expect(service.hasGraph()).toBe(true);
    expect(service.lookup('/repo/src/Button.tsx')).toEqual(
      new Map([['/repo/src/Button.stories.tsx', 1]])
    );
    expect(service.lookup('/repo/src/Unknown.tsx')).toEqual(new Map());
  });

  it('relates a story to the preview file it imports, not to what the preview imports', async () => {
    const story = '/repo/src/Button.stories.tsx';
    const preview = '/repo/.storybook/preview.ts';
    const theme = '/repo/.storybook/theme.ts';
    const sources: Record<string, string> = {
      [story]: `import preview from '#preview';`,
      [preview]: `import '#theme';\nexport default {};`,
    };
    vi.mocked(readFile).mockImplementation(async (path) => sources[String(path)] ?? '');
    vi.mocked(ChangeDetectionResolverFactory).mockImplementation(function () {
      return {
        resolve: async (_: string, specifier: string) =>
          ({ '#preview': preview, '#theme': theme })[specifier],
      } as unknown as ChangeDetectionResolverFactory;
    } as unknown as new () => ChangeDetectionResolverFactory);
    const storyIndex = createStoryIndex([
      { storyId: 'button--primary', importPath: './src/Button.stories.tsx' },
    ]);
    const { service, adapter } = setup({ storyIndex, previewFile: preview });

    service.start(adapter);
    await service.whenSettled();

    expect(service.lookup(preview)).toEqual(new Map([[story, 1]]));
    expect(service.lookup(theme)).toEqual(new Map());
  });

  it('serialises concurrent file-change events through the patch chain', async () => {
    const reverseIndex = buildReverseIndex([]);
    const { patchSpy, buildSpy } = installDependencyGraphMocks(reverseIndex);
    buildSpy.mockResolvedValue({ reverseIndex, graph: new Map() });

    let activePatches = 0;
    let maxConcurrent = 0;
    patchSpy.mockImplementation(async () => {
      activePatches += 1;
      maxConcurrent = Math.max(maxConcurrent, activePatches);
      await new Promise((resolve) => setImmediate(resolve));
      activePatches -= 1;
    });

    const { service, adapter, emitFileChange } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'button--primary', importPath: './src/Button.stories.tsx', title: 'Button' },
      ]),
    });

    service.start(adapter);
    await vi.runAllTimersAsync();

    emitFileChange({ kind: 'change', path: '/repo/src/Button.tsx' });
    emitFileChange({ kind: 'change', path: '/repo/src/Other.tsx' });
    emitFileChange({ kind: 'unlink', path: '/repo/src/Stale.tsx' });
    await vi.runAllTimersAsync();

    expect(patchSpy).toHaveBeenCalledTimes(3);
    expect(maxConcurrent).toBe(1);
  });

  it('whenSettled resolves only after the in-flight patch settles, so a later lookup observes it', async () => {
    const reverseIndex = buildReverseIndex([]);
    const patchDeferred = createDeferred<void>();
    const { patchSpy, buildSpy } = installDependencyGraphMocks(reverseIndex);
    buildSpy.mockResolvedValue({ reverseIndex, graph: new Map() });

    patchSpy.mockImplementationOnce(async () => {
      await patchDeferred.promise;
      reverseIndex.record('/repo/src/Button.stories.tsx', '/repo/src/Button.stories.tsx', 0);
    });

    const { service, adapter, emitFileChange } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'button--primary', importPath: './src/Button.stories.tsx', title: 'Button' },
      ]),
    });

    service.start(adapter);
    await vi.runAllTimersAsync();

    emitFileChange({ kind: 'change', path: '/repo/src/Button.stories.tsx' });

    let settled = false;
    void service.whenSettled().then(() => {
      settled = true;
    });
    // The patch is parked, so the settle barrier must not resolve yet.
    await Promise.resolve();
    expect(settled).toBe(false);

    patchDeferred.resolve();
    await vi.runAllTimersAsync();

    expect(settled).toBe(true);
    expect(service.lookup('/repo/src/Button.stories.tsx')).toEqual(
      new Map([['/repo/src/Button.stories.tsx', 0]])
    );
  });

  it('whenSettled waits for the initial build, so a caller after start() observes a ready graph', async () => {
    const reverseIndex = buildReverseIndex([
      ['/repo/src/Button.tsx', '/repo/src/Button.stories.tsx', 1],
    ]);
    const buildDeferred = createDeferred<void>();
    const { buildSpy } = installDependencyGraphMocks(reverseIndex);
    buildSpy.mockImplementation(async () => {
      await buildDeferred.promise;
      return { reverseIndex, graph: new Map() };
    });

    const { service, adapter } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'button--primary', importPath: './src/Button.stories.tsx', title: 'Button' },
      ]),
    });

    service.start(adapter);

    let settled = false;
    void service.whenSettled().then(() => {
      settled = true;
    });
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    expect(settled).toBe(false);
    expect(service.hasGraph()).toBe(false);

    buildDeferred.resolve();
    await vi.runAllTimersAsync();

    expect(settled).toBe(true);
    expect(service.hasGraph()).toBe(true);
  });

  it('mirrors an update after each file-change patch settles, but not for the initial build', async () => {
    installDependencyGraphMocks(buildReverseIndex([]));
    const { service, adapter, emitFileChange, callbacks } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'b--default', importPath: './src/B.stories.tsx', title: 'B' },
      ]),
    });

    service.start(adapter);
    await vi.runAllTimersAsync();
    expect(callbacks.onBump).not.toHaveBeenCalled();

    emitFileChange({ kind: 'change', path: '/repo/src/B.tsx' });
    emitFileChange({ kind: 'change', path: '/repo/src/C.tsx' });
    await vi.runAllTimersAsync();

    expect(callbacks.onBump).toHaveBeenCalledTimes(2);
  });

  it('still bumps file activity when a patch leaves the index untouched and bumps no story', async () => {
    const { patchSpy } = installDependencyGraphMocks(buildReverseIndex([]));
    const { service, adapter, emitFileChange, callbacks } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'b--default', importPath: './src/B.stories.tsx', title: 'B' },
      ]),
    });
    patchSpy.mockImplementation(async () => undefined);

    service.start(adapter);
    await vi.runAllTimersAsync();

    // A file the graph has never seen: nothing to re-serialize, and graphRevision stays put,
    // but change detection still needs the empty bump so fileActivityRevision can advance.
    emitFileChange({ kind: 'change', path: '/repo/unrelated.log' });
    await vi.runAllTimersAsync();

    expect(patchSpy).toHaveBeenCalledTimes(1);
    expect(callbacks.onBump).toHaveBeenCalledTimes(1);
    expect(callbacks.onBump).toHaveBeenCalledWith([], expect.any(Number));
  });

  it('bumps a story whose own edit leaves the reverse index untouched', async () => {
    const story = '/repo/src/B.stories.tsx';
    const { patchSpy } = installDependencyGraphMocks(buildReverseIndex([[story, story, 0]]));
    const { service, adapter, emitFileChange, callbacks } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'b--default', importPath: './src/B.stories.tsx', title: 'B' },
      ]),
    });
    patchSpy.mockImplementation(async () => undefined);

    service.start(adapter);
    await vi.runAllTimersAsync();

    // A comment-only edit to a story file: its dependency set is unchanged, so the index still
    // holds, but the story itself must still be reported as bumped.
    emitFileChange({ kind: 'change', path: story });
    await vi.runAllTimersAsync();

    expect(callbacks.onBump).toHaveBeenCalledTimes(1);
    expect(callbacks.onBump).toHaveBeenCalledWith(['./src/B.stories.tsx'], expect.any(Number));
  });

  it('dates a bump by its file mtime capped at arrival, and a deleted file by arrival', async () => {
    const story = '/repo/src/B.stories.tsx';
    const { patchSpy } = installDependencyGraphMocks(buildReverseIndex([[story, story, 0]]));
    const { service, adapter, emitFileChange, callbacks } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'b--default', importPath: './src/B.stories.tsx', title: 'B' },
      ]),
    });
    patchSpy.mockImplementation(async () => undefined);
    vi.setSystemTime(50_000);

    service.start(adapter);
    await vi.runAllTimersAsync();

    vi.mocked(stat).mockResolvedValueOnce({ mtimeMs: 40_000 } as Awaited<ReturnType<typeof stat>>);
    emitFileChange({ kind: 'change', path: story });
    await vi.runAllTimersAsync();
    vi.mocked(stat).mockResolvedValueOnce({ mtimeMs: 60_000 } as Awaited<ReturnType<typeof stat>>);
    emitFileChange({ kind: 'change', path: story });
    await vi.runAllTimersAsync();
    emitFileChange({ kind: 'unlink', path: story });
    await vi.runAllTimersAsync();

    expect(callbacks.onBump).toHaveBeenNthCalledWith(1, ['./src/B.stories.tsx'], 40_000);
    expect(callbacks.onBump).toHaveBeenNthCalledWith(2, ['./src/B.stories.tsx'], 50_000);
    expect(callbacks.onBump).toHaveBeenNthCalledWith(3, ['./src/B.stories.tsx'], 50_000);
  });

  it('buffers file events emitted during the build and applies them in order after build resolves', async () => {
    const reverseIndex = buildReverseIndex([]);
    const buildDeferred = createDeferred<void>();
    const { patchSpy, buildSpy } = installDependencyGraphMocks(reverseIndex);
    buildSpy.mockImplementation(async () => {
      await buildDeferred.promise;
      return { reverseIndex, graph: new Map() };
    });

    const { service, adapter, emitFileChange } = setup({ storyIndex: createStoryIndex([]) });

    service.start(adapter);
    // Advance past all awaits in startInternal up to the build await.
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }

    emitFileChange({ kind: 'change', path: '/repo/src/A.tsx' });
    emitFileChange({ kind: 'change', path: '/repo/src/B.tsx' });
    emitFileChange({ kind: 'unlink', path: '/repo/src/C.tsx' });
    expect(patchSpy).not.toHaveBeenCalled();

    buildDeferred.resolve();
    await vi.runAllTimersAsync();

    expect(patchSpy).toHaveBeenCalledTimes(3);
    expect(patchSpy).toHaveBeenNthCalledWith(1, { kind: 'change', path: '/repo/src/A.tsx' });
    expect(patchSpy).toHaveBeenNthCalledWith(2, { kind: 'change', path: '/repo/src/B.tsx' });
    expect(patchSpy).toHaveBeenNthCalledWith(3, { kind: 'unlink', path: '/repo/src/C.tsx' });
  });

  it('replays add through the patcher when onStoryIndexInvalidated reveals a new story', async () => {
    const reverseIndex = buildReverseIndex([]);
    const { patchSpy, buildSpy } = installDependencyGraphMocks(reverseIndex);
    buildSpy.mockResolvedValue({ reverseIndex, graph: new Map() });

    const initialIndex = createStoryIndex([
      { storyId: 'a--default', importPath: './src/A.stories.tsx', title: 'A' },
    ]);
    const updatedIndex = createStoryIndex([
      { storyId: 'a--default', importPath: './src/A.stories.tsx', title: 'A' },
      { storyId: 'b--default', importPath: './src/B.stories.tsx', title: 'B' },
    ]);
    const getIndex = vi.fn().mockResolvedValueOnce(initialIndex).mockResolvedValue(updatedIndex);

    const { service, adapter, callbacks } = setup({ getIndex });

    service.start(adapter);
    await vi.runAllTimersAsync();
    expect(patchSpy).not.toHaveBeenCalled();

    service.onStoryIndexInvalidated();
    await vi.runAllTimersAsync();

    expect(patchSpy).toHaveBeenCalledWith({ kind: 'add', path: '/repo/src/B.stories.tsx' });
    // The replayed add flows through the normal patch path, so the new story is reported as a
    // targeted bump — no separate untargeted index-invalidation bump is needed.
    expect(callbacks.onBump).toHaveBeenCalledWith(['./src/B.stories.tsx'], expect.any(Number));
  });

  it('does not emit an update when an invalidation leaves the story set unchanged', async () => {
    // A content-only story edit (or a config invalidation) re-fires the index without changing the
    // set of story files. The builder's own file-change event carries any content change; the
    // invalidation itself must not produce an untargeted update.
    installDependencyGraphMocks(buildReverseIndex([]));
    const { service, adapter, callbacks } = setup({
      storyIndex: createStoryIndex([
        { storyId: 'a--default', importPath: './src/A.stories.tsx', title: 'A' },
      ]),
    });

    service.start(adapter);
    await vi.runAllTimersAsync();
    expect(callbacks.onBump).not.toHaveBeenCalled();

    service.onStoryIndexInvalidated();
    await vi.runAllTimersAsync();

    expect(callbacks.onBump).not.toHaveBeenCalled();
  });

  it('guards duplicate onStoryIndexInvalidated so a newly-added story is replayed only once', async () => {
    const reverseIndex = buildReverseIndex([]);
    const { patchSpy, buildSpy } = installDependencyGraphMocks(reverseIndex);
    buildSpy.mockResolvedValue({ reverseIndex, graph: new Map() });

    const initialIndex = createStoryIndex([
      { storyId: 'a--default', importPath: './src/A.stories.tsx', title: 'A' },
    ]);
    const updatedIndex = createStoryIndex([
      { storyId: 'a--default', importPath: './src/A.stories.tsx', title: 'A' },
      { storyId: 'b--default', importPath: './src/B.stories.tsx', title: 'B' },
    ]);
    const getIndex = vi.fn().mockResolvedValueOnce(initialIndex).mockResolvedValue(updatedIndex);

    const { service, adapter } = setup({ getIndex });

    service.start(adapter);
    await vi.runAllTimersAsync();

    service.onStoryIndexInvalidated();
    service.onStoryIndexInvalidated();
    await vi.runAllTimersAsync();

    const addPatches = patchSpy.mock.calls.filter(
      ([event]) => event.kind === 'add' && event.path === '/repo/src/B.stories.tsx'
    );
    expect(addPatches).toHaveLength(1);
  });

  it('whenSettled waits for an in-flight story-index reconciliation, so a later lookup is post-reconciliation', async () => {
    // Regression guard for the invalidation-before-reconciliation gap: onStoryIndexInvalidated starts
    // an async refresh (getIndex + add/unlink) and notifies synchronously, before the
    // reconciliation patches exist. whenSettled() must await that in-flight reconciliation, not
    // just the current patch tail, or a consumer reacting to invalidation would read a pre-reconciliation
    // graph.
    const reverseIndex = buildReverseIndex([]);
    const getIndexDeferred = createDeferred<void>();
    const { patchSpy, buildSpy } = installDependencyGraphMocks(reverseIndex);
    buildSpy.mockResolvedValue({ reverseIndex, graph: new Map() });

    // The reconciliation's add patch records B into the reverse index, so a post-reconciliation
    // lookup can observe the freshly-walked story.
    patchSpy.mockImplementation(async (event) => {
      if (event.kind === 'add' && event.path === '/repo/src/B.stories.tsx') {
        reverseIndex.record('/repo/src/B.stories.tsx', '/repo/src/B.stories.tsx', 0);
      }
    });

    const initialIndex = createStoryIndex([
      { storyId: 'a--default', importPath: './src/A.stories.tsx', title: 'A' },
    ]);
    const updatedIndex = createStoryIndex([
      { storyId: 'a--default', importPath: './src/A.stories.tsx', title: 'A' },
      { storyId: 'b--default', importPath: './src/B.stories.tsx', title: 'B' },
    ]);
    // Build reads the initial index; the reconciliation's getIndex parks until released.
    const getIndex = vi
      .fn()
      .mockResolvedValueOnce(initialIndex)
      .mockImplementationOnce(async () => {
        await getIndexDeferred.promise;
        return updatedIndex;
      });

    const { service, adapter } = setup({ getIndex });
    service.start(adapter);
    await vi.runAllTimersAsync();

    service.onStoryIndexInvalidated();

    let settled = false;
    void service.whenSettled().then(() => {
      settled = true;
    });

    // The reconciliation is parked in getIndex, so the barrier must not resolve and the add patch
    // must not have run yet.
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(patchSpy).not.toHaveBeenCalled();

    getIndexDeferred.resolve();
    await vi.runAllTimersAsync();

    expect(settled).toBe(true);
    expect(patchSpy).toHaveBeenCalledWith({ kind: 'add', path: '/repo/src/B.stories.tsx' });
    expect(service.lookup('/repo/src/B.stories.tsx')).toEqual(
      new Map([['/repo/src/B.stories.tsx', 0]])
    );
  });

  it('fires onError and logs when the eager build throws', async () => {
    const { buildSpy } = installDependencyGraphMocks(buildReverseIndex([]));
    buildSpy.mockImplementation(async () => {
      throw new ModuleGraphFailureError('graph build blew up');
    });

    const { service, adapter, callbacks } = setup({ storyIndex: createStoryIndex([]) });

    service.start(adapter);
    await vi.runAllTimersAsync();

    expect(logger.error).toHaveBeenCalledWith('Module graph failed to start: graph build blew up');
    expect(callbacks.onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'graph build blew up' })
    );
    expect(callbacks.onSnapshot).not.toHaveBeenCalled();
    expect(service.hasGraph()).toBe(false);
  });

  it('fires onUnavailable when the adapter reports a startup failure', async () => {
    installDependencyGraphMocks(buildReverseIndex([]));

    const { service, adapter, emitStartupFailure, callbacks } = setup({
      storyIndex: createStoryIndex([]),
    });

    service.start(adapter);
    await vi.runAllTimersAsync();
    expect(callbacks.onSnapshot).toHaveBeenCalledTimes(1);

    emitStartupFailure({ reason: 'vite warmup failed', error: new Error('warmup failed') });
    await vi.runAllTimersAsync();

    expect(callbacks.onUnavailable).toHaveBeenCalledWith(
      'vite warmup failed',
      expect.objectContaining({ message: 'warmup failed' })
    );
  });
});
