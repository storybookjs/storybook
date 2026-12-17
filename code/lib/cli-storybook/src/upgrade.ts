import { readFileSync } from 'node:fs';

import { PackageManagerName } from 'storybook/internal/common';
import {
  HandledError,
  type JsPackageManager,
  JsPackageManagerFactory,
  type KnownVersion,
  type SemVer,
  isCI,
  isCorePackage,
  readKnownVersion,
  updateProjectRecord,
} from 'storybook/internal/common';
import {
  CLI_COLORS,
  createHyperlink,
  logTracker,
  logger,
  prompt,
} from 'storybook/internal/node-logger';
import type { LogLevel } from 'storybook/internal/node-logger';
import {
  MinimumReleaseAgeHandledError,
  UpgradeStorybookToLowerVersionError,
  UpgradeStorybookUnknownCurrentVersionError,
} from 'storybook/internal/server-errors';
import { telemetry } from 'storybook/internal/telemetry';

import { sync as spawnSync } from 'cross-spawn';
import picocolors from 'picocolors';
import semver, { clean, lt } from 'semver';
import { dedent } from 'ts-dedent';

import { processAutoblockerResults } from './autoblock/utils.ts';
import {
  type AutomigrationCheckResult,
  type AutomigrationResult,
  runAutomigrations,
} from './automigrate/multi-project.ts';
import { FixStatus } from './automigrate/types.ts';
import { displayDoctorResults, runMultiProjectDoctor } from './doctor/index.ts';
import { configureDeferredAddons } from './postinstallAddon.ts';
import type { ProjectDoctorData, ProjectDoctorResults } from './doctor/types.ts';
import {
  type CollectProjectsSuccessResult,
  getProjects,
  shortenPath,
  upgradeStorybookDependencies,
} from './util.ts';

type Package = {
  package: string;
  version: string;
};

const versionRegex = /(@storybook\/[^@]+)@(\S+)/;
export const getStorybookVersion = (line: string) => {
  if (line.startsWith('npm ')) {
    return null;
  }
  const match = versionRegex.exec(line);

  if (!match || !clean(match[2])) {
    return null;
  }
  return {
    package: match[1],
    version: match[2],
  };
};

const deprecatedPackages = [
  {
    minVersion: '6.0.0-alpha.0',
    url: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#60-deprecations',
    deprecations: [
      '@storybook/addon-notes',
      '@storybook/addon-info',
      '@storybook/addon-contexts',
      '@storybook/addon-options',
      '@storybook/addon-centered',
    ],
  },
];

const formatPackage = (pkg: Package) => `${pkg.package}@${pkg.version}`;

const warnPackages = (pkgs: Package[]) => pkgs.map((pkg) => `- ${formatPackage(pkg)}`).join('\n');

export const checkVersionConsistency = () => {
  const lines = spawnSync('npm', ['ls'], { stdio: 'pipe' }).output.toString().split('\n');
  const storybookPackages = lines
    .map(getStorybookVersion)
    .filter((item): item is NonNullable<typeof item> => !!item)
    .filter((pkg) => isCorePackage(pkg.package));
  if (!storybookPackages.length) {
    logger.warn('No storybook core packages found.');
    logger.warn(`'npm ls | grep storybook' can show if multiple versions are installed.`);
    return;
  }
  storybookPackages.sort((a, b) => semver.rcompare(a.version, b.version));
  const latestVersion = storybookPackages[0].version;
  const outdated = storybookPackages.filter((pkg) => pkg.version !== latestVersion);
  if (outdated.length > 0) {
    logger.warn(
      dedent`Found ${outdated.length} outdated packages (relative to '${formatPackage(
        storybookPackages[0]
      )}')
      Please make sure your packages are updated to ensure a consistent experience:

      ${warnPackages(outdated)}`
    );
  }

  deprecatedPackages.forEach(({ minVersion, url, deprecations }) => {
    if (semver.gte(latestVersion, minVersion)) {
      const deprecated = storybookPackages.filter((pkg) => deprecations.includes(pkg.package));
      if (deprecated.length > 0) {
        logger.warn(
          dedent`Found ${deprecated.length} deprecated packages since ${minVersion}
          See ${url}
          ${warnPackages(deprecated)}`
        );
      }
    }
  });
  logger.debug('End of version consistency check');
};

