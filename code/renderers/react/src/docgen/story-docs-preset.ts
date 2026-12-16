import { fileURLToPath } from 'node:url';

import {
  STORY_FILE_TEST_REGEXP,
  getDocgenTypeScriptOptions,
  getStoryImportPathFromEntry,
  overDownstream,
} from 'storybook/internal/common';
import type {
  StoryDocsProvider,
  StoryDocsProviderInput,
  StoryDocsProviderPreset,
} from 'storybook/internal/types';

import type { TypescriptOptions } from '../componentManifest/getComponentImports.ts';

/**
 * React renderer story-docs provider.
 *
 * Receives the authoritative index `entry` of each story file from the story-docs service. Leaves
 * an entry to `nextStoryDocs` when it does not resolve to a CSF story file. Otherwise delegates to
 * `buildStoryDocsPayload` which parses the CSF file and returns snippets + imports without
 * running RCM.
 *
 * When extraction succeeds, the payload is merged with downstream via the documented
 * `{ ...downstream, ...ours }` spread idiom (matching {@link experimental_docgenProvider}); our
 * payload wins per top-level key, so `stories` is replaced wholesale rather than merged per story.
 */
export const experimental_storyDocsProvider: StoryDocsProviderPreset = async (
  nextStoryDocs,
  options
) => {
  // Resolve the typescript options preset once at chain-build time so the provider closure does
  // not re-read it on every call. Cast mirrors `experimental_docgenProvider`.
  const typescriptOptionsPromise = (options.presets?.apply<Partial<TypescriptOptions>>(
    'typescript',
    {}
  ) ?? Promise.resolve({})) as Promise<Partial<TypescriptOptions>>;

  // The tsconfig the docgen program reads, so story docs resolve imports as docgen does. Read on the
  // first extraction, as it applies the `stories` preset too.
  let docgenTsconfigPromise: Promise<string | undefined> | undefined;

  const isOurs = (input: StoryDocsProviderInput) => {
    const storyImportPath = getStoryImportPathFromEntry(input.entry);
    return !!storyImportPath && STORY_FILE_TEST_REGEXP.test(storyImportPath);
  };

  const extract: StoryDocsProvider['extract'] = async (inputs) => {
    const downstream = await nextStoryDocs.extract(inputs);
    if (!inputs.some(isOurs)) {
      return downstream;
    }

    // Loaded here, as registering the services applies this hook on every `storybook tools` call.
    const { buildStoryDocsPayload, createStoryReaders } = await import('./build-story-docs.ts');
    docgenTsconfigPromise ??= getDocgenTypeScriptOptions(options).then(({ tsconfig }) => tsconfig);
    // The story files of a call read the barrels they share once.
    const context = {
      typescriptOptions: await typescriptOptionsPromise,
      docgenTsconfig: await docgenTsconfigPromise,
      readers: createStoryReaders(),
    };
    const ours = await Promise.allSettled(
      inputs.map(async (input) =>
        isOurs(input) ? buildStoryDocsPayload(input, context) : undefined
      )
    );
    return inputs.map((_, index) => overDownstream(ours[index], downstream[index]));
  };
  return {
    ...nextStoryDocs,
    extract,
    printHole: fileURLToPath(import.meta.resolve('@storybook/react/internal/register-print-hole')),
  };
};
