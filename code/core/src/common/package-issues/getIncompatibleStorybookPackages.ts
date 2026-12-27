/* eslint-disable local-rules/no-uncategorized-errors */
import { logger } from 'storybook/internal/node-logger';

import * as verkit from 'verkit';

import type { JsPackageManager } from '../js-package-manager/JsPackageManager.ts';
import storybookCorePackages from '../versions.ts';
import { consolidatedPackages } from './consolidated-packages.ts';

// Packages whose Storybook support was explicitly removed, even if their own
// peerDependencies still list newer Storybook versions.
const UNSUPPORTED_PACKAGES: Record<
  string,
  { minStorybookVersion: string; supportedRange: string }
> = {
  '@storybook/test-runner': {
    minStorybookVersion: '11.0.0',
    supportedRange: '<11.0.0',
  },
};

export type AnalysedPackage = {
  packageName: string;
  packageVersion?: string;
  homepage?: string;
  hasIncompatibleDependencies?: boolean;
  packageStorybookVersion?: string;
};

type Context = {
  currentStorybookVersion: string;
  packageManager: JsPackageManager;
  skipUpgradeCheck?: boolean;
  skipErrors?: boolean;
};

export const checkPackageCompatibility = async (
  dependency: string,
  context: Context
): Promise<AnalysedPackage> => {
  const { currentStorybookVersion, skipErrors, packageManager } = context;
  try {
    const dependencyPackageJson = await packageManager.getModulePackageJSON(dependency);
    if (dependencyPackageJson === null) {
      return { packageName: dependency };
    }

    const {
      version: packageVersion,
      name = dependency,
      dependencies,
      peerDependencies,
      homepage,
    } = dependencyPackageJson;

    const unsupportedKey = Object.hasOwn(UNSUPPORTED_PACKAGES, name)
      ? name
      : Object.hasOwn(UNSUPPORTED_PACKAGES, dependency)
        ? dependency
        : undefined;
    const unsupported = unsupportedKey ? UNSUPPORTED_PACKAGES[unsupportedKey] : undefined;
    const coercedStorybookVersion = verkit.coerce(currentStorybookVersion);
    if (
      unsupported &&
      coercedStorybookVersion &&
      verkit.isGreaterThanOrEqual(coercedStorybookVersion, unsupported.minStorybookVersion)
    ) {
      return {
        packageName: name,
        packageVersion,
        homepage,
        hasIncompatibleDependencies: true,
        packageStorybookVersion: unsupported.supportedRange,
      };
    }

    const packageStorybookVersion = Object.entries({
      ...dependencies,
      ...peerDependencies,
    })
      .filter(
        ([dep]) =>
          storybookCorePackages[dep as keyof typeof storybookCorePackages] ||
          consolidatedPackages[dep as keyof typeof consolidatedPackages]
      )
      .map(([_, versionRange]) => versionRange)
      .find((versionRange) => {
        // prevent issues with "tag" based versions e.g. "latest" or "next" instead of actual numbers
        return (
          versionRange &&
          // We can't check compatibility for 0.x packages, so we skip ranges that only allow 0.x
          versionRange.split('||').some((part) => !/^[~^]?0\./.test(part.trim())) &&
          verkit.isValidRange(versionRange) &&
          !verkit.satisfies(currentStorybookVersion, versionRange, { includePrerelease: true })
        );
      });

    return {
      packageName: name,
      packageVersion,
      homepage,
      hasIncompatibleDependencies: packageStorybookVersion != null,
      packageStorybookVersion,
    };
  } catch (err) {
    if (!skipErrors) {
      logger.log(
        `Error checking compatibility for ${dependency}, please report an issue:\n` + String(err)
      );
    }
    return { packageName: dependency };
  }
};

export const getIncompatibleStorybookPackages = async (
  context: Context
): Promise<AnalysedPackage[]> => {
  const allDeps = context.packageManager.getAllDependencies();
  const storybookLikeDeps = Object.keys(allDeps).filter((dep) => dep.includes('storybook'));
  if (storybookLikeDeps.length === 0 && !context.skipErrors) {
    throw new Error('No Storybook dependencies found in the package.json');
  }
  return Promise.all(
    storybookLikeDeps
      .filter((dep) => !storybookCorePackages[dep as keyof typeof storybookCorePackages])
      .map((dep) => checkPackageCompatibility(dep, context))
  );
};
