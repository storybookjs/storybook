import type { DocgenProgramOptions } from 'storybook/internal/component-meta';
import {
  createLazyDocgenMiddleware,
  loadTypeScriptCompilerApi,
  traceDocgenInput,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import { SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP } from './story-file.ts';

export type SvelteDocgenOptions = DocgenProgramOptions;

/**
 * Owns one {@link SvelteComponentMetaManager} for the worker's lifetime: one svelte2tsx program per
 * tsconfig, kept across components and kept fresh by its file watching.
 */
export const createDocgenProvider = (options: SvelteDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    traced: true,
    storyFileTest: SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP,
    createManager: async () => {
      try {
        await loadTypeScriptCompilerApi(() => import('typescript'));
        const [
          { SvelteComponentMetaManager },
          { buildDocgenPayload, componentFilesOf, snapshotComponentResolver },
        ] = await Promise.all([
          import('./component-docgen/component-meta/svelte-project-manager.ts'),
          import('./component-docgen/build-docgen.ts'),
        ]);
        const componentMetaManager = new SvelteComponentMetaManager(options);
        componentMetaManager.startWatching();
        return {
          componentMetaManager,
          buildDocgenPayload,
          componentFilesOf,
          snapshotComponentResolver,
        };
      } catch (error) {
        logger.warn(
          `Svelte docgen is unavailable: its engine could not be loaded. ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        return undefined;
      }
    },
    extractBasic: async (inputs) => {
      const { buildBasicDocgen, snapshotComponentResolver } =
        await import('./component-docgen/build-docgen.ts');
      const context = { resolveNode: snapshotComponentResolver() };
      return Promise.allSettled(inputs.map((input) => buildBasicDocgen(input, context)));
    },
    // The components of a call read the barrels they share once, join their programs together,
    // which builds each program once, and compare a file with the disk once.
    extract: async (
      { componentMetaManager, buildDocgenPayload, componentFilesOf, snapshotComponentResolver },
      inputs
    ) => {
      const context = {
        componentMetaManager,
        resolveNode: snapshotComponentResolver(),
        compared: new Map(),
      };
      componentMetaManager.ensureFiles(
        (await Promise.all(inputs.map((input) => componentFilesOf(input, context)))).flat()
      );
      return Promise.allSettled(
        inputs.map((input) => traceDocgenInput(input, () => buildDocgenPayload(input, context)))
      );
    },
  });
