import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockCacheGet, mockCacheSet } = vi.hoisted(() => ({
  mockCacheGet: vi.fn(),
  mockCacheSet: vi.fn(),
}));

vi.mock('storybook/internal/common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('storybook/internal/common')>();
  return { ...actual, cache: { get: mockCacheGet, set: mockCacheSet } };
});

import { startUpdateCheck } from './update-check.ts';

const versions = { latest: { version: '11.0.0' } };

describe('startUpdateCheck', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('CI', '');
    mockCacheGet.mockImplementation(async (_key, fallback) => fallback);
    mockCacheSet.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('keeps a fetch that answers while the caller is busy for longer than the timeout', async () => {
    let answer!: (response: Response) => void;
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const wait = startUpdateCheck('10.0.0');
    await vi.advanceTimersByTimeAsync(5_000);
    answer(Response.json(versions));

    await expect(wait()).resolves.toMatchObject({ success: true, cached: false, data: versions });
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(mockCacheSet).toHaveBeenCalledWith(
      'lastUpdateCheck',
      expect.objectContaining({ data: versions })
    );
  });

  it('gives up 1.5 s after the caller starts waiting, without an error', async () => {
    vi.spyOn(global, 'fetch').mockReturnValue(new Promise(() => {}));

    const wait = startUpdateCheck('10.0.0');
    await vi.advanceTimersByTimeAsync(5_000);
    const result = wait();
    await vi.advanceTimersByTimeAsync(1_499);
    let settled = false;
    void result.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ success: false, cached: false, time: expect.any(Number) });
  });

  it('still caches a fetch that answers after the wait gave up', async () => {
    let answer!: (response: Response) => void;
    vi.spyOn(global, 'fetch').mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const result = startUpdateCheck('10.0.0')();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(await result).toMatchObject({ success: false });

    answer(Response.json(versions));
    await vi.waitFor(() =>
      expect(mockCacheSet).toHaveBeenCalledWith(
        'lastUpdateCheck',
        expect.objectContaining({ success: true, data: versions })
      )
    );
  });

  it('returns the cached result without fetching within 24 hours', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    mockCacheGet.mockResolvedValue({ success: true, data: versions, time: Date.now() - 1_000 });

    await expect(startUpdateCheck('10.0.0')()).resolves.toMatchObject({
      success: true,
      cached: true,
      data: versions,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('turns a failed fetch into an unsuccessful result', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));

    await expect(startUpdateCheck('10.0.0')()).resolves.toMatchObject({
      success: false,
      cached: false,
      error: expect.any(TypeError),
    });
  });
});
