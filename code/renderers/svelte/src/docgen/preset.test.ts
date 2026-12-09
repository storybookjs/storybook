// @vitest-environment node
import type { DocgenProviderDescriptor, Options } from 'storybook/internal/types';

import { describe, expect, it } from 'vitest';

import { experimental_docgenProvider, experimental_manifests } from './preset.ts';

const EXISTING: DocgenProviderDescriptor[] = [{ moduleSpecifier: '/addon/docgen-worker.js' }];

const optionsWith = (features: Record<string, unknown>): Options =>
  ({
    presets: { apply: async (key: string) => (key === 'features' ? features : undefined) },
  }) as Options;

describe('experimental_docgenProvider', () => {
  it('appends the Svelte docgen worker after existing descriptors', async () => {
    await expect(experimental_docgenProvider(EXISTING)).resolves.toEqual([
      EXISTING[0],
      {
        moduleSpecifier: expect.stringMatching(/svelte[\\/]dist[\\/]docgen[\\/]docgen-worker\.js$/),
        options: { tsconfig: undefined },
        storyComponents: true,
      },
    ]);
  });

  it('gives the worker the docgen tsconfig, resolved from the config directory', async () => {
    const options = {
      configDir: '/project/.storybook',
      presets: {
        apply: async (key: string) =>
          key === 'typescript' ? { docgenTsconfig: '../tsconfig.docgen.json' } : undefined,
      },
    } as unknown as Options;

    const [descriptor] = await experimental_docgenProvider([], options);

    expect(descriptor.options).toEqual({ tsconfig: '/project/tsconfig.docgen.json' });
  });
});

describe('experimental_manifests', () => {
  it.each([
    { name: 'docgen server off', features: { componentsManifest: true }, expected: {} },
    {
      name: 'both on',
      features: { docgenServer: true, componentsManifest: true },
      expected: {
        components: { v: 0, components: {}, meta: { docgen: 'svelte2tsx', durationMs: 0 } },
      },
    },
  ])('$name', async ({ features, expected }) => {
    await expect(experimental_manifests({}, optionsWith(features) as never)).resolves.toEqual(
      expected
    );
  });
});
