import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { findFilesUp, forEachInput } from 'storybook/internal/common';
import {
  createWorkerGatedStoryDocsProvider,
  extractDocgenOf,
} from 'storybook/internal/core-server';
import { logger, once } from 'storybook/internal/node-logger';
import { addToGlobalContext } from 'storybook/internal/telemetry';
import type {
  PackageJson,
  StoryDocsProviderInput,
  StoryDocsProviderPreset,
} from 'storybook/internal/types';

import type { CodeSnippetFormat, WebComponentsFrameworkOptions } from '../types.ts';
import type { WebComponentsDocgenPayload } from './component-docgen/build-docgen.ts';
import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';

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

export const experimental_storyDocsProvider: StoryDocsProviderPreset = async (
  nextStoryDocs,
  options
) => {
  const frameworkOptions = await options.presets.apply<
    WebComponentsFrameworkOptions | null | undefined
  >('frameworkOptions');
  // Resolved here, not at the first build, so the dev and build telemetry events carry it.
  const codeSnippetFormat = snippetFormat(frameworkOptions?.codeSnippetFormat, options.configDir);
  addToGlobalContext('webComponentsCodeSnippetFormat', codeSnippetFormat);
  return createWorkerGatedStoryDocsProvider({
    label: 'Web Components',
    docgenWorker: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
    build: async (inputs) => {
      const docgen = await getDocgenPayloads(inputs);
      const getDocgenPayload = async (componentId: string) => docgen.get(componentId);
      return forEachInput((input: StoryDocsProviderInput) =>
        buildStoryDocsPayload(input, { getDocgenPayload, codeSnippetFormat })
      )(inputs);
    },
    printHole: fileURLToPath(
      import.meta.resolve('@storybook/web-components/internal/register-print-hole')
    ),
  })(nextStoryDocs, options);
};

// `main.js` is not type-checked, so an unknown format warns and falls back to `'auto'`.
const snippetFormat = (format: unknown, configDir: string): CodeSnippetFormat => {
  if (format === 'lit' || format === 'html') {
    return format;
  }
  if (format !== undefined && format !== 'auto') {
    once.warn(
      `Unknown \`framework.options.codeSnippetFormat\` ${JSON.stringify(format)}: use 'auto', 'lit' or 'html'. Code snippets use 'auto'.`
    );
  }
  return dependsOnLit(configDir) ? 'lit' : 'html';
};

// Lit is a peer dependency of this renderer, so it is always installed: only the project's own
// `package.json` says whether the project uses it. A missing or half-saved file must not break startup.
const dependsOnLit = (configDir: string): boolean => {
  try {
    const [packageJsonPath] = findFilesUp(['package.json'], configDir);
    const { dependencies, devDependencies, peerDependencies }: PackageJson = JSON.parse(
      readFileSync(packageJsonPath, 'utf8')
    );
    return 'lit' in { ...dependencies, ...devDependencies, ...peerDependencies };
  } catch {
    return false;
  }
};
