// https://storybook.js.org/docs/react/addons/writing-presets
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { PresetProperty } from 'storybook/internal/types';

import type { StorybookConfigVite } from '@storybook/builder-vite';
import { viteFinal as reactViteFinal } from '@storybook/react-vite/preset';

import * as verkit from 'verkit';

import { normalizePostCssConfig } from './find-postcss-config.ts';
import type { FrameworkOptions } from './types.ts';
import { getNextjsVersion } from './utils.ts';

export const core: PresetProperty<'core'> = {
  builder: import.meta.resolve('@storybook/builder-vite'),
  renderer: import.meta.resolve('@storybook/react/preset'),
};

export const previewAnnotations: PresetProperty<'previewAnnotations'> = (entry = []) => {
  const annotations = [
    ...entry,
    fileURLToPath(import.meta.resolve('@storybook/nextjs-vite/preview')),
  ];

  const nextjsVersion = getNextjsVersion();
  const isNext16orNewer = verkit.isGreaterThanOrEqual(nextjsVersion, '16.0.0');

  // TODO: Remove this once we only support Next.js v16 and above
  if (!isNext16orNewer) {
    annotations.push(fileURLToPath(import.meta.resolve('@storybook/nextjs-vite/config/preview')));
  }

  return annotations;
};

export const optimizeViteDeps = [
  '@storybook/nextjs-vite/link.mock',
  '@storybook/nextjs-vite/navigation.mock',
  '@storybook/nextjs-vite/router.mock',
  'styled-jsx',
  'styled-jsx/style',
  '@storybook/nextjs-vite > styled-jsx',
  '@storybook/nextjs-vite > styled-jsx/style',
  '@opentelemetry/api',
];

export const viteFinal: StorybookConfigVite['viteFinal'] = async (config, options) => {
  const reactConfig = await reactViteFinal(config, options);

  const inlineOptions = config.css?.postcss;
  const searchPath = typeof inlineOptions === 'string' ? inlineOptions : config.root;

  if (searchPath) {
    await normalizePostCssConfig(searchPath);
  }

  const [{ nextConfigPath, image = {} }, features] = await Promise.all([
    options.presets.apply<FrameworkOptions>('frameworkOptions'),
    options.presets.apply('features', {}, options),
  ]);

  const nextDir = nextConfigPath ? dirname(nextConfigPath) : undefined;

  // Imported here, not at the top: every command that loads the config imports this preset, and
  // the plugin loads `next`.
  const { default: vitePluginStorybookNextjs } = await import('vite-plugin-storybook-nextjs');
  const vitePluginOptions = {
    image,
    dir: nextDir,
    ...(features?.experimentalRSC && {
      jsxRuntime: {
        jsxRuntime: fileURLToPath(import.meta.resolve('@storybook/nextjs-vite/rsc/jsx-runtime')),
        jsxDevRuntime: fileURLToPath(
          import.meta.resolve('@storybook/nextjs-vite/rsc/jsx-dev-runtime')
        ),
      },
    }),
  };

  return {
    ...reactConfig,
    resolve: {
      ...(reactConfig?.resolve ?? {}),
      alias: {
        ...(reactConfig?.resolve?.alias ?? {}),
        'styled-jsx': dirname(fileURLToPath(import.meta.resolve('styled-jsx/package.json'))),
        'styled-jsx/style': fileURLToPath(import.meta.resolve('styled-jsx/style')),
        'styled-jsx/style.js': fileURLToPath(import.meta.resolve('styled-jsx/style')),
      },
    },
    plugins: [...(reactConfig?.plugins ?? []), vitePluginStorybookNextjs(vitePluginOptions)],
  };
};
