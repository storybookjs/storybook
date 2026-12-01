import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { join } from 'pathe';

import type { IndexEntry } from '../../../../types/modules/indexer.ts';
import { composeDocgenProvider, createMainThreadDocgenProvider } from './provider-chain.ts';
import type { DocgenProviderDescriptor } from './types.ts';

declare global {
  var providerChainTestCreated: string[];
}

const entry = { id: 'button--primary', title: 'Button' } as IndexEntry;

let dir: string;

/** Writes a provider module that records its creation and appends its name to the payload. */
function providerModule(name: string): DocgenProviderDescriptor {
  const moduleSpecifier = join(dir, `${name}.mjs`);
  writeFileSync(
    moduleSpecifier,
    `export const createDocgenProvider = (options) => {
      globalThis.providerChainTestCreated.push(${JSON.stringify(name)});
      return (next) => async (input) => {
        const downstream = await next(input);
        return {
          id: input.entry.id,
          chain: [...(downstream?.chain ?? []), ${JSON.stringify(name)}],
          detail: input.detail,
          options,
        };
      };
    };`
  );
  return { moduleSpecifier };
}

beforeAll(() => {
  dir = mkdtempSync(join(realpathSync(tmpdir()), 'docgen-provider-chain-'));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('composeDocgenProvider', () => {
  it('lets a later descriptor wrap the earlier ones', async () => {
    globalThis.providerChainTestCreated = [];
    const provider = await composeDocgenProvider([
      providerModule('renderer'),
      { ...providerModule('addon'), options: { flag: true } },
    ]);

    expect(await provider({ entry })).toEqual({
      id: 'button--primary',
      chain: ['renderer', 'addon'],
      detail: undefined,
      options: { flag: true },
    });
  });

  it('rejects a module without createDocgenProvider', async () => {
    const moduleSpecifier = join(dir, 'empty.mjs');
    writeFileSync(moduleSpecifier, 'export {};');

    await expect(composeDocgenProvider([{ moduleSpecifier }])).rejects.toThrow(
      'does not export createDocgenProvider'
    );
  });
});

describe('createMainThreadDocgenProvider', () => {
  it('imports the provider modules on the first extract, once', async () => {
    globalThis.providerChainTestCreated = [];
    const provider = createMainThreadDocgenProvider([providerModule('lazy')]);
    expect(globalThis.providerChainTestCreated).toEqual([]);

    const [first, second] = await Promise.all([
      provider({ entry, detail: 'basic' }),
      provider({ entry, detail: 'full' }),
    ]);

    expect(globalThis.providerChainTestCreated).toEqual(['lazy']);
    expect(first).toMatchObject({ chain: ['lazy'], detail: 'basic' });
    expect(second).toMatchObject({ chain: ['lazy'], detail: 'full' });
  });
});
