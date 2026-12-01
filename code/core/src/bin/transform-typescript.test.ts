import * as fs from 'node:fs';
import { createRequire } from 'node:module';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fs as memfs, vol } from 'memfs';

import { resolvePathInStorybookCache } from '../common/utils/resolve-path-in-sb-cache.ts';

const cacheDirectory = '/project/node_modules/.cache/storybook/typescript-loader';

vi.mock('node:fs', { spy: true });
vi.mock('../common/utils/resolve-path-in-sb-cache.ts', { spy: true });

const source = `import type { Foo } from './foo.ts';
enum Color { Red }
export const color: Foo = Color.Red;
`;

const require = createRequire(import.meta.url);
const esbuildPath = require.resolve('esbuild');

const importTransformTypeScript = async () => {
  vi.resetModules();
  return (await import('./transform-typescript.ts')).transformTypeScript;
};

const cacheEntries = () => Object.keys(vol.toJSON(cacheDirectory));

describe('transformTypeScript', () => {
  beforeEach(async () => {
    vol.reset();
    vi.mocked(resolvePathInStorybookCache).mockReturnValue(cacheDirectory);

    const actualFs = await vi.importActual<typeof fs>('node:fs');
    for (const name of ['mkdirSync', 'readFileSync', 'renameSync', 'rmSync', 'writeFileSync']) {
      const actual = actualFs[name as keyof typeof fs] as (...args: unknown[]) => unknown;
      const virtual = memfs[name as keyof typeof memfs] as (...args: unknown[]) => unknown;
      vi.mocked(fs[name as keyof typeof fs] as (...args: unknown[]) => unknown).mockImplementation(
        (path, ...args) => (String(path).startsWith('/project/') ? virtual : actual)(path, ...args)
      );
    }
    delete require.cache[esbuildPath];
  });

  it('returns the same code from a cold and a warm cache', async () => {
    const cold = (await importTransformTypeScript())(source);
    const warm = (await importTransformTypeScript())(source);

    expect(warm).toBe(cold);
    expect(cold).toContain('Color2[Color2["Red"] = 0] = "Red"');
    expect(cold).not.toContain('Foo');
    expect(cacheEntries()).toHaveLength(1);
  });

  it('does not require esbuild on a cache hit', async () => {
    (await importTransformTypeScript())(source);
    expect(require.cache[esbuildPath]).toBeDefined();

    delete require.cache[esbuildPath];
    (await importTransformTypeScript())(source);
    expect(require.cache[esbuildPath]).toBeUndefined();
  });

  it('transforms a changed source instead of serving the old entry', async () => {
    const transformTypeScript = await importTransformTypeScript();
    transformTypeScript(source);

    expect(transformTypeScript('export const answer: number = 42;')).toContain(
      'const answer = 42;'
    );
    expect(cacheEntries()).toHaveLength(2);
  });

  it('transforms again and repairs an entry that was cut short', async () => {
    const transformTypeScript = await importTransformTypeScript();
    const expected = transformTypeScript(source);
    const [entry] = cacheEntries();
    memfs.writeFileSync(entry, '');

    expect(transformTypeScript(source)).toBe(expected);
    expect(memfs.readFileSync(entry, 'utf-8')).toBe(JSON.stringify({ code: expected }));
  });

  it('transforms without a cache when the cache directory cannot be created', async () => {
    const expected = (await importTransformTypeScript())(source);
    memfs.writeFileSync('/project/file', '');
    vi.mocked(resolvePathInStorybookCache).mockReturnValue('/project/file/cache');

    expect((await importTransformTypeScript())(source)).toBe(expected);
  });
});
