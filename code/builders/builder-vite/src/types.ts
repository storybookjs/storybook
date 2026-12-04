import type { Builder, Options, PresetValue } from 'storybook/internal/types';

import type { InlineConfig, UserConfig } from 'vite';

// Storybook's Stats are optional Webpack related property
type ViteStats = {
  toJson: () => any;
};

export type ViteBuilder = Builder<UserConfig, ViteStats>;

export type ViteFinal = (
  config: InlineConfig,
  options: Options
) => InlineConfig | Promise<InlineConfig>;

export type StorybookConfigVite = {
  viteFinal?: ViteFinal;
  /**
   * Import every story file and the project's preview file through these modules. Each exports
   * `importModule`, typed as `ImportModule` from `storybook/internal/types`. Entries are absolute
   * paths, `file:` URLs or package specifiers.
   *
   * Entries add up across presets. The last entry is asked first, and its `importFn` asks the entry
   * before it. In Addon Vitest only the preview file goes through them.
   *
   * @example
   *
   * ```ts
   * export const internal_moduleImporters = (entries: string[] = []) => [
   *   ...entries,
   *   fileURLToPath(import.meta.resolve('./importer.js')),
   * ];
   * ```
   */
  internal_moduleImporters?: PresetValue<string[]>;
};

export type BuilderOptions = {
  /**
   * Path to `vite.config` file, relative to `process.cwd()`.
   *
   * Set to `null` to not load any Vite config file. Use this to keep a config file that
   * Storybook's auto-discovery does not see unloaded, and to silence the matching warning.
   */
  viteConfigPath?: string | null;
  /**
   * How Vite loads the config file. Equivalent to Vite's `--configLoader` CLI flag and the
   * `configLoader` option of `loadConfigFromFile`.
   *
   * Requires Vite 6.1.0 or higher. On older Vite versions this option is silently ignored.
   */
  configLoader?: 'bundle' | 'runner' | 'native';
};
