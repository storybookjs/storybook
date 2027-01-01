import {
  createLazyDocgenMiddleware,
  type DocgenTypeScriptOptions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import {
  type ComparedFiles,
  docgenDependencies,
  loadDocgenTypeScript,
} from '@storybook/component-meta-typescript';

import { SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP } from './story-file.ts';

export type SvelteDocgenOptions = DocgenTypeScriptOptions;

/**
 * Owns one {@link SvelteComponentMetaManager} for the worker's lifetime: one svelte2tsx program per
 * tsconfig, kept across components and kept fresh by its file watching.
 */
export const createDocgenProvider = ({
  typeScriptSpecifier,
  ...programOptions
}: SvelteDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    storyFileTest: SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP,
    createManager: async () => {
      try {
        const typescript = await loadDocgenTypeScript(typeScriptSpecifier);
        const [
          { SvelteComponentMetaManager },
          { buildDocgenPayload, componentFilesOf, snapshotComponentResolver },
          { diskFileName },
        ] = await Promise.all([
          import('./component-docgen/component-meta/svelte-project-manager.ts'),
          import('./component-docgen/build-docgen.ts'),
          import('./component-docgen/svelte2tsx/generate-docgen.ts'),
        ]);
        const componentMetaManager = new SvelteComponentMetaManager(typescript, programOptions);
        componentMetaManager.startWatching();
        return {
          componentMetaManager,
          buildDocgenPayload,
          componentFilesOf,
          snapshotComponentResolver,
          diskFileName,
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
      {
        componentMetaManager,
        buildDocgenPayload,
        componentFilesOf,
        snapshotComponentResolver,
        diskFileName,
      },
      inputs
    ) => {
      const filesRead = new Set<string>();
      const compared: ComparedFiles = new Map();
      const context = {
        componentMetaManager,
        resolveNode: snapshotComponentResolver(filesRead),
        compared,
      };
      componentMetaManager.ensureFiles(
        (await Promise.all(inputs.map((input) => componentFilesOf(input, context)))).flat()
      );
      const results = await Promise.allSettled(
        inputs.map((input) => buildDocgenPayload(input, context))
      );
      const read = docgenDependencies({
        manager: componentMetaManager,
        inputs,
        compared,
        filesRead,
      });
      const dependencies = read && { files: read.files.map(diskFileName) };
      return results.map((result) => ({ ...result, dependencies }));
    },
  });
