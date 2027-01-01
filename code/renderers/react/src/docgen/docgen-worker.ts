/**
 * Worker-target docgen module for the React renderer.
 *
 * Core's docgen worker imports this module and calls {@link createDocgenProvider} once to build the
 * middleware it folds into the provider chain. Everything here runs inside that worker thread: the
 * heavy `react-component-meta` extraction (a full TypeScript program build via
 * {@link ComponentMetaManager}) happens off the main event loop. The React renderer implements no
 * threading itself — it only describes this module to core through the `experimental_docgenProvider`
 * preset.
 *
 * The `typescript` options this provider reads are `docgenSpecifier`, the package it loads
 * TypeScript from, and `docgenTsconfig`. `ComponentMetaManager` builds its own program, and the other
 * docgen-relevant TS option (`reactDocgenTypescriptOptions`, including `propFilter`) applies solely to the
 * `react-docgen-typescript` engine used by the legacy manifest path — not here.
 */
import {
  type DocgenTypeScriptOptions,
  createLazyDocgenMiddleware,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import {
  type ComparedFiles,
  docgenDependencies,
  loadDocgenTypeScript,
} from '@storybook/component-meta-typescript';

import { ComponentMetaManager } from '../componentManifest/componentMeta/ComponentMetaManager.ts';
import { createStoryReaders } from '../componentManifest/resolveComponents.ts';
import { buildBasicDocgen, buildDocgenPayloads } from './buildDocgen.ts';

export type ReactDocgenOptions = DocgenTypeScriptOptions;

/**
 * Builds the React docgen middleware. Owns one {@link ComponentMetaManager} for the worker's
 * lifetime so the TypeScript language service / program stays warm across components. The manager is
 * created lazily on the first eligible request and memoized; when TypeScript is unavailable the
 * middleware passes through to the rest of the chain.
 */
export const createDocgenProvider = ({
  typeScriptSpecifier,
  ...programOptions
}: ReactDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: async () => {
      try {
        const manager = new ComponentMetaManager(
          await loadDocgenTypeScript(typeScriptSpecifier),
          undefined,
          { keepParsedFilesOnRecycle: true, ...programOptions }
        );
        manager.startWatching();
        return manager;
      } catch (err) {
        logger.warn(`React docgen is unavailable. ${err instanceof Error ? err.message : err}`);
        return undefined;
      }
    },
    // The resolution follows the tsconfig that the program reads, `typescript.docgenTsconfig` too.
    extractBasic: (inputs) => {
      const context = { docgenTsconfig: programOptions.tsconfig, readers: createStoryReaders() };
      return Promise.allSettled(inputs.map((input) => buildBasicDocgen(input, context)));
    },
    extract: async (manager, inputs) => {
      const filesRead = new Set<string>();
      const compared: ComparedFiles = new Map();
      const results = await buildDocgenPayloads(inputs, {
        componentMetaManager: manager,
        docgenTsconfig: programOptions.tsconfig,
        readers: createStoryReaders(filesRead),
        compared,
      });
      const dependencies = docgenDependencies({ manager, inputs, compared, filesRead });
      return results.map((result) => ({ ...result, dependencies }));
    },
  });
