import { spawnSync } from 'node:child_process';

import { CONFIG_LOADER_ENV } from '../../shared/utils/config-loader.ts';

/**
 * Whether this Node.js strips TypeScript types without an `ExperimentalWarning`: 22.18+, 24.10+ and
 * 25+. Node 23 always warns, and so does 24 before 24.10. Checked on each of those versions.
 */
export function stripsTypesQuietly(nodeVersion: string): boolean {
  const [major, minor] = nodeVersion.split('.').map((part) => parseInt(part, 10));
  if (major === 22) {
    return minor >= 18;
  }
  if (major === 24) {
    return minor >= 10;
  }
  return major >= 25;
}

/**
 * Loads the Storybook config with the native config loader when nothing chose a loader, so the
 * commands a skill prints can carry `--config-loader native` and start faster.
 *
 * An explicit `--config-loader` or `STORYBOOK_MAIN_CONFIG_LOADER`, `transform` included, wins.
 * When the native load fails for any reason, the whole command runs again with the default loader,
 * which prints the commands without the flag, or the real error. It cannot fall back in this
 * process: Node.js keeps a module that failed to load as failed.
 */
export async function loadWithNativeProbe<T>(load: () => Promise<T>): Promise<T> {
  if (
    process.env[CONFIG_LOADER_ENV] ||
    !process.features.typescript ||
    !stripsTypesQuietly(process.versions.node)
  ) {
    return load();
  }
  process.env[CONFIG_LOADER_ENV] = 'native';
  try {
    return await load();
  } catch {
    const { status } = spawnSync(
      process.execPath,
      [...process.execArgv, ...process.argv.slice(1)],
      { stdio: 'inherit', env: { ...process.env, [CONFIG_LOADER_ENV]: 'transform' } }
    );
    process.exit(status ?? 1);
  }
}
