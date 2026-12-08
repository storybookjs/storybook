import { getDocgenTypeScriptOptions, loadPreviewOrConfigFile } from 'storybook/internal/common';
import { once } from 'storybook/internal/node-logger';
import type {
  DocgenProviderDescriptor,
  IndexEntry,
  Options,
  PresetPropertyFn,
  StorybookConfigRaw,
} from 'storybook/internal/types';

import { fileURLToPath } from 'node:url';

import type { WebComponentsFrameworkOptions } from '../types.ts';
import type { WebComponentsDocgenOptions } from './component-docgen/build-docgen.ts';
import { resolveManifestPaths } from './component-docgen/config/resolve-manifest-paths.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';

export const experimental_docgenProvider = async (
  existing: DocgenProviderDescriptor[] = [],
  options: Options
): Promise<DocgenProviderDescriptor[]> => {
  const frameworkOptions =
    (await options.presets.apply<WebComponentsFrameworkOptions | null | undefined>(
      'frameworkOptions'
    )) ?? {};

  const { tsconfig, programRoots } = await getDocgenTypeScriptOptions(options);
  if (programRoots === 'full') {
    once.warn(
      "Web Components docgen treats `typescript.docgenTsconfig: 'full'` as 'auto': its generator analyses every file it is given, for every tag."
    );
  }
  const descriptor: DocgenProviderDescriptor<WebComponentsDocgenOptions> = {
    moduleSpecifier: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
    options: {
      manifestPaths: resolveManifestPaths(options.configDir, frameworkOptions),
      previewFilePath: loadPreviewOrConfigFile({ configDir: options.configDir }),
      tsconfig,
    },
  };

  return [...existing, descriptor];
};

export const experimental_manifests: PresetPropertyFn<
  'experimental_manifests',
  StorybookConfigRaw,
  { manifestEntries: IndexEntry[]; watch: boolean }
> = async (existingManifests = {}, options) => {
  const features = await options.presets.apply('features', {});

  if (!features?.docgenServer || !features?.componentsManifest) {
    return existingManifests;
  }

  return {
    ...existingManifests,
    components: {
      v: 0,
      components: {},
      meta: { docgen: 'custom-elements-manifest', durationMs: 0 },
    },
  };
};
