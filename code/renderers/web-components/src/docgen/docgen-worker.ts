import {
  createLazyDocgenMiddleware,
  forEachInput,
  loadTypeScriptCompilerApi,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware, DocgenProviderInput } from 'storybook/internal/types';

import type { WebComponentsDocgenOptions } from './component-docgen/build-docgen.ts';
import { buildDocgenPayload } from './component-docgen/build-docgen.ts';
import { CemManager } from './component-docgen/manifest/cem-manager.ts';
import { loadGenerator } from './component-docgen/source/generator.ts';
import { SourceManager } from './component-docgen/source/source-manager.ts';
import { type TagResolver, firstMatch } from './component-docgen/tag-resolver.ts';
import { errorMessage } from './component-docgen/utils.ts';

export const createDocgenProvider = ({
  manifestPaths,
  previewFilePath,
  tsconfig,
}: WebComponentsDocgenOptions): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: async (): Promise<TagResolver | undefined> => {
      const sources = await loadSourceManager(previewFilePath, tsconfig, manifestPaths.length > 0);
      const [first, ...rest] = [
        ...(manifestPaths.length > 0 ? [new CemManager(manifestPaths)] : []),
        ...(sources ? [sources] : []),
      ];
      return first ? firstMatch([first, ...rest]) : undefined;
    },
    extract: (resolver, inputs) =>
      forEachInput((input: DocgenProviderInput) => buildDocgenPayload(input, { resolver }))(inputs),
  });

/**
 * A failed load must not take manifest docgen down with it, and stays quiet when a manifest supplies
 * the metadata.
 */
async function loadSourceManager(
  previewFilePath: string | undefined,
  tsconfig: string | undefined,
  hasManifest: boolean
): Promise<SourceManager | undefined> {
  try {
    const [typescript, generator] = await Promise.all([
      loadTypeScriptCompilerApi(() => import('typescript')),
      loadGenerator(),
    ]);
    return new SourceManager(typescript, generator, previewFilePath, tsconfig);
  } catch (error) {
    (hasManifest ? logger.debug : logger.warn)(
      `Web components docgen cannot generate declarations from sources: ${errorMessage(error)}`
    );
    return undefined;
  }
}
