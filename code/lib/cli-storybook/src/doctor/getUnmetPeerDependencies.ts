import type { JsPackageManager } from 'storybook/internal/common';
import { getBundledVersion, isCorePackage } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { dirname } from 'pathe';
import picocolors from 'picocolors';
import * as verkit from 'verkit';

export type UnmetPeerDependency = {
  packageName: string;
  packageVersion: string;
  peerName: string;
  peerRange: string;
  installedVersion: string;
};

// `X.Y.Z-pre` also passes as `X.Y.Z`; `0.0.0-*` builds and unparsable versions always pass
const satisfiesPeerRange = (installedVersion: string, peerRange: string) => {
  const version = verkit.tryParse(installedVersion);
  if (!version || (version.major === 0 && version.minor === 0 && version.patch === 0)) {
    return true;
  }
  return (
    verkit.satisfies(version, peerRange) ||
    verkit.satisfies(`${version.major}.${version.minor}.${version.patch}`, peerRange)
  );
};

const readPackageJson = async (packageManager: JsPackageManager, name: string, cwd?: string) => {
  try {
    return await packageManager.getModulePackageJSON(name, cwd);
  } catch (error) {
    logger.debug(`Could not read the package.json of ${name}: ${String(error)}`);
    return null;
  }
};

export const findUnmetPeerDependencies = async ({
  packageManager,
  packageName,
  packageVersion,
  peerDependencies,
  cwd,
  skipPeer = () => false,
}: {
  packageManager: JsPackageManager;
  packageName: string;
  packageVersion: string;
  peerDependencies: Record<string, string>;
  cwd?: string;
  skipPeer?: (peerName: string) => boolean;
}): Promise<UnmetPeerDependency[]> => {
  const unmet = await Promise.all(
    Object.entries(peerDependencies).map(async ([peerName, peerRange]) => {
      if (
        isCorePackage(peerName) ||
        !peerRange ||
        !verkit.normalizeRange(peerRange) ||
        skipPeer(peerName)
      ) {
        return null;
      }

      const peerPackageJson = await readPackageJson(packageManager, peerName, cwd);
      // Vite+ reports the version it bundles, not its own
      const installedVersion =
        getBundledVersion(peerPackageJson, peerName) ?? peerPackageJson?.version;

      if (!installedVersion || satisfiesPeerRange(installedVersion, peerRange)) {
        return null;
      }

      return { packageName, packageVersion, peerName, peerRange, installedVersion };
    })
  );

  return unmet.filter((entry) => entry !== null);
};

// Nearest first, so a workspace child that declares the framework wins
export const findStorybookPackage = async (packageManager: JsPackageManager, name: string) => {
  const paths = packageManager.packageJsonPaths ?? [];
  const directories =
    paths.length > 0 ? [...new Set(paths.map((path) => dirname(path)))] : [undefined];
  for (const cwd of directories) {
    const packageJson = await readPackageJson(packageManager, name, cwd);
    if (packageJson) {
      return { packageJson, cwd };
    }
  }
  return null;
};

// Finds nothing under Yarn PnP, which has no `node_modules`
export const getUnmetPeerDependencies = async (
  packageManager: JsPackageManager
): Promise<UnmetPeerDependency[]> => {
  const projectDependencies = packageManager.getAllDependencies();

  const results = await Promise.all(
    Object.keys(projectDependencies)
      .filter(isCorePackage)
      .map(async (packageName): Promise<UnmetPeerDependency[]> => {
        const found = await findStorybookPackage(packageManager, packageName);
        const packageJson = found?.packageJson;
        if (!found || !packageJson?.version || !packageJson.peerDependencies) {
          return [];
        }
        const peerDependenciesMeta = packageJson.peerDependenciesMeta ?? {};

        return findUnmetPeerDependencies({
          packageManager,
          packageName,
          packageVersion: packageJson.version,
          peerDependencies: packageJson.peerDependencies as Record<string, string>,
          cwd: found.cwd,
          skipPeer: (peerName) =>
            !!peerDependenciesMeta[peerName]?.optional &&
            !Object.hasOwn(projectDependencies, peerName),
        });
      })
  );

  return results.flat();
};

export const getUnmetPeerDependenciesSummary = (
  unmet: UnmetPeerDependency[],
  instruction = 'Install a version in the required range.'
) => {
  if (unmet.length === 0) {
    return '';
  }

  const lines = unmet.map(
    ({ packageName, packageVersion, peerName, peerRange, installedVersion }) =>
      `- ${picocolors.bold(`${packageName}@${packageVersion}`)} requires ${picocolors.bold(
        `${peerName}@${peerRange}`
      )}, but ${picocolors.bold(installedVersion)} is installed`
  );

  return [
    'The installed versions of these peer dependencies are outside the range Storybook supports:\n',
    ...lines,
    `\n${instruction}`,
  ].join('\n');
};
