import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import type { IndexEntry } from '../../../../types/modules/indexer.ts';
import { composeDocgenProvider, createMainThreadDocgenProvider } from './provider-chain.ts';

const entry = { id: 'button--primary', title: 'Button' } as IndexEntry;

// Real modules, because the chain loads each descriptor with `import()`.
const fixture = (name: string) =>
  fileURLToPath(new URL(`./__fixtures__/${name}.mjs`, import.meta.url));

describe('composeDocgenProvider', () => {
  it('lets a later descriptor wrap the earlier ones', async () => {
    const provider = await composeDocgenProvider([
      { moduleSpecifier: fixture('renderer-provider') },
      { moduleSpecifier: fixture('addon-provider'), options: { flag: true } },
    ]);

    expect(await provider({ entry })).toEqual({
      id: 'button--primary',
      chain: ['renderer', 'addon'],
      detail: undefined,
      options: { flag: true },
    });
  });

  it('rejects a module without createDocgenProvider', async () => {
    await expect(
      composeDocgenProvider([{ moduleSpecifier: fixture('no-provider') }])
    ).rejects.toThrow('does not export createDocgenProvider');
  });
});

describe('createMainThreadDocgenProvider', () => {
  it('imports the provider modules on the first extract, once', async () => {
    // Reads the log without loading the provider module itself.
    const { loaded } = (await import(pathToFileURL(fixture('load-log')).href)) as {
      loaded: string[];
    };
    const provider = createMainThreadDocgenProvider([
      { moduleSpecifier: fixture('lazy-provider') },
    ]);

    // An import started by the factory would have finished here.
    await vi.dynamicImportSettled();
    expect(loaded).toEqual([]);

    const [basic, full] = await Promise.all([
      provider({ entry, detail: 'basic' }),
      provider({ entry, detail: 'full' }),
    ]);

    expect(loaded).toEqual(['lazy-provider']);
    const lazy = (await import(pathToFileURL(fixture('lazy-provider')).href)) as {
      created: unknown[];
    };
    expect(lazy.created).toHaveLength(1);
    expect(basic).toMatchObject({ chain: ['lazy'], detail: 'basic' });
    expect(full).toMatchObject({ chain: ['lazy'], detail: 'full' });
  });
});
