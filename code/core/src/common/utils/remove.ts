import {
  type ConfigFile,
  type ESTreeNode as Node,
  readConfig,
  textOf,
  writeConfig,
} from 'storybook/internal/csf-tools';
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

// The name an `addons` entry is written with, or `undefined` when it cannot be read statically.
const entryName = (main: ConfigFile, entry: Node | null): string | undefined => {
  try {
    return entry ? main._getPresetValue(entry, 'name') : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Remove every entry of an addon from the `addons` field of a main config, without writing the
 * file. The config stays as it is when `addons` does not list the addon.
 *
 * @throws HandledError when it cannot tell which entries name the addon, or cannot remove one.
 */
export const removeAddonEntries = (main: ConfigFile, addon: string) => {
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
  const indexes = entries.flatMap((entry, index) => {
    const name = entryName(main, entry);
    if (name === undefined) {
      const text = entry ? textOf(entry) : 'an empty slot';
      throw new HandledError(`Cannot tell whether addons[${index}] (${text}) is '${addon}'`);
    }
    return normalizeAddonName(name) === addon ? [index] : [];
  });
  // From the last, so the indexes before it still address the same entries.
  for (const index of indexes.reverse()) {
    const result = main.remove(['addons', index]);
    if (!result.ok) {
      throw new HandledError(result.diagnostic.message);
    }
  }
};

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
    const main = await readConfig(mainConfigPath);
    removeAddonEntries(main, addon);
    configChanged = main.changed;
    if (configChanged) {
      logger.debug(`Removing '${addon}' from main.js addons field.`);
      await writeConfig(main);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = dedent`
      Could not remove '${addon}' from the addons field of ${mainConfigPath}: ${reason}

      Remove the addon from this file by hand, then uninstall the package with your package manager.
    `;
    logger.error(message);
    throw new HandledError(message);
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
