import { dirname, isAbsolute, join, normalize, resolve } from 'node:path';

import { logger, prompt } from 'storybook/internal/node-logger';

import detectIndent from 'detect-indent';
import * as find from 'empathic/find';
// eslint-disable-next-line depend/ban-dependencies
import { type ResultPromise } from 'execa';
// eslint-disable-next-line depend/ban-dependencies
import { globSync } from 'glob';
import picocolors from 'picocolors';
import { coerce, gt, satisfies, validRange } from 'semver';
import invariant from 'tiny-invariant';

import { HandledError } from '../utils/HandledError.ts';
import type { ExecuteCommandOptions } from '../utils/command.ts';
import { getPkgPrNewPackageSpecifier } from '../utils/get-pkg-pr-new-package-specifier.ts';
import * as effects from '../utils/effects.ts';
import { findFilesUp, getProjectRoot } from '../utils/paths.ts';
import { resolveStorybookVersionSpecifier } from '../utils/resolve-storybook-version-specifier.ts';
import storybookPackagesVersions from '../versions.ts';
import { getBundledVersion } from './PackageJson.ts';
import type { PackageJson, PackageJsonWithDepsAndDevDeps } from './PackageJson.ts';
import { LOCK_FILES } from './constants.ts';
import { type OverrideSource, toOverrides } from './overrides.ts';
import type { InstallationMetadata } from './types.ts';
import { getInstallErrorTail } from './util.ts';

export enum PackageManagerName {
  NPM = 'npm',
  YARN1 = 'yarn1',
  YARN2 = 'yarn2',
  PNPM = 'pnpm',
  BUN = 'bun',
}

type StorybookPackage = keyof typeof storybookPackagesVersions;

const indentSymbol = Symbol('indent');

type PackageJsonWithIndent = PackageJsonWithDepsAndDevDeps & {
  [indentSymbol]?: any;
};

/** Human-friendly labels for each package manager type */
const PACKAGE_MANAGER_LABEL: Record<PackageManagerName, string> = {
  [PackageManagerName.NPM]: 'npm',
  [PackageManagerName.YARN1]: 'Yarn Classic (v1)',
  [PackageManagerName.YARN2]: 'Yarn Berry',
  [PackageManagerName.PNPM]: 'pnpm',
  [PackageManagerName.BUN]: 'Bun',
};

function isValidPackageManagerName(name: string): name is PackageManagerName {
  return Object.hasOwn(PACKAGE_MANAGER_LABEL, name);
}

/**
 * Prints a package manager's name in a way that's easier to compute by humans and agents.
 * @param packageManager The package manager's internal name (e.g. "yarn1")
 * @return A human-friendly name for the package manager (e.g. "Yarn Classic (v1)")
 */
export function getPrettyPackageManagerName(packageManager: string | undefined): string {
  if (!packageManager) {
    return 'unknown package manager';
  }
  return isValidPackageManagerName(packageManager)
    ? PACKAGE_MANAGER_LABEL[packageManager]
    : packageManager;
}

/**
 * Extract package name and version from input
 *
 * @param pkg A string like `@storybook/cli`, `react` or `react@^16`
 * @returns A tuple of 2 elements: [packageName, packageVersion]
 */
export function getPackageDetails(pkg: string): [string, string?] {
  const isScopedPackage = pkg.startsWith('@');
  const scopeSeparatorIndex = isScopedPackage ? pkg.indexOf('/') : -1;
  const versionSeparatorIndex = isScopedPackage
    ? scopeSeparatorIndex === -1
      ? -1
      : pkg.indexOf('@', scopeSeparatorIndex + 1)
    : pkg.indexOf('@');

  if (versionSeparatorIndex <= 0) {
    return [pkg, undefined];
  }

  const packageName = pkg.slice(0, versionSeparatorIndex);
  const packageVersion = pkg.slice(versionSeparatorIndex + 1);
  return [packageName, packageVersion];
}

interface JsPackageManagerOptions {
  cwd?: string;
  configDir?: string;
  // The storiesPaths can be provided to properly calculate the location of all relevant package.json files
  storiesPaths?: string[];
}

export type PackageJsonInfo = {
  packageJsonPath: string;
  operationDir: string;
  packageJson: PackageJsonWithDepsAndDevDeps;
};

export abstract class JsPackageManager {
  abstract readonly type: PackageManagerName;

  /** The path to the primary package.json file (contains the `storybook` dependency). */
  readonly primaryPackageJson: PackageJsonInfo;

  /** The paths to all package.json files in the project root. */
  packageJsonPaths: string[];

  /**
   * The path to the Storybook instance directory. This is used to find the primary package.json
   * file in a repository.
   */
  readonly instanceDir: string;

  /** The current working directory. */
  protected readonly cwd: string;

  /** Cache for latest version results to avoid repeated network calls. */
  static readonly latestVersionCache = new Map<string, string | null>();

  /** Cache for installed version results to avoid repeated file system calls. */
  static readonly installedVersionCache = new Map<string, string | null>();

  /** Cache for package.json files to avoid repeated file system calls. */
  static readonly packageJsonCache = new Map<string, PackageJsonWithIndent>();

