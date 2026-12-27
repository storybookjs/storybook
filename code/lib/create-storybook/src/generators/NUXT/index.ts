import { ProjectType } from 'storybook/internal/cli';
import { logger } from 'storybook/internal/node-logger';
import {
  Feature,
  SupportedBuilder,
  SupportedFramework,
  SupportedRenderer,
} from 'storybook/internal/types';

import { isAbsolute, join, relative } from 'pathe';

import { defineGeneratorModule } from '../modules/GeneratorModule.ts';
import { loadNuxtConfig } from './loadNuxtConfig.ts';

async function getComponentsDir(cwd: string) {
  try {
    // Nuxt resolves both the app/ layout and projects that retain the legacy layout.
    const { srcDir } = await loadNuxtConfig(cwd);
    const dir = relative(cwd, srcDir);
    if (!isAbsolute(dir) && dir !== '..' && !dir.startsWith('../')) {
      return join(dir, 'components');
    }
  } catch (error) {
    logger.warn(`Could not load the Nuxt configuration, using ./components for stories: ${error}`);
  }
  return 'components';
}

export default defineGeneratorModule({
  metadata: {
    projectType: ProjectType.NUXT,
    renderer: SupportedRenderer.VUE3,
    framework: SupportedFramework.NUXT,
    builderOverride: SupportedBuilder.VITE,
  },
  configure: async (packageManager, context) => {
    const componentsDir = await getComponentsDir(process.cwd());
    const extraStories = context.features.has(Feature.DOCS) ? [`../${componentsDir}/**/*.mdx`] : [];
    extraStories.push(`../${componentsDir}/**/*.stories.@(js|jsx|ts|tsx|mdx)`);

    // Nuxt requires special handling - always install dependencies even with skipInstall
    // This is handled here to ensure Nuxt modules work correctly
    logger.info(
      'Note: Nuxt requires dependency installation to configure modules. Dependencies will be installed even if --skip-install is specified.'
    );

    // Add nuxtjs/storybook to nuxt.config.js
    await packageManager.runPackageCommand({
      args: ['nuxi', 'module', 'add', '@nuxtjs/storybook', '--skipInstall'],
    });

    return {
      // CSF factories configs import the framework, which pnpm/PnP cannot resolve transitively.
      extraPackages: ['@nuxtjs/storybook', '@storybook-vue/nuxt'],
      installFrameworkPackages: false,
      componentsDestinationPath: `./${componentsDir}`,
      extraMain: {
        stories: extraStories,
      },
    };
  },
});
