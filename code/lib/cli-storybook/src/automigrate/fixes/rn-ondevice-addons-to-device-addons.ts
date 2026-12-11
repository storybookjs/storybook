import {
  type ReactNativeMainConfig,
  findReactNativeMainConfigs,
} from '../helpers/react-native-main-configs.ts';
import type { Fix } from '../types.ts';

const needsRename = ({ config }: ReactNativeMainConfig) =>
  Array.isArray(config.addons) && config.addons.length > 0 && config.deviceAddons === undefined;

// Storybook Core evaluates every `addons` entry as a Node.js preset, which on-device addons must not be.
export const rnOndeviceAddonsToDeviceAddons: Fix<{ targets: { mainConfigPath: string }[] }> = {
  id: 'rn-ondevice-addons-to-device-addons',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#react-native-on-device-addons-moved-to-deviceaddons',

  async check({ mainConfig, packageManager, configDir, mainConfigPath }) {
    if (!packageManager.getAllDependencies()['@storybook/react-native']) {
      return null;
    }

    const mains = await findReactNativeMainConfigs({ configDir, mainConfigPath, mainConfig });
    const targets = mains
      .filter(needsRename)
      .map((main) => ({ mainConfigPath: main.mainConfigPath }));

    return targets.length > 0 ? { targets } : null;
  },

  prompt() {
    return 'Renaming `addons` to `deviceAddons` in your React Native Storybook config (on-device addons must not be evaluated as Node.js presets).';
  },

  async run({ result, files }) {
    for (const { mainConfigPath } of result.targets) {
      await files.editConfig(mainConfigPath, (main) => main.rename(['addons'], 'deviceAddons'));
    }
  },
};
