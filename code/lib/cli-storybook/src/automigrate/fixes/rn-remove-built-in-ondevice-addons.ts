import { findConfigFile, normalizeAddonName } from 'storybook/internal/common';
import { getStoriesPathsFromConfig } from 'storybook/internal/core-server';
import {
  type ConfigFile,
  type ESTreeNode,
  isStringLiteral,
  loadConfig,
  objectProperty,
  unwrapExpression,
} from 'storybook/internal/csf-tools';
import type { Preset } from 'storybook/internal/types';

import { basename, dirname, resolve } from 'pathe';
import { gte, minVersion, validRange } from 'semver';

import {
  type ReactNativeMainConfig,
  findReactNativeMainConfigs,
} from '../helpers/react-native-main-configs.ts';
import { type FileKind, collectFiles } from '../pipeline.ts';
import type { CheckOptions, Fix } from '../types.ts';
import { RN_FRAMEWORK_PACKAGE } from '../../../../../core/src/shared/constants/config-folder.ts';

// The first `@storybook/react-native` version that registers these addons itself.
const BUILT_IN_SINCE = '11.0.0-next.5';

const BUILT_IN_ONDEVICE_ADDONS = [
  '@storybook/addon-ondevice-actions',
  '@storybook/addon-ondevice-backgrounds',
  '@storybook/addon-ondevice-controls',
];

// `rn-ondevice-addons-to-device-addons` may rename `addons` in the same run, after this fix's check.
const ADDON_FIELDS = ['deviceAddons', 'addons'] as const;

const IMPORTING_KINDS = new Set<FileKind>(['preview', 'config', 'story']);

export interface RnRemoveBuiltInOndeviceAddonsResult {
  targets: { mainConfigPath: string }[];
  // Installed addon packages to uninstall.
  dependencies: string[];
  // Installed addon packages a project file still imports.
  importedDependencies: string[];
  // Addons a main config lists in a way the source does not show, such as through a spread.
  unremovableAddons: string[];
}

const isBuiltIn = (name: string | undefined): name is string =>
  name !== undefined && BUILT_IN_ONDEVICE_ADDONS.includes(name);

// A user's config can hold anything, such as the `null` of `condition ? 'addon' : null`.
const isAddonEntry = (entry: unknown): entry is Preset =>
  typeof entry === 'string' ||
  (typeof entry === 'object' &&
    entry !== null &&
    'name' in entry &&
    typeof entry.name === 'string');

const listedBuiltInAddons = ({ config }: ReactNativeMainConfig): string[] =>
  [config.deviceAddons, config.addons]
    .flatMap((entries) => (Array.isArray(entries) ? entries : []))
    .filter(isAddonEntry)
    .map((entry) => normalizeAddonName(entry))
    .filter(isBuiltIn);

const literalEntryName = (element: ESTreeNode | null): string | undefined => {
  const entry = unwrapExpression(element);
  if (isStringLiteral(entry)) {
    return entry.value;
  }
  // A spread can replace the `name` written next to it.
  const isReadable =
    entry?.type === 'ObjectExpression' &&
    entry.properties.every((property) => property.type !== 'SpreadElement');
  if (!isReadable) {
    return undefined;
  }
  const name = objectProperty(entry, 'name')?.value;
  return isStringLiteral(name) ? name.value : undefined;
};

// Only entries written as a string or as an object with a `name` string can be removed: a spread
// or a variable holds addons the source does not show.
const removableEntries = (main: ConfigFile, field: (typeof ADDON_FIELDS)[number]) => {
  const list = main.inspectList([field]);
  const elements =
    list.kind === 'list' && list.node.type === 'ArrayExpression' ? list.node.elements : [];
  return elements.flatMap((element, index) => {
    const entry = literalEntryName(element);
    const name = entry === undefined ? undefined : normalizeAddonName(entry);
    return isBuiltIn(name) ? [{ index, name }] : [];
  });
};

const removableAddons = async (files: CheckOptions['files'], mainConfigPath: string) => {
  try {
    const main = loadConfig(await files.read(mainConfigPath), mainConfigPath).parse();
    return ADDON_FIELDS.flatMap((field) => removableEntries(main, field).map(({ name }) => name));
  } catch {
    // A main config that cannot be read or parsed is one this fix cannot edit.
    return [];
  }
};

// `storiesPaths` are the stories of the project being migrated, which a sibling main may not share.
const storiesPathsOf = (
  { configDir, mainConfigPath, config }: ReactNativeMainConfig,
  project: Pick<CheckOptions, 'mainConfigPath' | 'storiesPaths'>
) =>
  project.mainConfigPath && resolve(project.mainConfigPath) === resolve(mainConfigPath)
    ? project.storiesPaths
    : getStoriesPathsFromConfig({
        stories: config.stories,
        configDir,
        workingDir: dirname(configDir),
      });