  constructor(options?: JsPackageManagerOptions) {
    this.cwd = options?.cwd || process.cwd();
    this.instanceDir = options?.configDir
      ? isAbsolute(options?.configDir)
        ? dirname(options?.configDir)
        : resolve(this.cwd, dirname(options?.configDir))
      : this.cwd;
    this.packageJsonPaths = JsPackageManager.listAllPackageJsonPaths(
      this.instanceDir,
      options?.storiesPaths
    );
    this.primaryPackageJson = this.#getPrimaryPackageJson();
  }

  /** Returns the name of the command to invoke this package manager. */
  abstract getCommandName(): string;

  /** Installs package dependencies. */
  abstract getInstallCommand(deps: string[], dev?: boolean): string;

  /** Runs arbitrary package scripts (as a string for display). */
  abstract getRunCommand(command: string): string;

  /** Returns the command to run the binary of a local package */
  abstract getPackageCommand(args: string[]): string;

  /** Returns the command to run the binary of a remote package, as `runPackageCommand` does with `useRemotePkg` */
  abstract getRemoteRunCommand(args: string[]): string;

  /** Get the package.json file for a given module from the nearest `node_modules` at or above `cwd`. */
  public async getModulePackageJSON(
    packageName: string,
    cwd = this.primaryPackageJson.operationDir
  ): Promise<PackageJson | null> {
    const packageJsonPath = find.up(join('node_modules', packageName, 'package.json'), {
      cwd,
      last: getProjectRoot(),
    });

    if (!packageJsonPath) {
      return null;
    }

    return JSON.parse(effects.readFileSync(packageJsonPath));
  }

  isStorybookInMonorepo() {
    const turboJsonPath = find.up(`turbo.json`, { last: getProjectRoot() });
    const rushJsonPath = find.up(`rush.json`, { last: getProjectRoot() });
    const nxJsonPath = find.up(`nx.json`, { last: getProjectRoot() });

    if (turboJsonPath || rushJsonPath || nxJsonPath) {
      return true;
    }

    const packageJsonPaths = findFilesUp(['package.json']);
    if (packageJsonPaths.length === 0) {
      return false;
    }

    for (const packageJsonPath of packageJsonPaths) {
      const packageJsonFile = effects.readFileSync(packageJsonPath);
      const packageJson = JSON.parse(packageJsonFile) as PackageJsonWithDepsAndDevDeps;

      if (packageJson.workspaces) {
        return true;
      }
    }

    return false;
  }

  /**
   * Prepare the files an install reads, such as the build scripts pnpm may run. A dry run stages
   * these changes, and only records the install itself.
   */
  protected prepareInstall(): void {}

  async installDependencies(options?: { force?: boolean; legacyPeerDeps?: boolean }) {
    this.prepareInstall();
    await effects.runCommand(`${this.getCommandName()} install`, () =>
      this.#installDependencies(options)
    );
  }

  async #installDependencies(options?: { force?: boolean; legacyPeerDeps?: boolean }) {
    try {
      const executeTask = this.installUsesTerminal
        ? prompt.executeTask
        : prompt.executeTaskWithSpinner;
      await executeTask(() => this.runInstall(options), {
        id: 'install-dependencies',
        intro: 'Installing dependencies...',
        error: 'Installation of dependencies failed!',
        success: 'Dependencies installed',
      });
    } catch (error) {
      // Callers like init rethrow this as a HandledError, which is never printed, so surface captured output.
      const tail = getInstallErrorTail(error);
      if (tail) {
        logger.error(tail);
        if (error instanceof Error && !error.message.includes(tail)) {
          error.message = `${error.message}\n\n${tail}`;
        }
      }
      throw error;
    }

