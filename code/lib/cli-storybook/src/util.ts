import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

import type { PackageJsonWithDepsAndDevDeps } from 'storybook/internal/common';
import {
  HandledError,
  JsPackageManager,
  LOCK_FILES,
  getPkgPrNewPackageSpecifier,
  getProjectRelativePath,
  getProjectRoot,
  isPkgPrNewVersionSpecifier,
  isSatelliteAddon,
  versions,
} from 'storybook/internal/common';
import {
  experimental_loadStorybook,
  getStoriesPathsFromConfig,
} from 'storybook/internal/core-server';
import { logTracker, logger, prompt } from 'storybook/internal/node-logger';
import {
  UpgradeStorybookConfigDirNotFoundError,
  UpgradeStorybookToLowerVersionError,
  UpgradeStorybookUnknownCurrentVersionError,
  YarnPnpNotSupportedError,
} from 'storybook/internal/server-errors';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import * as find from 'empathic/find';
import { basename, dirname, join, resolve } from 'pathe';
import picocolors from 'picocolors';
import { glob } from 'tinyglobby';
import { isLessThan, isPrerelease, sortReversed } from 'verkit';

import { autoblock } from './autoblock/index.ts';
import type { AutoblockerResult } from './autoblock/types.ts';
import { getStorybookData } from './automigrate/helpers/mainConfigFile.ts';
import { type UpgradeOptions } from './upgrade.ts';

export { getStoriesPathsFromConfig };

// ============================================================================
// TYPES AND INTERFACES
// ============================================================================

/** Configuration for upgrading Storybook dependencies */
type DependencyType = 'dependencies' | 'devDependencies' | 'peerDependencies';

interface UpgradeConfig {
  readonly packageManager: JsPackageManager;
  readonly isCanary: boolean;
  readonly isCLIOutdated: boolean;
  readonly isCLIPrerelease: boolean;
  readonly isCLIExactPrerelease: boolean;
  readonly isCLIExactLatest: boolean;
  readonly storybookVersionSpecifier?: string;
}

/** Result of successfully collecting project data */
export interface CollectProjectsSuccessResult extends UpgradeConfig {
  configDir: string;
  readonly mainConfig: StorybookConfigRaw;
  readonly mainConfigPath: string | undefined;
  readonly previewConfigPath: string | undefined;
  readonly isUpgrade: boolean;
  readonly beforeVersion: string;
  readonly currentCLIVersion: string;
  readonly latestCLIVersionOnNPM: string | null;
  readonly autoblockerCheckResults: AutoblockerResult<unknown>[] | null;
  readonly storiesPaths: string[];
}

/** Result when project collection fails */
export interface CollectProjectsErrorResult {
  /** Path to the configuration directory that failed */
  readonly configDir: string;
  /** Error that occurred during collection */
  readonly error: Error;
}

/** Union type representing either success or error result from project collection */
export type CollectProjectsResult = CollectProjectsSuccessResult | CollectProjectsErrorResult;

