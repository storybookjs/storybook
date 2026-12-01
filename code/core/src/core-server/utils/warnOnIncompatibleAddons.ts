import type { JsPackageManager } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { getIncompatibleStorybookPackages } from '../../../../lib/cli-storybook/src/doctor/getIncompatibleStorybookPackages.ts';
import {
  collectPackageIssues,
  formatPackageIssues,
} from '../../../../lib/cli-storybook/src/doctor/getPackageIssues.ts';

export const warnOnIncompatibleAddons = async (
  currentStorybookVersion: string,
  packageManager: JsPackageManager
) => {
  const issues = collectPackageIssues({
    storybookVersion: currentStorybookVersion,
    incompatible: await getIncompatibleStorybookPackages({
      skipUpgradeCheck: true,
      skipErrors: true,
      currentStorybookVersion,
      packageManager,
    }),
    mismatching: [],
    duplicated: [],
  });

  if (issues.length > 0) {
    logger.warn(formatPackageIssues({ issues, dedupeCommand: '', infoCommand: '' }));
  }
};
