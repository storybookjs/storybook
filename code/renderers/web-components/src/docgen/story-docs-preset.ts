import { fileURLToPath } from 'node:url';

import { createWorkerGatedStoryDocsProvider, getService } from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import type { StoryDocsProviderPreset } from 'storybook/internal/types';

import type { CodeSnippetFormat, WebComponentsFrameworkOptions } from '../types.ts';
import type { WebComponentsDocgenPayload } from './component-docgen/build-docgen.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';
import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';

const CODE_SNIPPET_FORMATS: CodeSnippetFormat[] = ['lit', 'html'];

let warnedMissingDocgenService = false;

const getDocgenPayload = async (
  componentId: string
): Promise<WebComponentsDocgenPayload | undefined> => {
  try {
    const docgenService = getService('core/docgen', { internal: true });
    return await docgenService.queries.docgen.loaded({ id: componentId });
  } catch (error) {
    if (!warnedMissingDocgenService) {
      warnedMissingDocgenService = true;
      logger.warn(
        `Web Components story snippets are unavailable: querying core/docgen failed. ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    return undefined;
  }
};

export const experimental_storyDocsProvider: StoryDocsProviderPreset = async (
  nextStoryDocs,
  options
) => {
  const frameworkOptions = await options.presets.apply<
    WebComponentsFrameworkOptions | null | undefined
  >('frameworkOptions');
  // Read on the first build, so a provider that only serves its hole printer never warns.
  let codeSnippetFormat: CodeSnippetFormat | undefined;
  return createWorkerGatedStoryDocsProvider({
    label: 'Web Components',
    docgenWorker: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
    build: (input) => {
      codeSnippetFormat ??= snippetFormat(frameworkOptions?.codeSnippetFormat);
      return buildStoryDocsPayload(input, { getDocgenPayload, codeSnippetFormat });
    },
    printHole: fileURLToPath(
      import.meta.resolve('@storybook/web-components/internal/register-print-hole')
    ),
  })(nextStoryDocs, options);
};

// `main.js` is not type-checked, so an unknown format warns and falls back to the default.
const snippetFormat = (format: unknown): CodeSnippetFormat => {
  if (format === undefined) {
    return 'lit';
  }
  if (CODE_SNIPPET_FORMATS.includes(format as CodeSnippetFormat)) {
    return format as CodeSnippetFormat;
  }
  logger.warn(
    `Unknown \`framework.options.codeSnippetFormat\` ${JSON.stringify(format)}: use ${CODE_SNIPPET_FORMATS.map(
      (known) => `'${known}'`
    ).join(' or ')}. Code snippets print as 'lit'.`
  );
  return 'lit';
};
