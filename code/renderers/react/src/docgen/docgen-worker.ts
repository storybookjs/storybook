/**
 * Docgen provider module for the React renderer.
 *
 * Core imports this module and calls {@link createDocgenProvider} once to build the middleware it
 * folds into the provider chain. Core runs it in its docgen worker, so the heavy
 * `react-component-meta` extraction (a full TypeScript program build via
 * {@link ComponentMetaManager}) stays off the event loop, except for the `storybook tools` CLI, which
 * runs it on the main thread. The React renderer implements no threading itself — it only describes this
 * module to core through the `experimental_docgenProvider` preset.
 *
 * The only `typescript` option this provider reads is `docgenSpecifier`, the package it loads
 * TypeScript from. `ComponentMetaManager` builds its own program, and the other docgen-relevant TS
 * option (`reactDocgenTypescriptOptions`, including `propFilter`) applies solely to the
 * `react-docgen-typescript` engine used by the legacy manifest path — not here.
 */
import {
  type TypeScriptSpecifierForDocgen,
  createLazyDocgenMiddleware,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import { loadDocgenTypeScript } from '@storybook/component-meta-typescript';

import { ComponentMetaManager } from '../componentManifest/componentMeta/ComponentMetaManager.ts';
import { buildBasicDocgen, buildDocgenPayloads } from './buildDocgen.ts';

export interface ReactDocgenOptions {
  typeScriptSpecifier?: TypeScriptSpecifierForDocgen;
  /** Build the program of the requested components only; see {@link ComponentMetaManager}. */
  onDemandProgram?: boolean;
}

/**
 * Builds the React docgen middleware. Owns one {@link ComponentMetaManager} for the worker's
 * lifetime so the TypeScript language service / program stays warm across components. The manager is
 * created lazily on the first eligible request and memoized; when TypeScript is unavailable the
 * middleware passes through to the rest of the chain.
 */
export const createDocgenProvider = ({
  typeScriptSpecifier,
  onDemandProgram,
}: ReactDocgenOptions = {}): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: async () => {
      try {
        return new ComponentMetaManager(
          await loadDocgenTypeScript(typeScriptSpecifier),
          undefined,
          { keepParsedFilesOnRecycle: true, onDemandProgram }
        );
      } catch (err) {
        logger.warn(`React docgen is unavailable. ${err instanceof Error ? err.message : err}`);
        return undefined;
      }
    },
    extractBasic: (input) => buildBasicDocgen(input),
    extractBatch: (componentMetaManager, inputs) =>
      buildDocgenPayloads(inputs, { componentMetaManager }),
  });
