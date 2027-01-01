import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cache } from 'storybook/internal/common';

import { startUpdateCheck } from './update-check.ts';

vi.mock('storybook/internal/common', { spy: true });

const versions = { latest: { version: '11.0.0' } };

// Each test settles the fetch itself, through `answer` or `fail`, to control when it answers.
let answer: (response: Response) => void;
let fail: (error: Error) => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('CI', '');
  vi.mocked(cache.get).mockImplementation(async (_key, fallback) => fallback);
  vi.mocked(cache.set).mockResolvedValue(undefined);
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    () =>
      new Promise<Response>((resolve, reject) => {
        answer = resolve;
        fail = reject;
      })
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('startUpdateCheck with a stale cache', () => {
  it('keeps a fetch that answers while the caller is busy for longer than the timeout', async () => {
    const wait = startUpdateCheck('10.0.0');
    await vi.advanceTimersByTimeAsync(5_000);
    answer(Response.json(versions));

    await expect(wait()).resolves.toMatchObject({ success: true, cached: false, data: versions });
    expect(fetch).toHaveBeenCalledOnce();
    expect(cache.set).toHaveBeenCalledWith(
      'lastUpdateCheck',
      expect.objectContaining({ data: versions })
    );
  });

  it('gives up 1.5 s after the caller starts waiting, without an error', async () => {
    const wait = startUpdateCheck('10.0.0');
    await vi.advanceTimersByTimeAsync(5_000);
    const result = wait();
    await vi.advanceTimersByTimeAsync(1_499);
    // `race` returns `result` if it has settled by now, and 'pending' otherwise.
    await expect(Promise.race([result, Promise.resolve('pending')])).resolves.toBe('pending');

    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ success: false, cached: false, time: expect.any(Number) });
  });

  it('still caches a fetch that answers after the wait gave up', async () => {
    const result = startUpdateCheck('10.0.0')();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(await result).toMatchObject({ success: false });

    answer(Response.json(versions));
    await vi.waitFor(() =>
      expect(cache.set).toHaveBeenCalledWith(
        'lastUpdateCheck',
        expect.objectContaining({ success: true, data: versions })
      )
    );
  });

  it('turns a failed fetch into an unsuccessful result', async () => {
    const result = startUpdateCheck('10.0.0')();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    fail(new TypeError('fetch failed'));

    await expect(result).resolves.toMatchObject({
      success: false,
      cached: false,
      error: expect.any(TypeError),
    });
  });

  it('does not fetch on CI', async () => {
    vi.stubEnv('CI', 'true');

    await expect(startUpdateCheck('10.0.0')()).resolves.toMatchObject({ cached: true });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('startUpdateCheck with a cache from the last 24 hours', () => {
  beforeEach(() => {
    vi.mocked(cache.get).mockResolvedValue({
      success: true,
      data: versions,
      time: Date.now() - 1_000,
    });
  });

  it('returns the cached result without fetching', async () => {
    await expect(startUpdateCheck('10.0.0')()).resolves.toMatchObject({
      success: true,
      cached: true,
      data: versions,
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
