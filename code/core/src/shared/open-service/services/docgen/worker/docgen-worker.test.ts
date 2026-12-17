import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { join, normalize } from 'pathe';

import { recordDocgenPreReadFile } from '../../../../../common/utils/docgen-trace.ts';
import type { IndexEntry, StoryIndex } from '../../../../../types/modules/indexer.ts';
import { createDocgenStore } from '../docgen-store.ts';
import type { DocgenProviderInput } from '../types.ts';
import type { DocgenWorkerBatchResult } from './docgen-worker-client.ts';
import { startDocgenWorker } from './docgen-worker.ts';
import type {
  DocgenWorkerExtractResponse,
  DocgenWorkerRequest,
  DocgenWorkerResponse,
} from './protocol.ts';

// Override the global setup stub: these tests assert on the real logger's level state.
vi.mock('storybook/internal/node-logger', { spy: true });

let bus: EventEmitter;
let sendMock: ReturnType<typeof vi.fn<(msg: DocgenWorkerResponse) => void>>;

function emitWorkerMessage(msg: DocgenWorkerRequest) {
  bus.emit('message', msg);
}

beforeEach(() => {
  bus = new EventEmitter();
  sendMock = vi.fn<(msg: DocgenWorkerResponse) => void>((message) => {
    structuredClone(message);
  });
  startDocgenWorker({
    send: sendMock,
    subscribe: (handler) => bus.on('message', handler),
  });
});

afterEach(() => {
  logger.setLogLevel('info');
  bus.removeAllListeners();
  sendMock.mockClear();
});

describe('docgen worker log level', () => {
  it('applies the log level from init before composing providers', async () => {
    emitWorkerMessage({
      type: 'init',
      descriptors: [],
      logLevel: 'debug',
    });

    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({ type: 'init', cacheable: false })
    );
    expect(logger.setLogLevel).toHaveBeenCalledWith('debug');
  });
});

