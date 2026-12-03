import {
  getProjectRoot,
  getTypeScriptForDocgenError,
  isDocgenServerDisabledInMainConfig,
} from 'storybook/internal/common';
import { deprecate, once } from 'storybook/internal/node-logger';
import type { PresetProperty } from 'storybook/internal/types';

import { existsSync } from 'node:fs';

import { join } from 'pathe';
import type { Plugin } from 'vite';

import {
  VUE_COMPONENT_META,
  VUE_BUILDER_DOCGEN_DEPRECATION,
  resolveDocgenContext,
  resolveDocgenOptions,
} from './docgen/options.ts';
import { type VueDocgenEngine, vueComponentMeta } from './plugins/vue-component-meta.ts';
import { vueDocgen } from './plugins/vue-docgen.ts';
import { templateCompilation } from './plugins/vue-template.ts';
import type { FrameworkOptions, StorybookConfig } from './types.ts';

export const core: PresetProperty<'core'> = {
  builder: import.meta.resolve('@storybook/builder-vite'),
  renderer: import.meta.resolve('@storybook/vue3/preset'),
};

/**
 * Server docgen reads `typescript.docgenTsconfig`. A `docgen.tsconfig` from Storybook 10 sets it, from
 * the project root as before, unless the main config sets `typescript.docgenTsconfig` itself.
 * Storybook 10 ignored a `docgen.tsconfig` that does not exist, so that one only warns.
 */
export const typescript: PresetProperty<'typescript'> = async (config, options) => {
  const frameworkOptions = await options.presets.apply<FrameworkOptions | null>('frameworkOptions');
  const docgen = resolveDocgenOptions(frameworkOptions?.docgen);
  if (config?.docgenTsconfig || !docgen || !docgen.tsconfig) {
    return config;
  }
  const docgenTsconfig = join(getProjectRoot(), docgen.tsconfig);
  if (!existsSync(docgenTsconfig)) {
    once.warn(
      `Server-side docgen ignores \`framework.options.docgen.tsconfig\`: ${docgenTsconfig} does not exist. Fix the path, relative to the project root, or remove it.`
    );
    return config;
  }
  return { ...config, docgenTsconfig };
};

export const viteFinal: StorybookConfig['viteFinal'] = async (config, options) => {
  const plugins: Plugin[] = [await templateCompilation()];

  const { docgen, docgenServerActive } = await resolveDocgenContext(options);

  // Test builds turn `docgenServer` off to skip docgen entirely, not to fall back to builder docgen.
  if (docgen !== false && !docgenServerActive && !options.build?.test?.disableDocgen) {
    if (await isDocgenServerDisabledInMainConfig(options)) {
      deprecate(VUE_BUILDER_DOCGEN_DEPRECATION);
    }
    const engine: VueDocgenEngine = await options.presets.apply('experimental_vueDocgenEngine');
    // vue-component-meta needs the compiler API; vue-docgen-api needs no TypeScript.
    const typescriptUsable = !getTypeScriptForDocgenError((specifier) =>
      import.meta.resolve(specifier)
    );
    if (docgen.plugin === VUE_COMPONENT_META && typescriptUsable) {
      plugins.push(await vueComponentMeta(engine, docgen.tsconfig));
    } else {
      plugins.push(await vueDocgen(engine));
    }
  }

  const { mergeConfig } = await import('vite');
  return mergeConfig(config, {
    plugins,
  });
};
