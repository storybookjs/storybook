import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

import { ProjectType } from 'storybook/internal/cli';
import { logger } from 'storybook/internal/node-logger';
import {
  Feature,
  SupportedBuilder,
  SupportedFramework,
  SupportedRenderer,
} from 'storybook/internal/types';

import { join, relative } from 'pathe';

import { defineGeneratorModule } from '../modules/GeneratorModule.ts';

async function resolveComponentsDir(cwd: string) {
  let kit: string;
  try {
    const project = createRequire(join(cwd, 'package.json'));
    // Resolve Kit from Nuxt itself, including with isolated package managers.
    kit = createRequire(project.resolve('nuxt/package.json')).resolve('@nuxt/kit');
  } catch {
    // Dependencies may not be installed yet.
    const useApp =
      existsSync(join(cwd, 'app')) &&
      (existsSync(join(cwd, 'app/components')) || !existsSync(join(cwd, 'components')));
    return useApp ? 'app/components' : 'components';
  }

  const { loadNuxtConfig } = await import(pathToFileURL(kit).href);
  const { srcDir } = await loadNuxtConfig({ cwd });
  const dir = relative(cwd, srcDir);
  return dir === 'app' ? 'app/components' : 'components';
}

export default defineGeneratorModule({
  metadata: {
    projectType: ProjectType.NUXT,
    renderer: SupportedRenderer.VUE3,
    framework: SupportedFramework.NUXT,
    builderOverride: SupportedBuilder.VITE,
  },
  configure: async (packageManager, context) => {
    const cwd = process.cwd();
    const componentsDir = await resolveComponentsDir(cwd);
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
