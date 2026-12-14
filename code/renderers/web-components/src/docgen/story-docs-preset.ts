import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { findFilesUp } from 'storybook/internal/common';
import { createWorkerGatedStoryDocsProvider, getService } from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import { addToGlobalContext } from 'storybook/internal/telemetry';
import type { Options, PackageJson, StoryDocsProviderPreset } from 'storybook/internal/types';

import type { CodeSnippetFormat, WebComponentsFrameworkOptions } from '../types.ts';
import type { WebComponentsDocgenPayload } from './component-docgen/build-docgen.ts';
import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';

const CODE_SNIPPET_FORMATS: CodeSnippetFormat[] = ['lit', 'html'];
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies'] as const;

let warnedMissingDocgenService = false;
// Core applies this provider more than once per Storybook instance; resolve and report once.
const resolvedFormats = new WeakMap<object, Promise<CodeSnippetFormat>>();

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
  const codeSnippetFormat = await resolveCodeSnippetFormat(options);
  return createWorkerGatedStoryDocsProvider({
    label: 'Web Components',
    docgenWorker: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
    build: (input) => buildStoryDocsPayload(input, { getDocgenPayload, codeSnippetFormat }),
    printHole: fileURLToPath(
      import.meta.resolve('@storybook/web-components/internal/register-print-hole')
    ),
  })(nextStoryDocs, options);
};

const resolveCodeSnippetFormat = (options: Options): Promise<CodeSnippetFormat> => {
  const key = options.presetsList ?? options;
  let format = resolvedFormats.get(key);
  if (!format) {
    format = (async () => {
      const frameworkOptions = await options.presets.apply<
        WebComponentsFrameworkOptions | null | undefined
      >('frameworkOptions');
      const resolved = snippetFormat(frameworkOptions?.codeSnippetFormat, options.configDir);
      await reportFormat(resolved, options);
      return resolved;
    })();
    resolvedFormats.set(key, format);
  }
  return format;
};

const reportFormat = async (format: CodeSnippetFormat, options: Options): Promise<void> => {
  try {
    const core = await options.presets.apply('core');
    if (!options.disableTelemetry && !core?.disableTelemetry) {
      addToGlobalContext('webComponentsCodeSnippetFormat', format);
    }
  } catch {}
};

// `main.js` is not type-checked, so an unknown format warns and falls back to `'auto'`.
const snippetFormat = (format: unknown, configDir: string): CodeSnippetFormat => {
  if (CODE_SNIPPET_FORMATS.includes(format as CodeSnippetFormat)) {
    return format as CodeSnippetFormat;
  }
  if (format !== undefined && format !== 'auto') {
    logger.warn(
      `Unknown \`framework.options.codeSnippetFormat\` ${JSON.stringify(format)}: use 'auto', 'lit' or 'html'. Code snippets use 'auto'.`
    );
  }
  return dependsOnLit(configDir) ? 'lit' : 'html';
};

// Lit is a peer dependency of this renderer, so it is always installed: only the project's own
// `package.json` says whether the project uses it.
const dependsOnLit = (configDir: string): boolean => {
  const packageJsonPath = findFilesUp(['package.json'], configDir)[0];
  if (!packageJsonPath) {
    return false;
  }
  try {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as PackageJson;
    return DEPENDENCY_FIELDS.some((field) => packageJson[field]?.lit !== undefined);
  } catch {
    return false;
  }
};
