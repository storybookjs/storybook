import { fileURLToPath } from 'node:url';

import { forEachInput } from 'storybook/internal/common';
import {
  createWorkerGatedStoryDocsProvider,
  extractDocgenOf,
} from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import type { StoryDocsProviderInput } from 'storybook/internal/types';

import type { AngularDocgenPayload } from './build-docgen.ts';
import { buildStoryDocsPayload } from './story-docs-build.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';

let warnedMissingDocgenService = false;

// The docgen of the components of the story files that a call asks for, in one call of the docgen
// service.
const getDocgenPayloads = async (
  inputs: readonly StoryDocsProviderInput[]
): Promise<Map<string, AngularDocgenPayload>> => {
  try {
    return await extractDocgenOf(inputs);
  } catch (error) {
    if (!warnedMissingDocgenService) {
      warnedMissingDocgenService = true;
      logger.warn(
        `Angular story snippets are unavailable: querying core/docgen failed. ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    return new Map();
  }
};

export const experimental_storyDocsProvider = createWorkerGatedStoryDocsProvider({
  label: 'Angular',
  docgenWorker: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
  build: async (inputs) => {
    const docgen = await getDocgenPayloads(inputs);
    const getDocgenPayload = async (componentId: string) => docgen.get(componentId);
    return forEachInput((input: StoryDocsProviderInput) =>
      buildStoryDocsPayload(input, { getDocgenPayload })
    )(inputs);
  },
  printHole: fileURLToPath(
    import.meta.resolve('@storybook/angular-vite/internal/register-print-hole')
  ),
});