/** Version modifier configuration */
interface VersionModifier {
  /** The modifier character(s) (^, ~, >=, etc.) */
  readonly modifier: string;
  /** Whether to use a fixed version (no modifier) */
  readonly useFixed: boolean;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/** Glob pattern for finding Storybook directories */
const STORYBOOK_DIR_PATTERN = ['**/.storybook', '**/.rnstorybook'];

// Asks git once for all paths. Outside a git repository, or when git is missing, no path is ignored.
const withoutGitIgnored = (paths: string[], cwd: string) => {
  if (paths.length === 0) {
    return paths;
  }
  const git = (args: string[], input?: string) => spawnSync('git', args, { cwd, input });
  // `--no-index` throughout: a path inside a submodule would fail the whole call otherwise, and
  // both checks then agree about a tracked file in an ignored directory.
  const prefix = git(['rev-parse', '--show-prefix']);
  // A project can live in a directory that a parent repository ignores, such as a reproduction.
  // At the root itself, `.` is only ignored by an allow-list `.gitignore` that starts with `*`.
  const insideIgnored =
    prefix.status === 0 &&
    prefix.stdout.toString().trim() !== '' &&
    git(['check-ignore', '-q', '--no-index', '.']).status === 0;
  if (prefix.status !== 0 || insideIgnored) {
    logger.debug('Git cannot tell which .storybook directories are ignored, so none are skipped');
    return paths;
  }
  // `./` so that git does not read a directory named like `:gen` as pathspec magic.
  const { status, stdout } = git(
    ['check-ignore', '--stdin', '-z', '--no-index'],
    paths.map((path) => `./${path}\0`).join('')
  );
  if (status !== 0 && status !== 1) {
    return paths;
  }
  const ignored = new Set(stdout.toString().split('\0'));
  return paths.filter((path) => !ignored.has(`./${path}`));
};

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Type guard to check if a result is a success result
 *
 * @param result - The result to check
 * @returns True if the result is a success result
 */
export const isSuccessResult = (
  result: CollectProjectsResult
): result is CollectProjectsSuccessResult => !('error' in result);

/**
 * Type guard to check if a result is an error result
 *
 * @param result - The result to check
 * @returns True if the result is an error result
 */
export const isErrorResult = (
  result: CollectProjectsResult
): result is CollectProjectsErrorResult => 'error' in result;

/**
 * Extracts version modifier from a version specifier string
 *
 * @example
 *
 * ```typescript
 * const modifier = getVersionModifier('^1.0.0');
 * // Returns: { modifier: '^', useFixed: false }
 * ```
 *
 * @param versionSpecifier - Version string like "^1.0.0" or "~2.1.0"
 * @returns Version modifier configuration
 */
const getVersionModifier = (versionSpecifier: string): VersionModifier => {
  if (!versionSpecifier || typeof versionSpecifier !== 'string') {
    return { modifier: '', useFixed: true };
  }

  // Split in case of complex version strings like "9.0.0 || >= 0.0.0-pr.0"
  const firstPart = versionSpecifier.split(/\s*\|\|\s*/)[0]?.trim();
  if (!firstPart) {
    return { modifier: '', useFixed: true };
  }

  // Match common modifiers
  const match = firstPart.match(/^([~^><=]+)/);
  const modifier = match?.[1] ?? '';

  return {
    modifier,
    useFixed: !modifier,
  };
};

/**
 * Checks if a version represents a canary release
 *
 * @param version - Version string to check
 * @returns True if the version is a canary release
 */
export const isCanaryVersion = (version: string): boolean =>
  version.startsWith('0.0.0') ||
  version.startsWith('portal:') ||
  version.startsWith('workspace:') ||
  isPkgPrNewVersionSpecifier(version);

/**
 * Validates that a version string is not empty or undefined
 *
 * @param version - Version string to validate
 * @throws {UpgradeStorybookUnknownCurrentVersionError} When version is invalid
 */
function validateVersion(version: string | undefined): asserts version is string {
  if (!version) {
    throw new UpgradeStorybookUnknownCurrentVersionError();
  }
}

// Yarn writes its Plug'n'Play loader next to the project's lockfile.
export const hasYarnPnpLoader = (configDir: string) => {
  const lockfile = find.any(LOCK_FILES, { cwd: resolve(configDir), last: getProjectRoot() });
  return (
    lockfile !== undefined &&
    basename(lockfile) === 'yarn.lock' &&
    ['.pnp.cjs', '.pnp.js'].some((file) => existsSync(join(dirname(lockfile), file)))
  );
};

/**
 * Validates upgrade compatibility between versions
 *
 * @param currentVersion - Current CLI version
 * @param beforeVersion - Version before upgrade
 * @param isCanary - Whether this is a canary version
 * @throws {UpgradeStorybookToLowerVersionError} When trying to downgrade
 */
const validateUpgradeCompatibility = (
  currentVersion: string,
  beforeVersion: string,
  isCanary: boolean
): void => {
  if (!isCanary && isLessThan(currentVersion, beforeVersion)) {
    throw new UpgradeStorybookToLowerVersionError({
      beforeVersion,
      currentVersion: currentVersion,
    });
  }
};

// ============================================================================
// CORE FUNCTIONS
// ============================================================================

/**
 * Finds all Storybook projects in the specified directory
 *
 * @example
 *
 * ```typescript
 * const projects = await findStorybookProjects('/path/to/workspace');
 * console.log(projects); // ['/path/to/workspace/app1/.storybook', ...]
 * ```
 *
 * @param cwd - Current working directory to search from
 * @returns Promise resolving to array of Storybook project paths
 */
export const findStorybookProjects = async (cwd: string = process.cwd()): Promise<string[]> => {
  try {
    logger.debug(`Finding Storybook projects...`);
    // Find all .storybook directories, accounting for custom config dirs later
    const candidates = await glob(STORYBOOK_DIR_PATTERN, {
      cwd,
      dot: true,
      // Packages like @nx/storybook ship .storybook templates, so never rely on .gitignore to skip them.
      ignore: ['**/node_modules/**'],
      onlyDirectories: true,
      expandDirectories: false,
      followSymbolicLinks: false,
    });
    // Without the trailing slash, so that git does not read `app/.storybook/` as its own contents.
    const dirs = candidates.map((dir) => dir.replace(/\/$/, ''));
    const storybookDirs = withoutGitIgnored(dirs, cwd).map((dir) => resolve(cwd, dir));

    logger.debug(`Found ${storybookDirs.length} Storybook projects`);

    return storybookDirs;
  } catch (error) {
    logger.error('Failed to find Storybook projects');
    throw error;
  }
};

/**
 * Retrieves the installed version of Storybook from package manager
 *
 * @example
 *
 * ```typescript
 * const version = await getInstalledStorybookVersion(packageManager);
 * console.log(version); // "7.0.0" or undefined
 * ```
 *
 * @param packageManager - Package manager instance
 * @returns Promise resolving to installed version string or undefined
 */
export const getInstalledStorybookVersion = async (
  packageManager: JsPackageManager
): Promise<string | undefined> => {
  try {
    // First try to get the storybook CLI version directly
    const storybookCliVersion = await packageManager.getInstalledVersion('storybook');
    if (storybookCliVersion) {
      return storybookCliVersion;
    }

    // Fallback to checking all Storybook packages
    const installations = await packageManager.findInstallations(Object.keys(versions));
    if (!installations?.dependencies) {
      return undefined;
    }

    // Get the first available version from dependencies
    const firstDependency = Object.entries(installations.dependencies)[0];
    return firstDependency?.[1]?.[0]?.version;
  } catch (error) {
    logger.warn('Failed to get installed Storybook version');
    return undefined;
  }
};

/**
 * Processes a single Storybook project and collects its data
 *
 * @param configDir - Path to the Storybook configuration directory
 * @param options - Upgrade options
 * @param currentCLIVersion - Current CLI version
 * @returns Promise resolving to project collection result
 */
const processProject = async ({
  configDir,
  options,
  currentCLIVersion,
  onScanStart,
}: {
  configDir: string;
  options: UpgradeOptions;
  currentCLIVersion: string;
  onScanStart: () => void;
}): Promise<CollectProjectsResult> => {
  try {
    onScanStart();
    const name = getProjectRelativePath(configDir);

    logger.debug(`Getting Storybook data...`);
    const {
      configDir: resolvedConfigDir,
      mainConfig,
      mainConfigPath,
      packageManager,
      previewConfigPath,
      storiesPaths,
      versionSpecifier,
      versionInstalled,
    } = await getStorybookData({ configDir, packageManagerName: options.packageManager });

    // Validate version and upgrade compatibility
    logger.debug(`${name} - Validating before version... ${versionInstalled}`);
    if (!versionInstalled && hasYarnPnpLoader(resolvedConfigDir)) {
      throw new YarnPnpNotSupportedError();
    }
    validateVersion(versionInstalled);
    const isCanary =
      isCanaryVersion(currentCLIVersion) ||
      isCanaryVersion(versionInstalled) ||
      isPkgPrNewVersionSpecifier(versionSpecifier);
    logger.debug(`${name} - Validating upgrade compatibility...`);
    validateUpgradeCompatibility(currentCLIVersion, versionInstalled, isCanary);

    // Get version information from NPM
    logger.debug(`${name} - Fetching NPM version information...`);
    const [latestCLIVersionOnNPM, latestPrereleaseCLIVersionOnNPM] = await Promise.all([
      packageManager.latestVersion('storybook'),
      packageManager.latestVersion('storybook@next'),
    ]);

    if (latestCLIVersionOnNPM == null) {
      logger.debug(
        `${name} - Could not determine the latest Storybook version from the registry; skipping the outdated-version check.`
      );
    }

    // Calculate version flags
    const isCLIOutdated =
      latestCLIVersionOnNPM != null && isLessThan(currentCLIVersion, latestCLIVersionOnNPM);
    const isCLIExactLatest = currentCLIVersion === latestCLIVersionOnNPM;
    const isCLIPrerelease = !!isPrerelease(currentCLIVersion);
    const isCLIExactPrerelease = currentCLIVersion === latestPrereleaseCLIVersionOnNPM;
    const isUpgrade = isLessThan(versionInstalled, currentCLIVersion);

    // Check for blockers
    let autoblockerCheckResults: AutoblockerResult<unknown>[] | null = null;

    if (
      typeof mainConfig !== 'boolean' &&
      typeof mainConfigPath !== 'undefined' &&
      !options.force
    ) {
      logger.debug(`${name} - Evaluating blockers...`);
      autoblockerCheckResults = await autoblock({
        packageManager,
        configDir: resolvedConfigDir,
        mainConfig,
        mainConfigPath,
        previewConfigPath,
        storiesPaths,
      });
    }

    return {
      configDir: resolvedConfigDir,
      mainConfig,
      mainConfigPath,
      packageManager,
      isCanary,
      isCLIOutdated,
      isCLIPrerelease,
      isCLIExactLatest,
      isUpgrade,
      beforeVersion: versionInstalled,
      currentCLIVersion,
      latestCLIVersionOnNPM,
      isCLIExactPrerelease,
      storybookVersionSpecifier: versionSpecifier,
      autoblockerCheckResults,
      previewConfigPath,
      storiesPaths,
    } satisfies CollectProjectsSuccessResult;
  } catch (error) {
    logger.debug(String(error));
    return {
      configDir,
      error: error as Error,
    } satisfies CollectProjectsErrorResult;
  }
};

/**
 * Collects data from multiple Storybook projects
 *
 * @example
 *
 * ```typescript
 * const results = await collectProjects(options, ['/path/to/.storybook']);
 * const successResults = results.filter(isSuccessResult);
 * ```
 *
 * @param options - Upgrade options
 * @param configDirs - Array of configuration directory paths
 * @returns Promise resolving to array of collection results
 */
export const collectProjects = async (
  options: UpgradeOptions,
  configDirs: readonly string[],
  onProjectScanStart: () => void
): Promise<CollectProjectsResult[]> => {
  const { default: pLimit } = await import('p-limit');

  const currentCLIVersion = versions.storybook;
  const limit = pLimit(5); // Process 5 projects concurrently

  const projectPromises = configDirs.map((configDir) =>
    limit(() =>
      processProject({
        configDir,
        options,
        currentCLIVersion,
        onScanStart: () => onProjectScanStart(),
      })
    )
  );

  const result = await Promise.all(projectPromises);

  return result;
};

/**
 * Generates upgrade specifications for dependencies
 *
 * @param dependencies - Dependencies object from package.json
 * @param config - Upgrade configuration
 * @returns Promise resolving to array of upgrade specifications
 */
export const generateUpgradeSpecs = async (
  dependencies: PackageJsonWithDepsAndDevDeps['dependencies'] = {},
  config: UpgradeConfig
): Promise<string[]> => {
  const {
    packageManager,
    isCanary,
    isCLIOutdated,
    isCLIPrerelease,
    isCLIExactPrerelease,
    isCLIExactLatest,
  } = config;
  const prereleaseModifier = isCLIExactPrerelease && !isCanary ? '^' : '';

  // Filter for monorepo dependencies
  const monorepoDependencies = Object.keys(dependencies).filter(
    (dependency): dependency is keyof typeof versions => dependency in versions
  );

  // Generate core Storybook upgrades
  const storybookCoreUpgrades = monorepoDependencies.map((dependency) => {
    const versionSpec = dependencies[dependency];

    const pkgPrNewSpecifier = getPkgPrNewPackageSpecifier(
      dependency,
      config.storybookVersionSpecifier
    );

    if (pkgPrNewSpecifier) {
      return `${dependency}@${pkgPrNewSpecifier}`;
    }

    if (!versionSpec) {
      return `${dependency}@${versions[dependency]}`;
    }

    const { modifier } = getVersionModifier(versionSpec);

    const finalModifier = isCLIPrerelease
      ? prereleaseModifier
      : isCLIOutdated || isCanary
        ? ''
        : modifier;

    return `${dependency}@${finalModifier}${versions[dependency]}`;
  });

  // Generate satellite addon upgrades if applicable
  let storybookSatelliteUpgrades: string[] = [];
  if (isCLIExactPrerelease || isCLIExactLatest) {
    const satelliteDependencies = Object.keys(dependencies).filter(
      (dependency) =>
        isSatelliteAddon(dependency) && !dependencies[dependency]?.startsWith('workspace:')
    );

    if (satelliteDependencies.length > 0) {
      try {
        const upgradePromises = satelliteDependencies.map(async (dependency) => {
          try {
            const tags = isCLIPrerelease ? [dependency, `${dependency}@next`] : [dependency];
            const versions = await Promise.all(
              tags.map((tag) => packageManager.latestVersion(tag))
            );
            const [mostRecentVersion] = sortReversed(
              versions.filter((version) => version !== null)
            );
            if (!mostRecentVersion) {
              return null;
            }
            const { modifier } = getVersionModifier(dependencies[dependency] ?? '');
            const finalModifier =
              isCLIPrerelease && isPrerelease(mostRecentVersion) ? prereleaseModifier : modifier;
            return `${dependency}@${finalModifier}${mostRecentVersion}`;
          } catch {
            return null;
          }
        });

        const results = await Promise.all(upgradePromises);
        storybookSatelliteUpgrades = results.filter((result): result is string => result !== null);
      } catch (error) {
        logger.warn('Failed to fetch satellite dependencies');
        // Continue without satellite upgrades
      }
    }
  }

  return [...storybookCoreUpgrades, ...storybookSatelliteUpgrades];
};

/**
 * Upgrades Storybook dependencies across all package.json files
 *
 * @example
 *
 * ```typescript
 * await upgradeStorybookDependencies({
 *   packageManager,
 *   isCanary: false,
 *   isCLIOutdated: false,
 *   isCLIPrerelease: false,
 *   isCLIExactPrerelease: false,
 *   isCLIExactLatest: true,
 * });
 * ```
 *
 * @param config - Upgrade configuration
 */
export const upgradeStorybookDependencies = async (config: UpgradeConfig): Promise<void> => {
  const { packageManager } = config;

  for (const packageJsonPath of packageManager.packageJsonPaths) {
    const packageJson = JsPackageManager.getPackageJson(packageJsonPath);

    const [upgradedDependencies, upgradedDevDependencies, upgradedPeerDependencies] =
      await Promise.all([
        generateUpgradeSpecs(packageJson.dependencies, config),
        generateUpgradeSpecs(packageJson.devDependencies, config),
        generateUpgradeSpecs(packageJson.peerDependencies, config),
      ]);

    logger.debug(JSON.stringify({ upgradedDependencies }, null, 2));
    logger.debug(JSON.stringify({ upgradedDevDependencies }, null, 2));
    logger.debug(JSON.stringify({ upgradedPeerDependencies }, null, 2));

    const upgrades: [DependencyType, string[]][] = [
      ['dependencies', upgradedDependencies],
      ['devDependencies', upgradedDevDependencies],
      ['peerDependencies', upgradedPeerDependencies],
    ];

    for (const [type, specifiers] of upgrades) {
      const directSpecifiers = packageManager.writeCatalogUpgrades(
        specifiers,
        packageJson[type] ?? {}
      );
      await packageManager.addDependencies(
        {
          type,
          skipInstall: true,
          packageJsonInfo: JsPackageManager.getPackageJsonInfo(packageJsonPath),
        },
        directSpecifiers
      );
    }
  }
};

/**
 * Formats project directories for display
 *
 * @param projectData - Array of project results
 * @param modifier - Symbol to prefix each directory
 * @returns Formatted string of project directories
 */
const formatProjectDirectories = (
  projectData: readonly CollectProjectsResult[],
  modifier: string
): string => {
  if (projectData.length === 0) {
    return '';
  }

  return projectData
    .map((project) => project.configDir)
    .map((dir) => `${modifier} ${picocolors.cyan(getProjectRelativePath(dir))}`)
    .join('\n');
};

/**
 * Handles multiple project selection and validation
 *
 * @param validProjects - Array of valid project results
 * @param detectedConfigDirs - Array of detected configuration directories
 * @returns Promise resolving to selected projects or undefined
 */
const handleMultipleProjects = async (
  validProjects: readonly CollectProjectsSuccessResult[],
  detectedConfigDirs: readonly string[],
  yes: boolean
): Promise<CollectProjectsSuccessResult[] | undefined> => {
  // Check for overlapping Storybooks
  const allPackageJsonPaths = validProjects
    .flatMap((data) => data.packageManager.packageJsonPaths)
    .filter(JsPackageManager.hasAnyStorybookDependency);

  const uniquePackageJsonPaths = new Set(allPackageJsonPaths);
  const hasOverlappingStorybooks = uniquePackageJsonPaths.size !== allPackageJsonPaths.length;

  if (hasOverlappingStorybooks) {
    const projectsFoundMessage = [
      'Multiple Storybook projects found. Storybook can only upgrade all projects at once:',
    ];
    if (validProjects.length > 0) {
      projectsFoundMessage.push(formatProjectDirectories(validProjects, logger.SYMBOLS.success));
    }
    logger.log(projectsFoundMessage.join('\n'));

    const continueUpgrade =
      yes ||
      (await prompt.confirm({
        message: 'Continue with the upgrade?',
        initialValue: true,
      }));

    if (!continueUpgrade) {
      throw new HandledError('Upgrade cancelled by user');
    }

    return [...validProjects];
  }

  if (detectedConfigDirs.length > 1) {
    const selectedConfigDirs = await prompt.multiselect({
      message: 'Select which projects to upgrade',
      // Only the projects it can upgrade; the others were named above.
      options: validProjects.map(({ configDir }) => ({
        label: getProjectRelativePath(configDir),
        value: configDir,
      })),
    });

    return validProjects.filter((data) => selectedConfigDirs.includes(data.configDir));
  }

  return undefined;
};

// The error that made a project unreadable, as one line. A main config that failed to evaluate
// keeps the original error in `data.error`.
const unreadableReason = ({ error }: CollectProjectsErrorResult) => {
  const original = (error as { data?: { error?: unknown } } | undefined)?.data?.error ?? error;
  const message = original instanceof Error ? original.message : String(original);
  const [first = '', second = ''] = stripVTControlCharacters(message)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  // A syntax error comes as "Transform failed with 1 error:", with the error on the next line.
  return first.endsWith(':') ? `${first} ${second}` : first;
};

/** Names the projects the upgrade leaves alone, and why it could not read each one. */
export const formatUnreadableProjects = (projects: readonly CollectProjectsErrorResult[]) => {
  const [pnpError] = projects.flatMap(({ error }) =>
    error instanceof YarnPnpNotSupportedError ? [error] : []
  );
  return [
    'Not upgrading these Storybook projects, because Storybook could not read them:',
    ...projects.map(
      (project) =>
        `${logger.SYMBOLS.error} ${getProjectRelativePath(project.configDir)}: ${unreadableReason(project)}`
    ),
    ...(pnpError ? [`More info on Yarn Plug'n'Play: ${pnpError.documentation}`] : []),
  ].join('\n');
};

/**
 * Gets and validates Storybook projects for upgrade
 *
 * @example
 *
 * ```typescript
 * const result = await getProjects({ configDir: ['/path/to/.storybook'] });
 * if (result) {
 *   console.log(
 *     `Found ${result.selectedProjects.length} of ${result.allProjects.length} projects to upgrade`
 *   );
 * }
 * ```
 *
 * @param options - Upgrade options
 * @returns Promise resolving to object with all detected projects and selected projects, or
 *   undefined
 */
export const getProjects = async (
  options: UpgradeOptions
): Promise<
  | {
      allProjects: CollectProjectsSuccessResult[];
      selectedProjects: CollectProjectsSuccessResult[];
      /** The config dirs of Storybooks that were found but could not be read. */
      unreadConfigDirs: string[];
    }
  | undefined
> => {
  try {
    const task = prompt.spinner({ id: 'detect-projects' });
    task.start('Detecting projects...');

    // Determine configuration directories
    let detectedConfigDirs: string[] = options.configDir ?? [];
    if (!options.configDir || options.configDir.length === 0) {
      detectedConfigDirs = await findStorybookProjects();
    }
    if (detectedConfigDirs.length === 0) {
      task.stop('No .storybook directory found');
      if (options.yes) {
        throw new UpgradeStorybookConfigDirNotFoundError();
      }
      const configDir = await prompt.text({
        message:
          'No Storybook projects were found. Please enter the path to the .storybook directory for the project you want to upgrade.',
      });
      detectedConfigDirs = [configDir];
      task.start('Detecting projects...');
    }

    let count = 0;
    const projects = await collectProjects(options, detectedConfigDirs, () =>
      task.message(`Detecting projects: ${++count} projects`)
    );
    task.stop(`${projects.length} ${projects.length > 1 ? 'projects' : 'project'} detected`);

    // Separate valid and error projects
    const validProjects = projects.filter(isSuccessResult);
    const errorProjects = projects.filter(isErrorResult);
    logger.debug(
      `Found ${validProjects.length} valid projects and ${errorProjects.length} error projects`
    );

    if (validProjects.length > 0 && errorProjects.length > 0) {
      // The debug log has the full errors.
      logTracker.enableLogWriting();
      logger.warn(formatUnreadableProjects(errorProjects));
    }

    // Handle single project case
    if (validProjects.length === 1) {
      return {
        allProjects: validProjects,
        selectedProjects: validProjects,
        unreadConfigDirs: errorProjects.map(({ configDir }) => configDir),
      };
    }

    // Handle case with only errors
    if (validProjects.length === 0 && errorProjects.length > 0) {
      const errorMessage = errorProjects
        .map((project) => {
          const relativePath = getProjectRelativePath(project.configDir);
          return `${relativePath}:\n${project.error.stack || project.error.message}`;
        })
        .join('\n');

      throw new Error(
        `❌ Storybook found errors while collecting data for the following projects:\n${errorMessage}\nPlease fix the errors and run the upgrade command again.`
      );
    }

    // Handle multiple projects
    const selectedProjects = await handleMultipleProjects(
      validProjects,
      detectedConfigDirs,
      options.yes
    );

    return selectedProjects
      ? {
          allProjects: validProjects,
          selectedProjects,
          unreadConfigDirs: errorProjects.map(({ configDir }) => configDir),
        }
      : undefined;
  } catch (error) {
    if (
      !(error instanceof HandledError || error instanceof UpgradeStorybookConfigDirNotFoundError)
    ) {
      logger.error('Failed to get projects');
    }

    throw error;
  }
};

/**
 * Gets story file paths from a Storybook configuration directory
 *
 * @example
 *
 * ```typescript
 * const storiesPaths = await getStoriesPathsFromConfig(
 *   '/path/to/.storybook',
 *   '/path/to/project'
 * );
 * ```
 *
 * @param configDir - Path to the Storybook configuration directory
 * @param workingDir - Working directory for resolving relative paths
 * @returns Promise resolving to array of story file paths
 */
export const getEvaluatedStoryPaths = async (
  configDir: string,
  workingDir: string
): Promise<string[]> => {
  const { presets } = await experimental_loadStorybook({
    configDir,
    packageJson: {},
  });

  const stories = await presets.apply('stories', []);

  return getStoriesPathsFromConfig({
    stories,
    configDir,
    workingDir,
  });
};
