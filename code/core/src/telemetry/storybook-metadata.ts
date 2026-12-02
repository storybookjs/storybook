import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import {
  getInterpretedFile,
  getStorybookConfiguration,
  getStorybookInfo,
  isCI,
  loadMainConfig,
  versions,
} from 'storybook/internal/common';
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

// What the metadata takes from the evaluated main config, as data that a command can hand to the
// process that sends its events, which collects the rest from the project.
export type MainConfigFacts = Pick<
  StorybookMetadata,
  | 'framework'
  | 'builder'
  | 'renderer'
  | 'hasCustomBabel'
  | 'hasCustomVite'
  | 'hasStaticDirs'
  | 'typescriptOptions'
  | 'refCount'
  | 'features'
> & {
  hasWebpackFinal: boolean;
  // Without their versions, which are looked up in the project
  addons: Record<string, StorybookAddon>;
  versionSpecifier?: string;
  previewConfigPath?: string;
};

export type MetadataInput = {
  // The config dir and a hash of the main config file, which the metadata is cached by
  mainConfigKey: string;
  packageJsonPath: string;
  packageJson: PackageJson;
  // Absent when the main config cannot be evaluated
  mainConfig?: MainConfigFacts;
};

export const getMainConfigFacts = async (
  mainConfig: StorybookConfig & Record<string, any>,
  configDir: string
): Promise<MainConfigFacts> => {
  const storybookInfo = await getStorybookInfo(configDir);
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

  return {
    ...(await getFrameworkInfo(mainConfig, configDir, storybookInfo)),
    hasCustomBabel: !!mainConfig.babel,
    hasWebpackFinal: !!mainConfig.webpackFinal,
    hasCustomVite: !!mainConfig.viteFinal,
    hasStaticDirs: !!mainConfig.staticDirs,
    typescriptOptions:
      typeof mainConfig.typescript === 'object' ? mainConfig.typescript : undefined,
    refCount: typeof mainConfig.refs === 'object' ? Object.keys(mainConfig.refs).length : 0,
    features: typeof mainConfig.features === 'object' ? mainConfig.features : undefined,
    addons,
    versionSpecifier: storybookInfo.versionSpecifier,
    previewConfigPath: storybookInfo.previewConfigPath,
  };
};

// Analyze a combination of information from main.js and package.json
// to provide telemetry over a Storybook project
export const computeStorybookMetadata = async ({
  mainConfig,
  configDir,
  ...input
}: Omit<MetadataInput, 'mainConfig' | 'mainConfigKey'> & {
  mainConfig?: StorybookConfig & Record<string, any>;
  configDir: string;
}): Promise<StorybookMetadata> =>
  computeMetadata({
    ...input,
    mainConfig: mainConfig && (await getMainConfigFacts(mainConfig, configDir)),
  });

