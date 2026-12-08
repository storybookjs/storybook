import type { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import type { DocgenWorkerRequest } from './protocol.ts';

const workerThreads = vi.hoisted(() => ({
  parentPort: undefined as unknown as EventEmitter & { postMessage: ReturnType<typeof vi.fn> },
}));

vi.mock('node:worker_threads', async () => {
  const { EventEmitter } = await import('node:events');
  workerThreads.parentPort = Object.assign(new EventEmitter(), { postMessage: vi.fn() });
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

describe('docgen worker provider chains', () => {
  it('runs an input that asks for storyComponents through only the providers that answer one', async () => {
    await import('./docgen-worker.ts');
    const { parentPort } = workerThreads;
    const send = (request: DocgenWorkerRequest) => parentPort.emit('message', request);
    const moduleSpecifier = fileURLToPath(
      new URL('./__testfixtures__/tagging-provider.ts', import.meta.url)
    );
    const entry = { id: 'button--primary' } as never;

    send({
      type: 'init',
      logLevel: 'info',
      descriptors: [
        { moduleSpecifier, options: { tag: 'docgen only' } },
        { moduleSpecifier, options: { tag: 'story components too' }, storyComponents: true },
      ],
    });
    await vi.waitFor(() => expect(parentPort.postMessage).toHaveBeenCalledWith({ type: 'init' }));
    send({ type: 'extract', id: 1, input: { entry } });
    send({ type: 'extract', id: 2, input: { entry, storyComponents: true } });

    await vi.waitFor(() => expect(parentPort.postMessage).toHaveBeenCalledTimes(3));
    expect(parentPort.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        payload: expect.objectContaining({ tags: ['docgen only', 'story components too'] }),
      })
    );
    expect(parentPort.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 2,
        payload: expect.objectContaining({ tags: ['story components too'] }),
      })
    );
  });
});
