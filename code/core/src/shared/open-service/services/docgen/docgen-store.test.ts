import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DocgenSnapshotFileNode } from '../../../../common/utils/docgen-trace.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { type FileStamp, createDocgenStore } from './docgen-store.ts';
import type { DocgenPayload, DocgenProviderInput } from './types.ts';
import type {
  DocgenWorkerBatchResult,
  DocgenWorkerClient,
  DocgenWorkerExtractOptions,
} from './worker/docgen-worker-client.ts';

const ROOT = '/repo';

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

function node(
  stamps: Map<string, FileStamp>,
  filePath: string,
  imports: string[] = []
): DocgenSnapshotFileNode {
  const stamp = stamps.get(filePath);
  return {
    mtimeMs: stamp?.mtimeMs,
    ...(stamp?.size !== undefined ? { size: stamp.size } : {}),
    imports,
  };
}

describe('createDocgenStore', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('serves fresh cached full payloads without invoking the worker again, including for basic detail', async () => {
    const stamps = new Map<string, FileStamp>([
      [`${ROOT}/app/tsconfig.json`, { mtimeMs: 100, size: 10 }],
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Button.tsx`, { mtimeMs: 100, size: 30 }],
      [`${ROOT}/app/tokens.ts`, { mtimeMs: 100, size: 40 }],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
      results: inputs.map(() => ({ status: 'fulfilled', value: makePayload('button', 'v1') })),
      cache: inputs.map(() => ({
        refs: [
          {
            snapshotId: 1,
            roots: [`${ROOT}/app/Button.stories.tsx`, `${ROOT}/app/tsconfig.json`],
          },
        ],
        tsconfig: `${ROOT}/app/tsconfig.json`,
      })),
      chainCacheable: true,
      workerGeneration: 1,
      snapshots: {
        1: {
          [`${ROOT}/app/tsconfig.json`]: node(stamps, `${ROOT}/app/tsconfig.json`),
          [`${ROOT}/app/Button.stories.tsx`]: node(stamps, `${ROOT}/app/Button.stories.tsx`, [
            `${ROOT}/app/Button.tsx`,
          ]),
          [`${ROOT}/app/Button.tsx`]: node(stamps, `${ROOT}/app/Button.tsx`, [
            `${ROOT}/app/tokens.ts`,
          ]),
          [`${ROOT}/app/tokens.ts`]: node(stamps, `${ROOT}/app/tokens.ts`),
        },
      },
    }));
    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate: vi.fn(async () => undefined),
      },
      getIndex: async () => makeIndex([button]),
      workingDir: ROOT,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => `${ROOT}/app/tsconfig.json`,
    });

    const first = await store.extract([{ entry: button, detail: 'full' }]);
    const second = await store.extract([{ entry: button, detail: 'full' }]);
    const basic = await store.extract([{ entry: button, detail: 'basic' }]);

    expect(extractWithMeta).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(basic).toEqual(first);
  });

  it('never serves a cached basic payload for a full request', async () => {
    const stamps = new Map<string, FileStamp>([
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    let snapshotId = 0;
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      snapshotId += 1;
      return {
        results: inputs.map((input) => ({
          status: 'fulfilled',
          value: makePayload(
            'button',
            input.detail === 'basic' ? 'basic-v1' : 'full-v1',
            input.detail === 'basic' ? 'basic' : undefined
          ),
        })),
        cache: inputs.map(() => ({
          refs: [{ snapshotId, roots: [`${ROOT}/app/Button.stories.tsx`] }],
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: {
          [snapshotId]: {
            [`${ROOT}/app/Button.stories.tsx`]: node(stamps, `${ROOT}/app/Button.stories.tsx`),
          },
        },
      };
    });
    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate: vi.fn(async () => undefined),
      },
      getIndex: async () => makeIndex([button]),
      workingDir: ROOT,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => undefined,
    });

    const basic = await store.extract([{ entry: button, detail: 'basic' }]);
    const full = await store.extract([{ entry: button, detail: 'full' }]);

    expect(extractWithMeta).toHaveBeenCalledTimes(2);
    expect(basic).toEqual([
      { status: 'fulfilled', value: makePayload('button', 'basic-v1', 'basic') },
    ]);
    expect(full).toEqual([{ status: 'fulfilled', value: makePayload('button', 'full-v1') }]);
  });

  it('invalidates both components when a shared transitive dependency changes even after one re-extracts first', async () => {
    const stamps = new Map<string, FileStamp>([
      [`${ROOT}/app/tsconfig.json`, { mtimeMs: 100, size: 10 }],
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Button.tsx`, { mtimeMs: 100, size: 30 }],
      [`${ROOT}/app/Card.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Card.tsx`, { mtimeMs: 100, size: 30 }],
      [`${ROOT}/shared/tokens.ts`, { mtimeMs: 100, size: 40 }],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    let version = 1;

    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      const snapId = version;
      const files: Record<string, DocgenSnapshotFileNode> = {
        [`${ROOT}/app/tsconfig.json`]: node(stamps, `${ROOT}/app/tsconfig.json`),
        [`${ROOT}/shared/tokens.ts`]: node(stamps, `${ROOT}/shared/tokens.ts`),
      };
      for (const { entry } of inputs) {
        files[`${ROOT}/app/${entry.title}.stories.tsx`] = node(
          stamps,
          `${ROOT}/app/${entry.title}.stories.tsx`,
          [`${ROOT}/app/${entry.title}.tsx`]
        );
        files[`${ROOT}/app/${entry.title}.tsx`] = node(stamps, `${ROOT}/app/${entry.title}.tsx`, [
          `${ROOT}/shared/tokens.ts`,
        ]);
      }
      return {
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase(), `v${version}`),
        })),
        cache: inputs.map(({ entry }) => ({
          refs: [
            {
              snapshotId: snapId,
              roots: [`${ROOT}/app/${entry.title}.stories.tsx`, `${ROOT}/app/tsconfig.json`],
            },
          ],
          tsconfig: `${ROOT}/app/tsconfig.json`,
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: { [snapId]: files },
      };
    });

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate: vi.fn(async () => undefined),
      },
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => `${ROOT}/app/tsconfig.json`,
    });

    await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    expect(extractWithMeta).toHaveBeenCalledTimes(1);

    // Edit the shared tokens file (same mtimeMs, different size).
    version = 2;
    stamps.set(`${ROOT}/shared/tokens.ts`, { mtimeMs: 100, size: 48 });

    // Re-extract Button first under snapshotId 2 — Card still holds snapshotId 1 (size 40).
    const buttonV2 = await store.extract([{ entry: button, detail: 'full' }]);
    expect(buttonV2).toEqual([{ status: 'fulfilled', value: makePayload('button', 'v2') }]);

    // Card MUST still see `shared/tokens.ts` as changed!
    const cardV2 = await store.extract([{ entry: card, detail: 'full' }]);
    expect(cardV2).toEqual([{ status: 'fulfilled', value: makePayload('card', 'v2') }]);
    expect(extractWithMeta).toHaveBeenCalledTimes(3);

    // Now both are fresh at v2 and hit cache with zero worker calls.
    await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    expect(extractWithMeta).toHaveBeenCalledTimes(3);
  });

  it('fences out-of-date results when invalidate() runs while an extraction is in flight', async () => {
    const stamps = new Map<string, FileStamp>([
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const gate = Promise.withResolvers<void>();
    let call = 0;

    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      call += 1;
      const myCall = call;
      if (myCall === 1) {
        await gate.promise;
      }
      return {
        results: inputs.map(() => ({
          status: 'fulfilled',
          value: makePayload('button', `v${myCall}`),
        })),
        cache: inputs.map(() => ({
          refs: [{ snapshotId: myCall, roots: [`${ROOT}/app/Button.stories.tsx`] }],
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: {
          [myCall]: {
            [`${ROOT}/app/Button.stories.tsx`]: node(stamps, `${ROOT}/app/Button.stories.tsx`),
          },
        },
      };
    });

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate: vi.fn(async () => undefined),
      },
      getIndex: async () => makeIndex([button]),
      workingDir: ROOT,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => undefined,
    });

    const inFlight = store.extract([{ entry: button, detail: 'full' }]);
    await vi.waitFor(() => expect(extractWithMeta).toHaveBeenCalledTimes(1));

    // Invalidation arrives before the in-flight worker call finishes: its stale result must not
    // enter the cache.
    store.invalidate(['button']);
    gate.resolve();
    expect(await inFlight).toEqual([{ status: 'fulfilled', value: makePayload('button', 'v1') }]);

    const fresh = await store.extract([{ entry: button, detail: 'full' }]);
    expect(fresh).toEqual([{ status: 'fulfilled', value: makePayload('button', 'v2') }]);
    expect(extractWithMeta).toHaveBeenCalledTimes(2);
  });

  it('never caches entries without worker cache metadata and skips idle termination for untraced chains in dev', async () => {
    vi.useFakeTimers();
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 100, size: 10 }],
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Card.stories.tsx`, { mtimeMs: 100, size: 20 }],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
      results: inputs.map(({ entry }) => ({
        status: 'fulfilled',
        value: makePayload(entry.title.toLowerCase()),
      })),
      cache: inputs.map(() => undefined),
      chainCacheable: false,
      workerGeneration: 1,
    }));
    const terminate = vi.fn(async () => undefined);

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate,
      },
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      idleTimeoutMs: 15_000,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });
    store.enableDevMode();

    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();
    await vi.advanceTimersByTimeAsync(30_000);

    // Untraced provider chain (e.g. web-components or custom provider): stays warm instead of
    // paying cold restarts with no cache benefit.
    expect(terminate).not.toHaveBeenCalled();
    expect(store.getStats()).toEqual({ cachedCount: 0, sweptTsconfigs: [] });
  });

  it('sweeps only components owned by the opened tsconfig (via resolveTsconfigForFile, including solution-style configs and Windows drive-letter casing) and terminates immediately after', async () => {
    const winRoot = 'C:/repo';
    const tsconfigA = 'C:/repo/packages/a/tsconfig.app.json';
    const nestedTsconfig = 'C:/repo/packages/a/nested/tsconfig.json';
    const tsconfigB = 'C:/repo/packages/b/tsconfig.json';
    const storyA1 = `${winRoot}/packages/a/Button.stories.tsx`;
    const storyA2 = `${winRoot}/packages/a/Card.stories.tsx`;
    const storyNested = `${winRoot}/packages/a/nested/Widget.stories.tsx`;
    const storyB1 = `${winRoot}/packages/b/Modal.stories.tsx`;

    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 100, size: 10 }],
      [storyA1, { mtimeMs: 100, size: 20 }],
      [storyA2, { mtimeMs: 100, size: 20 }],
      [storyNested, { mtimeMs: 100, size: 20 }],
      [storyB1, { mtimeMs: 100, size: 20 }],
    ]);

    const entries = [
      makeEntry('button', 'Button', './packages/a/Button.stories.tsx'),
      makeEntry('card', 'Card', './packages/a/Card.stories.tsx'),
      makeEntry('widget', 'Widget', './packages/a/nested/Widget.stories.tsx'),
      makeEntry('modal', 'Modal', './packages/b/Modal.stories.tsx'),
    ];

    const calls: string[][] = [];
    const seenKnownProjects: (string[] | undefined)[] = [];
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(
      async (inputs, options?: DocgenWorkerExtractOptions) => {
        calls.push(inputs.map((input) => input.entry.title));
        seenKnownProjects.push(options?.knownProjects);
        const files: Record<string, DocgenSnapshotFileNode> = {
          [tsconfigA]: node(stamps, tsconfigA),
        };
        for (const input of inputs) {
          const abs = `${winRoot}/${input.entry.importPath.slice(2)}`;
          files[abs] = node(stamps, abs);
        }
        return {
          results: inputs.map(({ entry }) => ({
            status: 'fulfilled',
            value: makePayload(entry.title.toLowerCase()),
          })),
          cache: inputs.map(({ entry }) => ({
            refs: [
              { snapshotId: 1, roots: [`${winRoot}/${entry.importPath.slice(2)}`, tsconfigA] },
            ],
            tsconfig: tsconfigA,
          })),
          chainCacheable: true,
          workerGeneration: 1,
          snapshots: { 1: files },
          // Lowercased drive letter from TypeScript vs uppercase in `workingDir`.
          projects: options?.knownProjects?.includes(tsconfigA.replace(/^C:/, 'c:'))
            ? undefined
            : {
                [tsconfigA]: [
                  storyA1.replace(/^C:/, 'c:'),
                  storyA2.replace(/^C:/, 'c:'),
                  storyNested.replace(/^C:/, 'c:'),
                ],
              },
        };
      }
    );
    const terminate = vi.fn(async () => undefined);

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate,
      },
      getIndex: async () => makeIndex(entries),
      workingDir: winRoot,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: (filePath) => {
        if (filePath.includes('/nested/')) {
          return nestedTsconfig;
        }
        if (filePath.includes('/packages/b/')) {
          return tsconfigB;
        }
        return tsconfigA;
      },
    });
    store.enableDevMode();

    const result = await store.extract([{ entry: entries[0], detail: 'full' }]);
    expect(result).toEqual([{ status: 'fulfilled', value: makePayload('button') }]);
    await store.waitForIdle();

    expect(calls).toEqual([['Button'], ['Card']]);
    expect(seenKnownProjects[0]).toEqual([]);
    expect(seenKnownProjects[1]).toEqual(['c:/repo/packages/a/tsconfig.app.json']);
    expect(terminate).toHaveBeenCalledTimes(1);

    const cardResult = await store.extract([{ entry: entries[1], detail: 'full' }]);
    expect(cardResult).toEqual([{ status: 'fulfilled', value: makePayload('card') }]);
    expect(extractWithMeta).toHaveBeenCalledTimes(2);
  });

  it('does not mark a tsconfig as swept when a background sweep chunk fails', async () => {
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 100, size: 10 }],
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Card.stories.tsx`, { mtimeMs: 100, size: 20 }],
    ]);

    let call = 0;
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      call += 1;
      if (call === 2) {
        throw new Error('transient sweep failure');
      }
      const files: Record<string, DocgenSnapshotFileNode> = {
        [tsconfigA]: node(stamps, tsconfigA),
        ...Object.fromEntries(
          inputs.map(({ entry }) => [
            `${ROOT}/${entry.importPath.slice(2)}`,
            node(stamps, `${ROOT}/${entry.importPath.slice(2)}`),
          ])
        ),
      };
      return {
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => ({
          refs: [{ snapshotId: 1, roots: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA] }],
          tsconfig: tsconfigA,
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: { 1: files },
        projects: {
          [tsconfigA]: [`${ROOT}/app/Button.stories.tsx`, `${ROOT}/app/Card.stories.tsx`],
        },
      };
    });
    const terminate = vi.fn(async () => undefined);

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate,
      },
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });
    store.enableDevMode();

    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();

    expect(store.getStats().sweptTsconfigs).toEqual([]);
    expect(terminate).not.toHaveBeenCalled();

    await store.extract([{ entry: card, detail: 'full' }]);
    await store.waitForIdle();

    expect(store.getStats().sweptTsconfigs).toEqual([tsconfigA]);
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it('prioritizes interactive clicks ahead of remaining background sweep chunks and rejects queued extracts on dispose', async () => {
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const entries = [
      makeEntry('a', 'A', './app/A.stories.tsx'),
      makeEntry('b', 'B', './app/B.stories.tsx'),
      makeEntry('c', 'C', './app/C.stories.tsx'),
      makeEntry('d', 'D', './app/D.stories.tsx'),
    ];
    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 100, size: 10 }],
      ...entries.map(
        (e) => [`${ROOT}/${e.importPath.slice(2)}`, { mtimeMs: 100, size: 20 }] as const
      ),
    ]);

    const calls: string[][] = [];
    const chunkGate = Promise.withResolvers<void>();
    let callNumber = 0;

    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      callNumber += 1;
      calls.push(inputs.map((i) => i.entry.title));
      if (callNumber === 2) {
        await chunkGate.promise;
      }
      const files: Record<string, DocgenSnapshotFileNode> = {
        [tsconfigA]: node(stamps, tsconfigA),
        ...Object.fromEntries(
          inputs.map(({ entry }) => [
            `${ROOT}/${entry.importPath.slice(2)}`,
            node(stamps, `${ROOT}/${entry.importPath.slice(2)}`),
          ])
        ),
      };
      return {
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => ({
          refs: [{ snapshotId: 1, roots: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA] }],
          tsconfig: tsconfigA,
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: { 1: files },
        projects: {
          [tsconfigA]: entries.map((e) => `${ROOT}/${e.importPath.slice(2)}`),
        },
      };
    });
    const terminate = vi.fn(async () => undefined);

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate,
      },
      getIndex: async () => makeIndex(entries),
      workingDir: ROOT,
      sweepChunkSize: 1,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });
    store.enableDevMode();

    await store.extract([{ entry: entries[0], detail: 'full' }]);
    await vi.waitFor(() => expect(calls).toEqual([['A'], ['B']]));

    // Click D while chunk B is in flight: D must run BEFORE chunk C!
    const clickD = store.extract([{ entry: entries[3], detail: 'full' }]);
    chunkGate.resolve();
    await clickD;
    await store.waitForIdle();

    expect(calls).toEqual([['A'], ['B'], ['D'], ['C']]);
    expect(terminate).toHaveBeenCalledTimes(1);

    // Queued interactive extract rejects cleanly when dispose() runs.
    const disposeGate = Promise.withResolvers<void>();
    const hangingStore = createDocgenStore({
      worker: {
        extract: async () => [],
        extractWithMeta: vi.fn(async () => {
          await disposeGate.promise;
          return { results: [], cache: [], chainCacheable: true, workerGeneration: 1 };
        }),
        terminate: vi.fn(async () => undefined),
      },
      getIndex: async () => makeIndex(entries),
      workingDir: ROOT,
    });
    const first = hangingStore.extract([{ entry: entries[0], detail: 'full' }]);
    const queued = hangingStore.extract([{ entry: entries[1], detail: 'full' }]);
    const disposePromise = hangingStore.dispose();
    await expect(queued).rejects.toThrow(/disposed/i);
    disposeGate.resolve();
    await first;
    await disposePromise;
  });

  it('keeps the worker warm during edits after a sweep and terminates once idle', async () => {
    vi.useFakeTimers();
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 100, size: 10 }],
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Card.stories.tsx`, { mtimeMs: 100, size: 20 }],
    ]);

    let snapId = 1;
    const makeBatch = (inputs: readonly DocgenProviderInput[]): DocgenWorkerBatchResult => ({
      results: inputs.map(({ entry }) => ({
        status: 'fulfilled',
        value: makePayload(entry.title.toLowerCase()),
      })),
      cache: inputs.map(({ entry }) => ({
        refs: [{ snapshotId: snapId, roots: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA] }],
        tsconfig: tsconfigA,
      })),
      chainCacheable: true,
      workerGeneration: 1,
      snapshots: {
        [snapId]: {
          [tsconfigA]: node(stamps, tsconfigA),
          ...Object.fromEntries(
            inputs.map(({ entry }) => [
              `${ROOT}/${entry.importPath.slice(2)}`,
              node(stamps, `${ROOT}/${entry.importPath.slice(2)}`),
            ])
          ),
        },
      },
      projects: {
        [tsconfigA]: [`${ROOT}/app/Button.stories.tsx`, `${ROOT}/app/Card.stories.tsx`],
      },
    });
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) =>
      makeBatch(inputs)
    );
    const terminate = vi.fn(async () => undefined);

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate,
      },
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      idleTimeoutMs: 15_000,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });
    store.enableDevMode();

    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();
    expect(terminate).toHaveBeenCalledTimes(1);

    // Edit Button: re-extracts only Button, does NOT re-sweep Card, stays warm for idleTimeoutMs.
    store.invalidate(['button']);
    snapId = 2;
    stamps.set(`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 200, size: 22 });
    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();

    expect(extractWithMeta).toHaveBeenCalledTimes(3);
    expect(terminate).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(15_000);
    expect(terminate).toHaveBeenCalledTimes(2);
  });

  it('uses short buildIdleTimeoutMs in build mode and full idleTimeoutMs in local CLI/SDK mode without background sweeps', async () => {
    vi.useFakeTimers();
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 100, size: 10 }],
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Card.stories.tsx`, { mtimeMs: 100, size: 20 }],
    ]);

    const makeMockWorker = () => {
      const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => ({
          refs: [{ snapshotId: 1, roots: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA] }],
          tsconfig: tsconfigA,
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: {
          1: {
            [tsconfigA]: node(stamps, tsconfigA),
            ...Object.fromEntries(
              inputs.map(({ entry }) => [
                `${ROOT}/${entry.importPath.slice(2)}`,
                node(stamps, `${ROOT}/${entry.importPath.slice(2)}`),
              ])
            ),
          },
        },
        projects: {
          [tsconfigA]: [`${ROOT}/app/Button.stories.tsx`, `${ROOT}/app/Card.stories.tsx`],
        },
      }));
      const terminate = vi.fn(async () => undefined);
      return {
        worker: {
          extract: async (inputs: readonly DocgenProviderInput[]) =>
            (await extractWithMeta(inputs)).results,
          extractWithMeta,
          terminate,
        },
        extractWithMeta,
        terminate,
      };
    };

    const buildMock = makeMockWorker();
    const buildStore = createDocgenStore({
      worker: buildMock.worker,
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      mode: 'build',
      buildIdleTimeoutMs: 1_000,
      idleTimeoutMs: 15_000,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });

    await buildStore.extract([{ entry: button, detail: 'full' }]);
    await buildStore.waitForIdle();
    expect(buildMock.extractWithMeta).toHaveBeenCalledTimes(1);
    expect(buildMock.terminate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    expect(buildMock.terminate).toHaveBeenCalledTimes(1);

    const localMock = makeMockWorker();
    const localStore = createDocgenStore({
      worker: localMock.worker,
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      mode: 'local',
      buildIdleTimeoutMs: 1_000,
      idleTimeoutMs: 15_000,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });

    await localStore.extract([{ entry: button, detail: 'full' }]);
    await localStore.waitForIdle();
    expect(localMock.extractWithMeta).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(localMock.terminate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(14_000);
    expect(localMock.terminate).toHaveBeenCalledTimes(1);
  });

  it('re-sweeps on real disk tsconfig/extends edits even when a source file changed at the same time', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const nodePath = await import('node:path');
    const { slash } = await import('../../../utils/paths.ts');

    const tempDir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'docgen-store-disk-'));
    try {
      const baseTsconfigPath = slash(nodePath.join(tempDir, 'tsconfig.base.json'));
      const tsconfigPath = slash(nodePath.join(tempDir, 'tsconfig.json'));
      const storyPath = slash(nodePath.join(tempDir, 'Button.stories.tsx'));
      const cardStoryPath = slash(nodePath.join(tempDir, 'Card.stories.tsx'));
      const tokensPath = slash(nodePath.join(tempDir, 'tokens.ts'));
      fs.writeFileSync(baseTsconfigPath, '{}');
      fs.writeFileSync(tsconfigPath, '{ "extends": "./tsconfig.base.json" }');
      fs.writeFileSync(storyPath, 'export default {};');
      fs.writeFileSync(cardStoryPath, 'export default {};');
      fs.writeFileSync(tokensPath, 'export type T = string;');

      const button = makeEntry('button', 'Button', './Button.stories.tsx');
      const card = makeEntry('card', 'Card', './Card.stories.tsx');
      let version = 1;
      let includeCard = false;

      const statNode = (filePath: string, imports: string[] = []): DocgenSnapshotFileNode => {
        const s = fs.statSync(filePath);
        return { mtimeMs: s.mtimeMs, size: s.size, imports };
      };

      const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(
        async (inputs, options?: DocgenWorkerExtractOptions) => ({
          results: inputs.map(({ entry }) => ({
            status: 'fulfilled',
            value: makePayload(entry.title.toLowerCase(), `v${version}`),
          })),
          cache: inputs.map(({ entry }) => ({
            refs: [
              {
                snapshotId: version,
                roots: [
                  entry.title === 'Button' ? storyPath : cardStoryPath,
                  tsconfigPath,
                  baseTsconfigPath,
                ],
              },
            ],
            tsconfig: tsconfigPath,
          })),
          chainCacheable: true,
          workerGeneration: 1,
          snapshots: {
            [version]: {
              [tsconfigPath]: statNode(tsconfigPath),
              [baseTsconfigPath]: statNode(baseTsconfigPath),
              [storyPath]: statNode(storyPath, [tokensPath]),
              [cardStoryPath]: statNode(cardStoryPath),
              [tokensPath]: statNode(tokensPath),
            },
          },
          projects: options?.knownProjects?.includes(tsconfigPath)
            ? undefined
            : {
                [tsconfigPath]: includeCard ? [storyPath, cardStoryPath] : [storyPath],
              },
        })
      );

      const store = createDocgenStore({
        worker: {
          extract: async (inputs) => (await extractWithMeta(inputs)).results,
          extractWithMeta,
          terminate: vi.fn(async () => undefined),
        },
        getIndex: async () => makeIndex([button, card]),
        workingDir: tempDir,
        resolveTsconfigForFile: () => tsconfigPath,
      });
      store.enableDevMode();

      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v1') },
      ]);
      await store.waitForIdle();
      expect(extractWithMeta).toHaveBeenCalledTimes(1);

      // Edit BOTH tokens.ts AND tsconfig.base.json on disk (tests O6 + B7: walk-order-independent
      // tsconfig detection AND re-sending `projects` to sweep the newly added Card!).
      version = 2;
      includeCard = true;
      fs.writeFileSync(tokensPath, 'export type T = number;');
      fs.writeFileSync(baseTsconfigPath, '{ "compilerOptions": { "strict": true } }');
      const later = new Date(Date.now() + 20_000);
      fs.utimesSync(tokensPath, later, later);
      fs.utimesSync(baseTsconfigPath, later, later);

      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v2') },
      ]);
      await store.waitForIdle();

      // Call 2: re-extracted Button. Call 3: re-swept Card because `knownProjects` cleared tsconfigPath!
      expect(extractWithMeta).toHaveBeenCalledTimes(3);
      expect(store.getStats().cachedCount).toBe(2);
      expect(store.getStats().sweptTsconfigs).toEqual([tsconfigPath]);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('resolves nested tsconfig ownership from each story directory during dev sweeps', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const nodePath = await import('node:path');
    const { slash } = await import('../../../utils/paths.ts');

    const tempDir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'docgen-store-nested-'));
    try {
      const rootTsconfig = slash(nodePath.join(tempDir, 'tsconfig.json'));
      const webappTsconfig = slash(nodePath.join(tempDir, 'services/webapp/tsconfig.json'));
      const buttonStory = slash(
        nodePath.join(tempDir, 'services/webapp/components/Button/Button.stories.tsx')
      );
      const avatarStory = slash(
        nodePath.join(tempDir, 'services/webapp/components/Avatar/Avatar.stories.tsx')
      );
      const emailStory = slash(nodePath.join(tempDir, 'lib/emails/Build.stories.tsx'));

      fs.mkdirSync(nodePath.dirname(buttonStory), { recursive: true });
      fs.mkdirSync(nodePath.dirname(avatarStory), { recursive: true });
      fs.mkdirSync(nodePath.dirname(emailStory), { recursive: true });
      fs.writeFileSync(rootTsconfig, JSON.stringify({ include: ['**/*.tsx'] }));
      fs.writeFileSync(
        webappTsconfig,
        JSON.stringify({ extends: '../../tsconfig.json', include: ['**/*.tsx'] })
      );
      fs.writeFileSync(buttonStory, 'export default {};');
      fs.writeFileSync(avatarStory, 'export default {};');
      fs.writeFileSync(emailStory, 'export default {};');

      const button = makeEntry(
        'button',
        'Button',
        './services/webapp/components/Button/Button.stories.tsx'
      );
      const avatar = makeEntry(
        'avatar',
        'Avatar',
        './services/webapp/components/Avatar/Avatar.stories.tsx'
      );
      const email = makeEntry('email', 'Email', './lib/emails/Build.stories.tsx');
      const email2 = makeEntry('email2', 'Email2', './lib/emails/Comment.stories.tsx');
      const email2Story = slash(nodePath.join(tempDir, 'lib/emails/Comment.stories.tsx'));
      fs.writeFileSync(email2Story, 'export default {};');

      const statNode = (filePath: string): DocgenSnapshotFileNode => {
        const s = fs.statSync(filePath);
        return { mtimeMs: s.mtimeMs, size: s.size, imports: [] };
      };
      const pathByTitle: Record<string, { story: string; tsconfig: string }> = {
        Button: { story: buttonStory, tsconfig: webappTsconfig },
        Avatar: { story: avatarStory, tsconfig: webappTsconfig },
        Email: { story: emailStory, tsconfig: rootTsconfig },
        Email2: { story: email2Story, tsconfig: rootTsconfig },
      };

      const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => {
          const info = pathByTitle[entry.title];
          return {
            refs: [{ snapshotId: 1, roots: [info.story, info.tsconfig] }],
            tsconfig: info.tsconfig,
          };
        }),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: {
          1: {
            [rootTsconfig]: statNode(rootTsconfig),
            [webappTsconfig]: statNode(webappTsconfig),
            [buttonStory]: statNode(buttonStory),
            [avatarStory]: statNode(avatarStory),
            [emailStory]: statNode(emailStory),
            [email2Story]: statNode(email2Story),
          },
        },
        projects: {
          [webappTsconfig]: [buttonStory, avatarStory],
          // Root tsconfig globs `**/*.tsx`, so TypeScript's parsed fileNames include nested webapp stories too.
          [rootTsconfig]: [buttonStory, avatarStory, emailStory, email2Story],
        },
      }));
      const terminate = vi.fn(async () => undefined);

      // Uses the default `resolveTsconfigForFile` against the real filesystem.
      const store = createDocgenStore({
        worker: {
          extract: async (inputs) => (await extractWithMeta(inputs)).results,
          extractWithMeta,
          terminate,
        },
        getIndex: async () => makeIndex([button, avatar, email, email2]),
        workingDir: tempDir,
      });
      store.enableDevMode();

      // 1. Requesting a root story sweeps ONLY sibling root stories (Email2), skipping nested webapp stories.
      await store.extract([{ entry: email, detail: 'full' }]);
      await store.waitForIdle();

      expect(extractWithMeta).toHaveBeenCalledTimes(2);
      expect(extractWithMeta.mock.calls[1][0].map((i) => i.entry.title)).toEqual(['Email2']);
      expect(store.getStats().cachedCount).toBe(2);
      expect(store.getStats().sweptTsconfigs).toEqual([rootTsconfig]);
      expect(terminate).toHaveBeenCalledTimes(1);

      // 2. Requesting a nested webapp story sweeps sibling webapp stories (Avatar) and terminates again.
      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();

      expect(extractWithMeta).toHaveBeenCalledTimes(4);
      expect(extractWithMeta.mock.calls[3][0].map((i) => i.entry.title)).toEqual(['Avatar']);
      expect(store.getStats().cachedCount).toBe(4);
      expect(store.getStats().sweptTsconfigs).toEqual([rootTsconfig, webappTsconfig]);
      expect(terminate).toHaveBeenCalledTimes(2);

      // Both sibling components are now zero-worker cache hits.
      await store.extract([
        { entry: avatar, detail: 'full' },
        { entry: email2, detail: 'full' },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(4);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('fences stale batch.projects when invalidate() lands during an in-flight extraction', async () => {
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const tsconfigA = `${ROOT}/tsconfig.json`;
    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 100, size: 10 }],
      [`${ROOT}/app/Button.stories.tsx`, { mtimeMs: 100, size: 20 }],
      [`${ROOT}/app/Card.stories.tsx`, { mtimeMs: 100, size: 20 }],
    ]);

    const gate = Promise.withResolvers<void>();
    let call = 0;
    const seenKnownProjects: string[][] = [];
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(
      async (inputs, options?: DocgenWorkerExtractOptions) => {
        seenKnownProjects.push([...(options?.knownProjects ?? [])]);
        if (++call === 1) {
          await gate.promise;
        }
        return {
          results: inputs.map(({ entry }) => ({
            status: 'fulfilled',
            value: makePayload(entry.title.toLowerCase()),
          })),
          cache: inputs.map(({ entry }) => ({
            refs: [{ snapshotId: 1, roots: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA] }],
            tsconfig: tsconfigA,
          })),
          chainCacheable: true,
          workerGeneration: 1,
          snapshots: {
            1: {
              [tsconfigA]: node(stamps, tsconfigA),
              [`${ROOT}/app/Button.stories.tsx`]: node(stamps, `${ROOT}/app/Button.stories.tsx`),
              [`${ROOT}/app/Card.stories.tsx`]: node(stamps, `${ROOT}/app/Card.stories.tsx`),
            },
          },
          projects: options?.knownProjects?.includes(tsconfigA)
            ? undefined
            : {
                [tsconfigA]: [`${ROOT}/app/Button.stories.tsx`, `${ROOT}/app/Card.stories.tsx`],
              },
        };
      }
    );

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate: vi.fn(async () => undefined),
      },
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });
    store.enableDevMode();

    const first = store.extract([{ entry: button, detail: 'full' }]);
    await vi.waitFor(() => expect(extractWithMeta).toHaveBeenCalledTimes(1));

    // Full invalidation lands while batch 1 (carrying `projects`) is still in flight.
    store.invalidate();
    gate.resolve();
    await first;
    await store.waitForIdle();

    // Neither cache entries nor `projects` from the fenced batch should be installed.
    expect(store.getStats().cachedCount).toBe(0);
    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();

    // Call 2 must send empty `knownProjects` so the worker resends fresh project files and sweeps Card.
    expect(seenKnownProjects[1]).toEqual([]);
    expect(store.getStats().cachedCount).toBe(2);
  });

  it('sweeps all stories in an explicit docgenTsconfig even when standard tsconfig.json files exist', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const nodePath = await import('node:path');
    const { slash } = await import('../../../utils/paths.ts');

    const tempDir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'docgen-store-explicit-'));
    try {
      const rootTsconfig = slash(nodePath.join(tempDir, 'tsconfig.json'));
      const docgenTsconfig = slash(nodePath.join(tempDir, 'tsconfig.docgen.json'));
      const buttonStory = slash(nodePath.join(tempDir, 'src/Button.stories.tsx'));
      const cardStory = slash(nodePath.join(tempDir, 'src/Card.stories.tsx'));

      fs.mkdirSync(nodePath.dirname(buttonStory), { recursive: true });
      fs.writeFileSync(rootTsconfig, JSON.stringify({ include: ['**/*.tsx'] }));
      fs.writeFileSync(docgenTsconfig, JSON.stringify({ include: ['**/*.tsx'] }));
      fs.writeFileSync(buttonStory, 'export default {};');
      fs.writeFileSync(cardStory, 'export default {};');

      const button = makeEntry('button', 'Button', './src/Button.stories.tsx');
      const card = makeEntry('card', 'Card', './src/Card.stories.tsx');
      const statNode = (filePath: string): DocgenSnapshotFileNode => {
        const s = fs.statSync(filePath);
        return { mtimeMs: s.mtimeMs, size: s.size, imports: [] };
      };

      const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => ({
          refs: [
            {
              snapshotId: 1,
              roots: [entry.title === 'Button' ? buttonStory : cardStory, docgenTsconfig],
            },
          ],
          tsconfig: docgenTsconfig,
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: {
          1: {
            [docgenTsconfig]: statNode(docgenTsconfig),
            [buttonStory]: statNode(buttonStory),
            [cardStory]: statNode(cardStory),
          },
        },
        projects: {
          [docgenTsconfig]: [buttonStory, cardStory],
        },
      }));

      // Default resolver (no injected `resolveTsconfigForFile`) with `tsconfig.docgen.json`.
      const store = createDocgenStore({
        worker: {
          extract: async (inputs) => (await extractWithMeta(inputs)).results,
          extractWithMeta,
          terminate: vi.fn(async () => undefined),
        },
        getIndex: async () => makeIndex([button, card]),
        workingDir: tempDir,
      });
      store.enableDevMode();

      await store.extract([{ entry: button, detail: 'full' }]);
      await store.waitForIdle();

      expect(extractWithMeta).toHaveBeenCalledTimes(2);
      expect(extractWithMeta.mock.calls[1][0].map((i) => i.entry.title)).toEqual(['Card']);
      expect(store.getStats().cachedCount).toBe(2);
      expect(store.getStats().sweptTsconfigs).toEqual([docgenTsconfig]);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('does not mark a tsconfig swept when invalidate() lands during its final sweep chunk', async () => {
    const button = makeEntry('button', 'Button', './src/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './src/Card.stories.tsx');
    const buttonStory = `${ROOT}/src/Button.stories.tsx`;
    const cardStory = `${ROOT}/src/Card.stories.tsx`;
    const tsconfigA = `${ROOT}/tsconfig.json`;
    const stamps = new Map<string, FileStamp>([
      [tsconfigA, { mtimeMs: 1, size: 10 }],
      [buttonStory, { mtimeMs: 1, size: 10 }],
      [cardStory, { mtimeMs: 1, size: 10 }],
    ]);

    const sweepGate = Promise.withResolvers<void>();
    let callCount = 0;
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      callCount += 1;
      if (callCount === 2) {
        await sweepGate.promise;
      }
      return {
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => ({
          refs: [
            {
              snapshotId: 1,
              roots: [entry.title === 'Button' ? buttonStory : cardStory, tsconfigA],
            },
          ],
          tsconfig: tsconfigA,
        })),
        chainCacheable: true,
        workerGeneration: 1,
        snapshots: {
          1: {
            [tsconfigA]: { mtimeMs: 1, size: 10, imports: [] },
            [buttonStory]: { mtimeMs: 1, size: 10, imports: [] },
            [cardStory]: { mtimeMs: 1, size: 10, imports: [] },
          },
        },
        projects: { [tsconfigA]: [buttonStory, cardStory] },
      };
    });
    const terminate = vi.fn(async () => undefined);

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate,
      },
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      statFile: (file) => stamps.get(file) ?? { mtimeMs: undefined },
      resolveTsconfigForFile: () => tsconfigA,
    });
    store.enableDevMode();

    await store.extract([{ entry: button, detail: 'full' }]);
    await vi.waitFor(() => expect(extractWithMeta).toHaveBeenCalledTimes(2));

    // Invalidate while the final sweep chunk (Card) is still in flight.
    store.invalidate();
    sweepGate.resolve();
    await store.waitForIdle();

    expect(store.getStats().sweptTsconfigs).toEqual([]);
    expect(store.getStats().cachedCount).toBe(0);
    expect(terminate).not.toHaveBeenCalled();

    // A subsequent extract re-runs the sweep cleanly and caches both components.
    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();
    expect(store.getStats().sweptTsconfigs).toEqual([tsconfigA]);
    expect(store.getStats().cachedCount).toBe(2);
    expect(terminate).toHaveBeenCalledTimes(1);
  });
});