const computeMetadata = async ({
  packageJsonPath,
  packageJson,
  mainConfig,
}: Omit<MetadataInput, 'mainConfigKey'>): Promise<StorybookMetadata> => {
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

  const metaFramework = Object.keys(allDependencies).find((dep) => !!metaFrameworks[dep]);
  if (metaFramework) {
    const { version } = await getActualPackageVersion(metaFramework);
    metadata.metaFramework = {
      name: metaFrameworks[metaFramework],
      packageName: metaFramework,
      version: version || 'unknown',
    };
  }

  metadata.knownPackages = await analyzeEcosystemPackages(packageJson);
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
  metadata.hasCustomBabel = mainConfig.hasCustomBabel;
  metadata.hasCustomWebpack =
    mainConfig.hasWebpackFinal ||
    (!!allDependencies.next && getHasNextCustomWebpack(dirname(packageJsonPath)));
  metadata.hasCustomVite = mainConfig.hasCustomVite;
  metadata.hasStaticDirs = mainConfig.hasStaticDirs;

  if (mainConfig.typescriptOptions !== undefined) {
    metadata.typescriptOptions = mainConfig.typescriptOptions;
  }

  const frameworkInfo = {
    framework: mainConfig.framework,
    builder: mainConfig.builder,
    renderer: mainConfig.renderer,
  };

  const rendererPackages = Object.fromEntries(
    await Promise.all(
      getRendererPackages(frameworkInfo.renderer).map(async (packageName) => {
        const { version } = await getActualPackageVersion(packageName);
        return [packageName, version || 'unknown'];
      })
    )
  );
  if (Object.keys(rendererPackages).length > 0) {
    metadata.knownPackages = { ...metadata.knownPackages, rendererPackages };
  }

  metadata.refCount = mainConfig.refCount;

  if (mainConfig.features !== undefined) {
    metadata.features = mainConfig.features;
  }

  // Copied, as their versions are added below
  const addons = Object.fromEntries(
    Object.entries(mainConfig.addons).map(([name, addon]) => [name, { ...addon }])
  );

  const chromaticVersionSpecifier = getChromaticVersionSpecifier(packageJson);
  if (chromaticVersionSpecifier) {
    addons.chromatic = {
      version: undefined,
      versionSpecifier: chromaticVersionSpecifier,
      options: undefined,
    };
  }

  const addonVersions = await getActualPackageVersions(addons);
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

  const storybookPackageVersions = await getActualPackageVersions(storybookPackages);
  storybookPackageVersions.forEach(({ name, version }) => {
    storybookPackages[name] = storybookPackages[name] || {
      name,
      version,
    };

    storybookPackages[name].version = version || undefined;
  });

  const hasStorybookEslint = !!allDependencies['eslint-plugin-storybook'];

  try {
    const { previewConfigPath: previewConfig } = mainConfig;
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
  const applicationFileCount = await getApplicationFileCount(dirname(packageJsonPath));

  return {
    ...metadata,
    ...frameworkInfo,
    portableStoriesFileCount,
    applicationFileCount,
    storybookVersion: version,
    storybookVersionSpecifier: mainConfig.versionSpecifier ?? '',
    language,
    storybookPackages,
    addons,
    hasStorybookEslint,
    packageJsonType: packageJson.type ?? 'unknown',
  };
};

async function getPackageJsonDetails() {
  const packageJsonPath = pkg.up();
  if (packageJsonPath) {
    return {
      packageJsonPath,
      packageJson: JSON.parse(await readFile(packageJsonPath, 'utf8')),
    };
  }

  // If we don't find a `package.json`, we assume it "would have" been in the current working directory
  return {
    packageJsonPath: process.cwd(),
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

// Read once per main config, because reading it evaluates the main config again, which for a
// config that is not valid ESM also logs and writes a temporary copy.
const inputCache = new Map<string, MetadataInput>();

export const getMetadataInput = async (_configDir?: string): Promise<MetadataInput> => {
  const { packageJson, packageJsonPath } = await getPackageJsonDetails();
  const configDir = _configDir || resolveDefaultConfigDir(packageJson);
  const mainConfigKey = `${configDir}::${await hashMainConfig(configDir)}`;
  const cached = inputCache.get(mainConfigKey);

  if (cached) {
    return cached;
  }

  const mainConfig = await loadMainConfig({ configDir }).catch(() => undefined);
  const input = {
    mainConfigKey,
    packageJsonPath,
    packageJson,
    mainConfig: mainConfig && (await getMainConfigFacts(mainConfig, configDir)),
  };
  inputCache.set(mainConfigKey, input);
  return input;
};

export const collectStorybookMetadata = async (input: MetadataInput) => {
  const cached = metadataCache.get(input.mainConfigKey);

  if (cached) {
    return cached;
  }

  const computed = await computeMetadata(input);
  metadataCache.set(input.mainConfigKey, computed);
  return computed;
};

export const getStorybookMetadata = async (configDir?: string) =>
  collectStorybookMetadata(await getMetadataInput(configDir));
