import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const vitestMock = vi.hoisted(() => ({
  cancelCurrentRun: vi.fn<() => Promise<void>>(),
  close: vi.fn<() => Promise<void>>(),
}));

const testManagerState = vi.hoisted(() => ({
  options: undefined as
    | { onReady?: () => void; onBusyChange?: (busy: boolean) => void }
    | undefined,
  vitestRestartPromise: null as Promise<void> | null,
  vitest: vitestMock as typeof vitestMock | null,
}));

const channelState = vi.hoisted(() => ({
  transportSend: undefined as ((event: unknown) => void) | undefined,
  removeAllListeners: vi.fn(),
}));

vi.mock('storybook/internal/channels', () => ({
  Channel: vi.fn(function (options: { transport?: { send?: (event: unknown) => void } }) {
    channelState.transportSend = options?.transport?.send;
    return {
      on: vi.fn(),
      removeAllListeners: channelState.removeAllListeners,
    };
  }),
}));

vi.mock('storybook/internal/core-server', () => ({
  internal_UniversalStore: {
    __prepare: vi.fn(),
    create: vi.fn(() => ({})),
    Environment: { SERVER: 'SERVER' },
  },
  experimental_getStatusStore: vi.fn(() => ({})),
  experimental_getTestProviderStore: vi.fn(() => ({})),
}));

vi.mock('./test-manager.ts', () => ({
  TestManager: vi.fn(function (options: {
    onReady?: () => void;
    onBusyChange?: (busy: boolean) => void;
  }) {
    testManagerState.options = options;
    return {
      storyIndex: undefined,
      vitestManager: {
        get vitest() {
          return testManagerState.vitest;
        },
        get vitestRestartPromise() {
          return testManagerState.vitestRestartPromise;
        },
      },
    };
  }),
}));

describe('vitest child process lifecycle', () => {
  const trackedEvents = [
    'message',
    'SIGINT',
    'SIGTERM',
    'exit',
    'uncaughtException',
    'unhandledRejection',
  ] as const;

  type ProcessListener = (...args: unknown[]) => void;

  let baselineListeners: Record<(typeof trackedEvents)[number], Set<ProcessListener>>;
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let sendSpy: ReturnType<typeof vi.fn>;
  let originalSend: typeof process.send;

  const loadChild = async () => {
    vi.resetModules();
    await import('./vitest.ts');
  };

  const addedListeners = (event: (typeof trackedEvents)[number]): ProcessListener[] =>
    (process.listeners(event as never) as ProcessListener[]).filter(
      (listener) => !baselineListeners[event].has(listener)
    );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vitestMock.cancelCurrentRun.mockResolvedValue(undefined);
    vitestMock.close.mockResolvedValue(undefined);
    testManagerState.options = undefined;
    testManagerState.vitest = vitestMock;
    testManagerState.vitestRestartPromise = null;
    channelState.transportSend = undefined;

    baselineListeners = Object.fromEntries(
      trackedEvents.map((event) => [
        event,
        new Set(process.listeners(event as never) as ProcessListener[]),
      ])
    ) as typeof baselineListeners;

    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    originalSend = process.send;
    sendSpy = vi.fn(() => true);
    Object.defineProperty(process, 'send', {
      value: sendSpy,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    for (const event of trackedEvents) {
      for (const listener of addedListeners(event)) {
        process.off(event as never, listener as never);
      }
    }
    exitSpy.mockRestore();
    if (originalSend === undefined) {
      delete (process as { send?: unknown }).send;
    } else {
      Object.defineProperty(process, 'send', {
        value: originalSend,
        configurable: true,
        writable: true,
      });
    }
    vi.useRealTimers();
  });

  it('forwards busy state and channel messages over IPC until shutdown starts', async () => {
    await loadChild();

    testManagerState.options?.onBusyChange?.(true);
    testManagerState.options?.onBusyChange?.(false);
    channelState.transportSend?.({ type: 'store-event' });
    expect(sendSpy).toHaveBeenCalledWith({ type: 'runner-busy', busy: true });
    expect(sendSpy).toHaveBeenCalledWith({ type: 'runner-busy', busy: false });
    expect(sendSpy).toHaveBeenCalledWith({ type: 'store-event' });

    sendSpy.mockClear();
    vitestMock.close.mockImplementationOnce(() => new Promise(() => {}));
    for (const listener of addedListeners('message')) {
      listener({ type: 'shutdown' });
    }
    testManagerState.options?.onBusyChange?.(false);
    channelState.transportSend?.({ type: 'TEST_RUN_COMPLETED' });
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('cancels active runs, closes Vitest, and exits 0 on IPC shutdown', async () => {
    await loadChild();

    for (const listener of addedListeners('message')) {
      listener({ type: 'shutdown' });
    }

    await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(0));
    expect(channelState.removeAllListeners).toHaveBeenCalled();
    expect(vitestMock.cancelCurrentRun).toHaveBeenCalledWith('keyboard-input');
    expect(vitestMock.close).toHaveBeenCalledTimes(1);
    expect(vitestMock.close.mock.invocationCallOrder[0]).toBeGreaterThan(
      vitestMock.cancelCurrentRun.mock.invocationCallOrder[0]
    );
  });

  it.each(['SIGINT', 'SIGTERM'] as const)(
    'gracefully closes Vitest on %s and ignores duplicate signals while closing',
    async (signal) => {
      await loadChild();
      let resolveClose!: () => void;
      vitestMock.close.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveClose = resolve;
          })
      );

      for (const listener of addedListeners(signal)) {
        listener();
      }
      await vi.waitFor(() => expect(vitestMock.close).toHaveBeenCalledTimes(1));
      expect(exitSpy).not.toHaveBeenCalled();

      for (const listener of addedListeners(signal)) {
        listener();
      }
      expect(exitSpy).not.toHaveBeenCalled();
      expect(vitestMock.close).toHaveBeenCalledTimes(1);

      resolveClose();
      await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(0));
    }
  );

  it('ignores duplicate IPC shutdown messages while close is already in progress', async () => {
    await loadChild();
    let resolveClose!: () => void;
    vitestMock.close.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveClose = resolve;
        })
    );

    for (const listener of addedListeners('message')) {
      listener({ type: 'shutdown' });
      listener({ type: 'shutdown' });
    }
    await vi.waitFor(() => expect(vitestMock.close).toHaveBeenCalledTimes(1));
    expect(exitSpy).not.toHaveBeenCalled();

    resolveClose();
    await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(0));
  });

  it('forces exit after the shutdown timeout when vitest.close hangs', async () => {
    await loadChild();
    vitestMock.close.mockImplementationOnce(() => new Promise(() => {}));

    for (const listener of addedListeners('SIGTERM')) {
      listener();
    }
    await vi.waitFor(() => expect(vitestMock.close).toHaveBeenCalledTimes(1));
    expect(exitSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5000);
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it('still exits 0 and suppresses uncaught-error reports when teardown fails', async () => {
    await loadChild();
    vitestMock.cancelCurrentRun.mockRejectedValueOnce(new Error('cancel failed'));
    vitestMock.close.mockRejectedValueOnce(new Error('close failed'));

    for (const listener of addedListeners('message')) {
      listener({ type: 'shutdown' });
    }
    for (const listener of addedListeners('unhandledRejection')) {
      listener(new Error('late teardown rejection'));
    }

    await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(0));
    expect(sendSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'uncaught-error' }));
  });
});
