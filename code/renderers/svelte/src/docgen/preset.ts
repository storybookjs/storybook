import { fileURLToPath } from 'node:url';

import { getDocgenTypeScriptOptions } from 'storybook/internal/common';
import type {
  DocgenProviderDescriptor,
  IndexEntry,
  Options,
  PresetPropertyFn,
  StorybookConfigRaw,
} from 'storybook/internal/types';

import type { SvelteDocgenOptions } from './docgen-worker.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';

export const experimental_docgenProvider = async (
  existing: DocgenProviderDescriptor[] = [],
  options?: Options
): Promise<DocgenProviderDescriptor[]> => {
  const { tsconfig, previewFile, storyFiles } = options
    ? await getDocgenTypeScriptOptions(options)
    : {};
  const descriptor: DocgenProviderDescriptor<SvelteDocgenOptions> = {
    moduleSpecifier: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
    options: { tsconfig, previewFile, storyFiles },
  };
  return [...existing, descriptor];
};

export const experimental_manifests: PresetPropertyFn<
  'experimental_manifests',
  StorybookConfigRaw,
  { manifestEntries: IndexEntry[]; watch: boolean }
> = async (existingManifests = {}, options) => {
  const features = await options.presets.apply('features', {});

  if (!features?.docgenServer) {
    return existingManifests;
  }

  return {
    ...existingManifests,
    components: {
      v: 0,
      components: {},
      meta: { docgen: 'svelte2tsx', durationMs: 0 },
    },
  };
};