    // Clear installed version cache after installation
    this.clearInstalledVersionCache();
  }

  async precheckStorybookPackageInstall(options: {
    storybookVersion: string;
    nonInteractive: boolean;
    installContext: 'create' | 'upgrade';
  }): Promise<void> {}

  async dedupeDependencies(options?: { force?: boolean; legacyPeerDeps?: boolean }) {
    await effects.runCommand(`${this.getCommandName()} dedupe`, () =>
      this.#dedupeDependencies(options)
    );
  }

  async #dedupeDependencies(options?: { force?: boolean; legacyPeerDeps?: boolean }) {
    await prompt.executeTask(
      (_signal) =>
        // eslint-disable-next-line local-rules/project-writes-through-effects -- dedupeDependencies runs this through effects, which records it in a dry run
        this.runInternalCommand(
          'dedupe',
          [
            ...(options?.force ? ['--force'] : []),
            ...(options?.legacyPeerDeps ? ['--legacy-peer-deps'] : []),
          ],
          this.cwd
        ),
      {
        intro: 'Deduplicating dependencies...',
        error: 'An error occurred while deduplicating dependencies.',
        success: 'Dependencies deduplicated',
      }
    );

    // Clear installed version cache after installation
    this.clearInstalledVersionCache();
  }

  /** Read the `package.json` file available in the provided directory */
  static getPackageJson(packageJsonPath: string): PackageJsonWithIndent {
    // Normalize path to absolute for consistent cache keys
    // Always use resolve() to ensure consistent format on Windows
    // (handles drive letter casing and path separator differences)
    // resolve() normalizes absolute paths too, ensuring consistent cache keys
    const absolutePath = normalize(resolve(packageJsonPath));

    // Check cache first
    const cached = JsPackageManager.packageJsonCache.get(absolutePath);
    if (cached) {
      logger.debug(`Using cached package.json for ${absolutePath}...`);
      return cached;
    }

    // Read from disk if not in cache
    const jsonContent = effects.readFileSync(absolutePath);
    const packageJSON = JSON.parse(jsonContent);
    // Symbol key keeps this metadata non-enumerable so JSON.stringify omits it
    packageJSON[indentSymbol] = detectIndent(jsonContent).indent ?? 2;

    const result: PackageJsonWithIndent = {
      ...packageJSON,
      dependencies: { ...(packageJSON.dependencies || {}) },
      devDependencies: { ...(packageJSON.devDependencies || {}) },
      peerDependencies: { ...(packageJSON.peerDependencies || {}) },
    };

    // Store in cache
    JsPackageManager.packageJsonCache.set(absolutePath, result);

    return result;
  }

  #getIndent(filePath: string): string | number {
    try {
      const packageJson = JsPackageManager.getPackageJson(filePath);
      return packageJson[indentSymbol];
    } catch (e) {
      return 2;
    }
  }

  writePackageJson(packageJson: PackageJson, directory = this.cwd) {
    const packageJsonToWrite = { ...packageJson };
    const dependencyTypes = ['dependencies', 'devDependencies', 'peerDependencies'] as const;

    // Remove empty dependency objects
    dependencyTypes.forEach((type) => {
      if (packageJsonToWrite[type] && Object.keys(packageJsonToWrite[type]).length === 0) {
        delete packageJsonToWrite[type];
      }
    });
    const filePath = join(directory, 'package.json');
    const indent = this.#getIndent(filePath);
    const packageJsonPath = normalize(resolve(directory, 'package.json'));
    const content = `${JSON.stringify(packageJsonToWrite, null, indent)}\n`;
    effects.writeFileSync(packageJsonPath, content);

    // Update cache with the written content
    // Ensure dependencies and devDependencies exist (even if empty) to match PackageJsonWithDepsAndDevDeps type
    const cachedPackageJson = packageJsonToWrite as PackageJsonWithIndent;
    cachedPackageJson.dependencies = { ...(packageJsonToWrite.dependencies || {}) };
    cachedPackageJson.devDependencies = { ...(packageJsonToWrite.devDependencies || {}) };
    cachedPackageJson.peerDependencies = { ...(packageJsonToWrite.peerDependencies || {}) };
    cachedPackageJson[indentSymbol] = indent;
    JsPackageManager.packageJsonCache.set(packageJsonPath, cachedPackageJson);
  }

  getAllDependencies() {
    const allDependencies: Record<string, string> = {};

    for (const packageJsonPath of this.packageJsonPaths) {
      const packageJson = JsPackageManager.getPackageJson(packageJsonPath);
      const { dependencies, devDependencies, peerDependencies } = packageJson;

      Object.assign(allDependencies, dependencies, devDependencies, peerDependencies);
    }

    return allDependencies;
  }

  isDependencyInstalled(dependency: string) {
    return Object.keys(this.getAllDependencies()).includes(dependency);
  }

  /**
   * Resolve the effective version/range of a declared dependency: the installed version if present,
   * otherwise the declared semver range. Returns null when the package is not declared or only a
   * non-semver specifier is declared. PNPMProxy additionally resolves pnpm `catalog:` references.
   */
  public async getDeclaredVersionSpecifier(packageName: string): Promise<string | null> {
    const installed = await this.getInstalledVersion(packageName);
    if (installed) {
      return installed;
    }
    const declared = this.getAllDependencies()[packageName];
    const range = declared && this.getDeclaredRange(packageName, declared);
    return range && validRange(range) ? range : null;
  }

  /**
   * Write `name@version` upgrade specifiers for dependencies that `declared` references through a
   * catalog into the catalog file, and return the remaining specifiers for package.json. Only
   * PNPMProxy supports catalogs, so the base implementation writes nothing and returns every
   * specifier.
   */
  public writeCatalogUpgrades(
    specifiers: string[],
    _declared: Partial<Record<string, string>>
  ): string[] {
    return specifiers;
  }

  /**
   * List the `overrides`, `resolutions` and `pnpm.overrides` fields of the root package.json, the only
   * manifest whose overrides package managers apply.
   */
  public getOverrideSources(): OverrideSource[] {
    const path = this.#findRootPackageJsonPath();
    const packageJson = JsPackageManager.getPackageJson(path);
    const fields: [string, unknown][] = [
      ['overrides', packageJson.overrides],
      ['resolutions', packageJson.resolutions],
      ['pnpm.overrides', packageJson.pnpm?.overrides],
    ];
    return fields.flatMap(([field, value]) => {
      const overrides = toOverrides(value);
      return overrides ? [{ path, field, overrides }] : [];
    });
  }

  /**
   * Pin `packages` to `version`, mirroring how `anchorPackage` is declared. The base implementation
   * pins each directly (`pkg@version`). PNPMProxy overrides this to honor pnpm catalogs: when
   * `anchorPackage` is declared through a catalog, the packages are registered in that catalog and
   * referenced as `catalog:` instead. Returns the install specifiers to write to package.json.
   */
  public applyVersionToRelatedPackages(
    packages: string[],
    version: string,
    _anchorPackage: string
  ): string[] {
    return packages.map((pkg) => `${pkg}@${version}`);
  }

  /**
   * Add dependencies to a project using `yarn add` or `npm install`.
   *
   * @example
   *
   * ```ts
   * addDependencies(options, [
   *   `@storybook/react@${storybookVersion}`,
   *   `@storybook/addon-links@${linksVersion}`,
   * ]);
   * ```
   *
   * @param {Object} options Contains `skipInstall`, `packageJson` and `installAsDevDependencies`
   *   which we use to determine how we install packages.
   * @param {Array} dependencies Contains a list of packages to add.
   */
  public async addDependencies(
    options:
      | {
          skipInstall: true;
          type: 'dependencies' | 'devDependencies' | 'peerDependencies';
          writeOutputToFile?: boolean;
          packageJsonInfo?: PackageJsonInfo;
        }
      | {
          skipInstall?: false;
          type: 'dependencies' | 'devDependencies';
          writeOutputToFile?: boolean;
          packageJsonInfo?: PackageJsonInfo;
        },
    dependencies: string[]
  ): Promise<void | ResultPromise> {
    const {
      skipInstall,
      writeOutputToFile = true,
      packageJsonInfo = this.primaryPackageJson,
    } = options;

    if (skipInstall) {
      const { operationDir, packageJson } = packageJsonInfo;
      const dependenciesMap: Record<string, string> = {};

      for (const dep of dependencies) {
        const [packageName, packageVersion] = getPackageDetails(dep);
        dependenciesMap[packageName] = packageVersion ?? 'latest';
      }

      const targetDeps = packageJson[options.type] as Record<string, string>;

      Object.assign(targetDeps, dependenciesMap);
      this.writePackageJson(packageJson, operationDir);
    } else {
      const dev = options.type === 'devDependencies';
      this.prepareInstall();
      return effects.runCommand(this.getInstallCommand(dependencies, dev), () =>
        this.#runAddDependencies(dependencies, dev, writeOutputToFile)
      );
    }
  }

  #runAddDependencies(
    dependencies: string[],
    installAsDevDependencies: boolean,
    writeOutputToFile: boolean
  ) {
    try {
      const result = this.runAddDeps(dependencies, installAsDevDependencies, writeOutputToFile);

      // Clear installed version cache after adding dependencies
      this.clearInstalledVersionCache();

      return result;
    } catch (e: any) {
      logger.error('\nAn error occurred while adding dependencies to your package.json:');
      logger.log(String(e));
      if (e?.fromStorybook) {
        throw e;
      }
      throw new HandledError(e);
    }
  }

  /**
   * Replace a dependency with another package in every package.json of the project, in the same
   * dependency field. A package.json that already declares the replacement only loses the old
   * dependency. The method does not run a package manager install.
   *
   * @example
   *
   * ```ts
   * replaceDependency('@storybook/addon-svelte-csf', '@storybook/svelte-vite', '^11.0.0');
   * ```
   *
   * @param version The version range for the replacement, unless the package.json declares
   *   `storybook` with a semver range: then the replacement gets the same range as `storybook`.
   * @returns The paths of the package.json files that changed.
   */
  replaceDependency(dependency: string, replacement: string, version: string): string[] {
    const changed: string[] = [];
    for (const packageJsonPath of this.packageJsonPaths) {
      const packageJson = JsPackageManager.getPackageJson(packageJsonPath);
      const fields = (['dependencies', 'devDependencies', 'peerDependencies'] as const).filter(
        (field) => packageJson[field]?.[dependency]
      );
      if (fields.length === 0) {
        continue;
      }
      const declaresReplacement = [
        packageJson.dependencies,
        packageJson.devDependencies,
        packageJson.peerDependencies,
      ].some((deps) => deps?.[replacement]);
      const storybookRange =
        packageJson.dependencies?.storybook ?? packageJson.devDependencies?.storybook;
      // A `catalog:` or `workspace:` specifier names an entry for `storybook`, not for the replacement.
      const storybookVersion =
        storybookRange && validRange(storybookRange) ? storybookRange : undefined;
      for (const field of fields) {
        delete packageJson[field]![dependency];
        if (!declaresReplacement) {
          packageJson[field]![replacement] = storybookVersion ?? version;
        }
      }
      this.writePackageJson(packageJson, dirname(packageJsonPath));
      changed.push(packageJsonPath);
    }
    return changed;
  }

  /**
   * Upgrade a dependency that the project resolves to `installedVersion`. Every package.json that
   * declares it in `dependencies` or `devDependencies` with a range that `installedVersion`
   * satisfies gets the version in `specifier`, in the same field. An `npm:` alias of the same
   * package counts as its range. A catalog reference stays in package.json, and the catalog gets
   * the new version. When no package.json declares it that way,
   * the primary package.json gets it in `devDependencies`. The method does not run a package
   * manager install.
   *
   * @example
   *
   * ```ts
   * upgradeDeclaredDependency('typescript@^7.1', '7.0.2');
   * ```
   */
  upgradeDeclaredDependency(specifier: string, installedVersion: string): void {
    const [dependency, version = 'latest'] = getPackageDetails(specifier);
    let declared = false;
    for (const packageJsonPath of this.packageJsonPaths) {
      const packageJson = JsPackageManager.getPackageJson(packageJsonPath);
      let modified = false;
      for (const field of ['dependencies', 'devDependencies'] as const) {
        const declarations = packageJson[field];
        const range =
          declarations?.[dependency] && this.getDeclaredRange(dependency, declarations[dependency]);
        if (!range || !satisfies(installedVersion, range)) {
          continue;
        }
        declared = true;
        if (this.writeCatalogUpgrades([specifier], declarations).length > 0) {
          declarations[dependency] = version;
          modified = true;
        }
      }
      if (modified) {
        this.writePackageJson(packageJson, dirname(packageJsonPath));
      }
    }
    if (!declared) {
      const { packageJson, operationDir } = this.primaryPackageJson;
      packageJson.devDependencies = { ...packageJson.devDependencies, [dependency]: version };
      this.writePackageJson(packageJson, operationDir);
    }
  }

  /**
   * The semver range that a package.json declaration stands for, or null when it has none: the
   * declaration itself, or the range of an `npm:` alias of the same package. PNPMProxy resolves a
   * catalog reference to the catalog's range.
   */
  public getDeclaredRange(packageName: string, declared: string): string | null {
    const alias = `npm:${packageName}@`;
    return declared.startsWith(alias) ? declared.slice(alias.length) : declared;
  }

  /**
   * Removing dependencies from the package.json file, which is found first starting from the
   * instance root. The method does not run a package manager install like `npm install`.
   *
   * @example
   *
   * ```ts
   * removeDependencies([`@storybook/react`]);
   * ```
   *
   * @param dependencies Contains a list of packages to remove.
   */
  async removeDependencies(dependencies: string[]): Promise<void> {
    for (const pjPath of this.packageJsonPaths) {
      try {
        const packageJson = JsPackageManager.getPackageJson(pjPath);
        let modified = false;
        dependencies.forEach((dep) => {
          if (packageJson.dependencies && packageJson.dependencies[dep]) {
            delete packageJson.dependencies[dep];
            modified = true;
          }
          if (packageJson.devDependencies && packageJson.devDependencies[dep]) {
            delete packageJson.devDependencies[dep];
            modified = true;
          }
          if (packageJson.peerDependencies && packageJson.peerDependencies[dep]) {
            delete packageJson.peerDependencies[dep];
            modified = true;
          }
        });
        if (modified) {
          this.writePackageJson(packageJson, dirname(pjPath));
          break;
        }
      } catch (e) {
        logger.warn(`Could not process ${pjPath} for dependency removal: ${String(e)}`);
      }
    }
  }

  /**
   * Return an array of strings matching following format: `<storybook_package_name>@<package_latest_version>`
   *
   * For packages in the storybook monorepo, when the latest version is equal to the version of the
   * current CLI the version is not added to the string.
   *
   * When a package is in the monorepo, and the version is not equal to the CLI version, the version
   * is taken from the versions.ts file and added to the string.
   *
   * When a package is not in the monorepo, we don't change the package version and return the package name as is.
   * The package manager will resolve the latest version of the package upon installing it.
   *
   * The Storybook version specifier comes from the `STORYBOOK_VERSION_SPECIFIER` env var, then the
   * process ancestry, and otherwise the CLI version.
   *
   * @param packages
   */
  public getVersionedPackages(packages: string[]): Promise<string[]> {
    const storybookVersionSpecifier = resolveStorybookVersionSpecifier();
    return Promise.all(
      packages.map(async (pkg) => {
        const [packageName, packageVersion] = getPackageDetails(pkg);

        // If the packageVersion is specified and we are not dealing with a storybook package,
        // just return the requested version.
        if (!(packageName in storybookPackagesVersions)) {
          return pkg;
        }

        if (packageName in storybookPackagesVersions) {
          const pkgPrNewSpecifier = getPkgPrNewPackageSpecifier(
            packageName,
            storybookVersionSpecifier
          );

          if (pkgPrNewSpecifier) {
            return `${packageName}@${pkgPrNewSpecifier}`;
          }
        }

        const latestInRange = await this.latestVersion(packageName, packageVersion);

        const k = packageName as keyof typeof storybookPackagesVersions;
        const currentVersion = storybookPackagesVersions[k];

        const isLatestStableRelease = currentVersion === latestInRange;

        if (isLatestStableRelease || !currentVersion) {
          return `${packageName}@^${latestInRange}`;
        }

        return `${packageName}@${currentVersion}`;
      })
    );
  }

  /**
   * Return an array of string standing for the latest version of the input packages. To be able to
   * identify which version goes with which package the order of the input array is keep.
   *
   * @param packageNames
   */
  public getVersions(...packageNames: string[]): Promise<string[]> {
    return Promise.all(
      packageNames.map((packageName) => {
        return this.getVersion(packageName);
      })
    );
  }

  /**
   * Return the latest version of the input package available on npmjs registry. If constraint are
   * provided it return the latest version matching the constraints.
   *
   * For `@storybook/*` packages the latest version is retrieved from `cli/src/versions.json` file
   * directly
   *
   * @param packageName The name of the package
   * @param constraint A valid semver constraint, example: '1.x || >=2.5.0 || 5.0.0 - 7.2.3'
   */
  public async getVersion(packageName: string, constraint?: string): Promise<string> {
    let current: string | undefined;

    if (packageName in storybookPackagesVersions) {
      current = storybookPackagesVersions[packageName as StorybookPackage];
    }

    let latest;
    try {
      latest = await this.latestVersion(packageName, constraint);
      if (!latest) {
        throw new Error(`No version found for ${packageName}`);
      }
    } catch (e) {
      if (current) {
        logger.warn(`\n     ${picocolors.yellow(String(e))}`);
        return current;
      }

      logger.error(`\n     ${picocolors.red(String(e))}`);
      throw new HandledError(e);
    }

    const versionToUse =
      current && (!constraint || satisfies(current, constraint)) && gt(current, latest)
        ? current
        : latest;
    return `^${versionToUse}`;
  }

  /**
   * Get the latest version of the package available on npmjs.com. If constraint is set then it
   * returns a version satisfying it, otherwise the latest version available is returned.
   *
   * @param packageName Name of the package
   * @param constraint Version range to use to constraint the returned version
   */
  public async latestVersion(packageName: string, constraint?: string): Promise<string | null> {
    // Create cache key that includes both package name and constraint
    const cacheKey = constraint ? `${packageName}@${constraint}` : packageName;

    // Check cache first
    const cachedVersion = JsPackageManager.latestVersionCache.get(cacheKey);
    if (cachedVersion) {
      logger.debug(`Using cached version for ${packageName}...`);
      return cachedVersion;
    }

    let result: string;

    logger.debug(`Getting CLI versions from NPM for ${packageName}...`);
    try {
      if (!constraint) {
        result = await this.runGetVersions(packageName, false);
      } else {
        const versions = await this.runGetVersions(packageName, true);

        const latestVersionSatisfyingTheConstraint = versions
          .reverse()
          .find((version) => satisfies(version, constraint));

        invariant(
          latestVersionSatisfyingTheConstraint != null,
          `No version satisfying the constraint: ${packageName}${constraint}`
        );
        result = latestVersionSatisfyingTheConstraint;
      }

      // Cache the result before returning
      JsPackageManager.latestVersionCache.set(cacheKey, result);
      return result;
    } catch (e) {
      logger.debug(`Failed to fetch the latest version for ${packageName}: ${String(e)}`);
      JsPackageManager.latestVersionCache.set(cacheKey, null);
      return null;
    }
  }

  /**
   * Get the `peerDependencies` of a published package version. The lookup runs through the
   * package manager, so the user's registry, auth, proxy, and certificate settings apply.
   *
   * @param packageName Name of the package
   * @param version Exact version to read
   * @returns The peer dependencies, an empty object if there are none, or `null` if the lookup
   *   failed
   */
  public async getPublishedPeerDependencies(
    packageName: string,
    version: string
  ): Promise<Record<string, string> | null> {
    try {
      return (await this.runGetPeerDependencies(`${packageName}@${version}`)) ?? {};
    } catch (e) {
      logger.debug(`Failed to fetch the peer dependencies of ${packageName}@${version}: ${e}`);
      return null;
    }
  }

  /**
   * Clear the latest version cache. Useful for testing or when you want to refresh version
   * information.
   *
   * @param packageName Optional package name to clear only specific entries. If not provided,
   *   clears all cache.
   */
  public static clearLatestVersionCache(packageName?: string): void {
    if (packageName) {
      // Clear all cache entries for this package (both with and without constraints)
      const keysToDelete = Array.from(JsPackageManager.latestVersionCache.keys()).filter(
        (key) => key === packageName || key.startsWith(`${packageName}@`)
      );
      keysToDelete.forEach((key) => JsPackageManager.latestVersionCache.delete(key));
    } else {
      // Clear all cache
      JsPackageManager.latestVersionCache.clear();
    }
  }

  /**
   * Clear the installed version cache for a specific package or all packages.
   *
   * @param packageName Optional package name to clear from cache. If not provided, clears all.
   */
  public clearInstalledVersionCache(packageName?: string): void {
    if (packageName) {
      // Clear all cache entries for this package across all working directories
      const keysToDelete = Array.from(JsPackageManager.installedVersionCache.keys()).filter((key) =>
        key.endsWith(`::${packageName}`)
      );
      keysToDelete.forEach((key) => JsPackageManager.installedVersionCache.delete(key));
    } else {
      JsPackageManager.installedVersionCache.clear();
    }
  }

  /**
   * Clear both the latest version cache and installed version cache. This should be called after
   * any operation that modifies dependencies.
   */
  public clearAllVersionCaches(): void {
    JsPackageManager.clearLatestVersionCache();
    this.clearInstalledVersionCache();
  }

  public addStorybookCommandInScripts(options?: { port: number; preCommand?: string }) {
    const sbPort = options?.port ?? 6006;
    const storybookCmd = `storybook dev -p ${sbPort}`;
    const buildStorybookCmd = `storybook build`;

    const preCommand = options?.preCommand ? this.getRunCommand(options.preCommand) : undefined;

    this.addScripts({
      storybook: [preCommand, storybookCmd].filter(Boolean).join(' && '),
      'build-storybook': [preCommand, buildStorybookCmd].filter(Boolean).join(' && '),
    });
  }

  public addScripts(scripts: Record<string, string>) {
    const { operationDir, packageJson } = this.#getPrimaryPackageJson();

    packageJson.scripts = {
      ...packageJson.scripts,
      ...scripts,
    };
    this.writePackageJson(packageJson, operationDir);
  }

  public addPackageResolutions(versions: Record<string, string>) {
    const { operationDir, packageJson } = this.#getPrimaryPackageJson();

    const resolutions = this.getResolutions(packageJson, versions);
    this.writePackageJson({ ...packageJson, ...resolutions }, operationDir);
  }

  // Must let the lockfile change: every caller installs right after it edited package.json.
  protected abstract runInstall(options?: {
    force?: boolean;
    legacyPeerDeps?: boolean;
  }): ResultPromise;

  protected get installUsesTerminal(): boolean {
    return false;
  }

  protected abstract runAddDeps(
    dependencies: string[],
    installAsDevDependencies: boolean,
    writeOutputToFile?: boolean
  ): ResultPromise;

  protected abstract getResolutions(
    packageJson: PackageJson,
    versions: Record<string, string>
  ): Record<string, any>;

  /**
   * Get the latest or all versions of the input package available on npmjs.com
   *
   * @param packageName Name of the package
   * @param fetchAllVersions Should return
   */
  protected abstract runGetVersions<T extends boolean>(
    packageName: string,
    fetchAllVersions: T
  ): // Use generic and conditional type to force `string[]` if fetchAllVersions is true and `string` if false
  Promise<T extends true ? string[] : string>;

  /**
   * Read the `peerDependencies` field of a published package version from the registry
   *
   * @param packageSpec Package name and exact version, e.g. `storybook@11.0.0`
   */
  protected abstract runGetPeerDependencies(
    packageSpec: string
  ): Promise<Record<string, string> | undefined>;

  public abstract getRegistryURL(): Promise<string | undefined>;

  public abstract runInternalCommand(
    command: string,
    args: string[],
    cwd?: string,
    stdio?: 'inherit' | 'pipe' | 'ignore'
  ): ResultPromise;
  public abstract runPackageCommand(
    options: Omit<ExecuteCommandOptions, 'command'> & { args: string[]; useRemotePkg?: boolean }
  ): ResultPromise;
  public abstract findInstallations(pattern?: string[]): Promise<InstallationMetadata | undefined>;
  public abstract findInstallations(
    pattern?: string[],
    options?: { depth: number }
  ): Promise<InstallationMetadata | undefined>;

  /** Returns the installed version of a specified package */
  public async getInstalledVersion(packageName: string): Promise<string | null> {
    const cacheKey = `${this.instanceDir}::${packageName}`;

    try {
      // Check cache first
      const cachedVersion = JsPackageManager.installedVersionCache.get(cacheKey);
      if (cachedVersion !== undefined) {
        logger.debug(`Using cached installed version for ${packageName}...`);
        return cachedVersion;
      }

      logger.debug(`Getting installed version for ${packageName}...`);

      const resolvedPackageJson = await this.getModulePackageJSON(packageName, this.instanceDir);
      // Package managers report an alias such as Vite+'s `vite` by its own version.
      let version = getBundledVersion(resolvedPackageJson, packageName) ?? null;

      if (!version) {
        const installations = await this.findInstallations([packageName]);
        if (installations) {
          version = Object.entries(installations.dependencies)[0]?.[1]?.[0].version || null;
        } else {
          // A listing that failed says nothing about the package, so trust the copy that resolves.
          version = resolvedPackageJson?.version ?? null;
        }
      }

      if (!version) {
        logger.debug(`No installations found for ${packageName}`);
        // Cache the null result
        JsPackageManager.installedVersionCache.set(cacheKey, null);
        return null;
      }

      const coercedVersion = coerce(version, { includePrerelease: true })?.toString() ?? version;

      logger.debug(`Installed version for ${packageName}: ${coercedVersion}`);
      // Cache the result
      JsPackageManager.installedVersionCache.set(cacheKey, coercedVersion);

      return coercedVersion;
    } catch (e) {
      logger.error(`Error getting installed version for ${packageName}: ${String(e)}`);
      JsPackageManager.installedVersionCache.set(cacheKey, null);
      return null;
    }
  }

  public async isPackageInstalled(packageName: string): Promise<boolean> {
    const version = await this.getInstalledVersion(packageName);
    return version !== null;
  }

  /**
   * Searches for a dependency/devDependency in all package.json files and returns the version of
   * the dependency.
   */
  public getDependencyVersion(dependency: string): string | null {
    logger.debug(`Getting dependency version for ${dependency}...`);
    const dependencyVersion = this.packageJsonPaths
      .map((path) => {
        const packageJson = JsPackageManager.getPackageJson(path);
        return packageJson.dependencies?.[dependency] ?? packageJson.devDependencies?.[dependency];
      })
      .filter(Boolean);
    return dependencyVersion[0] ?? null;
  }

  // Helper to read and check a package.json for storybook dependency
  static hasStorybookDependency(packageJsonPath: string): boolean {
    try {
      const content = effects.readFileSync(packageJsonPath);
      const packageJson = JSON.parse(content) as PackageJsonWithDepsAndDevDeps;
      return !!(
        (packageJson.dependencies && packageJson.dependencies.storybook) ||
        (packageJson.devDependencies && packageJson.devDependencies.storybook)
      );
    } catch (error) {
      return false; // If file doesn't exist or is unreadable, or JSON is invalid
    }
  }

  // Helper to read and check a package.json for storybook dependency
  static hasAnyStorybookDependency(packageJsonPath: string): boolean {
    try {
      const content = effects.readFileSync(packageJsonPath);
      const packageJson = JSON.parse(content) as PackageJsonWithDepsAndDevDeps;
      const allDeps = {
        ...packageJson.dependencies,
        ...packageJson.devDependencies,
      };

      return Object.keys(allDeps).some((dep) => dep.includes('storybook'));
    } catch (error) {
      return false; // If file doesn't exist or is unreadable, or JSON is invalid
    }
  }

  /**
   * Find the primary package.json file in the project root. The primary package.json file is the
   * one that contains the `storybook` dependency. If no primary package.json file is found, the
   * function will return the package.json file in the project root.
   */
  #findPrimaryPackageJsonPath(): string {
    for (const packageJsonPath of this.packageJsonPaths) {
      const hasStorybook = JsPackageManager.hasStorybookDependency(packageJsonPath);
      if (hasStorybook) {
        return packageJsonPath;
      }
    }

    // Fall back to cwd package.json
    return this.packageJsonPaths[0] ?? resolve(this.cwd, 'package.json');
  }

  /** Find the package.json whose `workspaces` include `packageJsonPath`, if any. */
  protected findWorkspaceRootPackageJsonPath(packageJsonPath: string): string | undefined {
    return this.packageJsonPaths.find((ancestorPath) => {
      const workspaces = JsPackageManager.getPackageJson(ancestorPath).workspaces;
      const patterns = Array.isArray(workspaces) ? workspaces : workspaces?.packages;
      if (!patterns?.length) {
        return false;
      }
      return globSync(
        patterns
          .filter((pattern: string) => !pattern.startsWith('!'))
          .map((pattern: string) => `${pattern}/package.json`),
        {
          cwd: dirname(ancestorPath),
          absolute: true,
          ignore: patterns
            .filter((pattern: string) => pattern.startsWith('!'))
            .map((pattern: string) => `${pattern.slice(1)}/package.json`),
        }
      )
        .map(normalize)
        .includes(normalize(packageJsonPath));
    });
  }

  /** The package.json beside the closest lockfile, else the workspace root, else the primary one. */
  #findRootPackageJsonPath(): string {
    const lockfilePath = find.any(LOCK_FILES, {
      cwd: this.primaryPackageJson.operationDir,
      last: getProjectRoot(),
    });
    if (lockfilePath) {
      return join(dirname(lockfilePath), 'package.json');
    }
    const { packageJsonPath } = this.primaryPackageJson;
    return normalize(this.findWorkspaceRootPackageJsonPath(packageJsonPath) ?? packageJsonPath);
  }

  /** List all package.json files starting from the given directory and stopping at the project root. */
  static listAllPackageJsonPaths(instanceDir: string, storiesPaths?: string[]): string[] {
    const packageJsonPaths = findFilesUp(['package.json'], instanceDir);

    if (!storiesPaths) {
      return packageJsonPaths;
    }

    // 1. Find all package.json files starting from the project root
    const projectRoot = getProjectRoot();
    const allPackageJsonFiles = globSync('**/package.json', {
      cwd: projectRoot,
      absolute: true,
      ignore: ['**/node_modules/**', '**/dist/**'],
    });

    // 2. Only keep the ones that are parents of at least one of the storiesPaths
    const relevantPackageJsons = allPackageJsonFiles.filter((packageJsonPath) => {
      const packageDir = dirname(packageJsonPath);
      return storiesPaths.some((storyPath) => storyPath.startsWith(packageDir));
    });

    // 3. Return the list of package.json paths
    return Array.from(new Set([...packageJsonPaths, ...relevantPackageJsons]));
  }

  /**
   * Get the primary package.json file and its operation directory. The primary package.json file is
   * the one that contains the storybook dependency. If the primary package.json file is not found,
   * the function returns information about thepackage.json file in the current working directory.
   */
  #getPrimaryPackageJson(): {
    packageJsonPath: string;
    operationDir: string;
    packageJson: PackageJsonWithDepsAndDevDeps;
  } {
    const finalTargetPackageJsonPath = this.#findPrimaryPackageJsonPath();

    return JsPackageManager.getPackageJsonInfo(finalTargetPackageJsonPath);
  }

  static getPackageJsonInfo(packageJsonPath: string): PackageJsonInfo {
    logger.debug(`Getting package.json info for ${packageJsonPath}...`);
    const operationDir = dirname(packageJsonPath);
    return {
      packageJsonPath,
      operationDir,
      get packageJson() {
        return JsPackageManager.getPackageJson(packageJsonPath);
      },
    };
  }
}
