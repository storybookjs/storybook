import { getStoryImportPathFromEntry, STORY_FILE_TEST_REGEXP } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type {
  DocgenMiddleware,
  DocgenPayload,
  DocgenProvider,
  DocgenProviderInput,
} from 'storybook/internal/types';

import type { ParsingLogger } from '@storybook/angular-cm';
import { AngularComponentMetaManager } from '@storybook/angular-cm';
import { loadDocgenTypeScript } from '@storybook/component-meta-typescript';
import type { AngularDocgenOptions } from './build-docgen.ts';
import { buildBasicDocgen, buildDocgenPayload } from './build-docgen.ts';
import { buildStoryComponentsPayload } from './story-components.ts';

const workerLogger: ParsingLogger = {
  warn: (message) => logger.warn(`[storybook-angular-vite] ${message}`),
  debug: (message) => logger.debug(`[storybook-angular-vite] ${message}`),
};

const createManager = async ({
  typeScriptSpecifier,
  tsconfig,
}: AngularDocgenOptions): Promise<AngularComponentMetaManager | undefined> => {
  try {
    // Imported at first use so the analyzer sees the TypeScript version the project builds with,
    // which this package deliberately does not ship.
    const manager = new AngularComponentMetaManager(
      await loadDocgenTypeScript(typeScriptSpecifier),
      tsconfig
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
  let managerPromise: Promise<AngularComponentMetaManager | undefined> | undefined;
  const extractFull = async (input: DocgenProviderInput): Promise<DocgenPayload | undefined> => {
    const manager = await (managerPromise ??= createManager(options));
    if (!manager) {
      return undefined;
    }
    const ours = input.storyComponents
      ? buildStoryComponentsPayload(input, { manager, logger: workerLogger })
      : buildDocgenPayload(input, { manager, options, logger: workerLogger });
    // There is no batch surface to hang this on, so heap pressure is checked once per extraction.
    manager.recycleIfHeapPressured();
    return ours;
  };

  return (nextDocgen: DocgenProvider): DocgenProvider =>
    async (input) => {
      const storyImportPath = getStoryImportPathFromEntry(input.entry);
      if (!storyImportPath || !STORY_FILE_TEST_REGEXP.test(storyImportPath)) {
        return nextDocgen(input);
      }

      // Basic docgen comes from source, so it never creates the analyzer.
      const ours =
        input.detail === 'basic'
          ? buildBasicDocgen(input, { logger: workerLogger })
          : await extractFull(input);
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
