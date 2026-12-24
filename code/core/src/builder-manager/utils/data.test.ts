import { beforeEach, expect, it, vi } from 'vitest';

import type { Options, Ref } from 'storybook/internal/types';

import * as pkg from 'empathic/package';

import { executor, getConfig } from '../index.ts';
import { getData } from './data.ts';
import { readTemplate } from './template.ts';

vi.mock('../index.ts', { spy: true });
vi.mock('./template.ts', { spy: true });
vi.mock('empathic/package', { spy: true });

const optionsWithRefs = (refs: () => Record<string, Ref>) =>
  ({
    configDir: 'storybook-get-data-config-dir',
    presets: {
      apply: async (name: string, initial?: unknown) =>
        name === 'refs' ? refs() : (initial ?? ''),
    },
  }) as unknown as Options;

beforeEach(() => {
  vi.mocked(executor.get).mockResolvedValue(vi.fn());
  vi.mocked(getConfig).mockResolvedValue({ outdir: '/sb-addons', entryPoints: [] });
  vi.mocked(readTemplate).mockResolvedValue('');
  // Without a package.json there are no auto-refs, so only the `refs` below exist.
  vi.mocked(pkg.up).mockReturnValue(undefined);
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
