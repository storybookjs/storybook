import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import * as pkg from 'empathic/package';
import type { PackageJson } from 'type-fest';

import type { Dependency } from './types.ts';

export const getActualPackageVersions = async (packages: Record<string, Partial<Dependency>>) => {
  const packageNames = Object.keys(packages);
  return Promise.all(packageNames.map(getActualPackageVersion));
};

export const getActualPackageVersion = async (packageName: string) => {
  try {
    const packageJson = await getActualPackageJson(packageName);
    return {
      name: packageJson?.name || packageName,
      version: packageJson?.version || null,
    };
  } catch {
    return {
      name: packageName,
      version: null,
    };
  }
};

export const getActualPackageJson = async (
  packageName: string
): Promise<PackageJson | undefined> => {
  const resolvedPackageJsonPath = resolvePackageJsonPath(packageName);
  if (!resolvedPackageJsonPath) {
    return undefined;
  }
  try {
    return JSON.parse((await readFile(resolvedPackageJsonPath, 'utf8')).replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
};

const attempt = <T>(fn: () => T): T | undefined => {
  try {
    return fn();
  } catch {
    return undefined;
  }
};

/**
 * Resolves the package.json of a package as installed for the project in the current working
 * directory. Resolution must be anchored to the project rather than to this module: when the
 * Storybook CLI runs from outside the project (e.g. via `npx`), module-relative resolution finds
 * the CLI's own dependency tree instead of the project's.
 */
const resolvePackageJsonPath = (packageName: string): string | undefined => {
  const cwd = process.cwd();
  const inNodeModules = () => findPackageJsonInNodeModules(packageName, cwd);
  const viaRequire = () => {
    const projectRequire = createRequire(join(cwd, 'package.json'));
    return (
      attempt(() => projectRequire.resolve(`${packageName}/package.json`)) ??
      attempt(() => pkg.up({ cwd: projectRequire.resolve(packageName) }) || undefined)
    );
  };
  // Under Yarn PnP a node_modules hit can only be a stray install in a parent directory.
  return 'pnp' in process.versions
    ? (viaRequire() ?? inNodeModules())
    : (inNodeModules() ?? viaRequire());
};

// Walks up from `startDir` looking for `node_modules/<name>/package.json`. Unlike `require.resolve`
// this also finds packages whose exports map hides `./package.json`.
const findPackageJsonInNodeModules = (
  packageName: string,
  startDir: string
): string | undefined => {
  for (let dir = startDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', packageName, 'package.json');
    if (existsSync(candidate)) {
      return candidate;
    }
    if (dirname(dir) === dir) {
      return undefined;
    }
  }
};
