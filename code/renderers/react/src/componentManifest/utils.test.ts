import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
// Spy-only mock: keep the real `node:fs` shape, then redirect the sync reads used by
// `cachedReadTextFileSync` to `memfs` so the mtime-aware cache is exercised in-memory.
vi.mock('node:fs', { spy: true });

import * as common from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { readFileSync, statSync } from 'node:fs';

import { fs as memfs, vol } from 'memfs';

import {
  asyncCache,
  cached,
  cachedParseReferenceModule,
  cachedReadTextFileSync,
  findTsconfigPath,
  groupBy,
  invalidateCache,
  invariant,
} from './utils.ts';

// Helpers
const calls = () => {
  let n = 0;
  return {
    inc: () => ++n,
    count: () => n,
  };
};

test('groupBy groups items by key function', () => {
  const items = [
    { k: 'a', v: 1 },
    { k: 'b', v: 2 },
    { k: 'a', v: 3 },
  ];
  const grouped = groupBy(items, (it) => it.k);
  expect(grouped).toMatchInlineSnapshot(`
    {
      "a": [
        {
          "k": "a",
          "v": 1,
        },
        {
          "k": "a",
          "v": 3,
        },
      ],
      "b": [
        {
          "k": "b",
          "v": 2,
        },
      ],
    }
  `);
});

test('invariant throws only when condition is falsy and lazily evaluates message', () => {
  const spy = vi.fn(() => 'Expensive message');

  // True branch: does not throw and does not call message factory
  expect(() => invariant(true, spy)).not.toThrow();
  expect(spy).not.toHaveBeenCalled();

  // False branch: throws and evaluates message lazily
  expect(() => invariant(false, spy)).toThrowError('Expensive message');
  expect(spy).toHaveBeenCalledTimes(1);
});

test('cached memoizes by default on first argument value', () => {
  const c = calls();
  const fn = (x: number) => (c.inc(), x * 2);
  const m = cached(fn);

  expect(m(2)).toBe(4);
  expect(m(2)).toBe(4);
  expect(m(3)).toBe(6);
  expect(m(3)).toBe(6);

  // Underlying function should have been called only once per distinct key (2 keys => 2 calls)
  expect(c.count()).toBe(2);
});

test('cached supports custom key selector', () => {
  const c = calls();
  const fn = (x: number, y: number) => (c.inc(), x + y);
  // Cache only by the first arg
  const m = cached(fn, { key: (x) => `${x}` });

  expect(m(1, 10)).toBe(11);
  expect(m(1, 99)).toBe(11); // cached by key 1, result should be from first call
  expect(m(2, 5)).toBe(7);
  expect(m(2, 8)).toBe(7);

  expect(c.count()).toBe(2);
});

test('cached stores and returns undefined results without recomputing', () => {
  const c = calls();
  const fn = (x: string) => {
    c.inc();
    return x === 'hit' ? undefined : x.toUpperCase();
  };
  const m = cached(fn);

  expect(m('hit')).toBeUndefined();
  expect(m('hit')).toBeUndefined();
  expect(m('miss')).toBe('MISS');
  expect(m('miss')).toBe('MISS');

  expect(c.count()).toBe(2);
});

test('cached shares cache across wrappers of the same function', () => {
  const c = calls();
  const f = (x: string) => (c.inc(), x.length);

  const m1 = cached(f, { key: (x) => x });
  const m2 = cached(f, { key: (x) => x });

  // First computes via m1 and caches the value 3 for key 'foo'
  expect(m1('foo')).toBe(3);
  // m2 should now return the cached value (from shared module store), not call f again
  expect(m2('foo')).toBe(3);

  // Verify call counts: underlying function called once
  expect(c.count()).toBe(1);
});

test('asyncCache memoizes in-flight work and resolved results', async () => {
  const c = calls();
  const f = async (x: number) => {
    c.inc();
    return x * 2;
  };
  const m = asyncCache(f);

  const [first, second] = await Promise.all([m(2), m(2)]);

  expect(first).toBe(4);
  expect(second).toBe(4);
  expect(c.count()).toBe(1);
  expect(await m(2)).toBe(4);
  expect(c.count()).toBe(1);
});

test('asyncCache drops rejected promises so retries can recompute', async () => {
  const c = calls();
  const f = async (x: string) => {
    if (c.inc() === 1) {
      throw new Error('boom');
    }
    return x.toUpperCase();
  };
  const m = asyncCache(f);

  await expect(m('hit')).rejects.toThrow('boom');
  await expect(m('hit')).resolves.toBe('HIT');
  expect(c.count()).toBe(2);
});

test('invalidateCache clears the module-level memo store', () => {
  const c = calls();
  const f = (x: number) => (c.inc(), x * 2);
  const m = cached(f);

  expect(m(2)).toBe(4);
  expect(c.count()).toBe(1);

  // Cached result
  expect(m(2)).toBe(4);
  expect(c.count()).toBe(1);

  // Invalidate and ensure it recomputes
  invalidateCache();
  expect(m(2)).toBe(4);
  expect(c.count()).toBe(2);
});

test('invalidateCache clears async module-level memo store', async () => {
  const c = calls();
  const f = async (x: number) => (c.inc(), x * 2);
  const m = asyncCache(f);

  expect(await m(2)).toBe(4);
  expect(c.count()).toBe(1);

  expect(await m(2)).toBe(4);
  expect(c.count()).toBe(1);

  invalidateCache();
  expect(await m(2)).toBe(4);
  expect(c.count()).toBe(2);
});

