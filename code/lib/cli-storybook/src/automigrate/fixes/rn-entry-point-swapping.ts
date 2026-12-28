import { dirname, join } from 'pathe';
import picocolors from 'picocolors';

import type { Fix } from '../types.ts';
import {
  RN_FRAMEWORK_PACKAGE,
  RN_METRO_CONFIG_FILES,
} from '../../../../../core/src/shared/constants/config-folder.ts';

// The in-app setup wraps Metro from `metro/withStorybook`, or `metro/withStorybookConfig` in v9.
const IN_APP_METRO_WRAPPER = `${RN_FRAMEWORK_PACKAGE}/metro/`;

export const rnEntryPointSwapping: Fix = {
  id: 'rn-entry-point-swapping',
  promptType: 'notification',
  link: 'https://storybookjs.github.io/react-native/docs/intro/getting-started/migrating-to-entry-point-swapping',

  async check({ packageManager, files }) {
    if (!packageManager.getAllDependencies()[RN_FRAMEWORK_PACKAGE]) {
      return null;
    }
    const projectDir = dirname(packageManager.primaryPackageJson.packageJsonPath);
    for (const file of RN_METRO_CONFIG_FILES) {
      const code = await files.read(join(projectDir, file)).catch(() => undefined);
      if (code !== undefined) {
        return code.includes(IN_APP_METRO_WRAPPER) ? {} : null;
      }
    }
    return null;
  },

  prompt() {
    return `Your Metro config uses the in-app setup from ${picocolors.cyan(`${IN_APP_METRO_WRAPPER}*`)}. It still works, but entry-point swapping is the recommended React Native setup since Storybook 10.4. Follow the guide or use the ${picocolors.cyan('upgrading-react-native-storybook')} skill. This is not automigrated.`;
  },
};
