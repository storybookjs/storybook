import { stripVTControlCharacters } from 'node:util';

import { prompt } from 'storybook/internal/node-logger';
import {
  FindPackageVersionsError,
  MinimumReleaseAgeHandledError,
} from 'storybook/internal/server-errors';

// eslint-disable-next-line depend/ban-dependencies
import type { ResultPromise } from 'execa';
import { dedent } from 'ts-dedent';

import { logger } from '../../node-logger/index.ts';
import type { ExecuteCommandOptions } from '../utils/command.ts';
import { executeCommand } from '../utils/command.ts';
import * as effects from '../utils/effects.ts';
import { JsPackageManager, PackageManagerName } from './JsPackageManager.ts';
import type { PackageJson } from './PackageJson.ts';
import type { InstallationMetadata, PackageMetadata } from './types.ts';
import {
  getAgeInMinutes,
  getErrorLogs,
  getLatestStableVersionAdheringToMinimumAgeGate,
  getStorybookRerunCommand,
  getStorybookRerunInstruction,
  hasStorybookMinimumAgeExclusions,
  parsePackageData,
  parsePackageTimeMap,
  parseReleaseTime,
  parseYarnMinimalAgeGateMinutes,
  readPackageVersions,
  STORYBOOK_PACKAGE_PATTERNS,
} from './util.ts';

// Yarn forces colours on GitHub Actions regardless of FORCE_COLOR, so disable them explicitly
// for every command whose output is parsed.
const PLAIN_OUTPUT_ENV = { FORCE_COLOR: 'false', YARN_ENABLE_COLORS: 'false' };

// more info at https://yarnpkg.com/advanced/error-codes
const CRITICAL_YARN2_ERROR_CODES = {
  YN0001: 'EXCEPTION',
  YN0002: 'MISSING_PEER_DEPENDENCY',
  YN0003: 'CYCLIC_DEPENDENCIES',
  YN0004: 'DISABLED_BUILD_SCRIPTS',
  YN0005: 'BUILD_DISABLED',
  YN0006: 'SOFT_LINK_BUILD',
  YN0007: 'MUST_BUILD',
  YN0008: 'MUST_REBUILD',
  YN0009: 'BUILD_FAILED',
  YN0010: 'RESOLVER_NOT_FOUND',
  YN0011: 'FETCHER_NOT_FOUND',
  YN0012: 'LINKER_NOT_FOUND',
  YN0013: 'FETCH_NOT_CACHED',
  YN0014: 'YARN_IMPORT_FAILED',
  YN0015: 'REMOTE_INVALID',
  YN0016: 'REMOTE_NOT_FOUND',
  YN0018: 'CACHE_CHECKSUM_MISMATCH',
  YN0019: 'UNUSED_CACHE_ENTRY',
  YN0020: 'MISSING_LOCKFILE_ENTRY',
  YN0022: 'TOO_MANY_MATCHING_WORKSPACES',
  YN0023: 'CONSTRAINTS_MISSING_DEPENDENCY',
  YN0024: 'CONSTRAINTS_INCOMPATIBLE_DEPENDENCY',
  YN0025: 'CONSTRAINTS_EXTRANEOUS_DEPENDENCY',
  YN0026: 'CONSTRAINTS_INVALID_DEPENDENCY',
  YN0027: 'CANT_SUGGEST_RESOLUTIONS',
  YN0028: 'FROZEN_LOCKFILE_EXCEPTION',
  YN0029: 'CROSS_DRIVE_VIRTUAL_LOCAL',
  YN0030: 'FETCH_FAILED',
  YN0031: 'DANGEROUS_NODE_MODULES',
  YN0035: 'NETWORK_ERROR',
  YN0046: 'AUTOMERGE_FAILED_TO_PARSE',
  YN0047: 'AUTOMERGE_IMMUTABLE',
  YN0048: 'AUTOMERGE_SUCCESS',
  YN0049: 'AUTOMERGE_REQUIRED',
  YN0050: 'DEPRECATED_CLI_SETTINGS',
  YN0059: 'INVALID_RANGE_PEER_DEPENDENCY',
  YN0060: 'INCOMPATIBLE_PEER_DEPENDENCY',
  YN0062: 'INCOMPATIBLE_OS',
  YN0063: 'INCOMPATIBLE_CPU',
  YN0069: 'REDUNDANT_PACKAGE_EXTENSION',
  YN0071: 'NM_CANT_INSTALL_EXTERNAL_SOFT_LINK',
  YN0072: 'NM_PRESERVE_SYMLINKS_REQUIRED',
  YN0074: 'NM_HARDLINKS_MODE_DOWNGRADED',
  YN0075: 'PROLOG_INSTANTIATION_ERROR',
  YN0076: 'INCOMPATIBLE_ARCHITECTURE',
  YN0077: 'GHOST_ARCHITECTURE',
  YN0078: 'RESOLUTION_MISMATCH',
  YN0080: 'NETWORK_DISABLED',
  YN0081: 'NETWORK_UNSAFE_HTTP',
  YN0082: 'RESOLUTION_FAILED',
  YN0083: 'AUTOMERGE_GIT_ERROR',
  YN0086: 'EXPLAIN_PEER_DEPENDENCIES_CTA',
  YN0090: 'OFFLINE_MODE_ENABLED',
};

