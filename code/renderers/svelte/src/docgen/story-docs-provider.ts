import { fileURLToPath } from 'node:url';

import { forEachInput } from 'storybook/internal/common';
import { createWorkerGatedStoryDocsProvider } from 'storybook/internal/core-server';
import type { StoryDocsProviderInput } from 'storybook/internal/types';

import { snapshotComponentResolver } from './component-docgen/resolve-component/resolve-component.ts';
import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';
import { SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP } from './story-file.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';

export const experimental_storyDocsProvider = createWorkerGatedStoryDocsProvider({
  label: 'Svelte',
  docgenWorker: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
  storyFileTest: SVELTE_DOCGEN_STORY_FILE_TEST_REGEXP,
  // The story files of a call read the barrels that their components come through once.
  build: (inputs) => {
    const resolveNode = snapshotComponentResolver();
    return forEachInput((input: StoryDocsProviderInput) =>
      buildStoryDocsPayload(input, resolveNode)
    )(inputs);
  },
  printHole: fileURLToPath(import.meta.resolve('@storybook/svelte/internal/register-print-hole')),
});
