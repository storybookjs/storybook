import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchForServerRestart } from './ws-reconnect.ts';

describe('watchForServerRestart', () => {
  let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>;
  let onReconnect: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchFn = vi.fn<typeof fetch>();
    onReconnect = vi.fn<() => void>();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('polls with backoff while the server is unreachable and triggers onReconnect once it recovers', async () => {
    fetchFn
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    watchForServerRestart({
      url: 'http://localhost:6006/',
      onReconnect,
      fetchFn,
      initialDelayMs: 1000,
      maxDelayMs: 5000,
    });

    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(onReconnect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(onReconnect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(4000);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('aborts a stalled probe after probeTimeoutMs and retries', async () => {
    fetchFn
      .mockImplementationOnce(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          })
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    watchForServerRestart({
      url: 'http://localhost:6006/',
      onReconnect,
      fetchFn,
      initialDelayMs: 1000,
      maxDelayMs: 5000,
      probeTimeoutMs: 1500,
    });

    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(onReconnect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1500);
    expect(onReconnect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('stops polling when cancelled', async () => {
    fetchFn.mockRejectedValue(new Error('ECONNREFUSED'));

    const cancel = watchForServerRestart({
      url: 'http://localhost:6006/',
      onReconnect,
      fetchFn,
      initialDelayMs: 1000,
    });

    cancel();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(fetchFn).not.toHaveBeenCalled();
    expect(onReconnect).not.toHaveBeenCalled();
  });
});