// A project file can still import from a stub, such as `withBackgrounds`, which now does nothing.
const importedPackages = async (
  packages: string[],
  mains: ReactNativeMainConfig[],
  { files, ...project }: Pick<CheckOptions, 'mainConfigPath' | 'storiesPaths' | 'files'>
) => {
  const imported = new Set<string>();
  if (packages.length === 0) {
    return imported;
  }

  const projectFiles = await Promise.all(
    mains.map(async (main) =>
      collectFiles(
        {
          configDir: main.configDir,
          mainConfigPath: main.mainConfigPath,
          previewConfigPath: findConfigFile('preview', main.configDir) ?? undefined,
          storiesPaths: await storiesPathsOf(main, project),
        },
        IMPORTING_KINDS
      )
    )
  );

  for (const id of new Set(projectFiles.flat().map((file) => file.id))) {
    // `storybook.requires.ts` is generated from `deviceAddons`, so it imports every addon listed there.
    if (basename(id).startsWith('storybook.requires.')) {
      continue;
    }
    const source = await files.read(id).catch(() => '');
    packages
      .filter((name) => new RegExp(`['"]${name}(/[^'"]*)?['"]`).test(source))
      .forEach((name) => imported.add(name));
  }

  return imported;
};

// A version range such as `^11.0.0` or `11.0.0-next.5`. Anything else (a dist-tag, `workspace:*`,
// a file path) can't be compared, so the project is left alone.
const providesBuiltInAddons = (versionSpec: string | undefined): boolean => {
  if (!versionSpec || !validRange(versionSpec)) {
    return false;
  }
  const min = minVersion(versionSpec);
  return min !== null && gte(min, BUILT_IN_SINCE);
};

const occurrences = (names: string[], name: string) =>
  names.filter((other) => other === name).length;

const quoted = (names: string[]) => names.map((name) => `\`${name}\``).join(', ');

// `@storybook/react-native` registers Actions, Backgrounds and Controls itself, so the packages that
// used to provide them are deprecated stubs.
export const rnRemoveBuiltInOndeviceAddons: Fix<RnRemoveBuiltInOndeviceAddonsResult> = {
  id: 'rn-remove-built-in-ondevice-addons',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#react-native-actions-backgrounds-and-controls-are-built-in',

  async check({ mainConfig, packageManager, configDir, mainConfigPath, storiesPaths, files }) {
    const dependencies = packageManager.getAllDependencies();
    if (!providesBuiltInAddons(dependencies[RN_FRAMEWORK_PACKAGE])) {
      return null;
    }

    const mains = await findReactNativeMainConfigs({ configDir, mainConfigPath, mainConfig });
    // Without a React Native main config, the installed packages may belong to something else.
    if (mains.length === 0) {
      return null;
    }

    const targets: RnRemoveBuiltInOndeviceAddonsResult['targets'] = [];
    const unremovable = new Set<string>();
    for (const main of mains) {
      const removable = await removableAddons(files, main.mainConfigPath);
      if (removable.length > 0) {
        targets.push({ mainConfigPath: main.mainConfigPath });
      }
      // An addon listed more often than it can be removed is still listed after the edit.
      const listed = listedBuiltInAddons(main);
      listed
        .filter((name) => occurrences(listed, name) > occurrences(removable, name))
        .forEach((name) => unremovable.add(name));
    }

    const installed = BUILT_IN_ONDEVICE_ADDONS.filter((name) => dependencies[name]);
    const imported = await importedPackages(installed, mains, {
      mainConfigPath,
      storiesPaths,
      files,
    });
    const uninstallable = installed.filter((name) => !imported.has(name) && !unremovable.has(name));

    if (targets.length === 0 && uninstallable.length === 0) {
      return null;
    }

    return {
      targets,
      dependencies: uninstallable,
      importedDependencies: installed.filter((name) => imported.has(name)),
      unremovableAddons: [...unremovable],
    };
  },

  prompt(result) {
    const summary =
      'Actions, Backgrounds and Controls are built into `@storybook/react-native`. Removing their on-device addons from your React Native Storybook config';
    if (!result) {
      return `${summary}.`;
    }

    const lines = [`${summary}${result.dependencies.length > 0 ? ' and uninstalling them' : ''}.`];
    if (result.importedDependencies.length > 0) {
      lines.push(
        `Keeping ${quoted(result.importedDependencies)} because your project still imports it. Remove that import (for example \`withBackgrounds\`, which no longer does anything) and uninstall the package.`
      );
    }
    if (result.unremovableAddons.length > 0) {
      lines.push(
        `Leaving ${quoted(result.unremovableAddons)} in your config, because it is not listed there as a plain entry (it may come from a spread or a variable). Remove it by hand and uninstall the package.`
      );
    }
    return lines.join('\n\n');
  },

  async run({ result, files, packageManager }) {
    for (const { mainConfigPath } of result.targets) {
      await files.editConfig(mainConfigPath, (main) => {
        for (const field of ADDON_FIELDS) {
          // From the last, so the indexes before it still address the same entries.
          removableEntries(main, field)
            .reverse()
            .forEach(({ index }) => main.remove([field, index]));
        }
      });
    }

    if (result.dependencies.length > 0) {
      await packageManager.removeDependencies(result.dependencies);
    }
  },
};
