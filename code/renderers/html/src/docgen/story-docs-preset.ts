import { fileURLToPath } from 'node:url';

import { STORY_FILE_TEST_REGEXP, getStoryImportPathFromEntry } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { StoryDocsProvider, StoryDocsProviderPreset } from 'storybook/internal/types';

// The code of each story, from its file: html has no docgen, so nothing gates this provider. A story
// file it cannot read goes to the next provider.
export const experimental_storyDocsProvider: StoryDocsProviderPreset = async (nextStoryDocs) => {
  const extract: StoryDocsProvider['extract'] = async (input) => {
    const storyImportPath = getStoryImportPathFromEntry(input.entry);
    if (!storyImportPath || !STORY_FILE_TEST_REGEXP.test(storyImportPath)) {
      return nextStoryDocs.extract(input);
    }
    // Loaded here, as registering the services applies this hook on every `storybook tools` call.
    const { buildStoryDocsPayload } = await import('./build-story-docs.ts');
    const ours = await buildStoryDocsPayload(input).catch((error: unknown) => {
      logger.debug(`HTML story snippets are unavailable for ${storyImportPath}: ${String(error)}`);
      return undefined;
    });
    return ours
      ? { ...(await nextStoryDocs.extract(input)), ...ours }
      : nextStoryDocs.extract(input);
  };
  return {
    ...nextStoryDocs,
    extract,
    printHole: fileURLToPath(import.meta.resolve('@storybook/html/internal/register-print-hole')),
  };
};
