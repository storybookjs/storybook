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
import type { DocgenProgramOptions } from 'storybook/internal/component-meta';
import { createLazyDocgenMiddleware, loadTypeScriptCompilerApi } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import {
  buildBasicDocgen,
  buildDocgenPayload,
  componentFilesOf,
} from './component-docgen/build-docgen.ts';
import { VueComponentMetaManager } from './component-docgen/component-meta/vue-project-manager.ts';

export type VueDocgenOptions = DocgenProgramOptions;

/**
 * Builds the Vue docgen middleware. Owns one {@link VueComponentMetaManager} for the worker's
 * lifetime: one `vue-component-meta` checker per matched tsconfig, kept warm across components and
 * kept fresh by the manager's file watching plus a targeted mtime check at extraction time. The
 * manager is created lazily on the first eligible request and memoized; when it cannot be created
 * the middleware passes through to the rest of the chain.
 */
export const createDocgenProvider = (options: VueDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: async () => {
      try {
        const manager = new VueComponentMetaManager(
          await loadTypeScriptCompilerApi(() => import('typescript')),
          options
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
    // The components of a batch join their programs together, which builds each program once.
    beforeBatch: async (manager, inputs) =>
      manager.ensureFiles(
        (await Promise.all(inputs.map((input) => componentFilesOf(input)))).flat()
      ),
    extract: async (manager, input) => {
      const ours = await buildDocgenPayload(input, {
        getChecker: (componentPath, storyPath) =>
          manager.getCheckerForFile(componentPath, storyPath),
        typescript: manager.typeScriptModule,
      });
      // Volar programs hold large type caches, so check heap pressure after each extraction.
      manager.recycleIfHeapPressured();
      return ours;
    },
  });
