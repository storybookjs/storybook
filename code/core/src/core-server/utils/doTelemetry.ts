import { getPrecedingUpgrade, telemetry } from 'storybook/internal/telemetry';
import type { CoreConfig, Options } from 'storybook/internal/types';

import type { Polka } from 'polka';
import invariant from 'tiny-invariant';

import { getFederationRole } from '../federation/telemetry.ts';
import type { StoryIndexGenerator } from './StoryIndexGenerator.ts';
import { getProjectObservation } from './observe-project.ts';
import { summarizeIndex } from './summarizeIndex.ts';
import { versionStatus } from './versionStatus.ts';

export async function doTelemetry(
  app: Polka,
  core: CoreConfig,
  storyIndexGeneratorPromise: Promise<StoryIndexGenerator>,
  options: Options
) {
  const { versionCheck, versionUpdates } = options;
  invariant(
    !versionUpdates || (versionUpdates && versionCheck),
    'versionCheck should be defined when versionUpdates is true'
  );
  telemetry(
    'dev',
    async () => {
      const generator = await storyIndexGeneratorPromise;
      let indexAndStats;
      try {
        indexAndStats = await generator?.getIndexAndStats();
      } catch (err) {
        // If we fail to get the index, treat it as a recoverable error, but send it up to telemetry
        // as if we crashed. Returning { error } triggers automatic error telemetry in place of
        // the normal event.
        const error = err instanceof Error ? err : new Error('encountered a non-recoverable error');
        return { error };
      }

      const federationRole = getFederationRole(app, options.previewOnly);
      const payload = {
        ...(federationRole && { federationRole }),
        precedingUpgrade: await getPrecedingUpgrade(),
        projectObservation: await getProjectObservation(options.configDir),
      };
      if (indexAndStats) {
        Object.assign(payload, {
          versionStatus: versionUpdates && versionCheck ? versionStatus(versionCheck) : 'disabled',
          storyIndex: summarizeIndex(indexAndStats.storyIndex),
          storyStats: indexAndStats.stats,
        });
      }
      return payload;
    },
    { configDir: options.configDir }
  );
}