// This encompasses Yarn Berry (v2+)
export class Yarn2Proxy extends JsPackageManager {
  readonly type = PackageManagerName.YARN2;

  installArgs: string[] | undefined;

  getInstallArgs(): string[] {
    if (!this.installArgs) {
      this.installArgs = [];
    }
    return this.installArgs;
  }

  getCommandName(): string {
    return 'yarn';
  }

  getRunCommand(command: string): string {
    return `yarn ${command}`;
  }

  getInstallCommand(deps: string[], dev: boolean): string {
    return `yarn add ${dev ? '-D ' : ''}${deps.join(' ')}`;
  }

  getPackageCommand(args: string[]): string {
    return `yarn exec ${args.join(' ')}`;
  }

  getRemoteRunCommand(args: string[]): string {
    return `yarn dlx ${args.join(' ')}`;
  }

  public runPackageCommand({
    args,
    useRemotePkg = false,
    ...options
  }: Omit<ExecuteCommandOptions, 'command'> & {
    args: string[];
    useRemotePkg?: boolean;
  }): ResultPromise {
    return executeCommand({
      command: 'yarn',
      args: [useRemotePkg ? 'dlx' : 'exec', ...args],
      ...options,
    });
  }

  public runInternalCommand(
    command: string,
    args: string[],
    cwd?: string,
    stdio?: 'inherit' | 'pipe' | 'ignore'
  ) {
    return executeCommand({
      command: 'yarn',
      args: [command, ...args],
      cwd: cwd ?? this.cwd,
      stdio,
      ...(stdio === 'pipe' && { env: PLAIN_OUTPUT_ENV }),
    });
  }

  public async findInstallations(pattern: string[], { depth = 99 }: { depth?: number } = {}) {
    const yarnArgs = ['info', '--name-only'];

    if (depth !== 0) {
      yarnArgs.push('--recursive');
    }

    try {
      const childProcess = await executeCommand({
        command: 'yarn',
        args: yarnArgs.concat(pattern),
        env: PLAIN_OUTPUT_ENV,
        cwd: this.instanceDir,
      });
      const commandResult = typeof childProcess.stdout === 'string' ? childProcess.stdout : '';

      logger.debug(`Installation found for ${pattern.join(', ')}: ${commandResult}`);

      return this.mapDependencies(commandResult, pattern);
    } catch (e) {
      logger.debug(`Error finding installations for ${pattern.join(', ')}: ${String(e)}`);
      return undefined;
    }
  }

  protected getResolutions(packageJson: PackageJson, versions: Record<string, string>) {
    return {
      resolutions: {
        ...packageJson.resolutions,
        ...versions,
      },
    };
  }

  protected runInstall() {
    // eslint-disable-next-line local-rules/project-writes-through-effects -- installDependencies runs this through effects, which records it in a dry run
    return executeCommand({
      command: 'yarn',
      // Yarn 3 and 4 freeze the lockfile when CI is set.
      args: ['install', '--no-immutable', ...this.getInstallArgs()],
      cwd: this.cwd,
      stdio: prompt.getPreferredStdio(),
    });
  }

