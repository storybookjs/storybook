import type { JsPackageManager } from 'storybook/internal/common';
import { getBundledVersion } from 'storybook/internal/common';
import { CLI_COLORS } from 'storybook/internal/node-logger';

import picocolors from 'picocolors';
import { lt } from 'semver';

import { shortenPath } from '../util.ts';
import type { AutoblockerResult } from './types.ts';

export type OutdatedPackage<PackageName extends string = string> = {
  installedVersion: string | undefined;
  packageName: PackageName;
  minimumVersion: string;
};

const typedKeys = <TKey extends string>(obj: Record<TKey, any>) => Object.keys(obj) as TKey[];

/**
 * Finds all outdated packages in the list of packages.
 *
 * @param minimalVersionsMap - The map of minimal versions for the packages.
 * @param options - The options for the function.
 * @returns The list of outdated packages found.
 */
export async function findOutdatedPackages<M extends Record<string, string>>(
  minimalVersionsMap: M,
  options: {
    packageManager: JsPackageManager;
  }
): Promise<OutdatedPackage<Extract<keyof M, string>>[]> {
  const list = await Promise.all(
    typedKeys<Extract<keyof M, string>>(minimalVersionsMap).map(async (packageName) => {
      const packageJson = await options.packageManager.getModulePackageJSON(packageName);

      return {
        packageName,
        installedVersion:
          getBundledVersion(packageJson, packageName) ?? packageJson?.version ?? null,
        minimumVersion: minimalVersionsMap[packageName],
      };
    })
  );

  return list.flatMap(({ installedVersion, minimumVersion, packageName }) => {
    if (packageName && installedVersion && lt(installedVersion, minimumVersion)) {
      return [
        {
          installedVersion,
          packageName,
          minimumVersion,
        },
      ];
    }
    return [];
  });
}

/**
 * Finds the outdated package in the list of packages.
 *
 * @param minimalVersionsMap - The map of minimal versions for the packages.
 * @param options - The options for the function.
 * @returns The outdated package or false if no outdated package is found.
 */
export async function findOutdatedPackage<M extends Record<string, string>>(
  minimalVersionsMap: M,
  options: {
    packageManager: JsPackageManager;
  }
): Promise<false | OutdatedPackage<Extract<keyof M, string>>> {
  const [first] = await findOutdatedPackages(minimalVersionsMap, options);
  return first ?? false;
}

/**
 * Processes autoblocker results and formats them for display. Returns true if there are blocking
 * issues that should prevent the upgrade.
 *
 * @param projects - Array of project results with autoblocker check results
 * @param onError - Callback function to handle error display
 * @returns True if there are blockers that should prevent upgrade, false otherwise
 */
export function processAutoblockerResults<
  T extends { configDir: string; autoblockerCheckResults?: AutoblockerResult<unknown>[] | null },
>(projects: T[], onError: (message: string) => void): boolean {
  const autoblockerMessagesMap = new Map<
    string,
    { title: string; message: string; link?: string; configDirs: string[] }
  >();

  projects.forEach((result) => {
    result.autoblockerCheckResults?.forEach((blocker) => {
      if (blocker.result === null || blocker.result === false) {
        return;
      }
      const rawLog = blocker.blocker.log(blocker.result);
      const entries = Array.isArray(rawLog) ? rawLog : [rawLog];

      for (const blockerResult of entries) {
        const message = blockerResult.message;
        const link = blockerResult.link;

        const existing = autoblockerMessagesMap.get(message);
        if (existing) {
          if (!existing.configDirs.includes(result.configDir)) {
            existing.configDirs.push(result.configDir);
          }
        } else {
          autoblockerMessagesMap.set(message, {
            title: blockerResult.title,
            message,
            link,
            configDirs: [result.configDir],
          });
        }
      }
    });
  });

  const autoblockerMessages = Array.from(autoblockerMessagesMap.values());

  if (autoblockerMessages.length > 0) {
    const formatConfigDirs = (configDirs: string[]) => {
      const baseMessage = 'Affected projects:';
      const relativeDirs = configDirs.map((dir) => shortenPath(dir) || '.');
      if (relativeDirs.length <= 3) {
        return `${baseMessage} ${relativeDirs.join(', ')}`;
      }
      const remaining = relativeDirs.length - 3;
      return `${baseMessage} ${relativeDirs.slice(0, 3).join(', ')}${remaining > 0 ? ` and ${remaining} more...` : ''}`;
    };

    const formattedMessages = autoblockerMessages.map((item) => {
      let message = `${CLI_COLORS.warning(item.title)}\n\n${item.message}\n\n${formatConfigDirs(item.configDirs)}`;

      if (item.link) {
        message += `\n\nMore information: ${item.link}`;
      }

      return message;
    });

    onError(
      `Storybook has found potential blockers that need to be resolved before upgrading:\n\n${[...formattedMessages].join(`\n\n`)}\n\n---\n\nAfter addressing this, you can try running the upgrade command again. You can also rerun the upgrade command with the ${CLI_COLORS.info('--force')} flag to skip the blocker check and to proceed with the upgrade.`
    );

    return true;
  }

  return false;
}
