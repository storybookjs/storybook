import { cache } from 'storybook/internal/common';
import { colors } from 'storybook/internal/node-logger';
import type { VersionCheck } from 'storybook/internal/types';

import picocolors from 'picocolors';
import { dedent } from 'ts-dedent';
import { isLessThan, isPrerelease } from 'verkit';

const UPDATE_CHECK_TIMEOUT_MS = 1_500;

// Starts the check now and returns a function that waits for it. The cap runs from the wait, not
// the fetch, so work done before waiting does not use up the budget. The wait never rejects.
export const startUpdateCheck = (version: string): (() => Promise<VersionCheck>) => {
  const time = Date.now();
  const check = updateCheck(version, time);
  return () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // if fetch is too slow, we won't wait for it
    const timeout = new Promise<VersionCheck>((resolve) => {
      timer = setTimeout(
        () => resolve({ success: false, cached: false, time }),
        UPDATE_CHECK_TIMEOUT_MS
      );
    });
    return Promise.race([check, timeout]).finally(() => clearTimeout(timer));
  };
};

const updateCheck = async (version: string, time: number): Promise<VersionCheck> => {
  const { STORYBOOK_VERSION_BASE = 'https://storybook.js.org', CI } = process.env;
  let result;
  try {
    const fromCache = await cache.get('lastUpdateCheck', { success: false, time: 0 });

    // if last check was more then 24h ago
    if (time - 86400000 > fromCache.time && !CI) {
      const fromFetch = await fetch(`${STORYBOOK_VERSION_BASE}/versions.json?current=${version}`);
      const data = await fromFetch.json();
      result = { success: true, cached: false, data, time };
      await cache.set('lastUpdateCheck', result);
    } else {
      result = { ...fromCache, cached: true };
    }
  } catch (error) {
    result = { success: false, cached: false, error, time };
  }
  return result;
};

export function createUpdateMessage(updateInfo: VersionCheck, version: string): string {
  let updateMessage;

  try {
    const isPre = isPrerelease(updateInfo.data.latest.version);
    const upgradeCommand = `npx storybook@${isPre ? 'next' : 'latest'} upgrade`;
    updateMessage =
      updateInfo.success && isLessThan(version, updateInfo.data.latest.version)
        ? dedent`
          ${colors.orange(
            `A new version (${picocolors.bold(updateInfo.data.latest.version)}) is available!`
          )}

          ${picocolors.gray('Upgrade now:')} ${colors.green(upgradeCommand)}

          ${picocolors.gray('Read full changelog:')} ${picocolors.gray(
            picocolors.underline('https://github.com/storybookjs/storybook/blob/main/CHANGELOG.md')
          )}
        `
        : '';
  } catch (e) {
    updateMessage = '';
  }
  return updateMessage;
}
