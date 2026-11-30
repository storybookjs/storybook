import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import {
  getStorybookConfiguration,
  getStorybookInfo,
  isCI,
  loadMainConfig,
  versions,
} from 'storybook/internal/common';
import { getInterpretedFile } from 'storybook/internal/common';
import { readConfig } from 'storybook/internal/csf-tools';
import type { PackageJson, StorybookConfig } from 'storybook/internal/types';

import { RN_STORYBOOK_DIR } from '../shared/constants/config-folder.ts';

import * as pkg from 'empathic/package';

import { version } from '../../package.json';
import { globalSettings } from '../cli/globalSettings.ts';
import { detectAgent } from './detect-agent.ts';
import { getApplicationFileCount } from './get-application-file-count.ts';
import { getChromaticVersionSpecifier } from './get-chromatic-version.ts';
import { getFrameworkInfo } from './get-framework-info.ts';
import { getHasModuleFederation } from './get-has-module-federation.ts';
import { getHasRouterPackage } from './get-has-router-package.ts';
import { getHasNextCustomWebpack } from './get-has-next-custom-webpack.ts';
import { getRendererPackages } from './get-renderer-packages.ts';
import { getHasTurbopack } from './get-has-turbopack.ts';
import { analyzeEcosystemPackages } from './get-known-packages.ts';
import { getMonorepoType } from '../shared/utils/get-monorepo-type.ts';
import { getPackageManagerInfo } from './get-package-manager-info.ts';
import { getPortableStoriesFileCount } from './get-portable-stories-usage.ts';
import { getActualPackageVersion, getActualPackageVersions } from './package-json.ts';
import { cleanPaths } from './sanitize.ts';
import type { Dependency, StorybookAddon, StorybookMetadata } from './types.ts';

export const metaFrameworks = {
  next: 'Next',
  'react-scripts': 'CRA',
  gatsby: 'Gatsby',
  '@nuxtjs/storybook': 'nuxt',
  '@nrwl/storybook': 'nx',
  '@vue/cli-service': 'vue-cli',
  '@sveltejs/kit': 'sveltekit',
  astro: 'astro',
  '@tanstack/react-router': 'tanstack-react',
  '@react-router/dev': 'react-router',
  '@remix-run/dev': 'remix',
  expo: 'expo',
  'vike-react': 'vike-react',
  'vike-vue': 'vike-vue',
  'vike-solid': 'vike-solid',
} as Record<string, string>;

