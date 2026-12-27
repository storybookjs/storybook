import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { Feature } from 'storybook/internal/types';

import nuxtGenerator from './index.ts';
import { loadNuxtConfig } from './loadNuxtConfig.ts';

vi.mock('./loadNuxtConfig.ts');

const configure = (docs = true) =>
  nuxtGenerator.configure(
    { runPackageCommand: vi.fn() } as any,
    { features: new Set(docs ? [Feature.DOCS] : []) } as any
  );

describe('Nuxt generator', () => {
  it.each([
    ['app', 'app/components'],
    ['.', 'components'],
    ['src/client', 'src/client/components'],
    ['../outside', 'components'],
  ])('uses matching template and story paths for srcDir %s', async (srcDir, components) => {
    vi.mocked(loadNuxtConfig).mockResolvedValueOnce({ srcDir: join(process.cwd(), srcDir) });

    const options = await configure();

    expect(options.componentsDestinationPath).toBe(`./${components}`);
    expect(options.extraMain.stories).toEqual([
      `../${components}/**/*.mdx`,
      `../${components}/**/*.stories.@(js|jsx|ts|tsx|mdx)`,
    ]);
  });

  it('keeps the root layout when config loading fails and omits MDX without docs', async () => {
    vi.mocked(loadNuxtConfig).mockRejectedValueOnce(new Error('Nuxt is not installed'));

    const options = await configure(false);

    expect(options.componentsDestinationPath).toBe('./components');
    expect(options.extraMain.stories).toEqual(['../components/**/*.stories.@(js|jsx|ts|tsx|mdx)']);
  });
});
