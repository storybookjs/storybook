import type { ForkOptions } from 'node:child_process';
import { totalmem } from 'node:os';
import { type HeapInfo, getHeapStatistics } from 'node:v8';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocgenProviderDescriptor } from '../types.ts';
import type { DocgenWorkerRequest, DocgenWorkerResponse } from './protocol.ts';

interface FakeWorker {
  options: ForkOptions | undefined;
  posted: DocgenWorkerRequest[];
  send: ReturnType<typeof vi.fn>;
  kill: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  connected: boolean;
  exitCode: number | null;
  signalCode: NodeJS.Signals | null;
  unref: ReturnType<typeof vi.fn>;
  ref: ReturnType<typeof vi.fn>;
  channel: { ref: ReturnType<typeof vi.fn>; unref: ReturnType<typeof vi.fn> };
  /** `message` listeners registered at the moment `unref()` ran; see the ordering test below. */
  messageListenersAtUnref: number;
  emit: (event: string, ...args: unknown[]) => boolean;
}

const fakeWorkers: FakeWorker[] = [];

vi.mock('node:child_process', async () => {
  const { EventEmitter: NodeEventEmitter } = await import('node:events');

  class FakeChildProcess extends NodeEventEmitter {
    posted: DocgenWorkerRequest[] = [];
    connected = true;
    exitCode: number | null = null;
    signalCode: NodeJS.Signals | null = null;
    channel = { ref: vi.fn(), unref: vi.fn() };
    constructor(public options?: ForkOptions) {
      super();
      fakeWorkers.push(this as unknown as FakeWorker);
    }
    send = vi.fn((msg: DocgenWorkerRequest) => {
      this.posted.push(msg);
      return true;
    });
    disconnect = vi.fn(() => {
      this.connected = false;
    });
    kill = vi.fn(() => {
      this.exitCode = 0;
      this.emit('exit', 0, null);
      return true;
    });
    messageListenersAtUnref = -1;
    unref = vi.fn(() => {
      this.messageListenersAtUnref = this.listenerCount('message');
    });
    ref = vi.fn();
  }

  return {
    fork: vi.fn((_scriptPath: string, _args?: readonly string[], options?: ForkOptions) => {
      return new FakeChildProcess(options);
    }),
  };
});

vi.mock('node:fs', () => ({ existsSync: vi.fn(() => true) }));

vi.mock('../../../../utils/module.ts', () => ({
  // Drive letter included so `fileURLToPath()` accepts this URL on Windows too.
  importMetaResolve: vi.fn(() => 'file:///C:/fake/storybook/docgen-worker.js'),
}));

vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('node:os', { spy: true });
vi.mock('node:v8', { spy: true });

const MB = 1024 * 1024;
const GB = 1024 * MB;
// What `process.constrainedMemory()` returns on Linux when no container limit is set.
const NO_CONTAINER_LIMIT = 2 ** 64 - 1;

function setMemory(memory: { machine: number; container: number; processHeapLimitMb: number }) {
  vi.mocked(totalmem).mockReturnValue(memory.machine);
  vi.spyOn(process, 'constrainedMemory').mockReturnValue(memory.container);
  vi.mocked(getHeapStatistics).mockReturnValue({
    heap_size_limit: memory.processHeapLimitMb * MB,
  } as HeapInfo);
}

const loadModule = async () => import('./docgen-worker-client.ts');

const DESCRIPTORS: DocgenProviderDescriptor[] = [
  { moduleSpecifier: '/fake/react/docgen-worker.js' },
];

function ackInit(worker: FakeWorker, error?: { name: string; message: string }) {
  worker.emit(
    'message',
    (error ? { type: 'init', error } : { type: 'init' }) satisfies DocgenWorkerResponse
  );
}

beforeEach(() => {
  fakeWorkers.length = 0;
  setMemory({ machine: 64 * GB, container: NO_CONTAINER_LIMIT, processHeapLimitMb: 4192 });
});

afterEach(() => {
  vi.restoreAllMocks();
  fakeWorkers.length = 0;
});

