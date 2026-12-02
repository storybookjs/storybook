import { versions } from 'storybook/internal/common';

import { getRemovedEntries } from '../doctor/deprecatedPackages.ts';
import { createBlocker } from './types.ts';
import type { BlockerModule } from './types.ts';

/**
 * One blocker per removal in the deprecated packages table, so a new removal needs no code here.
 * Each keeps its table id, which the upgrade telemetry reports.
 */
export const removedPackageBlockers = (): BlockerModule<true>[] =>
  getRemovedEntries(versions.storybook).map(({ deprecations, removal, url }) =>
    Promise.resolve({
      blocker: createBlocker({
        id: removal.blockerId,
        async check({ packageManager }) {
          for (const pkg of deprecations) {
            // The installed version lookup reports nothing when the package manager's own command
            // fails, so a package.json listing is checked first.
            if (packageManager.isDependencyInstalled(pkg)) {
              return true;
            }
            if ((await packageManager.getInstalledVersion(pkg)) !== null) {
              return true;
            }
          }
          return false;
        },
        log() {
          return { title: removal.title, message: removal.message, link: url };
        },
      }),
    })
  );
