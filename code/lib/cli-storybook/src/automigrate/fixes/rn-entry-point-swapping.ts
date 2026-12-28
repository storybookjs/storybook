import { existsSync } from 'node:fs';

import { dirname, join, resolve } from 'pathe';
import picocolors from 'picocolors';

import type { Fix } from '../types.ts';
import { RN_FRAMEWORK_PACKAGE } from '../../../../../core/src/shared/constants/config-folder.ts';

const METRO_CONFIG_FILES = ['metro.config.ts', 'metro.config.js', 'metro.config.cjs'];

// The in-app setup wraps Metro from `metro/withStorybook`, or `metro/withStorybookConfig` in v9.
const IN_APP_METRO_WRAPPER = `${RN_FRAMEWORK_PACKAGE}/metro/`;

export const rnEntryPointSwapping: Fix = {
  id: 'rn-entry-point-swapping',
  promptType: 'notification',
  link: 'https://storybookjs.github.io/react-native/docs/intro/getting-started/migrating-to-entry-point-swapping',

  async check({ packageManager, configDir, files }) {
    if (!configDir || !packageManager.getAllDependencies()[RN_FRAMEWORK_PACKAGE]) {
      return null;
    }
    const projectDir = dirname(resolve(configDir));
    const metroConfigPath = METRO_CONFIG_FILES.map((file) => join(projectDir, file)).find((path) =>
      existsSync(path)
    );
    if (!metroConfigPath) {
      return null;
    }

    let code: string;
    try {
      code = await files.read(metroConfigPath);
    } catch {
      return null;
    }

    return code.includes(IN_APP_METRO_WRAPPER) ? {} : null;
  },

  prompt() {
    return `Your Metro config uses the in-app setup from ${picocolors.cyan(`${IN_APP_METRO_WRAPPER}withStorybook`)}. It still works, but entry-point swapping is the recommended React Native setup since Storybook 10.4. Follow the guide or use the ${picocolors.cyan('upgrading-react-native-storybook')} skill. This is not automigrated.`;
  },
};
