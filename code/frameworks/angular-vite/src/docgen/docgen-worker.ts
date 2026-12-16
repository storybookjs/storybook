import {
  createLazyDocgenMiddleware,
  getStoryImportPathFromEntry,
  STORY_FILE_TEST_REGEXP,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware, DocgenProvider } from 'storybook/internal/types';

import type { ParsingLogger } from '@storybook/angular-cm';
import { AngularComponentMetaManager } from '@storybook/angular-cm';
import { loadDocgenTypeScript } from '@storybook/component-meta-typescript';
import type { AngularDocgenOptions } from './build-docgen.ts';
import { buildBasicDocgen, buildDocgenPayload, componentFilesOf } from './build-docgen.ts';

const workerLogger: ParsingLogger = {
  warn: (message) => logger.warn(`[storybook-angular-vite] ${message}`),
  debug: (message) => logger.debug(`[storybook-angular-vite] ${message}`),
};

const createManager = async ({
  typeScriptSpecifier,
  propsTable: _propsTable,
  ...programOptions
}: AngularDocgenOptions): Promise<AngularComponentMetaManager | undefined> => {
  try {
    // Imported at first use so the analyzer sees the TypeScript version the project builds with,
    // which this package deliberately does not ship.
    const manager = new AngularComponentMetaManager(
      await loadDocgenTypeScript(typeScriptSpecifier),
      programOptions
    );
    manager.startWatching();
    return manager;
  } catch (error) {
    logger.warn(
      `Angular docgen is unavailable: the component meta analyzer could not be created. ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return undefined;
  }
};

/**
 * Build the Angular docgen middleware, holding one analyzer for the worker's lifetime so its
 * language services stay warm across components.
 */
export const createDocgenProvider = (options: AngularDocgenOptions): DocgenMiddleware => {
  // What this provider has for a request. The requests that arrive close together are one batch,
  // so they read the barrels they share once.
  const extract = createLazyDocgenMiddleware({
    createManager: () => createManager(options),
    // Basic docgen comes from source, so it never creates the analyzer.
    extractBasic: (input) => buildBasicDocgen(input, { logger: workerLogger }),
    // The components of a batch join their programs together, which builds each program once.
    beforeBatch: (manager, inputs) =>
      manager.ensureFiles(inputs.flatMap((input) => componentFilesOf(input))),
    extract: async (manager, input) => {
      const ours = buildDocgenPayload(input, { manager, options, logger: workerLogger });
      // Heap pressure is checked once per extraction.
      manager.recycleIfHeapPressured();
      return ours;
    },
  })(async () => undefined);

  return (nextDocgen: DocgenProvider): DocgenProvider =>
    async (input) => {
      const storyImportPath = getStoryImportPathFromEntry(input.entry);
      if (!storyImportPath || !STORY_FILE_TEST_REGEXP.test(storyImportPath)) {
        return nextDocgen(input);
      }

      const ours = await extract(input);
      if (!ours) {
        return nextDocgen(input);
      }
      // Replacing another provider's payload with our own error would let this link veto the rest
      // of the chain for a component it knows nothing about.
      if (ours.error) {
        return (await nextDocgen(input)) ?? ours;
      }
      return { ...(await nextDocgen(input)), ...ours };
    };
};
