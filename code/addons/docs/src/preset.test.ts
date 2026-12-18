import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { optimizeViteDeps, viteFinal } from './preset.ts';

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

describe('viteFinal', () => {
  it('places the MDX plugin before other Vite pre plugins', async () => {
    const existingPlugin = { name: 'existing-pre-plugin', enforce: 'pre' as const };
    const options = {
      ...optionsWithResolvedReact({
        react: '/repo/node_modules/react',
        reactDom: '/repo/node_modules/react-dom',
        mdx: '/repo/node_modules/@mdx-js/react',
      }),
      csfPluginOptions: null,
    };

    const result = await viteFinal({ plugins: [existingPlugin] }, options);
    const plugins = result.plugins as Array<
      { name: string; enforce?: string } | Promise<{ name: string; enforce?: string }>
    >;

    expect(await plugins[0]).toMatchObject({ name: 'storybook:mdx-plugin', enforce: 'pre' });
    expect(plugins[1]).toMatchObject({ name: 'storybook:package-deduplication', enforce: 'pre' });
    expect(plugins[2]).toBe(existingPlugin);
  });
});