  async installDependencies(options?: { force?: boolean }) {
    try {
      await super.installDependencies(options);
    } catch (error) {
      const logs = getErrorLogs(error);

      if (logs.includes('YN0016') && logs.includes('quarantined')) {
        const handledError = new MinimumReleaseAgeHandledError({
          packageManagerName: 'yarn',
          minimumReleaseAgeConfigName: 'npmMinimalAgeGate',
          minimumReleaseAgeConfigDocs: 'https://yarnpkg.com/configuration/yarnrc#npmMinimalAgeGate',
          minimumReleaseAgeExclusionsConfigName: 'npmPreapprovedPackages',
          minimumReleaseAgeExclusionsConfigDocs:
            'https://yarnpkg.com/configuration/yarnrc#npmPreapprovedPackages',
          failedPackage: this.extractQuarantinedPackage(logs),
          cause: error,
        });

        logger.error(handledError.message);
        throw handledError;
      }

      throw error;
    }
  }

  async precheckStorybookPackageInstall({
    storybookVersion,
    nonInteractive,
    installContext,
  }: {
    storybookVersion: string;
    nonInteractive: boolean;
    installContext: 'create' | 'upgrade';
  }): Promise<void> {
    const minimumAgeGate = await this.getMinimumAgeGate();

    if (!minimumAgeGate) {
      return;
    }

    const preapprovedPackages = await this.getPreapprovedPackages();
    if (!preapprovedPackages) {
      logger.debug('Skipping the age gate precheck: npmPreapprovedPackages could not be read.');
      return;
    }
    if (hasStorybookMinimumAgeExclusions(preapprovedPackages)) {
      return;
    }

    const timeMap = await this.getPackageTimeMap('storybook');
    if (!timeMap) {
      return;
    }

    const releaseTime = timeMap[storybookVersion];
    if (!releaseTime) {
      return;
    }

    const publishedAt = parseReleaseTime(releaseTime);
    if (!publishedAt) {
      return;
    }

    const ageMinutes = getAgeInMinutes(publishedAt, new Date());
    if (ageMinutes >= minimumAgeGate) {
      return;
    }

    const compatibleVersion = getLatestStableVersionAdheringToMinimumAgeGate(
      timeMap,
      minimumAgeGate
    );

    if (nonInteractive) {
      await this.updatePreapprovedPackages();
      logger.info(
        dedent`
          yarn npmMinimalAgeGate would block storybook@${storybookVersion} from being installed because it was released within the configured npmMinimalAgeGate window, so Storybook updated npmPreapprovedPackages for this project automatically.

          Added patterns: ${STORYBOOK_PACKAGE_PATTERNS.join(', ')}

          Read more:
          - https://yarnpkg.com/configuration/yarnrc#npmMinimalAgeGate
          - https://yarnpkg.com/configuration/yarnrc#npmPreapprovedPackages
        `
      );
      return;
    }

    logger.warn(
      `yarn npmMinimalAgeGate will block storybook@${storybookVersion} from being installed because it was published within the configured minimum-release-age window.`
    );

    const rerunError = new MinimumReleaseAgeHandledError({
      message: this.createMinimalAgeGateRerunMessage({
        currentVersion: storybookVersion,
        compatibleVersion,
        installContext,
      }),
    });

    const selection = await prompt.select(
      {
        message: 'How would you like to proceed?',
        options: [
          {
            label: 'Update yarn config to preapprove Storybook packages',
            value: 'exclude',
          },
          {
            label: compatibleVersion
              ? `Stop now and rerun with the most recent allowed release: storybook@${compatibleVersion}`
              : 'Stop now and rerun with an older stable Storybook release later',
            value: 'rerun',
          },
        ],
      },
      {
        onCancel: () => {
          logger.error(rerunError.message);
          throw rerunError;
        },
      }
    );

    if (selection === 'exclude') {
      await this.updatePreapprovedPackages();
      return;
    }

    logger.error(rerunError.message);
    throw rerunError;
  }

