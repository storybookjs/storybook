/**
 * Worker-target docgen module for the Vue 3 renderer.
 *
 * Core's docgen worker imports this module and calls {@link createDocgenProvider} once to build the
 * middleware it folds into the provider chain. Everything here runs inside that worker thread, so
 * the synchronous `vue-component-meta` (Volar) type checking stays off the main event loop and
 * cannot starve the dev server.
 *
 * The renderer preset contributes the descriptor that points here.
 */
import type { StoryFilePatterns } from 'storybook/internal/component-meta';
import { createLazyDocgenMiddleware, loadTypeScriptCompilerApi } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import { buildBasicDocgen, buildDocgenPayload } from './component-docgen/build-docgen.ts';
import { VueComponentMetaManager } from './component-docgen/component-meta/vue-project-manager.ts';

export interface VueDocgenOptions {
  tsconfig?: string;
  previewFile?: string;
  storyFiles?: StoryFilePatterns;
}

/**
 * Builds the Vue docgen middleware. Owns one {@link VueComponentMetaManager} for the worker's
 * lifetime: one `vue-component-meta` checker per matched tsconfig, kept warm across components and
 * kept fresh by the manager's file watching plus a targeted mtime check at extraction time. The
 * manager is created lazily on the first eligible request and memoized; when it cannot be created
 * the middleware passes through to the rest of the chain.
 */
export const createDocgenProvider = ({
  tsconfig,
  previewFile,
  storyFiles,
}: VueDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: async () => {
      try {
        const manager = new VueComponentMetaManager(
          await loadTypeScriptCompilerApi(() => import('typescript')),
          tsconfig,
          previewFile,
          storyFiles
        );
        manager.startWatching();
        return manager;
      } catch (error) {
        logger.warn(
          `Vue docgen is unavailable: the vue-component-meta project manager could not be created. ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        return undefined;
      }
    },
    extractBasic: (input) => buildBasicDocgen(input),
    extract: async (manager, input) => {
      const ours = await buildDocgenPayload(input, {
        getChecker: (componentPath) => manager.getCheckerForFile(componentPath),
        typescript: manager.typeScriptModule,
      });
      // Volar programs hold large type caches; check heap pressure after each extraction since Vue
      // has no batch surface to hang this on.
      manager.recycleIfHeapPressured();
      return ours;
    },
  });
