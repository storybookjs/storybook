import { deprecate, logger } from 'storybook/internal/node-logger';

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
    const provider = {
      ...nextStoryDocs,
      extract,
      ...(printHole && { printHole }),
    };
    // Also callable, so a legacy function-shaped preset later in the chain can still call this
    // link as `next(input)`; see `toCallableStoryDocsProvider`. The `adaptStoryDocsProviderLink`
    // hook in the preset engine makes this optional, but presets composed by hand rely on it.
    return toCallableStoryDocsProvider(provider);
  };
}

/**
 * Brings one preset's contribution into the current `{ extract, printHole? }` shape, for the
 * `adaptStoryDocsProviderLink` hook and for callers that receive an untrusted provider.
 *
 * - A value that already carries a function `extract` (a plain provider object or an intentionally
 *   callable chain link, see `toCallableStoryDocsProvider`) passes through unchanged.
 * - A bare legacy extract function is wrapped as `{ extract }`. A bare function predates the
 *   `{ extract, printHole? }` contract and cannot carry a `printHole` of its own.
 * - Anything else (including `undefined`) returns `undefined`, for the caller to fall back.
 *
 * TODO: remove in Storybook 12, with the legacy function-shaped preset support.
 */
export function normalizeStoryDocsProvider(provider: unknown): StoryDocsProvider | undefined {
  if (typeof provider === 'function') {
    if (Object.prototype.hasOwnProperty.call(provider, 'extract')) {
      return provider as unknown as StoryDocsProvider;
    }
    deprecate(
      'A preset exported `experimental_storyDocsProvider` as a function. Since Storybook 11 the preset must return the `{ extract, printHole? }` object itself, as `StoryDocsProviderPreset` describes.'
    );
    return { extract: provider as StoryDocsProvider['extract'] };
  }
  if (
    typeof provider === 'object' &&
    provider !== null &&
    typeof (provider as StoryDocsProvider).extract === 'function'
  ) {
    return provider as StoryDocsProvider;
  }
  return undefined;
}

/**
 * Adapts one preset's contribution to the next chain link, applied between preset calls (the
 * `experimental_storyDocsProvider` apply passes it to the preset engine). A preset may return a
 * callable link, a plain `{ extract, printHole? }` object, a legacy bare extract function, or
 * nothing; the adapted link is always callable and keeps the fields of the previous link that the
 * contribution does not set — most importantly `printHole`, which a legacy function-shaped preset
 * replaces without knowing about. A contribution nothing can be made of falls back to the
 * previous link.
 */
export function adaptStoryDocsProviderLink(
  previous: StoryDocsProvider,
  returned: unknown
): StoryDocsProvider {
  const normalized = normalizeStoryDocsProvider(returned);
  if (!normalized) {
    return previous;
  }
  return toCallableStoryDocsProvider({ ...previous, ...normalized });
}

/**
 * Makes a chain link callable while keeping its fields as own properties, so it satisfies both
 * contracts a neighbouring preset may follow: current presets read and spread `.extract` and
 * `.printHole`, and legacy function-shaped presets call it as `next(input)`.
 *
 * TODO: remove in Storybook 12, with the legacy function-shaped preset support.
 */
export function toCallableStoryDocsProvider(provider: StoryDocsProvider) {
  return Object.assign((input: StoryDocsProviderInput) => provider.extract(input), provider);
}