describe('createDocgenWorkerClient', () => {
  it('returns undefined when the compiled worker script is missing', async () => {
    const fs = await import('node:fs');
    vi.mocked(fs.existsSync).mockReturnValueOnce(false);

    const { createDocgenWorkerClient } = await loadModule();
    expect(createDocgenWorkerClient(DESCRIPTORS)).toBeUndefined();
    expect(fakeWorkers).toHaveLength(0);
  });

  it('does not spawn a worker until the first extract', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS);

    expect(client).toBeDefined();
    expect(fakeWorkers).toHaveLength(0);
  });

  it('forwards the current log level in the init request', async () => {
    const { logger } = await import('storybook/internal/node-logger');
    vi.mocked(logger.getLogLevel).mockReturnValueOnce('debug');

    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;
    client.extract([{ entry: { id: 'button--primary' } as any }]).catch(() => undefined);

    expect(fakeWorkers[0].posted[0]).toEqual({
      type: 'init',
      descriptors: DESCRIPTORS,
      logLevel: 'debug',
    });
  });

  it('spawns the worker lazily on the first extract and posts init with descriptors', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const promise = client.extract([{ entry: { id: 'button--primary' } as any }]);
    const worker = fakeWorkers[0];

    expect(fakeWorkers).toHaveLength(1);
    expect(worker.posted[0]).toMatchObject({ type: 'init', descriptors: DESCRIPTORS });
    expect(worker.unref).not.toHaveBeenCalled();

    ackInit(worker);
    await Promise.resolve();
    const extractMsg = worker.posted.find((m) => m.type === 'extract') as { id: number };
    // Loose on purpose: a transient unref can land before the extract continuation runs.
    expect(worker.ref).toHaveBeenCalled();
    worker.emit('message', {
      type: 'extract',
      id: extractMsg.id,
      results: [
        { payload: { id: 'button', name: 'Button', path: './button.stories.tsx', jsDocTags: {} } },
      ],
    } satisfies DocgenWorkerResponse);
    await expect(promise).resolves.toMatchObject([{ value: { id: 'button' } }]);
    const lastRef = Math.max(...worker.ref.mock.invocationCallOrder);
    const lastUnref = Math.max(...worker.unref.mock.invocationCallOrder);
    expect(lastUnref).toBeGreaterThan(lastRef);

    // Attaching a `message` listener re-refs the port, so unref before that holds the loop open.
    expect(worker.messageListenersAtUnref).toBeGreaterThan(0);
  });
});

