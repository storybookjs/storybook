import type { JsPackageManager } from 'storybook/internal/common';
import { getBundledVersion, getProjectRelativePath } from 'storybook/internal/common';
import { CLI_COLORS } from 'storybook/internal/node-logger';

import picocolors from 'picocolors';
import { isLessThan } from 'verkit';

import type { AutoblockerResult } from './types.ts';

export type OutdatedPackage<PackageName extends string = string> = {
  installedVersion: string;
  packageName: PackageName;
  minimumVersion: string;
};

const typedKeys = <TKey extends string>(obj: Record<TKey, any>) => Object.keys(obj) as TKey[];

/**
 * Finds every installed package below its minimum version, in the order of the map.
 *
 * @param minimalVersionsMap - The map of minimal versions for the packages.
 * @param options - The options for the function.
 * @param options.cwd - Where to start resolving each package; defaults to the folder of the
 *   package.json that declares Storybook.
 */
export async function findOutdatedPackages<M extends Record<string, string>>(
  minimalVersionsMap: M,
  options: {
    packageManager: JsPackageManager;
    cwd?: string;
  }
): Promise<OutdatedPackage<keyof M & string>[]> {
  const list = await Promise.all(
    typedKeys(minimalVersionsMap).map(async (packageName) => {
      const packageJson = await options.packageManager.getModulePackageJSON(
        packageName,
        options.cwd
      );

      return {
        packageName,
        installedVersion: getBundledVersion(packageJson, packageName) ?? packageJson?.version,
        minimumVersion: minimalVersionsMap[packageName],
      };
    })
  );

  return list.filter(
    (item): item is OutdatedPackage<keyof M & string> =>
      !!item.installedVersion && isLessThan(item.installedVersion, item.minimumVersion)
  );
}

/** Finds the first installed package below its minimum version, or false when there is none. */
export async function findOutdatedPackage<M extends Record<string, string>>(
  minimalVersionsMap: M,
  options: {
    packageManager: JsPackageManager;
    cwd?: string;
  }
): Promise<false | OutdatedPackage<keyof M & string>> {
  const [first] = await findOutdatedPackages(minimalVersionsMap, options);
  return first ?? false;
}

/** Returns the results of the blockers that fired: their `check` returned something but `false`. */
export function getFiredBlockers(
  projects: { autoblockerCheckResults?: AutoblockerResult<unknown>[] | null }[]
): AutoblockerResult<unknown>[] {
  return projects.flatMap(({ autoblockerCheckResults }) =>
    (autoblockerCheckResults ?? []).filter(({ result }) => result !== false)
  );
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
    { title: string; message: string; link?: string; configDirs: Set<string> }
  >();

  projects.forEach((result) => {
    getFiredBlockers([result]).forEach((blocker) => {
      const messages = [blocker.blocker.log(blocker.result)].flat();

      messages.forEach(({ title, message, link }) => {
        const entry = autoblockerMessagesMap.get(message) ?? {
          title,
          message,
          link,
          configDirs: new Set<string>(),
        };
        autoblockerMessagesMap.set(message, entry);
        entry.configDirs.add(result.configDir);
      });
    });
  });

  const autoblockerMessages = Array.from(autoblockerMessagesMap.values());

  if (autoblockerMessages.length > 0) {
    const formatConfigDirs = (configDirs: string[]) => {
      const baseMessage = 'Affected projects:';
      const relativeDirs = configDirs.map((dir) => getProjectRelativePath(dir));
      if (relativeDirs.length <= 3) {
        return `${baseMessage} ${relativeDirs.join(', ')}`;
      }
      const remaining = relativeDirs.length - 3;
      return `${baseMessage} ${relativeDirs.slice(0, 3).join(', ')}${remaining > 0 ? ` and ${remaining} more...` : ''}`;
    };

    const formattedMessages = autoblockerMessages.map((item) => {
      let message = `${CLI_COLORS.warning(item.title)}\n\n${item.message}\n\n${formatConfigDirs([...item.configDirs])}`;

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
