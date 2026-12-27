import { type ConfigFile, readConfig, writeConfig } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';

import { dedent } from 'ts-dedent';

import type { JsPackageManager } from '../js-package-manager/index.ts';
import { HandledError } from './HandledError.ts';
import { normalizeAddonName } from './get-addon-names.ts';
import { getConfigInfo } from './get-storybook-info.ts';

export type RemoveAddonOptions = {
  packageManager: JsPackageManager;
  configDir?: string;
  skipInstall?: boolean;
};

const removeAddonEntries = (main: ConfigFile, addon: string) => {
  const addons = main.inspect(['addons']);
  if (addons.kind === 'missing') {
    return;
  }
  if (addons.kind === 'unreadable') {
    throw new HandledError(addons.diagnostic.message);
  }
  const list = main.inspectList(['addons']);
  if (list.kind === 'refused') {
    throw new HandledError(list.diagnostic.message);
  }
  // The index of every entry that names the addon, such as `'<addon>/preset'` or an absolute
  // path to it.
  const entries =
    list.kind === 'list' && list.node.type === 'ArrayExpression' ? list.node.elements : [];
  const indexes = entries.flatMap((entry, index) =>
    normalizeAddonName(main._getPresetValue(entry!, 'name')) === addon ? [index] : []
  );
  // From the last, so the indexes before it still address the same entries.
  for (const index of indexes.reverse()) {
    const result = main.remove(['addons', index]);
    if (!result.ok) {
      throw new HandledError(result.diagnostic.message);
    }
  }
};

/**
 * Remove every entry of an addon from the `addons` field of a main config. Returns whether the file
 * changed: it stays as it is when `addons` does not list the addon.
 *
 * @throws HandledError when the entries cannot be read or removed, which leaves the file unchanged.
 */
export async function removeAddonFromMainConfig(
  addon: string,
  mainConfigPath: string
): Promise<boolean> {
  try {
    const main = await readConfig(mainConfigPath);
    removeAddonEntries(main, addon);
    if (main.changed) {
      logger.debug(`Removing '${addon}' from main.js addons field.`);
      await writeConfig(main);
    }
    return main.changed;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new HandledError(dedent`
      Could not remove '${addon}' from the addons field of ${mainConfigPath}: ${reason}

      Remove the addon from this file by hand, then uninstall the package with your package manager.
    `);
  }
}

/**
 * Remove the given addon package and remove it from main.js
 *
 * @example
 *
 * ```sh
 * sb remove @storybook/addon-links
 * ```
 *
 * @throws HandledError when it cannot remove the addon from main.js: then it uninstalls nothing.
 */
export async function removeAddon(addon: string, options: RemoveAddonOptions) {
  const { packageManager, skipInstall } = options;

  const { mainConfigPath, configDir } = getConfigInfo(options.configDir);

  if (typeof configDir === 'undefined') {
    // eslint-disable-next-line local-rules/no-uncategorized-errors
    throw new Error(dedent`
      Unable to find storybook config directory
    `);
  }

  if (!mainConfigPath) {
    logger.error('Unable to find Storybook main config');
    return;
  }

  let configChanged: boolean;
  try {
    configChanged = await removeAddonFromMainConfig(addon, mainConfigPath);
  } catch (error) {
    logger.error((error as HandledError).message);
    throw error;
  }

  try {
    // remove from package.json
    logger.debug(`Uninstalling ${addon}`);
    await packageManager.removeDependencies([addon]);

    if (!skipInstall) {
      await packageManager.installDependencies();
    }
  } catch (error) {
    if (configChanged) {
      logger.error(dedent`
        '${addon}' was removed from ${mainConfigPath}, but uninstalling the package failed.
        To finish, remove it from package.json if it is still there, then install your dependencies.
      `);
    }
    throw error;
  }
}
