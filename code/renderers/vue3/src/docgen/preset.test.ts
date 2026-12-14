import { describe, expect, it } from 'vitest';

import type { DocgenProviderDescriptor, Options } from 'storybook/internal/types';

import { experimental_docgenProvider, experimental_manifests } from './preset.ts';

const optionsWith = (features: Record<string, boolean> = {}): Options =>
  ({
    presets: {
      apply: async (key: string) => (key === 'features' ? features : {}),
    },
  }) as unknown as Options;

const existing: DocgenProviderDescriptor[] = [{ moduleSpecifier: '/addon/docgen-worker.js' }];
const docgenServerOn = { docgenServer: true };

describe('experimental_docgenProvider', () => {
  it('appends the renderer worker', async () => {
    const descriptors = await experimental_docgenProvider(existing);

    expect(descriptors).toHaveLength(2);
    expect(descriptors[0]).toBe(existing[0]);
    expect(descriptors[1].moduleSpecifier).toMatch(/docgen-worker\.js$/);
  });

  it('gives the worker the docgen tsconfig, resolved from the config directory', async () => {
    const options = {
      configDir: '/project/.storybook',
      presets: {
        apply: async (key: string) =>
          key === 'typescript' ? { docgenTsconfig: '../tsconfig.docgen.json' } : {},
      },
    } as unknown as Options;

    const [descriptor] = await experimental_docgenProvider([], options);

    expect(descriptor.options).toEqual({ tsconfig: '/project/tsconfig.docgen.json' });
  });
});

describe('experimental_manifests', () => {
  const manifests = (features?: Record<string, boolean>) =>
    experimental_manifests({}, optionsWith(features) as never);

  it('declares the server engine', async () => {
    await expect(manifests(docgenServerOn)).resolves.toEqual({
      components: {
        v: 0,
        components: {},
        meta: { docgen: 'vue-component-meta', durationMs: 0 },
      },
    });
  });

  it('contributes nothing when the docgen service is off', async () => {
    await expect(manifests()).resolves.toEqual({});
  });
});
