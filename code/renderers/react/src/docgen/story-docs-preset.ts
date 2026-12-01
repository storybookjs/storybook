import { fileURLToPath } from 'node:url';

import { STORY_FILE_TEST_REGEXP, getStoryImportPathFromEntry } from 'storybook/internal/common';
import type { StoryDocsProvider, StoryDocsProviderPreset } from 'storybook/internal/types';

import type { TypescriptOptions } from '../componentManifest/getComponentImports.ts';

/**
 * React renderer story-docs provider.
 *
 * Receives the authoritative index `entry` from the story-docs service. Bails to `nextStoryDocs`
 * when the entry does not resolve to a CSF story file. Otherwise delegates to
 * {@link buildStoryDocsPayload} which parses the CSF file and returns snippets + imports without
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

  const extract: StoryDocsProvider['extract'] = async (input) => {
    const storyImportPath = getStoryImportPathFromEntry(input.entry);
    if (!storyImportPath || !STORY_FILE_TEST_REGEXP.test(storyImportPath)) {
      return nextStoryDocs.extract(input);
    }

    // Loaded here, as registering the services applies this hook on every `storybook tools` call.
    const { buildStoryDocsPayload } = await import('./build-story-docs.ts');
    const ours = await buildStoryDocsPayload(input, {
      typescriptOptions: await typescriptOptionsPromise,
    });
    if (!ours) {
      return nextStoryDocs.extract(input);
    }

    const downstream = await nextStoryDocs.extract(input);
    return { ...downstream, ...ours };
  };
  return {
    ...nextStoryDocs,
    extract,
    printHole: fileURLToPath(import.meta.resolve('@storybook/react/internal/register-print-hole')),
  };
};
