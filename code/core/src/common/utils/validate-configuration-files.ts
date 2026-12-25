import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { once } from 'storybook/internal/node-logger';
import { MainFileMissingError } from 'storybook/internal/server-errors';

import { dedent } from 'ts-dedent';

import { supportedExtensions } from './interpret-files.ts';

export async function validateConfigurationFiles(configDir: string) {
  const mainConfigMatches = supportedExtensions.filter((extension) =>
    existsSync(resolve(configDir, `main${extension}`))
  );

  if (mainConfigMatches.length > 1) {
    once.warn(dedent`
      Multiple main files found in your configDir (${resolve(configDir)}).
      Storybook will use the first one found and ignore the others. Please remove the extra files.
    `);
  }

  if (mainConfigMatches.length === 0) {
    throw new MainFileMissingError({ location: configDir });
  }
}
