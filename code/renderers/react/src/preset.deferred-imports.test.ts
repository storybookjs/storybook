import { expect, test, vi } from 'vitest';

// Every command imports the preset, so docgen must load only when its hooks run.
// A factory that throws is the only way to fail on import; `spy: true` mocks still load the module.
vi.mock('./componentManifest/generator.ts', () => {
  throw new Error('the manifests generator must load only when experimental_manifests runs');
});
vi.mock('./enrichCsf.ts', () => {
  throw new Error('enrichCsf must load only when experimental_enrichCsf runs');
});
vi.mock('./docgen/build-story-docs.ts', () => {
  throw new Error('build-story-docs must load only when story docs are extracted');
});

test('loads the React preset without its docgen modules', async () => {
  await expect(import('./preset.ts')).resolves.toBeDefined();
});
