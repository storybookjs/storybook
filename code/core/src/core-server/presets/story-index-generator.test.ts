import { join } from 'node:path';

import { beforeEach, expect, it, vi } from 'vitest';

import type { Options } from 'storybook/internal/types';

let commonPreset: typeof import('./common-preset.ts');

beforeEach(async () => {
  // The generator is module state, so each test needs a fresh `common-preset` instance.
  vi.resetModules();
  commonPreset = await import('./common-preset.ts');
});

it.each([
  { disableAutoDocs: false, expected: ['docs', 'story'] },
  { disableAutoDocs: true, expected: ['story'] },
])(
  'indexes $expected entries when disableAutoDocs is $disableAutoDocs',
  async ({ disableAutoDocs, expected }) => {
    const values: Record<string, unknown> = {
      stories: ['./B.stories.ts'],
      experimental_indexers: [commonPreset.csfIndexer],
      docs: {},
      features: {},
    };
    const options = {
      configDir: join(import.meta.dirname, '../utils/__mockdata__/src'),
      build: { test: { disableAutoDocs } },
      presets: { apply: async (key: string, fallback?: unknown) => values[key] ?? fallback },
    } as unknown as Options;

    const generator = await commonPreset.storyIndexGenerator(undefined as never, options);
    const { entries } = await generator!.getIndex();

    expect(Object.values(entries).map(({ type }) => type)).toEqual(expected);
  }
);
