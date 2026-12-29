import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { relative } from 'pathe';

import type {
  DocgenPayload,
  DocgenProviderInput,
  DocgenSubcomponent,
} from 'storybook/internal/types';
import {
  componentPathFromStory,
  getComponentIdFromEntry,
  getStoryImportPathFromEntry,
} from 'storybook/internal/common';
import { once } from 'storybook/internal/node-logger';
import { SvelteContentMapperMissingError } from 'storybook/internal/server-errors';

import { buildApiDescription } from './api-description/api-description.ts';
import { createServerArgTypes } from './arg-types/create-server-arg-types.ts';
import { readComponentDescription } from './component-comment.ts';
import {
  resolveStoryComponent,
  resolveStorySubcomponents,
} from './resolve-component/resolve-component.ts';

export { snapshotComponentResolver } from './resolve-component/resolve-component.ts';
import type { ResolveComponentNode } from 'storybook/internal/common';

import type { ComparedFiles } from '@storybook/component-meta-typescript';

import type { SvelteComponentMetaManager } from './component-meta/svelte-project-manager.ts';

export type BuildDocgenContext = {
  componentMetaManager: SvelteComponentMetaManager;
  /** What the call that extracts this component with others resolves with and compared already. */
  resolveNode?: ResolveComponentNode;
  compared?: ComparedFiles;
};

export type DescribeContext = Pick<BuildDocgenContext, 'resolveNode'>;

// What the source says of the component a story file documents: its name, and the docs in its
// `@component` comment. `undefined` when the story file documents no Svelte component.
async function describeStoryComponent(input: DocgenProviderInput, context: DescribeContext) {
  const component = await resolveStoryComponent(input.entry, context.resolveNode);
  return (
    component && {
      component,
      docs: { name: component.name, ...(await readDocs(component.componentPath)) },
    }
  );
}

/**
 * The files of the components that the story file of `input` documents: its component and the
 * subcomponents its meta lists. Empty when the story file documents none it can follow.
 */
export async function componentFilesOf(
  input: DocgenProviderInput,
  context: DescribeContext = {}
): Promise<string[]> {
  try {
    const component = await resolveStoryComponent(input.entry, context.resolveNode);
    const subcomponents = component
      ? await resolveStorySubcomponents(input.entry, context.resolveNode)
      : {};
    return [component, ...Object.values(subcomponents)].flatMap(
      (each) => each?.componentPath ?? []
    );
  } catch {
    return [];
  }
}

const titleName = ({ entry }: DocgenProviderInput) => entry.title.split('/').at(-1) ?? entry.title;

const failure = (error: unknown) => ({
  name: 'Svelte docgen failed',
  message: error instanceof Error ? error.message : String(error),
});

const warnIfContentMapperMissing = (error: unknown) => {
  if (!(error instanceof SvelteContentMapperMissingError)) {
    return;
  }
  const tsconfig =
    error.data.tsconfig ?? 'the tsconfig.json that includes the component, or create one that does';
  once.warn(
    `TypeScript 7.1 reads Svelte components only through the Svelte content mapper. ` +
      `Install \`@sveltejs/ts-content-mapper\` and add \`"contentMappers": [{ "package": "@sveltejs/ts-content-mapper" }]\` to ${tsconfig}.`
  );
};

const basePayload = (input: DocgenProviderInput, path: string) => ({
  id: getComponentIdFromEntry(input.entry),
  name: titleName(input),
  path,
  jsDocTags: {},
  renderer: 'svelte',
});

// The part of `buildDocgenPayload` that comes from source, which needs no type checker.
export async function buildBasicDocgen(
  input: DocgenProviderInput,
  context: DescribeContext = {}
): Promise<DocgenPayload | undefined> {
  const path = getStoryImportPathFromEntry(input.entry);
  if (!path) return undefined;
  try {
    const described = await describeStoryComponent(input, context);
    return described && { ...basePayload(input, path), ...described.docs };
  } catch (error) {
    return { ...basePayload(input, path), error: failure(error) };
  }
}

export async function buildDocgenPayload(
  input: DocgenProviderInput,
  context: BuildDocgenContext
): Promise<DocgenPayload | undefined> {
  const path = getStoryImportPathFromEntry(input.entry);
  if (!path) return undefined;
  const base = basePayload(input, path);
  let docs: Awaited<ReturnType<typeof readDocs>> | undefined;
  try {
    const described = await describeStoryComponent(input, context);
    if (!described) return undefined;
    const { component } = described;
    docs = described.docs;
    const props = componentProps(component.componentPath, component.name, path, context);
    const subcomponents: Record<string, DocgenSubcomponent> = {};
    for (const [name, subcomponent] of Object.entries(
      await resolveStorySubcomponents(input.entry, context.resolveNode)
    )) {
      try {
        subcomponents[name] = {
          name,
          path: componentPathFromStory(path, resolve(path), subcomponent.componentPath),
          ...(await readDocs(subcomponent.componentPath)),
          ...componentProps(subcomponent.componentPath, name, path, context),
        };
      } catch (error) {
        warnIfContentMapperMissing(error);
        continue;
      }
    }
    return {
      ...base,
      ...docs,
      ...props,
      ...(Object.keys(subcomponents).length ? { subcomponents } : {}),
    };
  } catch (error) {
    warnIfContentMapperMissing(error);
    return {
      ...base,
      ...docs,
      error: failure(error),
    };
  }
}

// What the source says of a component, in its `@component` comment.
const readDocs = async (componentPath: string) =>
  readComponentDescription(await readFile(componentPath, 'utf8'));

// The props of a component, which the type checker finds.
function componentProps(
  componentPath: string,
  name: string,
  storyPath: string,
  context: BuildDocgenContext
) {
  const docgen = context.componentMetaManager.generateDocgen(
    componentPath,
    { server: true },
    resolve(storyPath),
    context.compared
  );
  // Relative to the project, so that the docs are the same on every machine.
  const hiddenProps = docgen.hiddenProps?.map((hidden) => ({
    ...hidden,
    fileName: relative(process.cwd(), hidden.fileName),
  }));
  return {
    argTypes: createServerArgTypes(docgen),
    apiDescription: buildApiDescription(name, { ...docgen, hiddenProps }),
  };
}
