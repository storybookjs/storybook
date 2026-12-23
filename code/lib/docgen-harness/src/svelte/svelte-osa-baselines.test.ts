import { forEachInput, forOneInput } from 'storybook/internal/common';
import type { DocgenPayload, IndexEntry } from 'storybook/internal/types';
import { toId } from 'storybook/internal/csf';

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DOCGEN_TS_API } from '@storybook/component-meta-typescript/testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createDocgenProvider } from '../../../../renderers/svelte/src/docgen/docgen-worker.ts';
import { createIndexer } from '../../../../renderers/svelte/src/svelte-csf/indexer/index.ts';
import { expectCurrentOrBetter } from '../compare/expect-current-or-better.ts';
import { parseArgTypesSnapshot } from '../compare/parse-snapshot.ts';
import { recordArgTypesSnapshot } from '../compare/record-argtypes-snapshot.ts';
import { BASELINE_PATH } from './baseline-path.ts';

if (BASELINE_PATH !== 'legacy') {
  throw new Error(
    'svelte-osa-baselines.test.ts gates the server recorder against the legacy runtime baselines; update the recorder or baseline-path.ts'
  );
}

const svelteCsfIndexer = createIndexer();

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');

const fixtureCases = readdirSync(fixturesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const entryForFixture = async (fixtureCase: string): Promise<IndexEntry> => {
  const [first] = await svelteCsfIndexer.createIndex(
    join(fixturesDir, fixtureCase, 'input.stories.svelte'),
    { makeTitle: (title) => title ?? fixtureCase }
  );
  if (!first?.title || !first.exportName) {
    throw new Error(
      `${fixtureCase}: input.stories.svelte must declare a title and at least one story`
    );
  }
  return {
    id: toId(first.title, first.exportName),
    name: first.name ?? first.exportName,
    title: first.title,
    type: 'story',
    subtype: 'story',
    importPath: './input.stories.svelte',
    tags: first.tags,
  };
};

const entries = new Map(
  await Promise.all(
    fixtureCases.map(
      async (fixtureCase) => [fixtureCase, await entryForFixture(fixtureCase)] as const
    )
  )
);

const provider = forOneInput(
  createDocgenProvider({
    typeScriptSpecifier:
      DOCGEN_TS_API === 'native'
        ? { specifier: 'typescript-native', configDir: import.meta.dirname }
        : undefined,
  })(forEachInput(async () => undefined))
);

const withoutOwnSnapshots = (
  payload: DocgenPayload | undefined
): Omit<DocgenPayload, 'argTypes' | 'apiDescription'> | undefined => {
  if (!payload) {
    return payload;
  }
  const { argTypes: _argTypes, apiDescription: _apiDescription, ...rest } = payload;
  return rest;
};

const readFixtureFile = (fixtureCase: string, fileName: string): string =>
  readFileSync(join(fixturesDir, fixtureCase, fileName), 'utf8');

// The baselines name svelte's types by their hoisted path, which stays the same across its versions.
const withHoistedPaths = (text: string) =>
  text.replaceAll(/node_modules\/\.pnpm\/[^/]+\/node_modules\//g, 'node_modules/');

// The provider's first request builds its program; pay that once, outside the per-case timeout.
beforeAll(async () => {
  vi.spyOn(process, 'cwd').mockReturnValue(join(fixturesDir, fixtureCases[0]));
  await provider({ entry: entries.get(fixtureCases[0])! });
  vi.restoreAllMocks();
}, 60_000);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('svelte server-side docgen baselines', () => {
  it.each(fixtureCases)('%s', async (fixtureCase) => {
    const testDir = join(fixturesDir, fixtureCase);
    vi.spyOn(process, 'cwd').mockReturnValue(testDir);

    const payload = await provider({ entry: entries.get(fixtureCase)! });

    expect(JSON.stringify(payload ?? null)).not.toContain(testDir);
    await recordArgTypesSnapshot({
      path: join(testDir, 'osa-argtypes.snapshot'),
      label: `${fixtureCase}/osa-argtypes.snapshot`,
      candidate: payload?.argTypes ?? {},
      extraGates: [
        {
          committed: readFixtureFile(fixtureCase, 'argtypes.snapshot'),
          label: `${fixtureCase}/argtypes.snapshot`,
          legacyBaseline: true,
        },
      ],
    });
    await expect(withoutOwnSnapshots(payload)).toMatchFileSnapshot(
      join(testDir, 'osa-payload.snapshot')
    );
    await expect(payload?.description ?? '').toMatchFileSnapshot(
      join(testDir, 'osa-description.snapshot')
    );
    await expect(withHoistedPaths(payload?.apiDescription ?? '')).toMatchFileSnapshot(
      join(testDir, 'osa-api-description.snapshot')
    );
  });
});

it.each(['runes-basic-props', 'runes-callbacks', 'runes-component-props-indexed'])(
  '%s resolves the same component from plain CSF and Svelte CSF',
  async (fixtureCase) => {
    vi.spyOn(process, 'cwd').mockReturnValue(join(fixturesDir, fixtureCase));
    const entry = entries.get(fixtureCase)!;
    const sveltePayload = await provider({ entry });
    const plainPayload = await provider({
      entry: { ...entry, importPath: './input.stories.ts' },
    });
    expect(plainPayload?.argTypes).toEqual(sveltePayload?.argTypes);
    expect(plainPayload?.name).toEqual(sveltePayload?.name);
    expect(plainPayload?.error).toBeUndefined();
  }
);

it('every parity marker has its legacy and server argTypes baselines', () => {
  for (const fixtureCase of fixtureCases) {
    for (const fileName of ['argtypes.snapshot', 'osa-argtypes.snapshot']) {
      expect(
        existsSync(join(fixturesDir, fixtureCase, fileName)),
        `${fixtureCase}/${fileName}`
      ).toBe(true);
    }
  }
});

describe('svelte server-side argTypes hold the legacy baseline', () => {
  for (const fixtureCase of fixtureCases) {
    it(fixtureCase, () => {
      expectCurrentOrBetter({
        kind: 'argTypes',
        baseline: parseArgTypesSnapshot(
          readFixtureFile(fixtureCase, 'argtypes.snapshot'),
          `${fixtureCase}/argtypes.snapshot`
        ),
        candidate: parseArgTypesSnapshot(
          readFixtureFile(fixtureCase, 'osa-argtypes.snapshot'),
          `${fixtureCase}/osa-argtypes.snapshot`
        ),
        legacyBaseline: true,
      });
    });
  }
});

it('preserves component argTypes and description through a plain CSF barrel import', async () => {
  vi.spyOn(process, 'cwd').mockReturnValue(join(fixturesDir, 'runes-basic-props'));
  const entry = entries.get('runes-basic-props')!;
  const direct = await provider({ entry });
  const barrel = await provider({ entry: { ...entry, importPath: './barrel.stories.ts' } });

  expect(Object.keys(direct?.argTypes ?? {})).not.toHaveLength(0);
  expect(barrel?.argTypes).toEqual(direct?.argTypes);
  expect(barrel?.description).toEqual(direct?.description);
  expect(barrel?.name).toEqual(direct?.name);
  expect(barrel?.error).toBeUndefined();
});
