import { normalizeAddonName } from 'storybook/internal/common';
import { type ConfigFile, loadConfig } from 'storybook/internal/csf-tools';

import {
  isGreaterThanOrEqual as gte,
  findMinimumForRange as minVersion,
  normalizeRange as validRange,
} from 'verkit';

import { findReactNativeMainConfigs } from '../helpers/react-native-main-configs.ts';
import type { CheckOptions, Fix } from '../types.ts';
import { RN_FRAMEWORK_PACKAGE } from '../../../../../core/src/shared/constants/config-folder.ts';

const BUILT_IN_SINCE = '11.0.0-next.5';

const BUILT_IN_ONDEVICE_ADDONS = [
  '@storybook/addon-ondevice-actions',
  '@storybook/addon-ondevice-backgrounds',
  '@storybook/addon-ondevice-controls',
];

// `rn-ondevice-addons-to-device-addons` may rename `addons` in the same run, after this fix's check.
const ADDON_FIELDS = ['deviceAddons', 'addons'] as const;

export interface RnRemoveBuiltInOndeviceAddonsResult {
  targets: { mainConfigPath: string }[];
}

// `getValue` reads only static values, so a spread, a condition or an import stays listed.
const entryName = (main: ConfigFile, path: [string, number]): string | undefined => {
  const entry = main.getValue(path);
  if (typeof entry === 'string') {
    return entry;
  }
  const name = main.getValue([...path, 'name']);
  return typeof name === 'string' ? name : undefined;
};

const removableIndexes = (main: ConfigFile, field: (typeof ADDON_FIELDS)[number]) => {
  const list = main.inspectList([field]);
  const count =
    list.kind === 'list' && list.node.type === 'ArrayExpression' ? list.node.elements.length : 0;
  return Array.from({ length: count }, (_, index) => index).filter((index) => {
    const entry = entryName(main, [field, index]);
    const name = entry === undefined ? undefined : normalizeAddonName(entry);
    return name !== undefined && BUILT_IN_ONDEVICE_ADDONS.includes(name);
  });
};

const hasRemovableEntries = async (files: CheckOptions['files'], mainConfigPath: string) => {
  try {
    const main = loadConfig(await files.read(mainConfigPath), mainConfigPath).parse();
    return ADDON_FIELDS.some((field) => removableIndexes(main, field).length > 0);
  } catch {
    // A main config that cannot be read or parsed is one this fix cannot edit.
    return false;
  }
};

// Not `versionBoundary`: its `verkit.coerce` drops the prerelease tag, so 11.0.0-next.4 would pass.
const providesBuiltInAddons = (versionSpec: string | null | undefined): boolean => {
  if (!versionSpec || !validRange(versionSpec)) {
    return false;
  }
  const min = minVersion(versionSpec);
  return min !== null && gte(min, BUILT_IN_SINCE);
};

export const rnRemoveBuiltInOndeviceAddons: Fix<RnRemoveBuiltInOndeviceAddonsResult> = {
  id: 'rn-remove-built-in-ondevice-addons',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#react-native-actions-backgrounds-and-controls-are-built-in',

  async check({ mainConfig, packageManager, configDir, mainConfigPath, files }) {
    const declared = packageManager.getAllDependencies()[RN_FRAMEWORK_PACKAGE];
    const range = declared && packageManager.getDeclaredRange(RN_FRAMEWORK_PACKAGE, declared);
    if (!providesBuiltInAddons(range)) {
      return null;
    }

    const targets: RnRemoveBuiltInOndeviceAddonsResult['targets'] = [];
    for (const main of await findReactNativeMainConfigs({
      configDir,
      mainConfigPath,
      mainConfig,
    })) {
      if (await hasRemovableEntries(files, main.mainConfigPath)) {
        targets.push({ mainConfigPath: main.mainConfigPath });
      }
    }

    return targets.length > 0 ? { targets } : null;
  },

  prompt() {
    return 'Actions, Backgrounds and Controls are built into `@storybook/react-native`. Removing their on-device addons from your React Native Storybook config. Uninstall their packages once nothing imports them.';
  },

  async run({ result, files }) {
    for (const { mainConfigPath } of result.targets) {
      await files.editConfig(mainConfigPath, (main) => {
        for (const field of ADDON_FIELDS) {
          // From the last, so the indexes before it still address the same entries.
          removableIndexes(main, field)
            .reverse()
            .forEach((index) => main.remove([field, index]));
        }
      });
    }
  },
};