describe('DocgenWorkerClient.extract', () => {
  it('waits for init, dispatches the inputs, and resolves their results', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const entry = { id: 'button--primary', importPath: './button.stories.tsx' } as any;
    const promise = client.extract([{ entry }]);
    const worker = fakeWorkers[0];

    expect(worker.posted.filter((m) => m.type === 'extract')).toHaveLength(0);
    ackInit(worker);
    await Promise.resolve();

    const extractMsg = worker.posted.find((m) => m.type === 'extract');
    expect(extractMsg).toMatchObject({ type: 'extract', inputs: [{ entry }] });

    worker.emit('message', {
      type: 'extract',
      id: (extractMsg as { id: number }).id,
      results: [
        { payload: { id: 'button', name: 'Button', path: './button.stories.tsx', jsDocTags: {} } },
      ],
    } satisfies DocgenWorkerResponse);

    await expect(promise).resolves.toMatchObject([
      { status: 'fulfilled', value: { id: 'button', name: 'Button' } },
    ]);
  });

  it('sends the components of one call in one message, and resolves one result for each', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const inputs = ['a', 'b', 'c'].map((id) => ({ entry: { id } as any }));
    const promise = client.extract(inputs);
    const worker = fakeWorkers[0];
    ackInit(worker);
    await Promise.resolve();

    const extractMessages = worker.posted.filter((m) => m.type === 'extract');
    expect(extractMessages).toEqual([{ type: 'extract', id: expect.any(Number), inputs }]);

    worker.emit('message', {
      type: 'extract',
      id: (extractMessages[0] as { id: number }).id,
      results: [
        { payload: { id: 'a', name: 'A', path: './a.stories.ts', jsDocTags: {} } },
        { error: { name: 'Error', message: 'b failed' } },
        {},
      ],
    } satisfies DocgenWorkerResponse);

    await expect(promise).resolves.toEqual([
      { status: 'fulfilled', value: expect.objectContaining({ id: 'a' }) },
      { status: 'rejected', reason: expect.objectContaining({ message: 'b failed' }) },
      { status: 'fulfilled', value: undefined },
    ]);
  });

  it('rejects extract calls when init fails', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const promise = client.extract([{ entry: { id: 'x' } as any }]);
    const worker = fakeWorkers[0];
    ackInit(worker, { name: 'Error', message: 'boom' });

    await expect(promise).rejects.toThrow('boom');
  });

  it('rejects an extract awaiting init when the worker exits before init', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const promise = client.extract([{ entry: { id: 'x' } as any }]);
    const worker = fakeWorkers[0];
    worker.emit('exit', 1);

    await expect(promise).rejects.toThrow(/exited unexpectedly/);
  });

  it('gives the error name/message of a failed extraction as the result of its input', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const promise = client.extract([{ entry: { id: 'x' } as any }]);
    const worker = fakeWorkers[0];
    ackInit(worker);
    await Promise.resolve();

    const extractMsg = worker.posted.find((m) => m.type === 'extract') as { id: number };
    worker.emit('message', {
      type: 'extract',
      id: extractMsg.id,
      results: [{ error: { name: 'DocgenError', message: 'extraction exploded' } }],
    } satisfies DocgenWorkerResponse);

    await expect(promise).resolves.toEqual([
      {
        status: 'rejected',
        reason: expect.objectContaining({ name: 'DocgenError', message: 'extraction exploded' }),
      },
    ]);
  });

  it('rejects in-flight extractions when the worker exits unexpectedly', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const promise = client.extract([{ entry: { id: 'x' } as any }]);
    const worker = fakeWorkers[0];
    ackInit(worker);
    await Promise.resolve();

    worker.emit('exit', 1);

    await expect(promise).rejects.toThrow(/exited unexpectedly/);
  });

  it('names the death in every extract that follows it', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const first = client.extract([{ entry: { id: 'x' } as any }]);
    ackInit(fakeWorkers[0]);
    await Promise.resolve();
    fakeWorkers[0].emit('error', new Error('worker ran out of memory'));
    await expect(first).rejects.toThrow('worker ran out of memory');

    // Never served a request, so the next extract reuses the corpse rather than respawning into
    // the same failure - and says what that failure was.
    await expect(client.extract([{ entry: { id: 'y' } as any }])).rejects.toThrow(
      'docgen worker is no longer running: worker ran out of memory'
    );
    expect(fakeWorkers).toHaveLength(1);

    // An idle terminate() after a pre-serve crash must preserve the dead-worker guard too.
    await client.terminate();
    await expect(client.extract([{ entry: { id: 'z' } as any }])).rejects.toThrow(
      'docgen worker is no longer running: worker ran out of memory'
    );
    expect(fakeWorkers).toHaveLength(1);
  });

  it('spawns a replacement once a dead worker had served requests', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const first = client.extract([{ entry: { id: 'x' } as any }]);
    ackInit(fakeWorkers[0]);
    await Promise.resolve();
    const extractMsg = fakeWorkers[0].posted.find((m) => m.type === 'extract') as { id: number };
    fakeWorkers[0].emit('message', {
      type: 'extract',
      id: extractMsg.id,
      results: [{ payload: { id: 'x', name: 'X', path: './x.stories.ts', jsDocTags: {} } }],
    } satisfies DocgenWorkerResponse);
    await expect(first).resolves.toMatchObject([{ value: { id: 'x' } }]);

    fakeWorkers[0].emit('error', new Error('worker ran out of memory'));

    const second = client.extract([{ entry: { id: 'y' } as any }]);
    expect(fakeWorkers).toHaveLength(2);
    ackInit(fakeWorkers[1]);
    await Promise.resolve();
    const retryMsg = fakeWorkers[1].posted.find((m) => m.type === 'extract') as { id: number };
    fakeWorkers[1].emit('message', {
      type: 'extract',
      id: retryMsg.id,
      results: [{ payload: { id: 'y', name: 'Y', path: './y.stories.ts', jsDocTags: {} } }],
    } satisfies DocgenWorkerResponse);
    await expect(second).resolves.toMatchObject([{ value: { id: 'y' } }]);
  });

  it('terminates an idle worker silently and spawns a fresh worker on the next extract', async () => {
    const { logger } = await import('storybook/internal/node-logger');
    const warn = vi.mocked(logger.warn);
    warn.mockClear();

    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const first = client.extract([{ entry: { id: 'x' } as any }]);
    ackInit(fakeWorkers[0]);
    await Promise.resolve();
    const firstMsg = fakeWorkers[0].posted.find((m) => m.type === 'extract') as { id: number };
    fakeWorkers[0].emit('message', {
      type: 'extract',
      id: firstMsg.id,
      results: [{ payload: { id: 'x', name: 'X', path: './x.stories.ts', jsDocTags: {} } }],
    } satisfies DocgenWorkerResponse);
    await first;

    await client.terminate();

    expect(fakeWorkers[0].kill).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();

    const second = client.extract([{ entry: { id: 'y' } as any }]);
    expect(fakeWorkers).toHaveLength(2);
    ackInit(fakeWorkers[1]);
    await Promise.resolve();
    const secondMsg = fakeWorkers[1].posted.find((m) => m.type === 'extract') as { id: number };
    fakeWorkers[1].emit('message', {
      type: 'extract',
      id: secondMsg.id,
      results: [{ payload: { id: 'y', name: 'Y', path: './y.stories.ts', jsDocTags: {} } }],
    } satisfies DocgenWorkerResponse);
    await expect(second).resolves.toMatchObject([{ value: { id: 'y' } }]);
  });

  it('does not terminate while an extract is still in flight', async () => {
    const { createDocgenWorkerClient } = await loadModule();
    const client = createDocgenWorkerClient(DESCRIPTORS)!;

    const pending = client.extract([{ entry: { id: 'x' } as any }]);
    await client.terminate();

    expect(fakeWorkers[0].kill).not.toHaveBeenCalled();

    ackInit(fakeWorkers[0]);
    await Promise.resolve();
    const msg = fakeWorkers[0].posted.find((m) => m.type === 'extract') as { id: number };
    fakeWorkers[0].emit('message', {
      type: 'extract',
      id: msg.id,
      results: [{ payload: { id: 'x', name: 'X', path: './x.stories.ts', jsDocTags: {} } }],
    } satisfies DocgenWorkerResponse);
    await expect(pending).resolves.toMatchObject([{ value: { id: 'x' } }]);
  });
});

