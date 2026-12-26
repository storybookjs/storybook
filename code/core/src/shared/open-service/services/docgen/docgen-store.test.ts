import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { join, normalize, resolve } from 'pathe';

import {
  type DocgenSnapshotFileNode,
  normalizeDocgenPathKey,
} from '../../../../common/utils/docgen-trace.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { type DocgenStoreMode, type FileStamp, createDocgenStore } from './docgen-store.ts';
import type { DocgenPayload, DocgenProviderInput } from './types.ts';
import type {
  DocgenWorkerBatchResult,
  DocgenWorkerClient,
  DocgenWorkerExtractOptions,
} from './worker/docgen-worker-client.ts';

const ROOT = '/repo';
const DEFAULT_TSCONFIG = `${ROOT}/app/tsconfig.json`;

function makeEntry(id: string, title: string, importPath: string): IndexEntry {
  return {
    type: 'story',
    subtype: 'story',
    id: `${id}--primary`,
    name: 'Primary',
    title,
    importPath,
    tags: ['dev', 'test', 'manifest'],
  };
}

function makePayload(
  id: string,
  description = `${id} docs`,
  detail?: 'basic' | 'full'
): DocgenPayload {
  return {
    id,
    name: id,
    path: `./${id}.stories.tsx`,
    description,
    jsDocTags: {},
    ...(detail ? { detail } : {}),
  };
}

function makeIndex(entries: IndexEntry[]): StoryIndex {
  return {
    v: 5,
    entries: Object.fromEntries(entries.map((entry) => [entry.id, entry])),
  };
}

interface HarnessOptions {
  entries: IndexEntry[];
  workingDir?: string;
  tsconfig?: string;
  extraRoots?: string[];
  imports?: Record<string, string[]>;
  projectFiles?: Record<string, string[]>;
  stamps?: Record<string, FileStamp>;
  useRealFs?: boolean;
  mode?: DocgenStoreMode;
  devMode?: boolean;
  idleTimeoutMs?: number;
  buildIdleTimeoutMs?: number;
  sweepChunkSize?: number;
  chainCacheable?: boolean;
  onExtract?: (ctx: {
    call: number;
    inputs: readonly DocgenProviderInput[];
    options?: DocgenWorkerExtractOptions;
    defaultBatch: () => DocgenWorkerBatchResult;
  }) => Promise<DocgenWorkerBatchResult> | DocgenWorkerBatchResult;
}