export type UpgradeOptions = {
  skipCheck: boolean;
  skipAutomigrations?: boolean;
  packageManager?: PackageManagerName;
  dryRun: boolean;
  yes: boolean;
  features?: string;
  force: boolean;
  disableTelemetry: boolean;
  configDir?: string[];
  fixId?: string;
  skipInstall?: boolean;
  loglevel?: LogLevel;
  logfile?: string | boolean;
};

function getUpgradeResults(
  projectResults: Record<string, AutomigrationResult>,
  doctorResults: Record<string, ProjectDoctorResults>
) {
  const successfulProjects: string[] = [];
  const failedProjects: string[] = [];
  const projectsWithNoFixes: string[] = [];

  const allProjects = Object.entries(projectResults).map(([configDir, resultData]) => {
    const automigrationResults = Object.entries(resultData.automigrationStatuses).map(
      ([fixId, status]) => {
        const succeeded = status === FixStatus.SUCCEEDED || status === FixStatus.MANUAL_SUCCEEDED;
        return {
          fixId,
          status,
          succeeded,
        };
      }
    );

    const hasFailures = automigrationResults.some(
      (fix) => fix.status === FixStatus.FAILED || fix.status === FixStatus.CHECK_FAILED
    );
    const hasSuccessfulFixes = automigrationResults.some(
      (fix) => fix.status === FixStatus.SUCCEEDED || fix.status === FixStatus.MANUAL_SUCCEEDED
    );
    const noFixesNeeded = Object.keys(resultData.automigrationStatuses).length === 0;

    // Determine if migration was successful (has successful fixes and no failures)
    const migratedSuccessfully = hasSuccessfulFixes && !hasFailures;

    // Check if doctor report exists
    const hasDoctorReport = !!doctorResults[configDir];

    // Categorize this project
    if (hasFailures) {
      failedProjects.push(configDir);
    } else if (migratedSuccessfully) {
      successfulProjects.push(configDir);
    } else if (noFixesNeeded) {
      projectsWithNoFixes.push(configDir);
    }

    return {
      configDir,
      migratedSuccessfully,
      hasDoctorReport,
      automigrations: {
        fixes: automigrationResults,
        noFixesNeeded,
        hasFailures,
        hasSuccessfulFixes,
      },
      doctor: doctorResults[configDir]
        ? {
            status: doctorResults[configDir].status,
            isHealthy: doctorResults[configDir].status === 'healthy',
          }
        : null,
    };
  });

  return {
    allProjects,
    successfulProjects,
    failedProjects,
    projectsWithNoFixes,
  };
}

/** Logs the results of the upgrade process, including project categorization and diagnostic messages */
function logUpgradeResults(
  projectResults: Record<string, AutomigrationResult>,
  detectedAutomigrations: AutomigrationCheckResult[],
  doctorResults: Record<string, ProjectDoctorResults>
) {
  const { successfulProjects, failedProjects, projectsWithNoFixes } = getUpgradeResults(
    projectResults,
    doctorResults
  );

  // If there are any failures, show detailed summary
  if (failedProjects.length > 0) {
    logTracker.enableLogWriting();
    logger.step(
      'The upgrade is complete, but some projects failed to upgrade or migrate completely. Please see the debug logs for more details.'
    );
    // Display appropriate messages based on results
    if (successfulProjects.length > 0) {
      const successfulProjectsList = successfulProjects
        .map((dir) => `  • ${shortenPath(dir)}`)
        .join('\n');
      logger.log(`${CLI_COLORS.success('Successfully upgraded:')}\n${successfulProjectsList}`);
    }

    const failedProjectsList = failedProjects.map((dir) => `  • ${shortenPath(dir)}`).join('\n');
    logger.log(
      `${CLI_COLORS.error('Failed to upgrade:')}\nSome automigrations failed, please check the logs in the log file for more details.\n${failedProjectsList}`
    );

    if (projectsWithNoFixes.length > 0) {
      const projectList = projectsWithNoFixes.map((dir) => `  • ${shortenPath(dir)}`).join('\n');
      logger.log(`${CLI_COLORS.info('No applicable migrations:')}\n${projectList}`);
    }
  } else {
    if (Object.values(doctorResults).every((result) => result.status === 'healthy')) {
      logger.step(`${CLI_COLORS.success('Your project(s) have been upgraded successfully! 🎉')}`);
    } else {
      logger.step(
        `${picocolors.yellow('Your project(s) have been upgraded successfully, but some issues were found which need your attention, please check Storybook doctor logs above.')}`
      );
    }
  }

  const automigrationLinks = detectedAutomigrations
    .filter((am) =>
      Object.entries(projectResults).some(
        ([_, resultData]) =>
          resultData.automigrationStatuses[am.fix.id] === FixStatus.FAILED ||
          resultData.automigrationStatuses[am.fix.id] === FixStatus.SUCCEEDED ||
          resultData.automigrationStatuses[am.fix.id] === FixStatus.CHECK_FAILED
      )
    )
    .map((am) => `• ${createHyperlink(am.fix.id, am.fix.link!)}`);

  if (automigrationLinks.length > 0) {
    const automigrationLinksMessage = [
      'If you want to learn more about the automigrations that executed in your project(s), please check the following links:',
      ...automigrationLinks,
    ].join('\n');

    logger.log(automigrationLinksMessage);
  }

  logger.log(
    `For a full list of changes, please check our migration guide: ${CLI_COLORS.cta('https://storybook.js.org/docs/releases/migration-guide?ref=upgrade')}`
  );
}

