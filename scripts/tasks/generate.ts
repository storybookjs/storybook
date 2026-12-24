import { access, rm } from 'node:fs/promises';

import { join } from 'path';

import type { Task } from '../task.ts';
import { GENERATED_MARKER, REPROS_DIRECTORY } from '../utils/constants.ts';

const logger = console;

const pathExists = async (path: string) => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

export const generate: Task = {
  description: 'Create the template repro',
  dependsOn: ['run-registry'],
  async ready({ key }) {
    return pathExists(join(REPROS_DIRECTORY, key, GENERATED_MARKER));
  },
  async run(details, options) {
    const reproDir = join(REPROS_DIRECTORY, details.key);
    if (await this.ready(details, options)) {
      logger.info('🗑  Removing old repro dir');
      await rm(reproDir, { force: true, recursive: true });
    }

    // This uses an async import as it depends on `lib/cli` which requires `code` to be installed.
    const { generate: generateRepro } = await import('../sandbox/generate.ts');

    await generateRepro({
      templates: [details.key],
      exclude: [],
      localRegistry: true,
      debug: options.debug,
    });
  },
};
