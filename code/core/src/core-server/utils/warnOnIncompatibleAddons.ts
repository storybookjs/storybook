import {
  type JsPackageManager,
  collectPackageIssues,
  formatPackageIssues,
  getIncompatibleStorybookPackages,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

export const warnOnIncompatibleAddons = async (
  currentStorybookVersion: string,
  packageManager: JsPackageManager
) => {
  const incompatible = await getIncompatibleStorybookPackages({
    skipUpgradeCheck: true,
    skipErrors: true,
    currentStorybookVersion,
    packageManager,
  });
  const issues = collectPackageIssues({ storybookVersion: currentStorybookVersion, incompatible });

  if (issues.length > 0) {
    logger.warn(formatPackageIssues({ issues }));
  }
};
