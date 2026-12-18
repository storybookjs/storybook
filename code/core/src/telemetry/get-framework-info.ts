import {
  findConfigFile,
  getFrameworkPackageInfo,
  getFrameworkPackageName,
  getStorybookInfo,
  readDependencyManifest,
  rendererPackages,
} from 'storybook/internal/common';
import { readConfig } from 'storybook/internal/csf-tools';
import type { CoreCommon_StorybookInfo, StorybookConfig } from 'storybook/internal/types';

import { normalize, resolve } from 'pathe';
import type { PackageJson } from 'type-fest';

import { cleanPaths } from './sanitize.ts';

const knownRendererPackages = new Set(Object.keys(rendererPackages));

const cleanAndSanitizePath = (path: string) => {
  const cleaned = cleanPaths(path).replace(/.*node_modules[\\/]/, '');
  // A pnpm virtual-store dir leaks through when the resolved path points at
  // `.pnpm/<name>@<version>` rather than its inner node_modules. Decode the real
  // package name (scope slash is encoded as '+') so telemetry stays stable across
  // versions and peer-dep suffixes (e.g. `@9.0.0_typescript@5.0.0`).
  const pnpmDir = cleaned.match(/^\.pnpm\/(.+?)@[^/]+$/);
  return pnpmDir ? pnpmDir[1].replace('+', '/') : cleaned;
};

const readFrameworkPackageJson = (frameworkPackage: string, configDir: string) => {
  const frameworkPath = normalize(frameworkPackage);
  // A pnpm virtual-store dir holds no package.json of its own, so resolve its package by name
  const framework = /\/\.pnpm\/[^/]+$/.test(frameworkPath)
    ? cleanAndSanitizePath(frameworkPath)
    : frameworkPath;
  // Resolve from the config dir, where Storybook resolves the framework, not from the cwd
  return readDependencyManifest(resolve(configDir), framework);
};

/**
 * Finds the renderer package a framework package depends on: its only known renderer dependency,
 * else its only known renderer peer dependency. A framework can list several renderers as peers
 * (e.g. Astro, for islands), so more than one is ambiguous.
 */
const findRendererDependency = (packageJson: PackageJson | undefined) => {
  const knownRenderers = (dependencies: Partial<Record<string, string>> | undefined) =>
    Object.keys(dependencies ?? {}).filter((name) => knownRendererPackages.has(name));

  const dependencies = knownRenderers(packageJson?.dependencies);
  if (dependencies.length > 0) {
    return dependencies.length === 1 ? dependencies[0] : undefined;
  }
  const peerDependencies = knownRenderers(packageJson?.peerDependencies);
  return peerDependencies.length === 1 ? peerDependencies[0] : undefined;
};

const toFrameworkInfo = async (
  {
    frameworkPackage,
    rendererPackage,
    builderPackage,
  }: Pick<CoreCommon_StorybookInfo, 'frameworkPackage' | 'rendererPackage' | 'builderPackage'>,
  configDir: string,
  frameworkOptions: Record<string, any> | undefined
) => {
  const renderer =
    rendererPackage ??
    // A framework missing from the registry still names its renderer in its dependencies
    (frameworkPackage
      ? findRendererDependency(await readFrameworkPackageJson(frameworkPackage, configDir))
      : undefined);

  return {
    framework: {
      name: frameworkPackage ? cleanAndSanitizePath(frameworkPackage) : undefined,
      options: frameworkOptions,
    },
    builder: builderPackage ? cleanAndSanitizePath(builderPackage) : undefined,
    renderer: renderer ? cleanAndSanitizePath(renderer) : undefined,
  };
};

export async function getFrameworkInfo(mainConfig: StorybookConfig, configDir: string) {
  const frameworkOptions =
    typeof mainConfig.framework === 'object' ? mainConfig.framework.options : {};

  return toFrameworkInfo(await getStorybookInfo(configDir), configDir, frameworkOptions);
}

/**
 * Reads the framework from the main config source, without evaluating it. Use it when the main
 * config cannot be evaluated: `storybook init --skip-install` writes a main config that imports
 * the framework package before that package is installed.
 */
export async function getFrameworkInfoFromSource(configDir: string) {
  const mainConfigPath = findConfigFile('main', configDir);
  if (!mainConfigPath) {
    return undefined;
  }

  let framework: string | undefined;
  try {
    framework = (await readConfig(mainConfigPath)).getNameFromPath(['framework']);
  } catch {
    return undefined;
  }

  const frameworkPackage = getFrameworkPackageName({ framework }, configDir);
  if (!frameworkPackage) {
    return undefined;
  }

  return toFrameworkInfo(await getFrameworkPackageInfo(frameworkPackage), configDir, {});
}