  protected runAddDeps(dependencies: string[], installAsDevDependencies: boolean) {
    let args = [...dependencies];

    if (installAsDevDependencies) {
      args = ['-D', ...args];
    }

    // eslint-disable-next-line local-rules/project-writes-through-effects -- addDependencies runs this through effects, which records it in a dry run
    return executeCommand({
      command: 'yarn',
      args: ['add', ...this.getInstallArgs(), ...args],
      stdio: prompt.getPreferredStdio(),
      cwd: this.primaryPackageJson.operationDir,
    });
  }

  public async getRegistryURL() {
    const process = executeCommand({
      command: 'yarn',
      args: ['config', 'get', 'npmRegistryServer'],
    });
    const result = await process;
    const url = (typeof result.stdout === 'string' ? result.stdout : '').trim();
    return url === 'undefined' ? undefined : url;
  }

  protected async runGetVersions<T extends boolean>(
    packageName: string,
    fetchAllVersions: T
  ): Promise<T extends true ? string[] : string> {
    try {
      const info = await this.queryNpmPackageInfo(packageName);

      if (!fetchAllVersions) {
        if (typeof info.version !== 'string' || info.version.length === 0) {
          throw new Error(`Missing version for ${packageName}`);
        }
        return info.version as T extends true ? string[] : string;
      }

      const versions = readPackageVersions(info.versions);
      if (!versions) {
        throw new Error(`Missing versions for ${packageName}`);
      }
      return versions as T extends true ? string[] : string;
    } catch (error) {
      throw new FindPackageVersionsError({
        error,
        packageManager: 'Yarn Berry',
        packageName,
      });
    }
  }

  protected async runGetPeerDependencies(
    packageSpec: string
  ): Promise<Record<string, string> | undefined> {
    const result = await this.runInternalCommand(
      'npm',
      ['info', packageSpec, '--fields', 'peerDependencies', '--json'],
      undefined,
      'pipe'
    );
    const output = typeof result.stdout === 'string' ? result.stdout : '';
    // `peerDependencies` is missing when the version has none.
    return JSON.parse(output).peerDependencies;
  }

  protected mapDependencies(input: string, pattern: string[]): InstallationMetadata {
    // A colour escape left in a line coerces to a bogus version (`\x1b[39m` reads as 39.0.0).
    const lines = stripVTControlCharacters(input).split('\n');
    const acc: Record<string, PackageMetadata[]> = {};
    const existingVersions: Record<string, string[]> = {};
    const duplicatedDependencies: Record<string, string[]> = {};

    lines.forEach((packageName) => {
      logger.debug(`Processing package ${packageName}`);
      if (
        !packageName ||
        !pattern.some((p) => new RegExp(`${p.replace(/\*/g, '.*')}`).test(packageName))
      ) {
        return;
      }

      const { name, value } = parsePackageData(packageName.replaceAll(`"`, ''));
      logger.debug(`Package ${name} found with version ${value.version}`);
      if (!existingVersions[name]?.includes(value.version)) {
        if (acc[name]) {
          acc[name].push(value);
        } else {
          acc[name] = [value];
        }

        existingVersions[name] = [...(existingVersions[name] || []), value.version];
        if (existingVersions[name].length > 1) {
          duplicatedDependencies[name] = existingVersions[name];
        }
      }
    });

    return {
      dependencies: acc,
      duplicatedDependencies,
      infoCommand: 'yarn why',
      dedupeCommand: 'yarn dedupe',
    };
  }

  private extractQuarantinedPackage(logs: string): string | null {
    const match = logs.match(
      /│\s+((?:@[^/\s]+\/)?[^@\s]+)@npm:([^:\s]+):\s+All versions satisfying/
    );

    if (!match) {
      return null;
    }

    const [, packageName, version] = match;
    return `${packageName}@${version}`;
  }

  private async getMinimumAgeGate(): Promise<number | null> {
    try {
      const result = await this.runInternalCommand(
        'config',
        ['get', 'npmMinimalAgeGate'],
        undefined,
        'pipe'
      );

      return parseYarnMinimalAgeGateMinutes(
        typeof result.stdout === 'string' ? result.stdout : undefined
      );
    } catch {
      return null;
    }
  }

