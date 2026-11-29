import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

import {
  findConfigFile,
  getFrameworkPackageName,
  loadMainConfig,
  normalizeAddonName,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import { gte, minVersion, validRange } from 'semver';

import type { Fix } from '../types.ts';
import {
  RN_FRAMEWORK_PACKAGE,
  RN_STORYBOOK_DIR,
} from '../../../../../core/src/shared/constants/config-folder.ts';

const SIBLING_CONFIG_DIR: Record<string, string> = {
  '.storybook': RN_STORYBOOK_DIR,
  [RN_STORYBOOK_DIR]: '.storybook',
};

/** On-device addons that `@storybook/react-native` provides itself from this version. */
export const BUILT_IN_ONDEVICE_ADDONS_SINCE = '11.0.0-next.5';

export const BUILT_IN_ONDEVICE_ADDONS = [
  '@storybook/addon-ondevice-actions',
  '@storybook/addon-ondevice-backgrounds',
  '@storybook/addon-ondevice-controls',
] as const;

// `addons` is still read here because `rn-ondevice-addons-to-device-addons` may rename it in the
// same run, after this fix's check.
const ADDON_FIELDS = ['deviceAddons', 'addons'] as const;

type AddonEntry = NonNullable<StorybookConfigRaw['addons']>[number];

export interface RnRemoveBuiltInOndeviceAddonsResult {
  /** Main configs that list a built-in addon, and the addons they list. */
  targets: { mainConfigPath: string; addons: string[] }[];
  /** Installed addon packages that nothing imports any more. */
  dependencies: string[];
  /** Installed addon packages a preview file still imports, so they are kept. */
  keptDependencies: string[];
}

const isBuiltIn = (name: string | undefined): name is (typeof BUILT_IN_ONDEVICE_ADDONS)[number] =>
  !!name && (BUILT_IN_ONDEVICE_ADDONS as readonly string[]).includes(name);

const listedBuiltInAddons = (config: StorybookConfigRaw): string[] => {
  const names = ADDON_FIELDS.flatMap((field) => {
    const entries = (config as unknown as Record<string, unknown>)[field];
    return Array.isArray(entries)
      ? entries.map((entry) => normalizeAddonName(entry as AddonEntry))
      : [];
  });
  return [...new Set(names.filter(isBuiltIn))];
};

// A version range such as `^11.0.0` or `11.0.0-next.5`. Anything else (a dist-tag, `workspace:*`,
// a file path) can't be compared, so the project is left alone.
const providesBuiltInAddons = (versionSpec: string | undefined): boolean => {
  if (!versionSpec || !validRange(versionSpec)) {
    return false;
  }
  const min = minVersion(versionSpec);
  return min !== null && gte(min, BUILT_IN_ONDEVICE_ADDONS_SINCE);
};

// `@storybook/react-native` registers Actions, Backgrounds and Controls itself, so the packages that
// used to provide them are deprecated stubs.
export const rnRemoveBuiltInOndeviceAddons: Fix<RnRemoveBuiltInOndeviceAddonsResult> = {
  id: 'rn-remove-built-in-ondevice-addons',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#react-native-actions-backgrounds-and-controls-are-built-in',

  async check({ mainConfig, packageManager, configDir, mainConfigPath, files }) {
    const dependencies = packageManager.getAllDependencies();
    if (!providesBuiltInAddons(dependencies[RN_FRAMEWORK_PACKAGE])) {
      return null;
    }

    const configDirs: string[] = [];
    if (configDir) {
      const absConfigDir = resolve(configDir);
      const siblingName = SIBLING_CONFIG_DIR[basename(absConfigDir)];
      const siblingDir = siblingName && join(dirname(absConfigDir), siblingName);
      configDirs.push(absConfigDir);
      if (siblingDir && existsSync(siblingDir)) {
        configDirs.push(siblingDir);
      }
    } else if (mainConfigPath) {
      configDirs.push(dirname(resolve(mainConfigPath)));
    }

    const targets: RnRemoveBuiltInOndeviceAddonsResult['targets'] = [];
    const rnConfigDirs: string[] = [];

    for (const dir of configDirs) {
      const mainPath = findConfigFile('main', dir) ?? (configDir ? undefined : mainConfigPath);
      if (!mainPath) {
        continue;
      }

      let config = mainConfig;
      if (!mainConfigPath || resolve(mainConfigPath) !== resolve(mainPath)) {
        try {
          config = (await loadMainConfig({ configDir: dir })) as StorybookConfigRaw;
        } catch (e) {
          logger.debug(
            `Failed to load Storybook main config at ${dir}: ${e instanceof Error ? e.message : String(e)}`
          );
          continue;
        }
      }

      // `@storybook/react-native-web-vite` mains are web mains with no on-device addons.
      if (getFrameworkPackageName(config, dirname(mainPath)) !== RN_FRAMEWORK_PACKAGE) {
        continue;
      }
      rnConfigDirs.push(dir);

      const addons = listedBuiltInAddons(config);
      if (addons.length > 0) {
        targets.push({ mainConfigPath: mainPath, addons });
      }
    }

    // Without a React Native main config, the installed packages may belong to something else.
    if (rnConfigDirs.length === 0) {
      return null;
    }

    const installed = BUILT_IN_ONDEVICE_ADDONS.filter((name) => dependencies[name]);

    // A preview can still import from a stub, such as `withBackgrounds`, which now does nothing.
    const previewSources = await Promise.all(
      rnConfigDirs.map(async (dir) => {
        const previewPath = findConfigFile('preview', dir);
        return previewPath ? files.read(previewPath).catch(() => '') : '';
      })
    );
    const imported = (name: string) =>
      previewSources.some((source) => new RegExp(`['"]${name}(/[^'"]*)?['"]`).test(source));

    const keptDependencies = installed.filter(imported);
    const removable = installed.filter((name) => !imported(name));

    if (targets.length === 0 && removable.length === 0) {
      return null;
    }

    return { targets, dependencies: removable, keptDependencies };
  },

  prompt(result) {
    const { dependencies = [], keptDependencies = [] } = result ?? {};
    const lines = [
      'Actions, Backgrounds and Controls are built into `@storybook/react-native`. Removing their on-device addons from your React Native Storybook config' +
        (dependencies.length > 0 ? ' and uninstalling them.' : '.'),
    ];
    if (keptDependencies.length > 0) {
      lines.push(
        `Keeping ${keptDependencies.map((name: string) => `\`${name}\``).join(', ')} because your preview still imports it. Remove that import (for example \`withBackgrounds\`, which no longer does anything) and uninstall the package.`
      );
    }
    return lines.join('\n\n');
  },

  async run({ result, files, packageManager }) {
    for (const { mainConfigPath } of result.targets) {
      await files.editConfig(mainConfigPath, (main) => {
        for (const field of ADDON_FIELDS) {
          // `getNamesFromPath` reads one name per element, so the indexes match the array.
          const indexes = (main.getNamesFromPath([field]) ?? []).flatMap((name, index) =>
            isBuiltIn(normalizeAddonName(name)) ? [index] : []
          );
          // From the last, so the indexes before it still address the same entries.
          indexes.reverse().forEach((index) => main.remove([field, index]));
        }
      });
    }

    if (result.dependencies.length > 0) {
      await packageManager.removeDependencies(result.dependencies);
    }
  },
};
