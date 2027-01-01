import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { ProjectType } from 'storybook/internal/cli';
import { logger } from 'storybook/internal/node-logger';
import {
  Feature,
  SupportedBuilder,
  SupportedFramework,
  SupportedRenderer,
} from 'storybook/internal/types';

import { defineGeneratorModule } from '../modules/GeneratorModule.ts';

export default defineGeneratorModule({
  metadata: {
    projectType: ProjectType.NUXT,
    renderer: SupportedRenderer.VUE3,
    framework: SupportedFramework.NUXT,
    builderOverride: SupportedBuilder.VITE,
  },
  configure: async (packageManager, context) => {
    // Nuxt 4 moved source into app/, Nuxt 3 keeps it at the root. Emit both globs: a glob for a
    // missing directory matches nothing, so no Nuxt version parsing is needed.
    const extraStories = context.features.has(Feature.DOCS)
      ? ['../components/**/*.mdx', '../app/components/**/*.mdx']
      : [];
    extraStories.push(
      '../components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
      '../app/components/**/*.stories.@(js|jsx|ts|tsx|mdx)'
    );

    // Same existsSync pattern as the NEXTJS generator: point copied components at app/components
    // when an app/ dir is present (Nuxt 4), otherwise keep the Nuxt 3 root components path.
    const componentsDestinationPath = existsSync(join(process.cwd(), 'app'))
      ? './app/components'
      : './components';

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
      componentsDestinationPath,
      extraMain: {
        stories: extraStories,
      },
    };
  },
});
