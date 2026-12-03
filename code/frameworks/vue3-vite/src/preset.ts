import {
  getTypeScriptForDocgenError,
  isDocgenServerDisabledInMainConfig,
} from 'storybook/internal/common';
import { deprecate, once } from 'storybook/internal/node-logger';
import type { PresetProperty } from 'storybook/internal/types';

import type { Plugin } from 'vite';

import {
  VUE_COMPONENT_META,
  VUE_BUILDER_DOCGEN_DEPRECATION,
  VUE_DOCGEN_TSCONFIG_IGNORED,
  resolveDocgenContext,
} from './docgen/options.ts';
import { type VueDocgenEngine, vueComponentMeta } from './plugins/vue-component-meta.ts';
import { vueDocgen } from './plugins/vue-docgen.ts';
import { templateCompilation } from './plugins/vue-template.ts';
import type { StorybookConfig } from './types.ts';

export const core: PresetProperty<'core'> = {
  builder: import.meta.resolve('@storybook/builder-vite'),
  renderer: import.meta.resolve('@storybook/vue3/preset'),
};

export const viteFinal: StorybookConfig['viteFinal'] = async (config, options) => {
  const plugins: Plugin[] = [await templateCompilation()];

  const { docgen, docgenServerActive } = await resolveDocgenContext(options);

  if (
    docgenServerActive &&
    docgen !== false &&
    docgen.tsconfig &&
    !(await options.presets.apply('typescript', {}))?.docgenTsconfig
  ) {
    once.warn(VUE_DOCGEN_TSCONFIG_IGNORED);
  }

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
