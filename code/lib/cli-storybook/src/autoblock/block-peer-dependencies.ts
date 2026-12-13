import {
  builderPackages,
  builderRegistry,
  frameworkPackages,
  frameworkToBuilder,
  frameworkToRenderer,
  isCorePackage,
  rendererPackages,
  rendererRegistry,
  storybookPeerDependencies,
  versions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import {
  type UnmetPeerDependency,
  findStorybookPackage,
  findUnmetPeerDependencies,
  getUnmetPeerDependenciesSummary,
} from '../doctor/getUnmetPeerDependencies.ts';
import { createBlocker } from './types.ts';

type CheckedPackage = {
  name: keyof typeof versions;
  // Set when the project doesn't declare the package and a framework brings it in
  framework?: string;
};

const getCheckedPackages = (projectDependencies: Record<string, string>) => {
  const packages = new Map<string, CheckedPackage>();
  for (const name of Object.keys(projectDependencies)) {
    if (!isCorePackage(name)) {
      continue;
    }
    const isFramework = Object.hasOwn(frameworkPackages, name);
    if (
      isFramework ||
      Object.hasOwn(rendererPackages, name) ||
      Object.hasOwn(builderPackages, name)
    ) {
      packages.set(name, { name });
    }
    if (isFramework) {
      const framework = frameworkPackages[name];
      const renderer = rendererRegistry[frameworkToRenderer[framework]]?.packageName;
      const builder = builderRegistry[frameworkToBuilder[framework]]?.packageName;
      for (const dependency of [renderer, builder]) {
        // A renderer that is itself a framework (e.g. `@storybook/angular`) isn't a dependency
        if (
          dependency &&
          isCorePackage(dependency) &&
          !Object.hasOwn(frameworkPackages, dependency) &&
          !packages.has(dependency)
        ) {
          packages.set(dependency, { name: dependency, framework: name });
        }
      }
    }
  }
  return [...packages.values()];
};

export const blocker = createBlocker({
  id: 'peerDependencies',
  async check({ packageManager }) {
    try {
      const projectDependencies = packageManager.getAllDependencies();

      const unmet = await Promise.all(
        getCheckedPackages(projectDependencies).map(
          async ({ name: packageName, framework }): Promise<UnmetPeerDependency[]> => {
            const peerDependencies = storybookPeerDependencies[packageName];
            if (!peerDependencies) {
              return [];
            }
            // The new version is installed where the old one is
            const found =
              (await findStorybookPackage(packageManager, packageName)) ??
              (framework ? await findStorybookPackage(packageManager, framework) : null);

            return findUnmetPeerDependencies({
              packageManager,
              packageName,
              packageVersion: versions[packageName],
              peerDependencies,
              cwd: found?.cwd,
              skipPeer: (peerName) => !Object.hasOwn(projectDependencies, peerName),
            });
          }
        )
      );

      const seen = new Set<string>();
      const reported = unmet.flat().filter(({ peerName, peerRange, installedVersion }) => {
        const key = `${peerName}@${peerRange}@${installedVersion}`;
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });

      return reported.length > 0 && reported;
    } catch (error) {
      logger.debug(`Could not check peer dependencies: ${String(error)}`);
      return false;
    }
  },
  log(unmet: UnmetPeerDependency[]) {
    return {
      title: 'Unsupported peer dependency versions',
      message: getUnmetPeerDependenciesSummary(
        unmet,
        'Upgrade these dependencies to a version in the required range first, then upgrade Storybook.'
      ),
    };
  },
});
