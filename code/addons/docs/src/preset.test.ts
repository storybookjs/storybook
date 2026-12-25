import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { docs, optimizeViteDeps } from './preset.ts';

const optionsWithResolvedReact = (resolvedReact: Record<string, string>) =>
  ({
    presets: {
      apply: async (key: string) => (key === 'resolvedReact' ? resolvedReact : undefined),
    },
  }) as unknown as Options;

describe('optimizeViteDeps', () => {
  it('pre-bundles the React entries when React is the resolved implementation', async () => {
    const deps = await optimizeViteDeps(
      [],
      optionsWithResolvedReact({
        react: '/repo/node_modules/react',
        reactDom: '/repo/node_modules/react-dom',
      })
    );

    expect(deps).toEqual(
      expect.arrayContaining(['react', 'react/jsx-runtime', 'react-dom/client'])
    );
  });

  it('keeps the React entries when resolvedReact is not set', async () => {
    const deps = await optimizeViteDeps([], optionsWithResolvedReact({}));

    expect(deps).toEqual(
      expect.arrayContaining(['react', 'react/jsx-runtime', 'react-dom/client'])
    );
  });

  it('drops the React entries when resolvedReact is preact/compat', async () => {
    // A Preact project without React installed cannot resolve these in Vite's dependency
    // optimizer, so every run warned about them (#36686). Addon-docs' own entries resolve
    // through its dependencies and stay.
    const deps = await optimizeViteDeps(
      ['existing-entry'],
      optionsWithResolvedReact({ react: 'preact/compat', reactDom: 'preact/compat' })
    );

    expect(deps).toEqual([
      'existing-entry',
      '@storybook/addon-docs',
      '@storybook/addon-docs/blocks',
      '@storybook/addon-docs > @mdx-js/react',
    ]);
  });
});

describe('docs', () => {
  it('returns an empty object when autodocs is disabled for a test build', () => {
    const result = docs({ defaultName: 'Docs' }, {
      build: { test: { disableAutoDocs: true } },
    } as Parameters<typeof docs>[1]);

    expect(result).toEqual({});
  });
});
