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
import {
  type DocgenResult,
  createLazyDocgenMiddleware,
  loadTypeScriptCompilerApi,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware, DocgenProviderInput } from 'storybook/internal/types';

import {
  type BuildDocgenContext,
  buildBasicDocgen,
  buildDocgenPayload,
} from './component-docgen/build-docgen.ts';
import { createSharedMetaSources } from './component-docgen/component-meta/component-meta.ts';
import { VueComponentMetaManager } from './component-docgen/component-meta/vue-project-manager.ts';
import { buildStoryComponentsPayload } from './component-docgen/story-components.ts';

export interface VueDocgenOptions {
  tsconfig?: string;
}

// The inputs that arrive together, as those of a static build do, share what they read. They are
// extracted one after another: the checker lists the props of a type in an order that follows what
// it resolved before, so inputs that run through each other get an order that varies.
export async function extractBatch(
  manager: VueComponentMetaManager,
  inputs: DocgenProviderInput[]
): Promise<DocgenResult[]> {
  const context: BuildDocgenContext = {
    getChecker: (componentPath) => manager.getCheckerForFile(componentPath),
    typescript: manager.typeScriptModule,
    collectMetaSources: createSharedMetaSources(),
  };
  const results: DocgenResult[] = [];
  for (const input of inputs) {
    const build = input.storyComponents ? buildStoryComponentsPayload : buildDocgenPayload;
    const [result] = await Promise.allSettled([build(input, context)]);
    results.push(result);
    // Volar programs hold large type caches, so heap pressure is checked after each extraction.
    manager.recycleIfHeapPressured();
  }
  return results;
}

/**
 * Builds the Vue docgen middleware. Owns one {@link VueComponentMetaManager} for the worker's
 * lifetime: one `vue-component-meta` checker per matched tsconfig, kept warm across components and
 * kept fresh by the manager's file watching plus a targeted mtime check at extraction time. The
 * manager is created lazily on the first eligible request and memoized; when it cannot be created
 * the middleware passes through to the rest of the chain.
 */
export const createDocgenProvider = ({ tsconfig }: VueDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: async () => {
      try {
        const manager = new VueComponentMetaManager(
          await loadTypeScriptCompilerApi(() => import('typescript')),
          tsconfig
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
    extractBatch,
  });
