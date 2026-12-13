import { describe, expect, it } from 'vitest';

import { filterOptimizeDepsForFramework } from './optimize-deps.ts';

describe('filterOptimizeDepsForFramework', () => {
  const include = [
    '@storybook/addon-docs',
    '@storybook/addon-docs/blocks',
    '@storybook/addon-docs > @mdx-js/react',
    '@storybook/addon-docs > @storybook/react-dom-shim',
    'react-dom/client',
    'react/jsx-runtime',
    'react',
    'react-dom/test-utils',
    'preact',
    'preact/compat/jsx-runtime',
  ];

  it('drops React-only entries for Preact frameworks', () => {
    expect(filterOptimizeDepsForFramework('@storybook/preact-vite', include)).toEqual([
      '@storybook/addon-docs',
      '@storybook/addon-docs/blocks',
      '@storybook/addon-docs > @mdx-js/react',
      'preact',
      'preact/compat/jsx-runtime',
    ]);
  });

  it('keeps every entry for React frameworks', () => {
    expect(filterOptimizeDepsForFramework('@storybook/react-vite', include)).toEqual(include);
    expect(filterOptimizeDepsForFramework('@storybook/nextjs-vite', include)).toEqual(include);
  });

  it('keeps every entry when the framework is unknown', () => {
    expect(filterOptimizeDepsForFramework(undefined, include)).toEqual(include);
    expect(filterOptimizeDepsForFramework('@storybook/preact-vite', undefined)).toBeUndefined();
  });
});