  private async getPackageTimeMap(packageName: string): Promise<Record<string, string> | null> {
    try {
      const info = await this.queryNpmPackageInfo(packageName);
      // Yarn 6 returns a single version manifest without `time`, so the precheck is skipped there.
      return parsePackageTimeMap(info.time);
    } catch (error) {
      logger.debug(`Failed to read publish times for ${packageName}: ${String(error)}`);
      return null;
    }
  }

  private async queryNpmPackageInfo(packageName: string): Promise<Record<string, unknown>> {
    const result = await this.runInternalCommand(
      'npm',
      ['info', packageName, '--json'],
      undefined,
      'pipe'
    );
    const stdout = typeof result.stdout === 'string' ? result.stdout.trim() : '';
    const parsed: unknown = JSON.parse(stdout);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Unexpected npm info output for ${packageName}`);
    }
    return parsed as Record<string, unknown>;
  }

  private createMinimalAgeGateRerunMessage({
    currentVersion,
    compatibleVersion,
    installContext,
  }: {
    currentVersion: string;
    compatibleVersion: string | null;
    installContext: 'create' | 'upgrade';
  }): string {
    const rerunCommand = getStorybookRerunCommand(installContext, compatibleVersion);
    const rerunInstruction = getStorybookRerunInstruction(installContext);

    return dedent`
      yarn npmMinimalAgeGate blocked storybook@${currentVersion} from being installed.

      ${rerunInstruction}
      ${rerunCommand}

      Read more:
      - https://yarnpkg.com/configuration/yarnrc#npmMinimalAgeGate
    `;
  }

  private async updatePreapprovedPackages(): Promise<void> {
    const currentPreapprovedPackages = await this.getPreapprovedPackages();
    if (!currentPreapprovedPackages) {
      logger.debug('Not updating npmPreapprovedPackages: the current list could not be read.');
      return;
    }
    const nextPreapprovedPackages = Array.from(
      new Set([...currentPreapprovedPackages, ...STORYBOOK_PACKAGE_PATTERNS])
    );

    const value = JSON.stringify(nextPreapprovedPackages);
    await effects.runCommand(
      `${this.getCommandName()} config set npmPreapprovedPackages --json '${value}'`,
      () =>
        prompt.executeTaskWithSpinner(
          () =>
            this.runInternalCommand(
              'config',
              ['set', 'npmPreapprovedPackages', '--json', value],
              undefined,
              'pipe'
            ),
          {
            id: 'update-yarn-npm-preapproved-packages',
            intro: 'Updating yarn npmPreapprovedPackages...',
            error: 'Failed to update yarn npmPreapprovedPackages.',
            success: 'Updated yarn npmPreapprovedPackages',
          }
        )
    );
  }

  // `null` means the list could not be read (Yarn 6 prints "unimplemented"). It must not become `[]`,
  // because `updatePreapprovedPackages` would then overwrite the user's list in `.yarnrc.yml`.
  private async getPreapprovedPackages(): Promise<string[] | null> {
    try {
      const result = await this.runInternalCommand(
        'config',
        ['get', 'npmPreapprovedPackages', '--json'],
        undefined,
        'pipe'
      );
      const normalizedValue = typeof result.stdout === 'string' ? result.stdout.trim() : '';

      if (!normalizedValue) {
        return [];
      }

      return this.parsePreapprovedPackages(normalizedValue);
    } catch {
      return null;
    }
  }

  private parsePreapprovedPackages(value: string): string[] | null {
    if (value.includes('unimplemented')) {
      return null;
    }

    try {
      const parsedValue = JSON.parse(value);
      if (parsedValue == null) {
        return [];
      }
      return Array.isArray(parsedValue)
        ? parsedValue.filter(
            (entry): entry is string => typeof entry === 'string' && entry.length > 0
          )
        : null;
    } catch {
      const quoted = Array.from(value.matchAll(/['"]([^'"\n]+)['"]/g), (match) => match[1]);
      return quoted.length > 0 ? quoted : null;
    }
  }
}
