import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DocgenFileDependency } from '../../../../common/utils/docgen-trace.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { createDocgenStore } from './docgen-store.ts';
import type { DocgenPayload, DocgenProviderInput } from './types.ts';
import type { DocgenWorkerBatchResult, DocgenWorkerClient } from './worker/docgen-worker-client.ts';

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

function makePayload(id: string, description = `${id} docs`): DocgenPayload {
  return {
    id,
    name: id,
    path: `./${id}.stories.tsx`,
    description,
    jsDocTags: {},
  };
}

function makeIndex(entries: IndexEntry[]): StoryIndex {
  return {
    v: 5,
    entries: Object.fromEntries(entries.map((entry) => [entry.id, entry])),
  };
}

describe('createDocgenStore', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('serves fresh cached payloads without invoking the worker again, including for basic detail', async () => {
    const mtimes = new Map<string, number>([
      [`${ROOT}/app/tsconfig.json`, 100],
      [`${ROOT}/app/Button.stories.tsx`, 100],
      [`${ROOT}/app/Button.tsx`, 100],
      [`${ROOT}/app/tokens.ts`, 100],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
      results: inputs.map(() => ({ status: 'fulfilled', value: makePayload('button', 'v1') })),
      cache: inputs.map(() => ({
        entryFiles: [
          `${ROOT}/app/Button.stories.tsx`,
          `${ROOT}/app/Button.tsx`,
          `${ROOT}/app/tsconfig.json`,
        ],
        tsconfig: `${ROOT}/app/tsconfig.json`,
      })),
      files: {
        [`${ROOT}/app/tsconfig.json`]: { mtimeMs: 100, imports: [] },
        [`${ROOT}/app/Button.stories.tsx`]: {
          mtimeMs: 100,
          imports: [`${ROOT}/app/Button.tsx`],
        },
        [`${ROOT}/app/Button.tsx`]: {
          mtimeMs: 100,
          imports: [`${ROOT}/app/tokens.ts`],
        },
        [`${ROOT}/app/tokens.ts`]: { mtimeMs: 100, imports: [] },
      },
    }));
    const terminate = vi.fn(async () => undefined);
    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate,
      },
      getIndex: async () => makeIndex([button]),
      workingDir: ROOT,
      statMtime: (file) => mtimes.get(file),
      fileExists: () => false,
    });

    const first = await store.extract([{ entry: button, detail: 'full' }]);
    const second = await store.extract([{ entry: button, detail: 'full' }]);
    const basic = await store.extract([{ entry: button, detail: 'basic' }]);

    expect(extractWithMeta).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(basic).toEqual(first);
  });

  it('invalidates both components when a shared transitive dependency changes even after one re-extracts first', async () => {
    const mtimes = new Map<string, number>([
      [`${ROOT}/app/tsconfig.json`, 100],
      [`${ROOT}/app/Button.stories.tsx`, 100],
      [`${ROOT}/app/Button.tsx`, 100],
      [`${ROOT}/app/Card.stories.tsx`, 100],
      [`${ROOT}/app/Card.tsx`, 100],
      [`${ROOT}/shared/tokens.ts`, 100],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    let version = 1;

    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      const files: Record<string, DocgenFileDependency> = {
        [`${ROOT}/app/tsconfig.json`]: {
          mtimeMs: mtimes.get(`${ROOT}/app/tsconfig.json`),
          imports: [],
        },
        [`${ROOT}/shared/tokens.ts`]: {
          mtimeMs: mtimes.get(`${ROOT}/shared/tokens.ts`),
          imports: [],
        },
      };
      const results = inputs.map(({ entry }) => {
        const isButton = entry.title === 'Button';
        const name = isButton ? 'Button' : 'Card';
        const id = isButton ? 'button' : 'card';
        files[`${ROOT}/app/${name}.stories.tsx`] = {
          mtimeMs: mtimes.get(`${ROOT}/app/${name}.stories.tsx`),
          imports: [`${ROOT}/app/${name}.tsx`],
        };
        files[`${ROOT}/app/${name}.tsx`] = {
          mtimeMs: mtimes.get(`${ROOT}/app/${name}.tsx`),
          imports: [`${ROOT}/shared/tokens.ts`],
        };
        return { status: 'fulfilled' as const, value: makePayload(id, `v${version}`) };
      });
      return {
        results,
        cache: inputs.map(({ entry }) => {
          const name = entry.title;
          return {
            entryFiles: [
              `${ROOT}/app/${name}.stories.tsx`,
              `${ROOT}/app/${name}.tsx`,
              `${ROOT}/app/tsconfig.json`,
            ],
            tsconfig: `${ROOT}/app/tsconfig.json`,
          };
        }),
        files,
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
      statMtime: (file) => mtimes.get(file),
      fileExists: () => false,
    });

    await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    expect(extractWithMeta).toHaveBeenCalledTimes(1);

    // Edit the shared tokens file on disk.
    version = 2;
    mtimes.set(`${ROOT}/shared/tokens.ts`, 200);

    // Re-extract Button first — this updates `shared/tokens.ts`'s recorded mtime to 200.
    const buttonV2 = await store.extract([{ entry: button, detail: 'full' }]);
    expect(buttonV2).toEqual([{ status: 'fulfilled', value: makePayload('button', 'v2') }]);

    // Card was still extracted at version 1, so it MUST still see `shared/tokens.ts` as changed!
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

  it('never serves a cached entry whose dependency graph has a missing import or no cache metadata', async () => {
    const mtimes = new Map<string, number>([
      [`${ROOT}/app/Button.stories.tsx`, 100],
      [`${ROOT}/app/Card.stories.tsx`, 100],
    ]);
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
      results: inputs.map(({ entry }) => ({
        status: 'fulfilled',
        value: makePayload(entry.title.toLowerCase()),
      })),
      cache: inputs.map(({ entry }) =>
        entry.title === 'Button' ? { entryFiles: [`${ROOT}/app/Button.stories.tsx`] } : undefined
      ),
      files: {
        [`${ROOT}/app/Button.stories.tsx`]: {
          mtimeMs: 100,
          imports: [],
          hasMissingImport: true,
        },
      },
    }));

    const store = createDocgenStore({
      worker: {
        extract: async (inputs) => (await extractWithMeta(inputs)).results,
        extractWithMeta,
        terminate: vi.fn(async () => undefined),
      },
      getIndex: async () => makeIndex([button, card]),
      workingDir: ROOT,
      statMtime: (file) => mtimes.get(file),
      fileExists: () => false,
    });

    await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);

    expect(extractWithMeta).toHaveBeenCalledTimes(2);
  });

  it('sweeps only the opened tsconfig in dev mode (skipping other tsconfigs and nested sub-tsconfigs) and terminates the worker immediately after', async () => {
    const tsconfigA = `${ROOT}/packages/a/tsconfig.json`;
    const nestedTsconfig = `${ROOT}/packages/a/nested/tsconfig.json`;
    const storyA1 = `${ROOT}/packages/a/Button.stories.tsx`;
    const storyA2 = `${ROOT}/packages/a/Card.stories.tsx`;
    const storyNested = `${ROOT}/packages/a/nested/Widget.stories.tsx`;
    const storyB1 = `${ROOT}/packages/b/Modal.stories.tsx`;

    const mtimes = new Map<string, number>([
      [tsconfigA, 100],
      [storyA1, 100],
      [storyA2, 100],
      [storyNested, 100],
      [storyB1, 100],
    ]);

    const entries = [
      makeEntry('button', 'Button', './packages/a/Button.stories.tsx'),
      makeEntry('card', 'Card', './packages/a/Card.stories.tsx'),
      makeEntry('widget', 'Widget', './packages/a/nested/Widget.stories.tsx'),
      makeEntry('modal', 'Modal', './packages/b/Modal.stories.tsx'),
    ];

    const calls: string[][] = [];
    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      calls.push(inputs.map((input) => input.entry.title));
      const files: Record<string, DocgenFileDependency> = {
        [tsconfigA]: { mtimeMs: 100, imports: [] },
      };
      for (const input of inputs) {
        const abs = `${ROOT}/${input.entry.importPath.slice(2)}`;
        files[abs] = { mtimeMs: 100, imports: [] };
      }
      return {
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => ({
          entryFiles: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA],
          tsconfig: tsconfigA,
        })),
        files,
        // `tsconfigA`'s glob includes the nested file too, which must still be skipped because
        // `packages/a/nested/tsconfig.json` is closer.
        projects: {
          [tsconfigA]: [storyA1, storyA2, storyNested],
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
      statMtime: (file) => mtimes.get(file),
      fileExists: (filePath) => filePath === nestedTsconfig,
    });
    store.enableDevMode();

    // Opening Button returns immediately and triggers a background sweep of tsconfig A only.
    const result = await store.extract([{ entry: entries[0], detail: 'full' }]);
    expect(result).toEqual([{ status: 'fulfilled', value: makePayload('button') }]);

    await store.waitForIdle();

    // First call: Button (interactive). Second call: Card (same tsconfig).
    // Widget (nested tsconfig) and Modal (tsconfig B) were NOT touched!
    expect(calls).toEqual([['Button'], ['Card']]);
    expect(terminate).toHaveBeenCalledTimes(1);

    // Clicking Card afterwards is a 0ms cache hit with no worker call!
    const cardResult = await store.extract([{ entry: entries[1], detail: 'full' }]);
    expect(cardResult).toEqual([{ status: 'fulfilled', value: makePayload('card') }]);
    expect(extractWithMeta).toHaveBeenCalledTimes(2);
  });

  it('prioritizes interactive clicks ahead of remaining background sweep chunks', async () => {
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const entries = [
      makeEntry('a', 'A', './app/A.stories.tsx'),
      makeEntry('b', 'B', './app/B.stories.tsx'),
      makeEntry('c', 'C', './app/C.stories.tsx'),
      makeEntry('d', 'D', './app/D.stories.tsx'),
    ];
    const mtimes = new Map<string, number>([
      [tsconfigA, 100],
      ...entries.map((e) => [`${ROOT}/${e.importPath.slice(2)}`, 100] as const),
    ]);

    const calls: string[][] = [];
    const chunkGate = Promise.withResolvers<void>();
    let callNumber = 0;

    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => {
      callNumber += 1;
      calls.push(inputs.map((i) => i.entry.title));
      if (callNumber === 2) {
        // Hold chunk #1 open while an interactive click for D arrives.
        await chunkGate.promise;
      }
      const files: Record<string, DocgenFileDependency> = {
        [tsconfigA]: { mtimeMs: 100, imports: [] },
      };
      for (const input of inputs) {
        files[`${ROOT}/${input.entry.importPath.slice(2)}`] = { mtimeMs: 100, imports: [] };
      }
      return {
        results: inputs.map(({ entry }) => ({
          status: 'fulfilled',
          value: makePayload(entry.title.toLowerCase()),
        })),
        cache: inputs.map(({ entry }) => ({
          entryFiles: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA],
          tsconfig: tsconfigA,
        })),
        files,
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
      statMtime: (file) => mtimes.get(file),
      fileExists: () => false,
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
  });

  it('keeps the worker warm during edits after a sweep and terminates once idle', async () => {
    vi.useFakeTimers();
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const mtimes = new Map<string, number>([
      [tsconfigA, 100],
      [`${ROOT}/app/Button.stories.tsx`, 100],
      [`${ROOT}/app/Card.stories.tsx`, 100],
    ]);

    const makeBatch = (inputs: readonly DocgenProviderInput[]): DocgenWorkerBatchResult => ({
      results: inputs.map(({ entry }) => ({
        status: 'fulfilled',
        value: makePayload(entry.title.toLowerCase()),
      })),
      cache: inputs.map(({ entry }) => ({
        entryFiles: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA],
        tsconfig: tsconfigA,
      })),
      files: {
        [tsconfigA]: { mtimeMs: 100, imports: [] },
        ...Object.fromEntries(
          inputs.map(({ entry }) => [
            `${ROOT}/${entry.importPath.slice(2)}`,
            { mtimeMs: mtimes.get(`${ROOT}/${entry.importPath.slice(2)}`), imports: [] },
          ])
        ),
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
      statMtime: (file) => mtimes.get(file),
      fileExists: () => false,
    });
    store.enableDevMode();

    // Initial click + sweep terminates the worker immediately after sweep.
    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();
    expect(terminate).toHaveBeenCalledTimes(1);

    // Edit Button: re-extracts only Button, does NOT re-sweep Card, stays warm for idleTimeoutMs.
    store.invalidate(['button']);
    mtimes.set(`${ROOT}/app/Button.stories.tsx`, 200);
    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();

    expect(extractWithMeta).toHaveBeenCalledTimes(3);
    expect(terminate).toHaveBeenCalledTimes(1);

    // After 15s idle, the worker terminates again.
    await vi.advanceTimersByTimeAsync(15_000);
    expect(terminate).toHaveBeenCalledTimes(2);
  });

  it('does not run background sweeps in build mode and terminates after the build idle timeout', async () => {
    vi.useFakeTimers();
    const tsconfigA = `${ROOT}/app/tsconfig.json`;
    const button = makeEntry('button', 'Button', './app/Button.stories.tsx');
    const card = makeEntry('card', 'Card', './app/Card.stories.tsx');
    const mtimes = new Map<string, number>([
      [tsconfigA, 100],
      [`${ROOT}/app/Button.stories.tsx`, 100],
      [`${ROOT}/app/Card.stories.tsx`, 100],
    ]);

    const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
      results: inputs.map(({ entry }) => ({
        status: 'fulfilled',
        value: makePayload(entry.title.toLowerCase()),
      })),
      cache: inputs.map(({ entry }) => ({
        entryFiles: [`${ROOT}/${entry.importPath.slice(2)}`, tsconfigA],
        tsconfig: tsconfigA,
      })),
      files: {
        [tsconfigA]: { mtimeMs: 100, imports: [] },
        [`${ROOT}/app/Button.stories.tsx`]: { mtimeMs: 100, imports: [] },
      },
      projects: {
        [tsconfigA]: [`${ROOT}/app/Button.stories.tsx`, `${ROOT}/app/Card.stories.tsx`],
      },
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
      buildIdleTimeoutMs: 1_000,
      statMtime: (file) => mtimes.get(file),
      fileExists: () => false,
    });

    await store.extract([{ entry: button, detail: 'full' }]);
    await store.waitForIdle();

    expect(extractWithMeta).toHaveBeenCalledTimes(1);
    expect(terminate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it('invalidates cached entries on real disk mtime changes and re-sweeps when tsconfig.json changes', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const nodePath = await import('node:path');
    const { slash } = await import('../../../utils/paths.ts');

    const tempDir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'docgen-store-disk-'));
    try {
      const tsconfigPath = slash(nodePath.join(tempDir, 'tsconfig.json'));
      const storyPath = slash(nodePath.join(tempDir, 'Button.stories.tsx'));
      const tokensPath = slash(nodePath.join(tempDir, 'tokens.ts'));
      fs.writeFileSync(tsconfigPath, '{}');
      fs.writeFileSync(storyPath, 'export default {};');
      fs.writeFileSync(tokensPath, 'export type T = string;');

      const button = makeEntry('button', 'Button', './Button.stories.tsx');
      let version = 1;

      const extractWithMeta = vi.fn<DocgenWorkerClient['extractWithMeta']>(async (inputs) => ({
        results: inputs.map(() => ({
          status: 'fulfilled',
          value: makePayload('button', `v${version}`),
        })),
        cache: inputs.map(() => ({
          entryFiles: [storyPath, tsconfigPath],
          tsconfig: tsconfigPath,
        })),
        files: {
          [tsconfigPath]: { mtimeMs: fs.statSync(tsconfigPath).mtimeMs, imports: [] },
          [storyPath]: { mtimeMs: fs.statSync(storyPath).mtimeMs, imports: [tokensPath] },
          [tokensPath]: { mtimeMs: fs.statSync(tokensPath).mtimeMs, imports: [] },
        },
        projects: {
          [tsconfigPath]: [storyPath],
        },
      }));

      const store = createDocgenStore({
        worker: {
          extract: async (inputs) => (await extractWithMeta(inputs)).results,
          extractWithMeta,
          terminate: vi.fn(async () => undefined),
        },
        getIndex: async () => makeIndex([button]),
        workingDir: tempDir,
      });
      store.enableDevMode();

      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v1') },
      ]);
      await store.waitForIdle();
      expect(extractWithMeta).toHaveBeenCalledTimes(1);

      // Edit transitive dependency on disk.
      version = 2;
      fs.writeFileSync(tokensPath, 'export type T = number;');
      const later1 = new Date(Date.now() + 10_000);
      fs.utimesSync(tokensPath, later1, later1);

      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v2') },
      ]);
      expect(extractWithMeta).toHaveBeenCalledTimes(2);

      // Edit tsconfig.json on disk — invalidates entry AND clears sweptTsconfigs so tsconfig re-sweeps.
      version = 3;
      fs.writeFileSync(tsconfigPath, '{ "compilerOptions": {} }');
      const later2 = new Date(Date.now() + 20_000);
      fs.utimesSync(tsconfigPath, later2, later2);

      expect(await store.extract([{ entry: button, detail: 'full' }])).toEqual([
        { status: 'fulfilled', value: makePayload('button', 'v3') },
      ]);
      await store.waitForIdle();
      expect(extractWithMeta).toHaveBeenCalledTimes(3);
      expect(store.getStats().sweptTsconfigs).toEqual([tsconfigPath]);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