describe('docgen worker heap limit', () => {
  beforeEach(() => {
    vi.spyOn(process, 'execArgv', 'get').mockReturnValue([]);
    vi.stubEnv('NODE_OPTIONS', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function spawnWorker() {
    const { createDocgenWorkerClient } = await loadModule();
    void createDocgenWorkerClient(DESCRIPTORS)!.extract([{ entry: { id: 'x' } as any }]);
    return fakeWorkers[0];
  }

  it('strips inspect and eval flags inherited from the parent process', async () => {
    vi.spyOn(process, 'execArgv', 'get').mockReturnValue([
      '--inspect=9229',
      '--inspect-brk',
      '-e',
      'console.log(1)',
      '--eval=1',
      '--enable-source-maps',
    ]);
    setMemory({ machine: 12 * GB, container: NO_CONTAINER_LIMIT, processHeapLimitMb: 2144 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv).toEqual(['--enable-source-maps', '--max-old-space-size=6144']);
  });

  it('preserves --inspect-port and its separate value without stranding the port token', async () => {
    vi.spyOn(process, 'execArgv', 'get').mockReturnValue([
      '--inspect-port',
      '9229',
      '--inspect-brk=9229',
      '--max-old-space-size=4096',
    ]);
    setMemory({ machine: 12 * GB, container: NO_CONTAINER_LIMIT, processHeapLimitMb: 4096 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv).toEqual([
      '--inspect-port',
      '9229',
      '--max-old-space-size=4096',
    ]);
  });

  it('respects an explicit --max-old-space-size in NODE_OPTIONS and strips pausing debugger/watch flags from child env', async () => {
    vi.stubEnv('NODE_OPTIONS', '--inspect-brk=9229 --watch --max-old-space-size=2048');
    setMemory({ machine: 64 * GB, container: NO_CONTAINER_LIMIT, processHeapLimitMb: 2048 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv).toEqual([]);
    expect(worker.options?.env?.NODE_OPTIONS?.trim()).toBe('--max-old-space-size=2048');
  });

  it('gives the worker half of the machine memory and routes child stdout to stderr', async () => {
    setMemory({ machine: 12 * GB, container: NO_CONTAINER_LIMIT, processHeapLimitMb: 2144 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv).toContain('--max-old-space-size=6144');
    expect(worker.options?.serialization).toBe('advanced');
    expect(worker.options?.stdio).toEqual(['ignore', process.stderr, 'inherit', 'ipc']);
  });

  it('gives the worker half of the machine memory when the platform reports no limit', async () => {
    setMemory({ machine: 12 * GB, container: 0, processHeapLimitMb: 2144 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv).toContain('--max-old-space-size=6144');
  });

  it('caps the limit at 8 GB on a large machine', async () => {
    setMemory({ machine: 64 * GB, container: NO_CONTAINER_LIMIT, processHeapLimitMb: 4192 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv).toContain('--max-old-space-size=8192');
  });

  it("takes half of a container's limit, not of the machine", async () => {
    setMemory({ machine: 64 * GB, container: 8 * GB, processHeapLimitMb: 2144 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv).toContain('--max-old-space-size=4096');
  });

  it("keeps the inherited limit when half of a container's limit is not higher", async () => {
    setMemory({ machine: 64 * GB, container: 4 * GB, processHeapLimitMb: 2144 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv?.some((arg) => arg.includes('--max-old-space-size'))).toBe(
      false
    );
  });

  it('keeps the inherited limit when the process already has a higher one', async () => {
    setMemory({ machine: 64 * GB, container: NO_CONTAINER_LIMIT, processHeapLimitMb: 12_288 });

    const worker = await spawnWorker();

    expect(worker.options?.execArgv?.some((arg) => arg.includes('--max-old-space-size'))).toBe(
      false
    );
  });
});