describe('docgen worker extract', () => {
  it('runs the provider chain once for the inputs of a message, and answers with one result for each', async () => {
    const moduleSpecifier = fileURLToPath(
      new URL('./docgen-worker.fixture-provider.ts', import.meta.url)
    );
    const { calls } = await import('./docgen-worker.fixture-provider.ts');
    calls.length = 0;

    emitWorkerMessage({
      type: 'init',
      descriptors: [{ moduleSpecifier }],
      logLevel: 'info',
    });
    const inputs = ['button', 'broken', 'uncloneable', 'card'].map((id) => ({
      entry: { id } as any,
    }));
    emitWorkerMessage({ type: 'extract', id: 7, inputs });

    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({
        type: 'extract',
        id: 7,
        results: [
          { payload: expect.objectContaining({ id: 'button' }) },
          { error: expect.objectContaining({ message: 'broken' }) },
          // A payload that cannot be cloned fails its own input, not the worker.
          { error: expect.objectContaining({ name: 'DataCloneError' }) },
          { payload: expect.objectContaining({ id: 'card' }) },
        ],
      })
    );
    expect(calls).toEqual([inputs]);
  });

  it('sends append-only snapshot deltas, allocates a new snapshotId on mutation, honors knownProjects, and disables caching when an untraced middleware is present', async () => {
    const moduleSpecifier = fileURLToPath(
      new URL('./docgen-worker.fixture-provider.ts', import.meta.url)
    );
    const { fixtureState } = await import('./docgen-worker.fixture-provider.ts');
    fixtureState.mtimeMs = 100;
    fixtureState.tsconfig = '/repo/tsconfig.json';
    fixtureState.projectFiles = ['/repo/button.stories.tsx', '/repo/card.stories.tsx'];
    fixtureState.fileMtimes = {};
    fixtureState.importsByFile = {};
    fixtureState.description = undefined;
    fixtureState.onExtract = undefined;

    emitWorkerMessage({
      type: 'init',
      descriptors: [{ moduleSpecifier, options: { traced: true } }],
      logLevel: 'info',
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({ type: 'init', cacheable: true })
    );

    emitWorkerMessage({
      type: 'extract',
      id: 10,
      inputs: [{ entry: { id: 'button' } as any }],
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({
        type: 'extract',
        id: 10,
        results: [
          {
            payload: expect.objectContaining({ id: 'button' }),
            cache: {
              refs: [
                {
                  snapshotId: 1,
                  roots: ['/repo/button.stories.tsx'],
                },
              ],
              tsconfig: '/repo/tsconfig.json',
            },
          },
        ],
        snapshots: {
          1: {
            '/repo/tsconfig.json': { mtimeMs: 100, size: 10, imports: [] },
            '/repo/button.stories.tsx': { mtimeMs: 100, size: 20, imports: [] },
          },
        },
        snapshotRoots: {
          1: ['/repo/tsconfig.json'],
        },
        projects: {
          '/repo/tsconfig.json': ['/repo/button.stories.tsx', '/repo/card.stories.tsx'],
        },
      })
    );

    // Second call with knownProjects omits `projects` and `snapshotRoots` and sends only the delta file under snapshotId 1.
    emitWorkerMessage({
      type: 'extract',
      id: 11,
      inputs: [{ entry: { id: 'card' } as any }],
      knownProjects: ['/repo/tsconfig.json'],
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({
        type: 'extract',
        id: 11,
        results: [
          {
            payload: expect.objectContaining({ id: 'card' }),
            cache: {
              refs: [
                {
                  snapshotId: 1,
                  roots: ['/repo/card.stories.tsx'],
                },
              ],
              tsconfig: '/repo/tsconfig.json',
            },
          },
        ],
        snapshots: {
          1: {
            '/repo/card.stories.tsx': { mtimeMs: 100, size: 20, imports: [] },
          },
        },
      })
    );

    // When a file's mtime changes and `knownProjects` is cleared, the worker allocates a brand-new
    // snapshotId (leaving snapshotId 1 immutable), retires snapshotId 1, and re-sends `snapshotRoots` & `projects`.
    fixtureState.mtimeMs = 200;
    emitWorkerMessage({
      type: 'extract',
      id: 12,
      inputs: [{ entry: { id: 'button' } as any }],
      knownProjects: [],
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({
        type: 'extract',
        id: 12,
        results: [
          {
            payload: expect.objectContaining({ id: 'button' }),
            cache: {
              refs: [
                {
                  snapshotId: 2,
                  roots: ['/repo/button.stories.tsx'],
                },
              ],
              tsconfig: '/repo/tsconfig.json',
            },
          },
        ],
        snapshots: {
          2: {
            '/repo/tsconfig.json': { mtimeMs: 200, size: 10, imports: [] },
            '/repo/button.stories.tsx': { mtimeMs: 200, size: 20, imports: [] },
          },
        },
        snapshotRoots: {
          2: ['/repo/tsconfig.json'],
        },
        retiredSnapshots: [1],
        projects: {
          '/repo/tsconfig.json': ['/repo/button.stories.tsx', '/repo/card.stories.tsx'],
        },
      })
    );

    // When an input is marked uncacheable (e.g. missing local import), cache metadata is omitted.
    emitWorkerMessage({
      type: 'init',
      descriptors: [{ moduleSpecifier, options: { traced: true, uncacheable: true } }],
      logLevel: 'info',
    });
    emitWorkerMessage({
      type: 'extract',
      id: 13,
      inputs: [{ entry: { id: 'button' } as any }],
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({
        type: 'extract',
        id: 13,
        results: [{ payload: expect.objectContaining({ id: 'button' }) }],
      })
    );

    // When an untraced custom middleware wraps a traced provider, `cacheable` is false and cache
    // metadata is omitted even if the middleware would otherwise mutate or copy payloads.
    emitWorkerMessage({
      type: 'init',
      descriptors: [
        { moduleSpecifier, options: { traced: true } },
        { moduleSpecifier, options: { wrapDownstream: true } },
      ],
      logLevel: 'info',
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({ type: 'init', cacheable: false })
    );
    emitWorkerMessage({
      type: 'extract',
      id: 14,
      inputs: [{ entry: { id: 'button' } as any }],
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith({
        type: 'extract',
        id: 14,
        results: [
          { payload: expect.objectContaining({ id: 'button', description: 'from outer' }) },
        ],
      })
    );
    // Normalizes Windows drive-letter paths once in the worker for both `cache.tsconfig` and `projects`.
    fixtureState.tsconfig = 'C:\\repo\\tsconfig.json';
    fixtureState.projectFiles = ['C:\\repo\\button.stories.tsx', 'C:\\repo\\card.stories.tsx'];
    emitWorkerMessage({
      type: 'init',
      descriptors: [{ moduleSpecifier, options: { traced: true } }],
      logLevel: 'info',
    });
    emitWorkerMessage({
      type: 'extract',
      id: 15,
      inputs: [{ entry: { id: 'button' } as any }],
    });
    await vi.waitFor(() =>
      expect(sendMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'extract',
          id: 15,
          results: [
            expect.objectContaining({
              cache: expect.objectContaining({ tsconfig: 'c:/repo/tsconfig.json' }),
            }),
          ],
          projects: {
            'c:/repo/tsconfig.json': ['c:/repo/button.stories.tsx', 'c:/repo/card.stories.tsx'],
          },
        })
      )
    );
  });

  it('refuses to cache an input whose story file changed on disk mid-batch', async () => {
    const moduleSpecifier = fileURLToPath(
      new URL('./docgen-worker.fixture-provider.ts', import.meta.url)
    );
    const { fixtureState } = await import('./docgen-worker.fixture-provider.ts');
    const tempDir = normalize(mkdtempSync(join(tmpdir(), 'docgen-worker-midbatch-')));
    const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
    try {
      const storyFile = join(tempDir, 'Button.stories.tsx');
      writeFileSync(storyFile, 'export default { title: "Button" };\n');
      fixtureState.mtimeMs = 100;
      fixtureState.tsconfig = '/repo/tsconfig.json';
      fixtureState.projectFiles = ['/repo/button.stories.tsx'];
      fixtureState.fileMtimes = {};
      fixtureState.importsByFile = {};
      fixtureState.description = undefined;
      // Simulate the story file changing on disk between pre-batch read and trace recording.
      fixtureState.onExtract = () => {
        writeFileSync(storyFile, 'export default { title: "Button Updated" };\n');
        const future = new Date(Date.now() + 10_000);
        utimesSync(storyFile, future, future);
      };

      emitWorkerMessage({
        type: 'init',
        descriptors: [{ moduleSpecifier, options: { traced: true } }],
        logLevel: 'info',
      });
      await vi.waitFor(() =>
        expect(sendMock).toHaveBeenCalledWith({ type: 'init', cacheable: true })
      );

      emitWorkerMessage({
        type: 'extract',
        id: 20,
        inputs: [
          { entry: { type: 'story', id: 'button', importPath: './Button.stories.tsx' } as any },
        ],
      });
      await vi.waitFor(() =>
        expect(sendMock).toHaveBeenCalledWith({
          type: 'extract',
          id: 20,
          results: [{ payload: expect.objectContaining({ id: 'button' }) }],
        })
      );
    } finally {
      fixtureState.onExtract = undefined;
      cwdSpy.mockRestore();
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('refuses to cache a batch when a pre-read barrel file changed on disk mid-batch', async () => {
    const moduleSpecifier = fileURLToPath(
      new URL('./docgen-worker.fixture-provider.ts', import.meta.url)
    );
    const { fixtureState } = await import('./docgen-worker.fixture-provider.ts');
    const tempDir = normalize(mkdtempSync(join(tmpdir(), 'docgen-worker-barrel-')));
    try {
      const barrelFile = join(tempDir, 'index.ts');
      writeFileSync(barrelFile, 'export { Button } from "./Button";\n');
      fixtureState.mtimeMs = 100;
      fixtureState.tsconfig = '/repo/tsconfig.json';
      fixtureState.projectFiles = ['/repo/button.stories.tsx'];
      fixtureState.fileMtimes = {};
      fixtureState.importsByFile = {};
      fixtureState.description = undefined;
      fixtureState.onExtract = () => {
        recordDocgenPreReadFile(barrelFile);
        writeFileSync(barrelFile, 'export { Button } from "./NewButton";\n');
        const future = new Date(Date.now() + 10_000);
        utimesSync(barrelFile, future, future);
      };

      emitWorkerMessage({
        type: 'init',
        descriptors: [{ moduleSpecifier, options: { traced: true } }],
        logLevel: 'info',
      });
      await vi.waitFor(() =>
        expect(sendMock).toHaveBeenCalledWith({ type: 'init', cacheable: true })
      );

      emitWorkerMessage({
        type: 'extract',
        id: 21,
        inputs: [{ entry: { id: 'button' } as any }],
      });
      await vi.waitFor(() =>
        expect(sendMock).toHaveBeenCalledWith({
          type: 'extract',
          id: 21,
          results: [{ payload: expect.objectContaining({ id: 'button' }) }],
        })
      );
    } finally {
      fixtureState.onExtract = undefined;
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('integrates worker snapshot deltas, shared roots, and retirement with createDocgenStore across shared-barrel edits', async () => {
    const moduleSpecifier = fileURLToPath(
      new URL('./docgen-worker.fixture-provider.ts', import.meta.url)
    );
    const { fixtureState, calls } = await import('./docgen-worker.fixture-provider.ts');
    calls.length = 0;

    const tsconfig = '/repo/tsconfig.json';
    const barrel = '/repo/components/index.ts';
    const tokens = '/repo/components/tokens.ts';
    const buttonStory = '/repo/button--primary.stories.tsx';
    const cardStory = '/repo/card--primary.stories.tsx';

    const fileMtimes: Record<string, number> = {
      [tsconfig]: 100,
      [barrel]: 100,
      [tokens]: 100,
      [buttonStory]: 100,
      [cardStory]: 100,
    };
    fixtureState.mtimeMs = 100;
    fixtureState.tsconfig = tsconfig;
    fixtureState.projectFiles = [buttonStory, cardStory];
    fixtureState.fileMtimes = fileMtimes;
    fixtureState.importsByFile = {
      [buttonStory]: [barrel],
      [cardStory]: [barrel],
      [barrel]: [tokens],
    };
    fixtureState.description = 'v1';
    fixtureState.onExtract = undefined;

    const makeStory = (id: string, title: string, importPath: string): IndexEntry => ({
      type: 'story',
      subtype: 'story',
      id,
      name: 'Primary',
      title,
      importPath,
      tags: ['dev', 'test', 'manifest'],
    });
    const button = makeStory('button--primary', 'Button', './button--primary.stories.tsx');
    const card = makeStory('card--primary', 'Card', './card--primary.stories.tsx');
    const index: StoryIndex = {
      v: 5,
      entries: { [button.id]: button, [card.id]: card },
    };

    // Wire `startDocgenWorker` directly to `createDocgenStore` in-process.
    let nextId = 1;
    let chainCacheable = false;
    const pending = new Map<number, (msg: DocgenWorkerExtractResponse) => void>();
    const workerBus = new EventEmitter();
    const initDone = Promise.withResolvers<void>();
    startDocgenWorker({
      send: (msg) => {
        if (msg.type === 'init') {
          chainCacheable = Boolean(!msg.error && msg.cacheable);
          initDone.resolve();
        } else {
          pending.get(msg.id)?.(msg);
          pending.delete(msg.id);
        }
      },
      subscribe: (handler) => workerBus.on('message', handler),
    });
    workerBus.emit('message', {
      type: 'init',
      descriptors: [{ moduleSpecifier, options: { traced: true } }],
      logLevel: 'info',
    } satisfies DocgenWorkerRequest);
    await initDone.promise;

    const extractWithMeta = vi.fn(
      async (
        inputs: readonly DocgenProviderInput[],
        options?: { knownProjects?: string[] }
      ): Promise<DocgenWorkerBatchResult> => {
        const reqId = nextId++;
        const resp = await new Promise<DocgenWorkerExtractResponse>((resolve) => {
          pending.set(reqId, resolve);
          workerBus.emit('message', {
            type: 'extract',
            id: reqId,
            inputs,
            knownProjects: options?.knownProjects,
          } satisfies DocgenWorkerRequest);
        });
        return {
          results: resp.results.map((r) =>
            r.error
              ? { status: 'rejected', reason: new Error(r.error.message) }
              : { status: 'fulfilled', value: r.payload }
          ),
          cache: resp.results.map((r) => (r.error ? undefined : r.cache)),
          chainCacheable,
          workerGeneration: 1,
          snapshots: resp.snapshots,
          snapshotRoots: resp.snapshotRoots,
          retiredSnapshots: resp.retiredSnapshots,
          projects: resp.projects,
        };
      }
    );

    const store = createDocgenStore({
      worker: { extractWithMeta, terminate: vi.fn(async () => undefined) },
      getIndex: async () => index,
      workingDir: '/repo',
      statFile: (file) => ({
        mtimeMs: fileMtimes[file],
        size: file === tsconfig ? 10 : 20,
      }),
    });

    // 1. Batch 1 extracts Button + Card sharing barrel -> tokens; second read hits cache.
    await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    expect(extractWithMeta).toHaveBeenCalledTimes(1);

    // 2. Edit Card only: Card re-extracts (allocating snapshot 2 & retiring snapshot 1), while
    // Button still validates fresh against its retained snapshot 1.
    fileMtimes[cardStory] = 200;
    fixtureState.description = 'v2-card';
    const afterCardEdit = await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    expect(extractWithMeta).toHaveBeenCalledTimes(2);
    expect(afterCardEdit[0]).toMatchObject({ status: 'fulfilled', value: { description: 'v1' } });
    expect(afterCardEdit[1]).toMatchObject({
      status: 'fulfilled',
      value: { description: 'v2-card' },
    });

    // 3. Edit shared `tokens.ts`: BOTH Button (snapshot 1) and Card (snapshot 2) go stale.
    fileMtimes[tokens] = 300;
    fixtureState.description = 'v3-tokens';
    const afterTokensEdit = await store.extract([
      { entry: button, detail: 'full' },
      { entry: card, detail: 'full' },
    ]);
    expect(extractWithMeta).toHaveBeenCalledTimes(3);
    expect(afterTokensEdit[0]).toMatchObject({
      status: 'fulfilled',
      value: { description: 'v3-tokens' },
    });
    expect(afterTokensEdit[1]).toMatchObject({
      status: 'fulfilled',
      value: { description: 'v3-tokens' },
    });
  });
});
