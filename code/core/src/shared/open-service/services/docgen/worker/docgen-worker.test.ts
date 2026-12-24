import type { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

const workerThreads = vi.hoisted(() => ({
  parentPort: undefined as unknown as EventEmitter & { postMessage: ReturnType<typeof vi.fn> },
}));

vi.mock('node:worker_threads', async () => {
  const { EventEmitter } = await import('node:events');
  // As a real port, it clones what it posts, and throws when it cannot.
  workerThreads.parentPort = Object.assign(new EventEmitter(), {
    postMessage: vi.fn((message: unknown) => void structuredClone(message)),
  });
  return { parentPort: workerThreads.parentPort };
});

// Override the global setup stub: these tests assert on the real logger's level state.
vi.mock('storybook/internal/node-logger', { spy: true });

afterEach(() => {
  logger.setLogLevel('info');
  vi.clearAllMocks();
});

describe('docgen worker log level', () => {
  it('applies the log level from init before composing providers', async () => {
    await import('./docgen-worker.ts');

    workerThreads.parentPort.emit('message', {
      type: 'init',
      descriptors: [],
      logLevel: 'debug',
    });

    expect(logger.setLogLevel).toHaveBeenCalledWith('debug');
  });
});

describe('docgen worker extract', () => {
  it('runs the provider chain once for the inputs of a message, and answers with one result for each', async () => {
    await import('./docgen-worker.ts');
    const moduleSpecifier = fileURLToPath(
      new URL('./docgen-worker.fixture-provider.ts', import.meta.url)
    );
    const { calls } = await import('./docgen-worker.fixture-provider.ts');

    workerThreads.parentPort.emit('message', {
      type: 'init',
      descriptors: [{ moduleSpecifier }],
      logLevel: 'info',
    });
    const inputs = ['button', 'broken', 'uncloneable', 'card'].map((id) => ({ entry: { id } }));
    workerThreads.parentPort.emit('message', { type: 'extract', id: 7, inputs });

    await vi.waitFor(() =>
      expect(workerThreads.parentPort.postMessage).toHaveBeenCalledWith({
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
});
