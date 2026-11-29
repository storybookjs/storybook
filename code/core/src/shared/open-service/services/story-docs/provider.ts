import { logger } from 'storybook/internal/node-logger';

import {
  STORY_FILE_TEST_REGEXP,
  getStoryImportPathFromEntry,
} from '../../../../common/utils/select-component-entry.ts';
import type { DocgenProviderDescriptor } from '../docgen/types.ts';
import type {
  StoryDocsPayload,
  StoryDocsProvider,
  StoryDocsProviderInput,
  StoryDocsProviderPreset,
} from './types.ts';

export interface WorkerGatedStoryDocsProviderOptions {
  /** Name shown in the debug log when a story file cannot be read, such as `Vue`. */
  label: string;
  /** Absolute path of the docgen worker module that must be registered for this provider to run. */
  docgenWorker: string;
  /** Story files this provider reads. Defaults to CSF story files. */
  storyFileTest?: RegExp;
  /** Reads one story file; `undefined` hands the story to the next provider. */
  build: (input: StoryDocsProviderInput) => Promise<StoryDocsPayload | undefined>;
  /** The provider's {@link StoryDocsProvider.printHole}: the printer for the templates `build` writes. */
  printHole?: string;
}

/**
 * Create an `experimental_storyDocsProvider` preset that only runs when the renderer's docgen worker
 * is registered, and merges its payload over the next provider's.
 *
 * A story file the provider cannot read falls back to the next provider and is logged at debug level.
 */
export function createWorkerGatedStoryDocsProvider({
  label,
  docgenWorker,
  storyFileTest = STORY_FILE_TEST_REGEXP,
  build,
  printHole,
}: WorkerGatedStoryDocsProviderOptions): StoryDocsProviderPreset {
  return async (nextStoryDocs, options): Promise<StoryDocsProvider> => {
    const descriptors = await options.presets.apply<DocgenProviderDescriptor[]>(
      'experimental_docgenProvider',
      []
    );
    if (!descriptors.some((descriptor) => descriptor.moduleSpecifier === docgenWorker)) {
      return nextStoryDocs;
    }

    const extract: StoryDocsProvider['extract'] = async (input) => {
      const storyImportPath = getStoryImportPathFromEntry(input.entry);
      if (!storyImportPath || !storyFileTest.test(storyImportPath)) {
        return nextStoryDocs.extract(input);
      }

      let ours: StoryDocsPayload | undefined;
      try {
        ours = await build(input);
      } catch (error) {
        logger.debug(
          `${label} story snippets are unavailable for ${storyImportPath}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        return nextStoryDocs.extract(input);
      }

      if (!ours) {
        return nextStoryDocs.extract(input);
      }
      return { ...(await nextStoryDocs.extract(input)), ...ours };
    };
    const provider = { ...nextStoryDocs, extract, ...(printHole && { printHole }) };
    // Also callable, so a legacy function-shaped preset later in the chain can still call this
    // link as `next(input)`; see `createStoryDocsProviderSeed`.
    return Object.assign((input: StoryDocsProviderInput) => provider.extract(input), provider);
  };
}

/**
 * The preset chain used to resolve to a bare `extract` function, and community frameworks may
 * still export that shape. Returns the current `{ extract, printHole? }` object either way, so a
 * legacy export degrades to "no provider" instead of crashing extraction. A function that carries
 * the current fields as own properties is an intentionally callable chain link (see
 * `createStoryDocsProviderSeed`) and passes through unchanged, so its `printHole` is kept.
 */
export function normalizeStoryDocsProvider(provider: unknown): StoryDocsProvider | undefined {
  if (typeof provider !== 'function' || Object.prototype.hasOwnProperty.call(provider, 'extract')) {
    return provider as StoryDocsProvider | undefined;
  }
  logger.warn(
    'A preset exported `experimental_storyDocsProvider` as a function. Since Storybook 11 the preset must return the `{ extract, printHole? }` object itself, as `StoryDocsProviderPreset` describes.'
  );
  return { extract: provider as StoryDocsProvider['extract'] };
}

/**
 * Seeds the `experimental_storyDocsProvider` chain with a value that satisfies both the current
 * `{ extract, printHole? }` contract and the legacy one the chain used to follow: a legacy preset
 * receives the next link as a bare `extract` function and calls it as `next(input)`. The seed is
 * callable and carries the provider's fields as own enumerable properties, so current presets can
 * both read `.extract` and spread it into their result.
 */
export function createStoryDocsProviderSeed(provider: StoryDocsProvider) {
  return Object.assign((input: StoryDocsProviderInput) => provider.extract(input), provider);
}
