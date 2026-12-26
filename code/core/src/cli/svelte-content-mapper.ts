import { NATIVE_TYPESCRIPT_FOR_DOCGEN } from 'storybook/internal/common';
import { SupportedRenderer } from 'storybook/internal/types';

import { dirname, join, resolve } from 'pathe';

import { editJsonText, parseJsonText } from './angular/helpers.ts';

export const SVELTE_CONTENT_MAPPER = '@sveltejs/ts-content-mapper';
export const SVELTE_CONTENT_MAPPER_DEPENDENCY = `${SVELTE_CONTENT_MAPPER}@^0.2.0`;
export const SVELTE_CONTENT_MAPPER_HINT = `Add "contentMappers": [{ "package": "${SVELTE_CONTENT_MAPPER}" }] to the tsconfig that includes your components.`;

interface TsconfigJson {
  files?: unknown;
  references?: { path?: unknown }[];
  contentMappers?: { package?: unknown }[];
}

/**
 * Whether the CLI sets up the Svelte content mapper with the TypeScript package it installs:
 * TypeScript 7.1 reads `.svelte` files only through it.
 */
export const needsSvelteContentMapper = (
  renderer: SupportedRenderer | null | undefined,
  typeScriptPackage: string | undefined
) => renderer === SupportedRenderer.SVELTE && typeScriptPackage === NATIVE_TYPESCRIPT_FOR_DOCGEN;

const referencedConfig = (fromDir: string, path: string) =>
  path.endsWith('.json') ? resolve(fromDir, path) : join(resolve(fromDir, path), 'tsconfig.json');

/**
 * Find the tsconfigs that read a Svelte project's components: its `tsconfig.json`, or else its
 * `jsconfig.json`, and each config that one references. A root with `"files": []` and references
 * reads no files itself, so it is left out.
 *
 * @throws When a config is not valid JSON with comments.
 */
export async function findSvelteTsconfigs(
  projectDir: string,
  { exists, read }: { exists: (path: string) => boolean; read: (path: string) => Promise<string> }
): Promise<string[]> {
  const root = ['tsconfig.json', 'jsconfig.json']
    .map((name) => join(projectDir, name))
    .find(exists);
  if (!root) {
    return [];
  }
  const { files, references = [] } = parseJsonText(await read(root)) as TsconfigJson;
  const referenced = references
    .flatMap(({ path }) =>
      typeof path === 'string' ? [referencedConfig(dirname(root), path)] : []
    )
    .filter(exists);
  const isSolution = Array.isArray(files) && files.length === 0 && referenced.length > 0;
  return isSolution ? referenced : [root, ...referenced];
}

/**
 * Add the Svelte content mapper to the `contentMappers` of a tsconfig, keeping its comments.
 * Returns the text unchanged when the config lists the mapper already.
 *
 * @throws When the text is not valid JSON with comments.
 */
export const addSvelteContentMapper = (text: string): string => {
  const { contentMappers } = parseJsonText(text) as TsconfigJson;
  const mappers = Array.isArray(contentMappers) ? contentMappers : [];
  return mappers.some((mapper) => mapper?.package === SVELTE_CONTENT_MAPPER)
    ? text
    : editJsonText(text, ['contentMappers'], [...mappers, { package: SVELTE_CONTENT_MAPPER }]);
};