const recordProjectVersion = (configDir: string, projectVersion: string) =>
  updateProjectRecord(configDir, { projectVersion: projectVersion as SemVer });

// Lists the Storybooks that this run found but does not upgrade, and that have no known version,
// with the content of their package.json files, where `upgrade` writes dependency versions.
// `--config-dir` finds only the named Storybooks.
const getSkippedProjects = async (
  unselectedProjects: {
    configDir: string;
    packageManager: JsPackageManager;
    beforeVersion: string;
  }[],
  unreadConfigDirs: string[]
) => {
  const candidates = [
    ...unselectedProjects,
    ...(await Promise.all(
      unreadConfigDirs.map(async (configDir) => {
        try {
          const packageManager = JsPackageManagerFactory.getPackageManager({ configDir });
          const beforeVersion = (await packageManager.getModulePackageJSON('storybook'))?.version;
          return beforeVersion ? [{ configDir, packageManager, beforeVersion }] : [];
        } catch {
          return [];
        }
      })
    ).then((results) => results.flat())),
  ];
  const skipped = [];
  for (const { configDir, packageManager, beforeVersion } of candidates) {
    if ((await readKnownVersion(configDir)).knownVersion === undefined) {
      const dependencyFiles = packageManager.packageJsonPaths.map((path) => ({
        path,
        content: readFileSync(path, 'utf8'),
      }));
      skipped.push({ configDir, beforeVersion, dependencyFiles });
    }
  }
  return skipped;
};

interface MultiUpgradeTelemetryOptions {
  allProjects: CollectProjectsSuccessResult[];
  selectedProjects: CollectProjectsSuccessResult[];
  projectResults: Record<string, AutomigrationResult>;
  doctorResults: Record<string, ProjectDoctorResults>;
  hasUserInterrupted?: boolean;
}

async function sendMultiUpgradeTelemetry(options: MultiUpgradeTelemetryOptions) {
  const {
    allProjects,
    selectedProjects,
    projectResults,
    doctorResults,
    hasUserInterrupted = false,
  } = options;

  const { successfulProjects, failedProjects, projectsWithNoFixes } = getUpgradeResults(
    projectResults,
    doctorResults
  );

  // Calculate incomplete projects (projects that were supposed to be processed but have no results)
  const processedProjects = new Set([
    ...Object.keys(projectResults),
    ...Object.keys(doctorResults),
  ]);
  const incompleteProjects = selectedProjects
    .map((p) => p.configDir)
    .filter((configDir) => !processedProjects.has(configDir));
  const projectsWithDoctorReports = Object.values(doctorResults).filter(
    (result) => result.status !== 'healthy'
  ).length;

  try {
    await telemetry('multi-upgrade', {
      totalDetectedProjects: allProjects.length,
      totalSelectedProjects: selectedProjects.length,
      projectsWithSuccessfulAutomigrations: successfulProjects.length,
      projectsWithFailedAutomigrations: failedProjects.length,
      projectsWithNoAutomigrations: projectsWithNoFixes.length,
      projectsWithDoctorReports,
      incompleteProjects: incompleteProjects.length,
      hasUserInterrupted,
    });
  } catch (error) {
    // Silently handle telemetry errors to avoid disrupting the upgrade process
    logger.debug(`Failed to send multi-upgrade telemetry: ${String(error)}`);
  }
}

