import { createLazyDocgenMiddleware } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import type { ParsingLogger } from '@storybook/angular-cm';
import { AngularComponentMetaManager } from '@storybook/angular-cm';
import {
  type ComparedFiles,
  docgenDependencies,
  loadDocgenTypeScript,
} from '@storybook/component-meta-typescript';
import type { AngularDocgenOptions } from './build-docgen.ts';
import { buildBasicDocgen, buildDocgenPayload, componentFilesOf } from './build-docgen.ts';
import { snapshotMetaComponentResolver } from './resolve-component.ts';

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
export const createDocgenProvider = (options: AngularDocgenOptions): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: () => createManager(options),
    // Basic docgen comes from source, so it never creates the analyzer.
    extractBasic: (inputs) => {
      const context = {
        logger: workerLogger,
        resolveMetaComponent: snapshotMetaComponentResolver(),
      };
      return Promise.allSettled(inputs.map(async (input) => buildBasicDocgen(input, context)));
    },
    // The components of a call read the barrels they share once, join their programs together,
    // which builds each program once, and compare a file with the disk once.
    extract: async (manager, inputs) => {
      const filesRead = new Set<string>();
      const compared: ComparedFiles = new Map();
      const context = {
        manager,
        options,
        logger: workerLogger,
        resolveMetaComponent: snapshotMetaComponentResolver(filesRead),
        compared,
      };
      manager.ensureFiles(inputs.flatMap((input) => componentFilesOf(input, context)));
      const results = await Promise.allSettled(
        inputs.map(async (input) => {
          const ours = buildDocgenPayload(input, context);
          // Heap pressure is checked once per extraction.
          manager.recycleIfHeapPressured();
          return ours;
        })
      );
      const dependencies = docgenDependencies({ manager, inputs, compared, filesRead });
      return results.map((result) => ({ ...result, dependencies }));
    },
    // Replacing another provider's payload with our own error would let this link veto the rest
    // of the chain for a component it knows nothing about.
    merge: (ours, downstream) => (ours.error ? (downstream ?? ours) : { ...downstream, ...ours }),
  });
