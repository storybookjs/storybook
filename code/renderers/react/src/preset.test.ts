import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { features, internal_docsPreviewAnnotations, optimizeViteDeps } from './preset.ts';

describe('optimizeViteDeps', () => {
  it('includes react-dom/client', () => {
    expect(optimizeViteDeps).toContain('react-dom/client');
  });

  it('includes react-dom/test-utils', () => {
    // react-dom/test-utils is dynamically imported via `await import('react-dom/test-utils')`
    // in act-compat.ts. Vite's static analyzer does not pre-bundle dynamic imports,
    // so it must be listed explicitly in optimizeViteDeps.
    // If this test fails, add 'react-dom/test-utils' back to the optimizeViteDeps array in preset.ts.
    expect(optimizeViteDeps).toContain('react-dom/test-utils');
  });

  it('includes react', () => {
    // Rationale for this entry lives on the optimizeViteDeps array in preset.ts.
    // If this test fails, add 'react' back to the optimizeViteDeps array in preset.ts.
    expect(optimizeViteDeps).toContain('react');
  });

  it('includes react/jsx-runtime', () => {
    // Plugins such as vite-plugin-svgr emit `react/jsx-runtime` imports while transforming non-JS
    // files. The dependency scan does not run those transforms, so the import is only found
    // mid-run and a second copy of React gets loaded.
    // If this test fails, add 'react/jsx-runtime' back to the optimizeViteDeps array in preset.ts.
    expect(optimizeViteDeps).toContain('react/jsx-runtime');
  });
});

describe('features', () => {
  const applyFeatures = features as (existing: unknown) => Promise<Record<string, unknown>>;

  it('turns component manifests on by default', async () => {
    expect(await applyFeatures({})).toMatchObject({ componentsManifest: true });
  });

  it('keeps other feature defaults from earlier presets', async () => {
    expect(await applyFeatures({ controls: true })).toMatchObject({
      controls: true,
      componentsManifest: true,
    });
  });
});

describe('internal_docsPreviewAnnotations', () => {
  const optionsWithDocs = (docs: object) =>
    ({ presets: { apply: async (name: string) => (name === 'docs' ? docs : {}) } }) as Options;
  const entryNames = (entries: string[]) => entries.map((entry) => entry.replace(/.*[\\/]/, ''));

  it('lists the argTypes entry, and the docs entry of a project with docs', async () => {
    const withDocs = await internal_docsPreviewAnnotations(
      [],
      optionsWithDocs({ defaultName: 'Docs' })
    );
    const withoutDocs = await internal_docsPreviewAnnotations([], optionsWithDocs({}));

    expect(entryNames(withDocs)).toEqual(['entry-preview-argtypes.js', 'entry-preview-docs.js']);
    expect(entryNames(withoutDocs)).toEqual(['entry-preview-argtypes.js']);
  });
});
