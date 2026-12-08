import { createLazyDocgenMiddleware, loadTypeScriptCompilerApi } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import { SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP } from './story-file.ts';

export interface SvelteDocgenOptions {
  tsconfig?: string;
}

/**
 * Owns one {@link SvelteComponentMetaManager} for the worker's lifetime: one svelte2tsx program per
 * tsconfig, kept across components and kept fresh by its file watching.
 */
export const createDocgenProvider = ({ tsconfig }: SvelteDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    storyFileTest: SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP,
    createManager: async () => {
      try {
        await loadTypeScriptCompilerApi(() => import('typescript'));
        const [{ SvelteComponentMetaManager }, buildDocgen] = await Promise.all([
          import('./component-docgen/component-meta/svelte-project-manager.ts'),
          import('./component-docgen/build-docgen.ts'),
        ]);
        const componentMetaManager = new SvelteComponentMetaManager(tsconfig);
        componentMetaManager.startWatching();
        return { componentMetaManager, ...buildDocgen };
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
    extract: async (context, input) =>
      input.storyComponents
        ? context.buildStoryComponentsPayload(input, context)
        : context.buildDocgenPayload(input, context),
  });
