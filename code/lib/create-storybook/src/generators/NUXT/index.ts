import { existsSync } from 'node:fs';

import { ProjectType } from 'storybook/internal/cli';
import { logger } from 'storybook/internal/node-logger';
import {
  Feature,
  SupportedBuilder,
  SupportedFramework,
  SupportedRenderer,
} from 'storybook/internal/types';

import { join } from 'pathe';

import { defineGeneratorModule } from '../modules/GeneratorModule.ts';

export default defineGeneratorModule({
  metadata: {
    projectType: ProjectType.NUXT,
    renderer: SupportedRenderer.VUE3,
    framework: SupportedFramework.NUXT,
    builderOverride: SupportedBuilder.VITE,
  },
  configure: async (packageManager, context) => {
    // Nuxt 4 resolves its default srcDir to <root>/app only when that folder exists, and falls
    // back to <root> otherwise (also covering Nuxt 3 with future.compatibilityVersion: 4).
    // Decide the layout once so globs and copied components always target the same directory
    // without logging empty-glob warnings for the inactive layout.
    const componentsDir = existsSync(join(process.cwd(), 'app')) ? 'app/components' : 'components';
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
