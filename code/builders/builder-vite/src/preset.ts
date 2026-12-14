import type { Options, PresetPropertyFn } from 'storybook/internal/types';

import type { PluginOption } from 'vite';

import { previewRuntimePath } from './utils/preview-runtime-path.ts';

// Every command that loads the config imports this preset, so it imports the plugins and the Vite
// config only inside the properties that use them.

export const optimizeViteDeps: string[] = [
  previewRuntimePath,
  // Imported by the project annotations virtual module, which the dependency scanner cannot read.
  'storybook/internal/preview-api/portable',
];

/**
 * Preset that provides the core Storybook Vite plugins shared between `@storybook/builder-vite` and
 * `@storybook/addon-vitest`.
 */
export async function viteCorePlugins(
  _: PluginOption[],
  options: Options
): Promise<PluginOption[]> {
  const { corePlugins } = await import('./core-plugins.ts');
  return corePlugins(options);
}

export const staticDirs: PresetPropertyFn<'staticDirs'> = async (values = [], options) => {
  // In dev mode Vite serves the public dir itself, after Storybook's `staticDirs` middleware.
  if (options.configType !== 'PRODUCTION') {
    return values;
  }

  const { resolveVitePublicDir } = await import('./vite-config.ts');
  const publicDir = await resolveVitePublicDir(options, 'build');
  return publicDir ? [...values, { from: publicDir, to: '/' }] : values;
};
