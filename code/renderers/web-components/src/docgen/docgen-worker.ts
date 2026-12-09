import { createLazyDocgenMiddleware, loadTypeScriptCompilerApi } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenMiddleware } from 'storybook/internal/types';

import type { WebComponentsDocgenOptions } from './component-docgen/build-docgen.ts';
import { buildDocgenPayload } from './component-docgen/build-docgen.ts';
import {
  type BuildStoryComponentsContext,
  buildStoryComponentsPayload,
} from './component-docgen/build-story-components.ts';
import { CemManager } from './component-docgen/manifest/cem-manager.ts';
import { loadGenerator } from './component-docgen/source/generator.ts';
import { SourceManager } from './component-docgen/source/source-manager.ts';
import { firstMatch } from './component-docgen/tag-resolver.ts';
import { errorMessage } from './component-docgen/utils.ts';

export const createDocgenProvider = ({
  manifestPaths,
  previewFilePath,
  tsconfig,
}: WebComponentsDocgenOptions): DocgenMiddleware =>
  createLazyDocgenMiddleware({
    createManager: async (): Promise<BuildStoryComponentsContext | undefined> => {
      const sources = await loadSourceManager(previewFilePath, tsconfig, manifestPaths.length > 0);
      const manifest = manifestPaths.length > 0 ? new CemManager(manifestPaths) : undefined;
      const [first, ...rest] = [...(manifest ? [manifest] : []), ...(sources ? [sources] : [])];
      // With a manifest, a tag it lacks is often an element of a package, and searching the sources
      // for it analyzes what the story file imports: only the tag of a meta is worth that.
      return first
        ? { resolver: firstMatch([first, ...rest]), namedTagResolver: first, manifest }
        : undefined;
    },
    extract: async (context, input) =>
      input.storyComponents
        ? buildStoryComponentsPayload(input, context)
        : buildDocgenPayload(input, context),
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
