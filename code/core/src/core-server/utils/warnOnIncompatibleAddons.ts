import type { JsPackageManager } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import {
  getAppliedRemovals,
  getRemovedPackagesMessage,
} from '../../../../lib/cli-storybook/src/doctor/deprecatedPackages.ts';
import {
  getIncompatiblePackagesSummary,
  getIncompatibleStorybookPackages,
} from '../../../../lib/cli-storybook/src/doctor/getIncompatibleStorybookPackages.ts';

export const warnOnIncompatibleAddons = async (
  currentStorybookVersion: string,
  packageManager: JsPackageManager
) => {
  const incompatiblePackagesList = await getIncompatibleStorybookPackages({
    skipUpgradeCheck: true,
    skipErrors: true,
    currentStorybookVersion,
    packageManager,
  });

  const incompatiblePackagesMessage = getIncompatiblePackagesSummary(
    incompatiblePackagesList,
    currentStorybookVersion
  );

  const appliedRemovals = getAppliedRemovals({
    storybookVersion: currentStorybookVersion,
    installedDependencies: packageManager.getAllDependencies(),
  });

  if (appliedRemovals.length > 0) {
    logger.warn(getRemovedPackagesMessage(appliedRemovals));
  }

  if (incompatiblePackagesMessage) {
    logger.warn(incompatiblePackagesMessage);
  }
};
