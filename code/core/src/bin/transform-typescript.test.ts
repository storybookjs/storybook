import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { join } from 'pathe';

const cache = vi.hoisted(() => ({ directory: '' }));

vi.mock('../common/utils/resolve-path-in-sb-cache.ts', () => ({
  resolvePathInStorybookCache: () => cache.directory,
}));

const source = `import type { Foo } from './foo.ts';
enum Color { Red }
export const color: Foo = Color.Red;
`;

let root: string;
let transformTypeScript: (source: string) => string;

const cacheEntries = () => readdirSync(cache.directory).map((name) => join(cache.directory, name));

describe('transformTypeScript', () => {
  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'sb-transform-typescript-'));
    cache.directory = join(root, 'cache');
    vi.resetModules();
    ({ transformTypeScript } = await import('./transform-typescript.ts'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('returns the same code from a cold and a warm cache', () => {
    const cold = transformTypeScript(source);
    const warm = transformTypeScript(source);

    expect(warm).toBe(cold);
    expect(cold).toContain('Color2[Color2["Red"] = 0] = "Red"');
    expect(cold).not.toContain('Foo');
    expect(cacheEntries()).toHaveLength(1);
  });

  it('serves a cached entry without transforming the source again', () => {
    transformTypeScript(source);
    const [entry] = cacheEntries();
    writeFileSync(entry, JSON.stringify({ code: 'export const fromCache = true;' }));

    expect(transformTypeScript(source)).toBe('export const fromCache = true;');
  });

  it('transforms a changed source instead of serving the old entry', () => {
    transformTypeScript(source);

    expect(transformTypeScript('export const answer: number = 42;')).toContain(
      'const answer = 42;'
    );
    expect(cacheEntries()).toHaveLength(2);
  });

  it('transforms again and repairs an entry that was cut short', () => {
    const expected = transformTypeScript(source);
    const [entry] = cacheEntries();
    writeFileSync(entry, readFileSync(entry, 'utf-8').slice(0, 10));

    expect(transformTypeScript(source)).toBe(expected);
    expect(readFileSync(entry, 'utf-8')).toBe(JSON.stringify({ code: expected }));
  });

  it('transforms without a cache when the cache directory cannot be created', async () => {
    const expected = transformTypeScript(source);
    writeFileSync(join(root, 'file'), '');
    cache.directory = join(root, 'file', 'cache');
    vi.resetModules();
    const fresh = await import('./transform-typescript.ts');

    expect(fresh.transformTypeScript(source)).toBe(expected);
    expect(readdirSync(root).sort()).toEqual(['cache', 'file']);
  });
});