export async function upgrade(options: UpgradeOptions): Promise<void> {
  if (options.features && options.skipAutomigrations) {
    logger.error(
      'The --features flag enables feature flags through automigrations, so it cannot be combined with --skip-automigrations.'
    );
    throw new HandledError('--features cannot be combined with --skip-automigrations');
  }

  const projectsResult = await getProjects(options);

  if (projectsResult === undefined || projectsResult.selectedProjects.length === 0) {
    // nothing to upgrade
    return;
  }

  const { allProjects, selectedProjects: storybookProjects, unreadConfigDirs } = projectsResult;

  if (storybookProjects.length > 1) {
    logger.info(`Upgrading the following projects:
          ${storybookProjects.map((p) => `${picocolors.cyan(shortenPath(p.configDir))}: ${picocolors.bold(p.beforeVersion)} -> ${picocolors.bold(p.currentCLIVersion)}`).join('\n')}`);
  } else {
    logger.info(
      `Upgrading from ${picocolors.bold(storybookProjects[0].beforeVersion)} to ${picocolors.bold(storybookProjects[0].currentCLIVersion)}`
    );
  }

  const automigrationResults: Record<string, AutomigrationResult> = {};
  let doctorResults: Record<string, ProjectDoctorResults> = {};

  // Read before `upgrade` changes anything, for telemetry and to find projects with no known version.
  const recordStates = new Map<string, KnownVersion>();
  for (const { configDir } of storybookProjects) {
    recordStates.set(configDir, await readKnownVersion(configDir));
  }
  const updatedConfigDirs = new Set<string>();
  const records = storybookProjects.map(({ configDir }) => recordStates.get(configDir) ?? {});
  // An upgrade that stops before the `upgrade` events still reports the records it started from.
  let sentOutcome = false;
  const sendExit = async (reason: 'failed' | 'cancelled' | 'blockers') => {
    if (!sentOutcome) {
      sentOutcome = true;
      const payload = { eventType: 'upgrade', reason, records };
      await (
        reason === 'blockers'
          ? telemetry('exit', payload, { stripMetadata: true })
          : telemetry('exit', payload)
      ).catch(() => {});
    }
  };

  // Set up signal handling for interruptions
  const handleInterruption = async () => {
    logger.log('\n\nUpgrade interrupted by user.');
    await sendExit('cancelled');
    if (allProjects.length > 1) {
      await sendMultiUpgradeTelemetry({
        allProjects,
        selectedProjects: storybookProjects,
        projectResults: automigrationResults,
        doctorResults,
        hasUserInterrupted: true,
      });
    }
    throw new HandledError('Upgrade cancelled by user');
  };

  process.on('SIGINT', handleInterruption);
  process.on('SIGTERM', handleInterruption);

  try {
    // Handle autoblockers
    const hasBlockers = processAutoblockerResults(storybookProjects, (message) => {
      logger.error(dedent`Blockers detected\n\n${message}`);
    });

    if (hasBlockers) {
      await sendExit('blockers');
      throw new HandledError('Blockers detected');
    }

    // Checks whether we can upgrade
    storybookProjects.some((project) => {
      if (!project.isCanary && lt(project.currentCLIVersion, project.beforeVersion)) {
        throw new UpgradeStorybookToLowerVersionError({
          beforeVersion: project.beforeVersion,
          currentVersion: project.currentCLIVersion,
        });
      }

      if (!project.beforeVersion) {
        throw new UpgradeStorybookUnknownCurrentVersionError();
      }
    });

    // Update dependencies in package.jsons for all projects
    if (!options.dryRun) {
      for (const project of storybookProjects) {
        try {
          await project.packageManager.precheckStorybookPackageInstall({
            storybookVersion: project.currentCLIVersion,
            nonInteractive: !!options.yes || !process.stdout.isTTY || !!isCI(),
            installContext: 'upgrade',
          });
        } catch (error) {
          if (error instanceof MinimumReleaseAgeHandledError) {
            throw error;
          }

          logger.debug(
            `Skipping minimum-release-age precheck for ${project.configDir} after an unexpected failure: ${error}`
          );
        }
      }

      // A project with no known version records the version it starts from before package.json
      // changes, so an upgrade that stops in any way leaves the gap visible to the next run.
      for (const project of storybookProjects) {
        if (recordStates.get(project.configDir)?.knownVersion === undefined) {
          await recordProjectVersion(project.configDir, project.beforeVersion);
        }
      }

      const skippedProjects = await getSkippedProjects(
        allProjects.filter((project) => !storybookProjects.includes(project)),
        unreadConfigDirs
      );

      const task = prompt.taskLog({
        id: 'upgrade-dependencies',
        title: `Fetching versions to update package.json files..`,
      });
      try {
        const loggedPaths: string[] = [];
        for (const project of storybookProjects) {
          logger.debug(`Updating dependencies in ${shortenPath(project.configDir)}...`);
          const packageJsonPaths = project.packageManager.packageJsonPaths.map(shortenPath);
          const newPaths = packageJsonPaths.filter((path) => !loggedPaths.includes(path));
          if (newPaths.length > 0) {
            task.message(newPaths.join('\n'));
            loggedPaths.push(...newPaths);
          }
          await upgradeStorybookDependencies({
            packageManager: project.packageManager,
            isCanary: project.isCanary,
            isCLIOutdated: project.isCLIOutdated,
            isCLIPrerelease: project.isCLIPrerelease,
            isCLIExactLatest: project.isCLIExactLatest,
            isCLIExactPrerelease: project.isCLIExactPrerelease,
          });
          updatedConfigDirs.add(project.configDir);
        }
        task.success(`Updated package versions in package.json files`);
      } catch (err) {
        task.error(`Failed to upgrade dependencies: ${String(err)}`);
      }

      // A skipped Storybook that got new versions without its automigrations records the version it
      // started from, so the next Storybook treats it like an upgrade done by hand.
      for (const project of skippedProjects) {
        if (
          project.dependencyFiles.some(
            ({ path, content }) => readFileSync(path, 'utf8') !== content
          )
        ) {
          await recordProjectVersion(project.configDir, project.beforeVersion);
        }
      }
    }

    // Run automigrations for all projects (unless explicitly skipped)
    let automigrationResults: Record<string, AutomigrationResult> = {};
    let detectedAutomigrations: AutomigrationCheckResult[] = [];
    if (options.skipAutomigrations) {
      logger.log('Skipping automigrations (--skip-automigrations).');
    } else {
      ({ automigrationResults, detectedAutomigrations } = await runAutomigrations(
        storybookProjects,
        options
      ));
    }

    // Install dependencies
    const rootPackageManager =
      storybookProjects.length > 1
        ? JsPackageManagerFactory.getPackageManager({ force: options.packageManager })
        : storybookProjects[0].packageManager;

    if (rootPackageManager.type === 'npm') {
      // see https://github.com/npm/cli/issues/8059 for more details
      await rootPackageManager.installDependencies({ force: true });
    } else {
      await rootPackageManager.installDependencies();
    }

    if (
      rootPackageManager.type !== PackageManagerName.YARN1 &&
      rootPackageManager.isStorybookInMonorepo()
    ) {
      logger.warn(
        `Since you are in a monorepo, we advise you to deduplicate your dependencies. We can do this for you but it might take some time.`
      );

      const dedupe =
        options.yes ||
        (await prompt.confirm({
          message: `Execute ${rootPackageManager.getRunCommand('dedupe')}?`,
          initialValue: true,
        }));

      if (dedupe) {
        if (rootPackageManager.type === 'npm') {
          // see https://github.com/npm/cli/issues/8059 for more details
          await rootPackageManager.dedupeDependencies({ force: true });
        } else {
          await rootPackageManager.dedupeDependencies();
        }
      } else {
        logger.log(
          `If you find any issues running Storybook, you can run ${rootPackageManager.getRunCommand('dedupe')} manually to deduplicate your dependencies and try again.`
        );
      }
    }

    // Configure addons that automigrations added but deferred (e.g. addon-vitest / addon-a11y from
    // the angular-to-angular-vite migration). Their postinstall hooks can only be resolved now that
    // dependencies have been installed above, mirroring CLI init's install-then-configure ordering.
    if (!options.dryRun && !options.skipInstall) {
      for (const project of storybookProjects) {
        const addonsToPostinstall = automigrationResults[project.configDir]?.addonsToPostinstall;
        if (addonsToPostinstall?.length) {
          logger.step(`Configuring addons: ${addonsToPostinstall.join(', ')}..`);
          try {
            await configureDeferredAddons(addonsToPostinstall, {
              packageManager: project.packageManager.type,
              configDir: project.configDir,
              yes: options.yes,
              logger,
              prompt,
            });
          } catch (error) {
            logger.warn(
              `Configuring ${addonsToPostinstall.join(', ')} failed: ${String(
                error
              )}. Run "npx storybook add <addon>" manually for each addon to finish the setup.`
            );
            logger.debug(error instanceof Error ? (error.stack ?? error.message) : String(error));
          }
        }
      }
    }

    // Run doctor for each project
    const doctorProjects: ProjectDoctorData[] = storybookProjects.map((project) => ({
      configDir: project.configDir,
      packageManager: project.packageManager,
      storybookVersion: project.currentCLIVersion,
      mainConfig: project.mainConfig,
    }));

    logger.step('Checking the health of your project(s)..');
    doctorResults = await runMultiProjectDoctor(doctorProjects);
    const hasIssues = displayDoctorResults(doctorResults);
    if (hasIssues) {
      logTracker.enableLogWriting();
    }

    // Display upgrade results summary
    logUpgradeResults(automigrationResults, detectedAutomigrations, doctorResults);

    const failedConfigDirs = new Set(
      getUpgradeResults(automigrationResults, doctorResults).failedProjects
    );

    // A failed upgrade keeps the version it started from: like an agent upgrade, it may have left
    // steps undone.
    for (const project of storybookProjects) {
      if (updatedConfigDirs.has(project.configDir) && !failedConfigDirs.has(project.configDir)) {
        await recordProjectVersion(project.configDir, project.currentCLIVersion);
      }
    }

    // TELEMETRY
    for (const project of storybookProjects) {
      const resultData = automigrationResults[project.configDir] || {
        automigrationStatuses: {},
        automigrationErrors: {},
      };
      let doctorFailureCount = 0;
      let doctorErrorCount = 0;
      Object.values(doctorResults[project.configDir]?.diagnostics || {}).forEach((status) => {
        if (status === 'has_issues') {
          doctorFailureCount++;
        }

        if (status === 'check_error') {
          doctorErrorCount++;
        }
      });
      const automigrationFailureCount = Object.keys(resultData.automigrationErrors).length;
      const automigrationPreCheckFailure =
        project.autoblockerCheckResults && project.autoblockerCheckResults.length > 0
          ? project.autoblockerCheckResults
              ?.map((result) => {
                if (result.result !== null) {
                  return result.blocker.id;
                }
                return null;
              })
              .filter(Boolean)
          : null;
      await telemetry(
        'upgrade',
        {
          beforeVersion: project.beforeVersion,
          afterVersion: project.currentCLIVersion,
          automigrationResults: resultData.automigrationStatuses,
          automigrationErrors: resultData.automigrationErrors,
          automigrationFailureCount,
          automigrationPreCheckFailure,
          doctorResults: doctorResults[project.configDir]?.diagnostics || {},
          doctorFailureCount,
          doctorErrorCount,
          ...recordStates.get(project.configDir),
        },
        { configDir: project.configDir }
      );
    }
    sentOutcome = true;

    await sendMultiUpgradeTelemetry({
      allProjects,
      selectedProjects: storybookProjects,
      projectResults: automigrationResults,
      doctorResults,
    });
  } catch (error) {
    await sendExit('failed');
    throw error;
  } finally {
    // Clean up signal handlers
    process.removeListener('SIGINT', handleInterruption);
    process.removeListener('SIGTERM', handleInterruption);
  }
}
