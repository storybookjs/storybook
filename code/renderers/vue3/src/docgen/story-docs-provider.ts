import { fileURLToPath } from 'node:url';

import { forEachInput, getComponentIdFromEntry } from 'storybook/internal/common';
import { createWorkerGatedStoryDocsProvider, getService } from 'storybook/internal/core-server';
import type { StoryDocsProviderInput } from 'storybook/internal/types';

import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';
import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';

// The story docs of a component read its stored docgen. For the story files that a call asks for
// together, the docgen that is not stored yet is extracted in one call of the docgen service.
// What fails here, the story docs of its component ask for again.
async function extractMissingDocgen(inputs: readonly StoryDocsProviderInput[]): Promise<void> {
  try {
    const docgen = getService('core/docgen', { internal: true });
    const ids = [...new Set(inputs.map(({ entry }) => getComponentIdFromEntry(entry)))].filter(
      (id) => !docgen.queries.docgen.get({ id })
    );
    if (ids.length > 0) {
      await docgen.commands.extractManyDocgen({ ids });
    }
  } catch {
    // Without the docgen service, each story file reports it.
  }
}

/**
 * Vue renderer story-docs provider, enabled only when Vue's docgen worker is active.
 */
export const experimental_storyDocsProvider = createWorkerGatedStoryDocsProvider({
  label: 'Vue',
  docgenWorker: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
  build: async (inputs) => {
    await extractMissingDocgen(inputs);
    return forEachInput((input: StoryDocsProviderInput) => buildStoryDocsPayload(input))(inputs);
  },
  printHole: fileURLToPath(import.meta.resolve('@storybook/vue3/internal/register-print-hole')),
});
