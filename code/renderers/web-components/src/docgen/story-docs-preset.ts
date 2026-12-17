import { fileURLToPath } from 'node:url';

import { forEachInput } from 'storybook/internal/common';
import {
  createWorkerGatedStoryDocsProvider,
  extractDocgenOf,
} from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import type { StoryDocsProviderInput } from 'storybook/internal/types';

import type { WebComponentsDocgenPayload } from './component-docgen/build-docgen.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';
import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';

let warnedMissingDocgenService = false;

// The docgen of the components of the story files that a call asks for, in one call of the docgen
// service.
const getDocgenPayloads = async (
  inputs: readonly StoryDocsProviderInput[]
): Promise<Map<string, WebComponentsDocgenPayload>> => {
  try {
    return await extractDocgenOf(inputs);
  } catch (error) {
    if (!warnedMissingDocgenService) {
      warnedMissingDocgenService = true;
      logger.warn(
        `Web Components story snippets are unavailable: querying core/docgen failed. ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    return new Map();
  }
};

export const experimental_storyDocsProvider = createWorkerGatedStoryDocsProvider({
  label: 'Web Components',
  docgenWorker: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
  build: async (inputs) => {
    const docgen = await getDocgenPayloads(inputs);
    const getDocgenPayload = async (componentId: string) => docgen.get(componentId);
    return forEachInput((input: StoryDocsProviderInput) =>
      buildStoryDocsPayload(input, { getDocgenPayload })
    )(inputs);
  },
  printHole: fileURLToPath(
    import.meta.resolve('@storybook/web-components/internal/register-print-hole')
  ),
});