/** Configurable worker + store fixture supporting stamp edits, failures, delays, and sweeps. */
function createStoreHarness({
  entries,
  workingDir = ROOT,
  tsconfig = DEFAULT_TSCONFIG,
  extraRoots = [],
  imports = {},
  projectFiles,
  stamps: initialStamps,
  useRealFs = false,
  mode,
  devMode = false,
  idleTimeoutMs,
  buildIdleTimeoutMs,
  sweepChunkSize,
  chainCacheable = true,
  onExtract,
}: HarnessOptions) {
  const storyPathOf = (entry: IndexEntry) => resolve(workingDir, entry.importPath);
  const stamps = new Map<string, FileStamp>();
  if (!useRealFs) {
    if (tsconfig) {
      stamps.set(tsconfig, { mtimeMs: 100, size: 10 });
    }
    for (const root of extraRoots) {
      stamps.set(root, { mtimeMs: 100, size: 10 });
    }
    for (const entry of entries) {
      stamps.set(storyPathOf(entry), { mtimeMs: 100, size: 20 });
    }
    for (const [from, targets] of Object.entries(imports)) {
      if (!stamps.has(from)) {
        stamps.set(from, { mtimeMs: 100, size: 30 });
      }
      for (const target of targets) {
        if (!stamps.has(target)) {
          stamps.set(target, { mtimeMs: 100, size: 30 });
        }
      }
    }
    for (const [file, stamp] of Object.entries(initialStamps ?? {})) {
      stamps.set(file, stamp);
    }
  }

  const readStamp = (filePath: string): FileStamp => {
    if (useRealFs) {
      const s = statSync(filePath, { throwIfNoEntry: false });
      return s ? { mtimeMs: s.mtimeMs, size: s.size } : { mtimeMs: undefined };
    }
    return stamps.get(filePath) ?? { mtimeMs: undefined };
  };

  const makeNode = (filePath: string): DocgenSnapshotFileNode => {
    const stamp = readStamp(filePath);
    return {
      mtimeMs: stamp.mtimeMs,
      ...(stamp.size !== undefined ? { size: stamp.size } : {}),
      imports: imports[filePath] ?? [],
    };
  };

  const state = {
    version: 1,
    snapshotId: 1,
    pendingRetired: [] as number[],
    projectFiles:
      projectFiles ??
      (tsconfig ? { [tsconfig]: entries.map(storyPathOf) } : ({} as Record<string, string[]>)),
  };

  const calls: string[][] = [];
  const seenKnownProjects: string[][] = [];
  let callCount = 0;

  const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs, options) => {
    callCount += 1;
    calls.push(inputs.map((input) => input.entry.title));
    seenKnownProjects.push([...(options?.knownProjects ?? [])]);

    const defaultBatch = (): DocgenWorkerBatchResult => {
      if (!chainCacheable) {
        return {
          results: inputs.map(({ entry }) => ({
            status: 'fulfilled',
            value: makePayload(entry.title.toLowerCase(), `v${state.version}`),
          })),
          cache: inputs.map(() => undefined),
          chainCacheable: false,
          workerGeneration: 1,
        };
      }

      const snapshotFiles: Record<string, DocgenSnapshotFileNode> = {};
      const addClosure = (start: string) => {
        const queue = [start];
        while (queue.length > 0) {
          const file = queue.pop()!;
          if (file in snapshotFiles) {
            continue;
          }
          const fileNode = makeNode(file);
          snapshotFiles[file] = fileNode;
          queue.push(...fileNode.imports);
        }
      };
      if (tsconfig) {
        addClosure(tsconfig);
      }
      for (const root of extraRoots) {
        addClosure(root);
      }
      for (const { entry } of inputs) {
        addClosure(storyPathOf(entry));
      }

      const known = new Set((options?.knownProjects ?? []).map(normalizeDocgenPathKey));
      const projects: Record<string, string[]> = {};
      for (const [cfg, files] of Object.entries(state.projectFiles)) {
        const normalizedCfg = normalizeDocgenPathKey(cfg);
        if (!known.has(normalizedCfg)) {
          projects[normalizedCfg] = files.map(normalizeDocgenPathKey);
        }
      }
      const sharedRoots = [...(tsconfig ? [tsconfig] : []), ...extraRoots];
      const retiredSnapshots = state.pendingRetired.splice(0);
      const normalizedTsconfig = tsconfig ? normalizeDocgenPathKey(tsconfig) : undefined;

      return {
        results: inputs.map(({ entry, detail }) => ({
          status: 'fulfilled',
          value: makePayload(
            entry.title.toLowerCase(),
            detail === 'basic' ? `basic-v${state.version}` : `v${state.version}`,
            detail === 'basic' ? 'basic' : undefined
          ),
        })),
        cache: inputs.map(({ entry }) => ({
          refs: [
            {
              snapshotId: state.snapshotId,
              roots: [storyPathOf(entry)],
            },
          ],
          ...(normalizedTsconfig ? { tsconfig: normalizedTsconfig } : {}),
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: { [state.snapshotId]: snapshotFiles },
        ...(sharedRoots.length > 0 ? { snapshotRoots: { [state.snapshotId]: sharedRoots } } : {}),
        ...(retiredSnapshots.length > 0 ? { retiredSnapshots } : {}),
        ...(Object.keys(projects).length > 0 ? { projects } : {}),
      };
    };

    return onExtract
      ? await onExtract({ call: callCount, inputs, options, defaultBatch })
      : defaultBatch();
  });

  const terminate = vi.fn(async () => undefined);
  const store = createDocgenStore({
    worker: { extractWithMeta, terminate },
    getIndex: async () => makeIndex(entries),
    workingDir,
    mode,
    idleTimeoutMs,
    buildIdleTimeoutMs,
    sweepChunkSize,
    ...(!useRealFs ? { statFile: readStamp } : {}),
  });
  if (devMode) {
    store.enableDevMode();
  }

  return {
    store,
    extractWithMeta,
    terminate,
    stamps,
    state,
    calls,
    seenKnownProjects,
    bumpSnapshot(retirePrevious = false) {
      if (retirePrevious) {
        state.pendingRetired.push(state.snapshotId);
      }
      state.version += 1;
      state.snapshotId += 1;
    },
  };
}

describe('createDocgenStore', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('cache freshness and invalidation', () => {
    it('serves fresh cached full payloads without invoking the worker again, including for basic detail', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const { store, extractWithMeta } = createStoreHarness({
        entries: [button],
        imports: {
          [`${ROOT}/app/Button.stories.tsx`]: [`${ROOT}/app/Button.tsx`],
          [`${ROOT}/app/Button.tsx`]: [`${ROOT}/app/tokens.ts`],
        },
      });

      const first = await store.extract([{ entry: button, detail: 'full' }]);
      const second = await store.extract([{ entry: button, detail: 'full' }]);
      const basic = await store.extract([{ entry: button, detail: 'basic' }]);

      expect(extractWithMeta).toHaveBeenCalledTimes(1);
      expect(second).toEqual(first);
      expect(basic).toEqual(first);
    });

    it('never serves a cached basic payload for a full request', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const { store, extractWithMeta } = createStoreHarness({
        entries: [button],
        tsconfig: '',
      });

      const basic = await store.extract([{ entry: button, detail: 'basic' }]);
      const full = await store.extract([{ entry: button, detail: 'full' }]);

      expect(extractWithMeta).toHaveBeenCalledTimes(2);
      expect(basic).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'basic-v1', 'basic') },
      ]);
      expect(full).toEqual([{ status: 'fulfilled', value: makePayload('button', 'v1') }]);
    });

    it('retires superseded snapshot IDs while older cached entries keep validating against their retained snapshot', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
      const sharedTokens = `${ROOT}/shared/tokens.ts`;
      let reuseRetiredSnapshot = false;

      const harness = createStoreHarness({
        entries: [button, card],
        imports: {
          [`${ROOT}/app/Button.stories.tsx`]: [`${ROOT}/app/Button.tsx`],
          [`${ROOT}/app/Button.tsx`]: [sharedTokens],
          [`${ROOT}/app/Card.stories.tsx`]: [`${ROOT}/app/Card.tsx`],
          [`${ROOT}/app/Card.tsx`]: [sharedTokens],
        },
        onExtract: ({ defaultBatch }) => {
          const batch = defaultBatch();
          if (reuseRetiredSnapshot) {
            // Reference the retired snapshotId 1 without resending its nodes: if activeSnapshots
            // properly dropped ID 1, the store refuses to cache this result.
            return {
              ...batch,
              snapshots: undefined,
              cache: [
                {
                  refs: [{ snapshotId: 1, roots: [`${ROOT}/app/Button.stories.tsx`] }],
                  tsconfig: DEFAULT_TSCONFIG,
                },
              ],
            };
          }
          return batch;
        },
      });
      const { store, extractWithMeta, stamps } = harness;

      await store.extract([
        { entry: button, detail: 'full' },
        { entry: card, detail: 'full' },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(1);

      // Edit shared tokens (same mtimeMs, different size) and retire snapshotId 1.
      harness.bumpSnapshot(true);
      stamps.set(sharedTokens, { mtimeMs: 100, size: 48 });

      // Re-extract Button under snapshotId 2 (retiring ID 1 from activeSnapshots).
      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v2') },
      ]);

      // Card still holds a direct reference to snapshot 1 (size 30) and must detect the edit.
      expect(await store.extract([{ entry: card, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('card', 'v2') },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(3);

      // Both are fresh at v2 and hit cache with zero worker calls.
      await store.extract([
        { entry: button, detail: 'full' },
        { entry: card, detail: 'full' },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(3);

      // Confirm snapshotId 1 is no longer retained in activeSnapshots.
      store.invalidate(['button']);
      reuseRetiredSnapshot = true;
      await store.extract([{ entry: button, detail: 'full' }]);
      expect(store.getStats().cachedCount).toBe(1); // Only Card remains cached.
    });

    it('fences out-of-date results and batch.projects when invalidate() runs during an in-flight extraction', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
      const fullGate = Promise.withResolvers<void>();
      const targetedGate = Promise.withResolvers<void>();

      const harness = createStoreHarness({
        entries: [button, card],
        devMode: true,
        onExtract: async ({ call, defaultBatch }) => {
          const batch = defaultBatch();
          if (call === 1) {
            await fullGate.promise;
          } else if (call === 4) {
            await targetedGate.promise;
          }
          return batch;
        },
      });
      const { store, extractWithMeta, seenKnownProjects } = harness;

      const inFlight = store.extract([{ entry: button, detail: 'full' }]);
      await vi.waitFor(() => expect(extractWithMeta).toHaveBeenCalledTimes(1));

      // Full invalidation lands while batch 1 (carrying `projects`) is still in flight.
      store.invalidate();
      harness.bumpSnapshot();
      fullGate.resolve();
      expect(await inFlight).toEqual([{ status: 'fulfilled', value: makePayload('button', 'v1') }]);
      await store.waitForIdle();

      expect(store.getStats().cachedCount).toBe(0);

      // Call 2 must send empty `knownProjects` so the worker resends project files and sweeps Card.
      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v2') },
      ]);
      await store.waitForIdle();
      expect(seenKnownProjects[1]).toEqual([]);
      expect(store.getStats().cachedCount).toBe(2);

      // Targeted single-id invalidation fences only that component while allowing siblings to cache.
      store.invalidate(['button', 'card']);
      harness.bumpSnapshot(true);
      const targeted = store.extract([
        { entry: button, detail: 'full' },
        { entry: card, detail: 'full' },
      ]);
      await vi.waitFor(() => expect(extractWithMeta).toHaveBeenCalledTimes(4));
      store.invalidate(['button']);
      harness.bumpSnapshot(true);
      targetedGate.resolve();
      await targeted;

      expect(store.getStats().cachedCount).toBe(1);
      expect(await store.extract([{ entry: card, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('card', 'v3') },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(4);
      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v4') },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(5);
    });

    it('terminates any warm worker when invalidate() is called with resetWorker: true', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
      const gate = Promise.withResolvers<void>();
      const order: string[] = [];

      const { store, extractWithMeta, terminate } = createStoreHarness({
        entries: [button, card],
        onExtract: async ({ call, inputs, defaultBatch }) => {
          order.push(`extract:${inputs[0].entry.title}`);
          if (call === 2) {
            await gate.promise;
          }
          return defaultBatch();
        },
      });
      terminate.mockImplementation(async () => {
        order.push('terminate');
      });

      // Idle reset: terminates immediately and clears the cache.
      await store.extract([{ entry: button, detail: 'full' }]);
      store.invalidate(undefined, { resetWorker: true });
      await store.waitForIdle();
      expect(terminate).toHaveBeenCalledTimes(1);
      expect(store.getStats().cachedCount).toBe(0);

      // Busy reset: terminates after the in-flight extract and before any queued extract runs.
      const inFlight = store.extract([{ entry: button, detail: 'full' }]);
      await vi.waitFor(() => expect(extractWithMeta).toHaveBeenCalledTimes(2));
      const queued = store.extract([{ entry: card, detail: 'full' }]);
      store.invalidate(undefined, { resetWorker: true });
      gate.resolve();
      await Promise.all([inFlight, queued]);
      await store.waitForIdle();

      expect(order).toEqual([
        'extract:Button',
        'terminate',
        'extract:Button',
        'terminate',
        'extract:Card',
      ]);
    });

    it('re-sweeps on real disk tsconfig/extends edits even when a source file changed at the same time', async () => {
      const tempDir = normalize(mkdtempSync(join(tmpdir(), 'docgen-store-disk-')));
      try {
        const baseTsconfigPath = join(tempDir, 'tsconfig.base.json');
        const tsconfigPath = join(tempDir, 'tsconfig.json');
        const storyPath = join(tempDir, 'Button.stories.tsx');
        const cardStoryPath = join(tempDir, 'Card.stories.tsx');
        const tokensPath = join(tempDir, 'tokens.ts');
        writeFileSync(baseTsconfigPath, '{}');
        writeFileSync(tsconfigPath, '{ "extends": "./tsconfig.base.json" }');
        writeFileSync(storyPath, 'export default {};');
        writeFileSync(cardStoryPath, 'export default {};');
        writeFileSync(tokensPath, 'export type T = string;');

        const button = makeEntry('button', 'Button', './Button.stories.tsx');
        const card = makeEntry('card', 'Card', './Card.stories.tsx');
        const harness = createStoreHarness({
          entries: [button, card],
          workingDir: tempDir,
          tsconfig: tsconfigPath,
          extraRoots: [baseTsconfigPath],
          imports: { [storyPath]: [tokensPath] },
          projectFiles: { [tsconfigPath]: [storyPath] },
          useRealFs: true,
          devMode: true,
        });
        const { store, extractWithMeta } = harness;

        expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
          { status: 'fulfilled', value: makePayload('button', 'v1') },
        ]);
        await store.waitForIdle();
        expect(extractWithMeta).toHaveBeenCalledTimes(1);

        // Edit both tokens.ts and tsconfig.base.json on disk: walk-order-independent tsconfig
        // detection must clear `knownProjects` so the updated project list sweeps Card too.
        harness.bumpSnapshot(true);
        harness.state.projectFiles = { [tsconfigPath]: [storyPath, cardStoryPath] };
        writeFileSync(tokensPath, 'export type T = number;');
        writeFileSync(baseTsconfigPath, '{ "compilerOptions": { "strict": true } }');
        const later = new Date(Date.now() + 20_000);
        utimesSync(tokensPath, later, later);
        utimesSync(baseTsconfigPath, later, later);

        expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
          { status: 'fulfilled', value: makePayload('button', 'v2') },
        ]);
        await store.waitForIdle();

        expect(extractWithMeta).toHaveBeenCalledTimes(3);
        expect(store.getStats().cachedCount).toBe(2);
        expect(store.getStats().sweptTsconfigs).toEqual([normalizeDocgenPathKey(tsconfigPath)]);
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });

  describe('per-tsconfig dev sweeps', () => {
    it('sweeps only components owned by the opened tsconfig (including Windows drive-letter casing) and terminates immediately after', async () => {
      const winRoot = 'C:/repo';
      const tsconfigA = 'C:/repo/packages/a/tsconfig.app.json';
      const storyA1 = `${winRoot}/packages/a/Button.stories.tsx`;
      const storyA2 = `${winRoot}/packages/a/Card.stories.tsx`;

      const entries = [
        makeEntry('button', 'Button', './packages/a/Button.stories.tsx'),
        makeEntry('card', 'Card', './packages/a/Card.stories.tsx'),
        makeEntry('widget', 'Widget', './packages/a/nested/Widget.stories.tsx'),
        makeEntry('modal', 'Modal', './packages/b/Modal.stories.tsx'),
      ];

      const { store, calls, seenKnownProjects, extractWithMeta, terminate } = createStoreHarness({
        entries,
        workingDir: winRoot,
        tsconfig: tsconfigA,
        // Worker manager reports only the files owned by tsconfigA (excluding nested/sibling tsconfigs).
        projectFiles: { [tsconfigA]: [storyA1, storyA2] },
        devMode: true,
      });

      const result = await store.extract([{ entry: entries[0], detail: 'full' }]);
      expect(result).toEqual([{ status: 'fulfilled', value: makePayload('button', 'v1') }]);
      await store.waitForIdle();

      expect(calls).toEqual([['Button'], ['Card']]);
      expect(seenKnownProjects[0]).toEqual([]);
      expect(seenKnownProjects[1]).toEqual(['c:/repo/packages/a/tsconfig.app.json']);
      expect(terminate).toHaveBeenCalledTimes(1);

      // Swept sibling hits cache with zero worker calls.
      expect(await store.extract([{ entry: entries[1], detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('card', 'v1') },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(2);
    });

    it('does not mark a tsconfig as swept when a background sweep chunk fails', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');

      const { store, terminate } = createStoreHarness({
        entries: [button, card],
        devMode: true,
        onExtract: ({ call, defaultBatch }) => {
          if (call === 2) {
            throw new Error('transient sweep failure');
          }
          return defaultBatch();
        },
      });

      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();

      expect(store.getStats().sweptTsconfigs).toEqual([]);
      expect(terminate).not.toHaveBeenCalled();

      await store.extract([{ entry: card, detail: 'full' }]);
      await store.waitForIdle();

      expect(store.getStats().sweptTsconfigs).toEqual([DEFAULT_TSCONFIG]);
      expect(terminate).toHaveBeenCalledTimes(1);
    });

    it('does not mark a tsconfig swept when invalidate() lands during its final sweep chunk', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
      const sweepGate = Promise.withResolvers<void>();

      const { store, extractWithMeta, terminate } = createStoreHarness({
        entries: [button, card],
        devMode: true,
        onExtract: async ({ call, defaultBatch }) => {
          if (call === 2) {
            await sweepGate.promise;
          }
          return defaultBatch();
        },
      });

      await store.extract([{ entry: button, detail: 'full' }]);
      await vi.waitFor(() => expect(extractWithMeta).toHaveBeenCalledTimes(2));

      store.invalidate();
      sweepGate.resolve();
      await store.waitForIdle();

      expect(store.getStats().sweptTsconfigs).toEqual([]);
      expect(store.getStats().cachedCount).toBe(0);
      expect(terminate).not.toHaveBeenCalled();

      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();
      expect(store.getStats().sweptTsconfigs).toEqual([DEFAULT_TSCONFIG]);
      expect(store.getStats().cachedCount).toBe(2);
      expect(terminate).toHaveBeenCalledTimes(1);
    });

    it('caps consecutive background sweep failures so a crashing tsconfig does not loop forever', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');

      const { store, extractWithMeta } = createStoreHarness({
        entries: [button, card],
        devMode: true,
        onExtract: ({ inputs, defaultBatch }) => {
          if (inputs.some((i) => i.entry.title === 'Card')) {
            throw new Error('persistent sweep crash');
          }
          return defaultBatch();
        },
      });

      // Attempt 1 + Attempt 2 each trigger one failed sweep chunk for Card.
      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();
      store.invalidate(['button']);
      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();
      expect(extractWithMeta).toHaveBeenCalledTimes(4);

      // Attempt 3: cap reached, so no further background sweep is scheduled until full invalidation.
      store.invalidate(['button']);
      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();
      expect(extractWithMeta).toHaveBeenCalledTimes(5);
    });

    it('survives transient statFile errors during a background sweep without unhandled rejections', async () => {
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
      let failStats = false;

      const { extractWithMeta } = createStoreHarness({
        entries: [button, card],
        devMode: true,
      });
      const throwingStore = createDocgenStore({
        worker: { extractWithMeta, terminate: vi.fn(async () => undefined) },
        getIndex: async () => makeIndex([button, card]),
        workingDir: ROOT,
        mode: 'dev',
        statFile: () => {
          if (failStats) {
            throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
          }
          return { mtimeMs: 100, size: 20 };
        },
      });

      await throwingStore.extract([{ entry: button, detail: 'full' }]);
      failStats = true;
      await throwingStore.waitForIdle();

      // Sweep completes safely without throwing an unhandled rejection; throwing stat reads as stale.
      expect(extractWithMeta).toHaveBeenCalledTimes(2);
    });

    it('re-sweeps immediately after invalidate() even while old sweep chunks are still queued', async () => {
      const entries = [
        makeEntry('a', 'A', './app/A.stories.tsx'),
        makeEntry('b', 'B', './app/B.stories.tsx'),
        makeEntry('c', 'C', './app/C.stories.tsx'),
      ];
      const chunkGate = Promise.withResolvers<void>();

      const { store, calls } = createStoreHarness({
        entries,
        devMode: true,
        sweepChunkSize: 1,
        onExtract: async ({ call, defaultBatch }) => {
          const batch = defaultBatch();
          if (call === 2) {
            await chunkGate.promise;
          }
          return batch;
        },
      });

      await store.extract([{ entry: entries[0], detail: 'full' }]);
      await vi.waitFor(() => expect(calls).toEqual([['A'], ['B']]));

      // Invalidate while chunk B is in flight AND chunk C is still queued.
      store.invalidate();
      const nextExtract = store.extract([{ entry: entries[0], detail: 'full' }]);
      chunkGate.resolve();
      await nextExtract;
      await store.waitForIdle();

      // The next extract immediately scheduled a fresh sweep instead of being blocked by stale activeSweeps.
      expect(store.getStats().sweptTsconfigs).toEqual([DEFAULT_TSCONFIG]);
      expect(store.getStats().cachedCount).toBe(3);
    });

    it('prioritizes interactive clicks ahead of remaining background sweep chunks', async () => {
      const entries = [
        makeEntry('a', 'A', './app/A.stories.tsx'),
        makeEntry('b', 'B', './app/B.stories.tsx'),
        makeEntry('c', 'C', './app/C.stories.tsx'),
        makeEntry('d', 'D', './app/D.stories.tsx'),
      ];
      const chunkGate = Promise.withResolvers<void>();

      const { store, calls, terminate } = createStoreHarness({
        entries,
        devMode: true,
        sweepChunkSize: 1,
        onExtract: async ({ call, defaultBatch }) => {
          if (call === 2) {
            await chunkGate.promise;
          }
          return defaultBatch();
        },
      });

      await store.extract([{ entry: entries[0], detail: 'full' }]);
      await vi.waitFor(() => expect(calls).toEqual([['A'], ['B']]));

      // Click D while chunk B is in flight: D must run before background chunk C.
      const clickD = store.extract([{ entry: entries[3], detail: 'full' }]);
      chunkGate.resolve();
      await clickD;
      await store.waitForIdle();

      expect(calls).toEqual([['A'], ['B'], ['D'], ['C']]);
      expect(terminate).toHaveBeenCalledTimes(1);
    });
  });

  describe('worker lifetime and disposal', () => {
    it('never caches entries without worker cache metadata and skips idle termination for untraced chains in dev', async () => {
      vi.useFakeTimers();
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');

      const { store, terminate } = createStoreHarness({
        entries: [button, card],
        devMode: true,
        idleTimeoutMs: 15_000,
        chainCacheable: false,
      });

      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();
      await vi.advanceTimersByTimeAsync(30_000);

      expect(terminate).not.toHaveBeenCalled();
      expect(store.getStats()).toEqual({ cachedCount: 0, sweptTsconfigs: [] });
    });

    it('keeps the worker warm while the last full extraction cached nothing', async () => {
      vi.useFakeTimers();
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');

      const { store, terminate } = createStoreHarness({
        entries: [button, card],
        idleTimeoutMs: 15_000,
        onExtract: ({ inputs, defaultBatch }) => {
          const batch = defaultBatch();
          return {
            ...batch,
            cache: inputs.map(({ entry }, index) =>
              entry.title === 'Button' ? undefined : batch.cache[index]
            ),
          };
        },
      });

      await store.extract([{ entry: button, detail: 'full' }]);
      await vi.advanceTimersByTimeAsync(60_000);
      await store.extract([{ entry: button, detail: 'basic' }]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(terminate).not.toHaveBeenCalled();

      await store.extract([{ entry: card, detail: 'full' }]);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(terminate).toHaveBeenCalledTimes(1);
    });

    it.each([
      { name: 'basic payloads', detail: 'basic' as const, error: undefined },
      {
        name: 'error payloads',
        detail: 'full' as const,
        error: { name: 'No component found', message: '' },
      },
    ])('terminates an idle worker that only extracted $name', async ({ detail, error }) => {
      vi.useFakeTimers();
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');

      const { store, terminate } = createStoreHarness({
        entries: [button],
        idleTimeoutMs: 15_000,
        onExtract: ({ inputs, defaultBatch }) => ({
          ...defaultBatch(),
          results: inputs.map(() => ({
            status: 'fulfilled',
            value: { ...makePayload('button'), error },
          })),
          cache: inputs.map(() => undefined),
        }),
      });

      await store.extract([{ entry: button, detail }]);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(terminate).toHaveBeenCalledTimes(1);
    });

    it('keeps the worker warm during edits after a sweep and terminates once idle', async () => {
      vi.useFakeTimers();
      const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './app/Card.stories.tsx');

      const harness = createStoreHarness({
        entries: [button, card],
        devMode: true,
        idleTimeoutMs: 15_000,
      });
      const { store, extractWithMeta, terminate, stamps } = harness;

      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();
      expect(terminate).toHaveBeenCalledTimes(1);

      // Edit Button: re-extracts only Button, does not re-sweep Card, stays warm for idleTimeoutMs.
      store.invalidate(['button']);
      harness.bumpSnapshot(true);
      stamps.set(`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 200, size: 22 });
      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();

      expect(extractWithMeta).toHaveBeenCalledTimes(3);
      expect(terminate).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(15_000);
      expect(terminate).toHaveBeenCalledTimes(2);
    });

    it('uses short buildIdleTimeoutMs in build mode and full idleTimeoutMs in local mode without background sweeps', async () => {
      vi.useFakeTimers();
      const entries = [
        makeEntry('button', 'Button', './app/Button.stories.tsx'),
        makeEntry('card', 'Card', './app/Card.stories.tsx'),
      ];

      const buildHarness = createStoreHarness({
        entries,
        mode: 'build',
        buildIdleTimeoutMs: 1_000,
        idleTimeoutMs: 15_000,
      });
      await buildHarness.store.extract([{ entry: entries[0], detail: 'full' }]);
      await buildHarness.store.waitForIdle();
      expect(buildHarness.extractWithMeta).toHaveBeenCalledTimes(1);
      expect(buildHarness.terminate).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1_000);
      expect(buildHarness.terminate).toHaveBeenCalledTimes(1);

      const localHarness = createStoreHarness({
        entries,
        mode: 'local',
        buildIdleTimeoutMs: 1_000,
        idleTimeoutMs: 15_000,
      });
      await localHarness.store.extract([{ entry: entries[0], detail: 'full' }]);
      await localHarness.store.waitForIdle();
      expect(localHarness.extractWithMeta).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1_000);
      expect(localHarness.terminate).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(14_000);
      expect(localHarness.terminate).toHaveBeenCalledTimes(1);
    });

    it('rejects queued interactive extracts cleanly on dispose()', async () => {
      const entries = [
        makeEntry('a', 'A', './app/A.stories.tsx'),
        makeEntry('b', 'B', './app/B.stories.tsx'),
      ];
      const gate = Promise.withResolvers<void>();

      const { store } = createStoreHarness({
        entries,
        onExtract: async ({ defaultBatch }) => {
          await gate.promise;
          return defaultBatch();
        },
      });

      const first = store.extract([{ entry: entries[0], detail: 'full' }]);
      const queued = store.extract([{ entry: entries[1], detail: 'full' }]);
      const disposePromise = store.dispose();

      await expect(queued).rejects.toThrow(/disposed/i);
      gate.resolve();
      await first;
      await disposePromise;
    });
  });
});
