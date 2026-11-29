import { existsSync } from 'node:fs';

import { findConfigFile, getFrameworkPackageName, loadMainConfig } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import { basename, dirname, join, resolve } from 'pathe';

import type { CheckOptions } from '../types.ts';
import {
  RN_FRAMEWORK_PACKAGE,
  RN_STORYBOOK_DIR,
} from '../../../../../core/src/shared/constants/config-folder.ts';

const SIBLING_CONFIG_DIR: Record<string, string> = {
  '.storybook': RN_STORYBOOK_DIR,
  [RN_STORYBOOK_DIR]: '.storybook',
};

type ProjectConfig = Pick<CheckOptions, 'configDir' | 'mainConfigPath' | 'mainConfig'>;

export interface ReactNativeMainConfig {
  configDir: string;
  mainConfigPath: string;
  config: StorybookConfigRaw & { deviceAddons?: unknown };
}

// A project can keep its React Native config in `.rnstorybook` next to a web `.storybook`, or the
// other way around, so the directory beside the one being migrated is looked at too.
const candidateConfigDirs = ({ configDir, mainConfigPath }: ProjectConfig): string[] => {
  if (!configDir) {
    return mainConfigPath ? [dirname(resolve(mainConfigPath))] : [];
  }
  const absConfigDir = resolve(configDir);
  const siblingName = SIBLING_CONFIG_DIR[basename(absConfigDir)];
  const siblingDir = siblingName && join(dirname(absConfigDir), siblingName);
  return siblingDir && existsSync(siblingDir) ? [absConfigDir, siblingDir] : [absConfigDir];
};

// `@storybook/react-native-web-vite` mains are web mains, so they are left out.
export const findReactNativeMainConfigs = async (
  project: ProjectConfig
): Promise<ReactNativeMainConfig[]> => {
  const { configDir, mainConfigPath, mainConfig } = project;
  const mains: ReactNativeMainConfig[] = [];

  for (const dir of candidateConfigDirs(project)) {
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

    if (getFrameworkPackageName(config, dirname(mainPath)) === RN_FRAMEWORK_PACKAGE) {
      mains.push({ configDir: dir, mainConfigPath: mainPath, config });
    }
  }

  return mains;
};