describe('cachedReadTextFileSync', () => {
  beforeEach(() => {
    vol.reset();
    invalidateCache();
    // `cachedReadTextFileSync` reads via sync `node:fs`; point those calls at the in-memory volume.
    vi.mocked(readFileSync).mockImplementation(
      memfs.readFileSync as unknown as typeof readFileSync
    );
    vi.mocked(statSync).mockImplementation(memfs.statSync as unknown as typeof statSync);
  });

  afterEach(() => {
    vol.reset();
  });

  test('returns cached content while the file is unchanged', () => {
    const file = '/a.txt';
    const stamp = new Date('2020-01-01T00:00:00Z');
    memfs.writeFileSync(file, 'first');
    memfs.utimesSync(file, stamp, stamp);

    // First read caches the content against the file's mtime.
    expect(cachedReadTextFileSync(file)).toBe('first');

    // Rewrite the bytes but restore the original mtime: an identical mtime must serve the cached
    // content rather than re-reading the tampered bytes.
    memfs.writeFileSync(file, 'tampered');
    memfs.utimesSync(file, stamp, stamp);
    expect(cachedReadTextFileSync(file)).toBe('first');
  });

  test('re-reads the file when its mtime changes', () => {
    const file = '/b.txt';
    memfs.writeFileSync(file, 'before');
    expect(cachedReadTextFileSync(file)).toBe('before');

    memfs.writeFileSync(file, 'after');
    const future = new Date(Date.now() + 1000);
    memfs.utimesSync(file, future, future);

    expect(cachedReadTextFileSync(file)).toBe('after');
  });
});

describe('cachedParseReferenceModule', () => {
  beforeEach(() => {
    vol.reset();
    invalidateCache();
    vi.mocked(readFileSync).mockImplementation(
      memfs.readFileSync as unknown as typeof readFileSync
    );
    vi.mocked(statSync).mockImplementation(memfs.statSync as unknown as typeof statSync);
  });

  afterEach(() => {
    vol.reset();
  });

  test('returns the same parse while the file is unchanged', () => {
    const file = '/barrel.ts';
    memfs.writeFileSync(file, `export * from './button';`);

    const first = cachedParseReferenceModule(file);

    expect(first?.editor.toString()).toBe(`export * from './button';`);
    expect(cachedParseReferenceModule(file)).toBe(first);
  });

  test('parses the file again when its source changes, even with the same mtime', () => {
    const file = '/barrel.ts';
    memfs.writeFileSync(file, `export * from './button';`);
    const { mtime } = memfs.statSync(file);
    const first = cachedParseReferenceModule(file);

    // Same size and same mtime, as after an edit on a coarse filesystem clock.
    memfs.writeFileSync(file, `export * from './select';`);
    memfs.utimesSync(file, mtime, mtime);

    const second = cachedParseReferenceModule(file);
    expect(second).not.toBe(first);
    expect(second?.editor.toString()).toBe(`export * from './select';`);
  });

  test('forgets a file once it is deleted', () => {
    const file = '/barrel.ts';
    memfs.writeFileSync(file, `export * from './button';`);
    const first = cachedParseReferenceModule(file);

    memfs.unlinkSync(file);
    expect(cachedParseReferenceModule(file)).toBeUndefined();

    memfs.writeFileSync(file, `export * from './button';`);
    expect(cachedParseReferenceModule(file)).not.toBe(first);
  });

  test('parses the file again after invalidateCache', () => {
    const file = '/barrel.ts';
    memfs.writeFileSync(file, `export * from './button';`);
    const first = cachedParseReferenceModule(file);

    invalidateCache();

    expect(cachedParseReferenceModule(file)).not.toBe(first);
  });

  test('returns undefined for a file it cannot read', () => {
    expect(cachedParseReferenceModule('/missing.ts')).toBeUndefined();
  });
});

describe('findTsconfigPath', () => {
  beforeEach(() => {
    invalidateCache();
  });

  test('returns tsconfig.json when found', () => {
    vi.mocked(common.findTsconfigPath).mockReturnValue('/project-root/tsconfig.json');

    const result = findTsconfigPath('/project-root');

    expect(result).toBe('/project-root/tsconfig.json');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test('falls back to tsconfig.base.json when tsconfig.json is not found', () => {
    vi.mocked(common.findTsconfigPath).mockReturnValue('/project-root/tsconfig.base.json');

    const result = findTsconfigPath('/project-root');

    expect(result).toBe('/project-root/tsconfig.base.json');
  });

  test('falls back to tsconfig.app.json when neither tsconfig.json nor tsconfig.base.json is found', () => {
    vi.mocked(common.findTsconfigPath).mockReturnValue('/project-root/tsconfig.app.json');

    const result = findTsconfigPath('/project-root');

    expect(result).toBe('/project-root/tsconfig.app.json');
  });

  test('returns undefined when no tsconfig variant is found', () => {
    vi.mocked(common.findTsconfigPath).mockReturnValue(undefined);

    const result = findTsconfigPath('/project-root');

    expect(result).toBeUndefined();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test('prefers tsconfig.json over fallback variants', () => {
    vi.mocked(common.findTsconfigPath).mockReturnValue('/project-root/tsconfig.json');

    const result = findTsconfigPath('/project-root');

    expect(result).toBe('/project-root/tsconfig.json');
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
