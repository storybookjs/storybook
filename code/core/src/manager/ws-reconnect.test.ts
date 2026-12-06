import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchForServerRestart } from './ws-reconnect.ts';

describe('watchForServerRestart', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('polls with backoff while the server is unreachable and triggers onReconnect once it recovers', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const onReconnect = vi.fn();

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

  it('stops polling when cancelled', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new Error('ECONNREFUSED'));
    const onReconnect = vi.fn();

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
