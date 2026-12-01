import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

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
    // The same URL the chain imports, so this is the module instance it creates the provider from.
    const lazy = (await import(pathToFileURL(fixture('lazy-provider')).href)) as {
      created: unknown[];
    };
    const provider = createMainThreadDocgenProvider([
      { moduleSpecifier: fixture('lazy-provider') },
    ]);
    expect(lazy.created).toHaveLength(0);

    const [basic, full] = await Promise.all([
      provider({ entry, detail: 'basic' }),
      provider({ entry, detail: 'full' }),
    ]);

    expect(lazy.created).toHaveLength(1);
    expect(basic).toMatchObject({ chain: ['lazy'], detail: 'basic' });
    expect(full).toMatchObject({ chain: ['lazy'], detail: 'full' });
  });
});
