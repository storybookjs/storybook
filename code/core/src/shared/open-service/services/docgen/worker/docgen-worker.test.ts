import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { startDocgenWorker } from './docgen-worker.ts';
import type { DocgenWorkerRequest, DocgenWorkerResponse } from './protocol.ts';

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
                  roots: ['/repo/tsconfig.json', '/repo/button.stories.tsx'],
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
        projects: {
          '/repo/tsconfig.json': ['/repo/button.stories.tsx', '/repo/card.stories.tsx'],
        },
      })
    );

    // Second call with knownProjects omits `projects` and sends only the delta file under snapshotId 1.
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
                  roots: ['/repo/tsconfig.json', '/repo/card.stories.tsx'],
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
    // snapshotId (leaving snapshotId 1 immutable) and re-sends `projects`.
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
                  roots: ['/repo/tsconfig.json', '/repo/button.stories.tsx'],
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
});
