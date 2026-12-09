import { fileURLToPath } from 'node:url';

import { createWorkerGatedStoryDocsProvider } from 'storybook/internal/core-server';

import { buildStoryDocsPayload } from './build-story-docs.ts';

// The code of each story, from its file. Html has no docgen, so no worker gates this provider.
export const experimental_storyDocsProvider = createWorkerGatedStoryDocsProvider({
  label: 'HTML',
  build: (input) => buildStoryDocsPayload(input),
  printHole: fileURLToPath(import.meta.resolve('@storybook/html/internal/register-print-hole')),
});
