import type { DocgenProgramOptions } from 'storybook/internal/component-meta';
import { createLazyDocgenMiddleware, loadTypeScriptCompilerApi } from 'storybook/internal/common';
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
    storyFileTest: SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP,
    createManager: async () => {
      try {
        await loadTypeScriptCompilerApi(() => import('typescript'));
        const [{ SvelteComponentMetaManager }, { buildDocgenPayload, componentFilesOf }] =
          await Promise.all([
            import('./component-docgen/component-meta/svelte-project-manager.ts'),
            import('./component-docgen/build-docgen.ts'),
          ]);
        const componentMetaManager = new SvelteComponentMetaManager(options);
        componentMetaManager.startWatching();
        return { componentMetaManager, buildDocgenPayload, componentFilesOf };
      } catch (error) {
        logger.warn(
          `Svelte docgen is unavailable: its engine could not be loaded. ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        return undefined;
      }
    },
    extractBasic: async (input) => {
      const { buildBasicDocgen } = await import('./component-docgen/build-docgen.ts');
      return buildBasicDocgen(input);
    },
    // The components of a batch join their programs together, which builds each program once.
    beforeBatch: async ({ componentMetaManager, componentFilesOf }, inputs) =>
      componentMetaManager.ensureFiles((await Promise.all(inputs.map(componentFilesOf))).flat()),
    extract: async (context, input) => context.buildDocgenPayload(input, context),
  });
