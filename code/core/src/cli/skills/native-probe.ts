import { spawnSync } from 'node:child_process';

import { CONFIG_LOADER_ENV } from '../../shared/utils/config-loader.ts';

/**
 * Whether this Node.js strips TypeScript types without an `ExperimentalWarning`: 22.18+, 24.10+ and
 * 25+. Checked on 22.18, 23.11, 24.0, 24.10 and 25.0: 23.11 and 24.0 warn, and 24.10 is the first
 * 24.x confirmed quiet.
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
 * Runs a skills command with the native config loader when nothing chose a loader, so the commands
 * the skill prints can carry `--config-loader native` and start faster.
 *
 * An explicit `--config-loader` or `STORYBOOK_MAIN_CONFIG_LOADER`, `transform` included, wins.
 * When the run fails for any reason, the whole command runs again with the default loader, which
 * prints the commands without the flag, or the real error. It cannot fall back in this process:
 * Node.js keeps a module that failed to load as failed.
 */
export async function withNativeProbe<T>(run: () => Promise<T>): Promise<T> {
  if (
    process.env[CONFIG_LOADER_ENV] ||
    !process.features.typescript ||
    !stripsTypesQuietly(process.versions.node)
  ) {
    return run();
  }
  process.env[CONFIG_LOADER_ENV] = 'native';
  try {
    return await run();
  } catch {
    const { status, signal } = spawnSync(
      process.execPath,
      [...process.execArgv, ...process.argv.slice(1)],
      { stdio: 'inherit', env: { ...process.env, [CONFIG_LOADER_ENV]: 'transform' } }
    );
    if (signal) {
      process.kill(process.pid, signal);
    }
    process.exit(status ?? 1);
  }
}
