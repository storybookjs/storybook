import { beforeEach, expect, it, vi } from 'vitest';

import type { Options, Ref } from 'storybook/internal/types';

import { getData } from './data.ts';

// `data.ts` imports the builder, which imports `data.ts`.
vi.mock('../index.ts', () => ({
  executor: { get: async () => vi.fn() },
  getConfig: async () => ({}),
}));
vi.mock('./template.ts', () => ({ readTemplate: async () => '' }));
// Without a package.json there are no auto-refs, so only the `refs` below exist.
vi.mock('empathic/package', async (importOriginal) => ({
  ...(await importOriginal<typeof import('empathic/package')>()),
  up: () => undefined,
}));

const optionsWithRefs = (refs: () => Record<string, Ref>) =>
  ({
    configDir: 'storybook-get-data-config-dir',
    presets: {
      apply: async (name: string, initial?: unknown) =>
        name === 'refs' ? refs() : (initial ?? ''),
    },
  }) as unknown as Options;

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}));
});

it('resolves while a ref has not answered the check', async () => {
  const { refs } = await getData(
    optionsWithRefs(() => ({
      icons: { id: 'icons', title: 'Icons', url: 'https://example.com', version: '1.0.0' },
    }))
  );

  expect(await Promise.race([refs, 'pending'])).toBe('pending');
});

it('rejects when the refs config throws', async () => {
  const options = optionsWithRefs(() => {
    throw new Error('broken refs');
  });

  await expect(getData(options)).rejects.toThrow('broken refs');
});