export const sanitizeAddonName = (name: string) => {
  const normalized = name.replace(/\\/g, '/');

  let candidate: string = normalized;

  if (normalized.includes('/node_modules/')) {
    // common case for package manager cache/pnp mode so we take the segment after node_modules
    candidate = normalized.split('/node_modules/').pop() ?? normalized;
  }

  const cleaned = cleanPaths(candidate)
    .replace(/^file:\/\//i, '')
    .replace(/\/+$/, '')
    .replace(/\/dist\/.*/, '')
    .replace(/\.[mc]?[tj]?s[x]?$/, '')
    .replace(/\/(register|manager|preset|index)$/, '')
    .replace(/\$SNIP?/g, '');

  let prefix = '';
  if (
    cleaned.startsWith('file') ||
    cleaned.startsWith('.') ||
    cleaned.startsWith('/') ||
    cleaned.includes(':')
  ) {
    prefix = 'CUSTOM:';
  }

  const scopedMatches = cleaned.match(/@[^/]+\/[^/]+/g);
  if (scopedMatches?.length) {
    return scopedMatches.at(-1) as string;
  }

  const parts = cleaned.split('/').filter(Boolean);
  const addonLike = [...parts]
    .reverse()
    .find((part) => part.includes('addon-') || part.includes('-addon'));

  if (addonLike) {
    return `${prefix}${addonLike}`;
  }

  if (parts.length >= 2 && parts[parts.length - 2].startsWith('@')) {
    return `${prefix}${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  }

  if (parts.length) {
    return `${prefix}${parts[parts.length - 1]}`;
  }

  return `${prefix}${candidate}`;
};

// Analyze a combination of information from main.js and package.json
// to provide telemetry over a Storybook project
export const computeStorybookMetadata = async ({
  packageJsonPath,
  packageJson,
  mainConfig,
  configDir,
}: {
  packageJsonPath: string;
  packageJson: PackageJson;
  mainConfig?: StorybookConfig & Record<string, any>;
  configDir: string;
}): Promise<StorybookMetadata> => {
  const settings = isCI() && !detectAgent() ? undefined : await globalSettings();
  const metadata: Partial<StorybookMetadata> = {
    generatedAt: new Date().getTime(),
    userSince: settings?.value.userSince,
    hasCustomBabel: false,
    hasCustomWebpack: false,
    hasCustomVite: false,
    hasStaticDirs: false,
    hasStorybookEslint: false,
    refCount: 0,
  };

  const allDependencies = {
    ...packageJson?.dependencies,
    ...packageJson?.devDependencies,
    ...packageJson?.peerDependencies,
  };

  const projectDir = dirname(packageJsonPath);

  const metaFramework = Object.keys(allDependencies).find((dep) => !!metaFrameworks[dep]);
  if (metaFramework) {
    const { version } = await getActualPackageVersion(metaFramework, projectDir);
    metadata.metaFramework = {
      name: metaFrameworks[metaFramework],
      packageName: metaFramework,
      version: version || 'unknown',
    };
  }

  metadata.knownPackages = await analyzeEcosystemPackages(packageJson, projectDir);
  metadata.hasRouterPackage = getHasRouterPackage(packageJson);
  metadata.hasTurbopack = getHasTurbopack(packageJson);
  metadata.hasModuleFederation = getHasModuleFederation(packageJson);

  const monorepoType = getMonorepoType();
  if (monorepoType) {
    metadata.monorepo = monorepoType;
  }

  metadata.packageManager = await getPackageManagerInfo();

  const language = allDependencies.typescript ? 'typescript' : 'javascript';

  if (!mainConfig) {
    return {
      ...metadata,
      storybookVersionSpecifier: versions.storybook,
      language,
    };
  }
  metadata.hasCustomBabel = !!mainConfig.babel;
  metadata.hasCustomWebpack =
    !!mainConfig.webpackFinal || (!!allDependencies.next && getHasNextCustomWebpack(projectDir));
  metadata.hasCustomVite = !!mainConfig.viteFinal;
  metadata.hasStaticDirs = !!mainConfig.staticDirs;

  if (typeof mainConfig.typescript === 'object') {
    metadata.typescriptOptions = mainConfig.typescript;
  }

  const frameworkInfo = await getFrameworkInfo(mainConfig, configDir);

  const rendererPackages = Object.fromEntries(
    await Promise.all(
      getRendererPackages(frameworkInfo.renderer).map(async (packageName) => {
        const { version } = await getActualPackageVersion(packageName, projectDir);
        return [packageName, version || 'unknown'];
      })
    )
  );
  if (Object.keys(rendererPackages).length > 0) {
    metadata.knownPackages = { ...metadata.knownPackages, rendererPackages };
  }

  if (typeof mainConfig.refs === 'object') {
    metadata.refCount = Object.keys(mainConfig.refs).length;
  }

  if (typeof mainConfig.features === 'object') {
    metadata.features = mainConfig.features;
  }

  const addons: Record<string, StorybookAddon> = {};
  if (mainConfig.addons) {
    mainConfig.addons.forEach((addon) => {
      let addonName;
      let options;

      if (typeof addon === 'string') {
        addonName = sanitizeAddonName(addon);
      } else {
        if (addon.name.includes('addon-essentials')) {
          options = addon.options;
        }
        addonName = sanitizeAddonName(addon.name);
      }

      addons[addonName] = {
        options,
        version: undefined,
      };
    });
  }

  const chromaticVersionSpecifier = getChromaticVersionSpecifier(packageJson);
  if (chromaticVersionSpecifier) {
    addons.chromatic = {
      version: undefined,
      versionSpecifier: chromaticVersionSpecifier,
      options: undefined,
    };
  }

  const addonVersions = await getActualPackageVersions(addons, projectDir);
  addonVersions.forEach(({ name, version }) => {
    addons[name] = addons[name] || {
      name,
      version,
    };
    addons[name].version = version || undefined;
  });

  const addonNames = Object.keys(addons);

  // all Storybook deps minus the addons
  const storybookPackages = Object.keys(allDependencies)
    .filter((dep) => dep.includes('storybook') && !addonNames.includes(dep))
    .reduce((acc, dep) => {
      return {
        ...acc,
        [dep]: { version: undefined },
      };
    }, {}) as Record<string, Dependency>;

  const storybookPackageVersions = await getActualPackageVersions(storybookPackages, projectDir);
  storybookPackageVersions.forEach(({ name, version }) => {
    storybookPackages[name] = storybookPackages[name] || {
      name,
      version,
    };

    storybookPackages[name].version = version || undefined;
  });

  const hasStorybookEslint = !!allDependencies['eslint-plugin-storybook'];

  const storybookInfo = await getStorybookInfo(configDir);

  try {
    const { previewConfigPath: previewConfig } = storybookInfo;
    if (previewConfig) {
      const config = await readConfig(previewConfig);
      const usesGlobals = !!(
        config.getFieldNode(['globals']) || config.getFieldNode(['globalTypes'])
      );
      metadata.preview = { ...metadata.preview, usesGlobals };
    }
  } catch (e) {
    // gracefully handle error, as it's not critical information and AST parsing can cause trouble
  }

  const portableStoriesFileCount = await getPortableStoriesFileCount();
  const applicationFileCount = await getApplicationFileCount(projectDir);

  return {
    ...metadata,
    ...frameworkInfo,
    portableStoriesFileCount,
    applicationFileCount,
    storybookVersion: version,
    storybookVersionSpecifier: storybookInfo.versionSpecifier ?? '',
    language,
    storybookPackages,
    addons,
    hasStorybookEslint,
    packageJsonType: packageJson.type ?? 'unknown',
  };
};

const declaresDependencies = (packageJson: PackageJson) =>
  !!(packageJson.dependencies || packageJson.devDependencies || packageJson.peerDependencies);

async function readPackageJsonUp(cwd: string) {
  const packageJsonPath = pkg.up({ cwd });
  if (!packageJsonPath) {
    return undefined;
  }
  const packageJson: PackageJson = JSON.parse(await readFile(packageJsonPath, 'utf8'));
  return { packageJsonPath, packageJson };
}

/**
 * Finds the `package.json` of the project that owns `configDir` by walking up from the config dir
 * itself, so `-c .` (passed as an absolute path by dev and build) finds the project's own manifest.
 * A `package.json` inside the config dir that declares no dependencies (e.g. `{ "type": "module" }`
 * in `.storybook`) only sets the module type, so the search continues above it.
 */
async function findProjectPackageJson(configDir: string) {
  const found = await readPackageJsonUp(configDir);
  if (
    found &&
    dirname(found.packageJsonPath) === configDir &&
    !declaresDependencies(found.packageJson)
  ) {
    return (await readPackageJsonUp(dirname(configDir))) ?? found;
  }
  return found;
}

async function getPackageJsonDetails(configDir?: string) {
  const found = configDir
    ? await findProjectPackageJson(resolve(configDir))
    : await readPackageJsonUp(process.cwd());
  if (found) {
    return found;
  }

  // If we don't find a `package.json`, we assume it "would have" been in the current working directory
  return {
    packageJsonPath: join(process.cwd(), 'package.json'),
    packageJson: {},
  };
}

// Cache metadata keyed by a hash of the main config file to avoid caching
// empty/incorrect values during init flows when the configDir is created/updated.
const metadataCache = new Map<string, StorybookMetadata>();

async function hashMainConfig(configDir: string): Promise<string> {
  try {
    const mainPath = getInterpretedFile(resolve(configDir, 'main')) as string | null;

    if (!mainPath || !existsSync(mainPath)) {
      return 'missing';
    }
    const content = await readFile(mainPath);
    const hash = createHash('sha256').update(new Uint8Array(content)).digest('hex');
    return hash;
  } catch {
    return 'unknown';
  }
}

function resolveDefaultConfigDir(packageJson: PackageJson): string {
  /*
    TODO: improve the way configDir is extracted, as a "storybook" script might not be present.
    Scenarios:
    1. user changed it to something else e.g. "storybook:dev"
    2. they are using angular/nx where the storybook config is defined somewhere else
    3. React Native on-device Storybook uses `.rnstorybook` and `storybook:ios`/`storybook:android`
       scripts (no `storybook` script), so the `.storybook` default never finds the config.
  */
  const fromScript = getStorybookConfiguration(
    String((packageJson?.scripts as Record<string, unknown> | undefined)?.storybook || ''),
    '-c',
    '--config-dir'
  ) as string | null;

  if (fromScript) {
    return fromScript;
  }

  if (existsSync(resolve(RN_STORYBOOK_DIR))) {
    return RN_STORYBOOK_DIR;
  }

  return '.storybook';
}

export const getStorybookMetadata = async (_configDir?: string) => {
  const { packageJson, packageJsonPath } = await getPackageJsonDetails(_configDir);
  const configDir = _configDir || resolveDefaultConfigDir(packageJson);
  const contentHash = await hashMainConfig(configDir);
  const cacheKey = `${configDir}::${contentHash}`;
  const cached = metadataCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const mainConfig = await loadMainConfig({ configDir }).catch(() => undefined);
  const computed = await computeStorybookMetadata({
    mainConfig,
    packageJson,
    packageJsonPath,
    configDir,
  });
  metadataCache.set(cacheKey, computed);
  return computed;
};
