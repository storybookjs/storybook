import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { logger } from 'storybook/internal/node-logger';
import type {
  DocgenPayload,
  DocgenProviderInput,
  DocgenSubcomponent,
  StoryComponent,
} from 'storybook/internal/types';
import {
  componentPathFromStory,
  getComponentIdFromEntry,
  getStoryImportPathFromEntry,
} from 'storybook/internal/common';

import { buildApiDescription } from './api-description/api-description.ts';
import { createServerArgTypes } from './arg-types/create-server-arg-types.ts';
import { readComponentDescription } from './component-comment.ts';
import {
  resolveStoryComponent,
  resolveStoryComponents,
  resolveStorySubcomponents,
} from './resolve-component/resolve-component.ts';
import type { SvelteComponentMetaManager } from './component-meta/svelte-project-manager.ts';

export type BuildDocgenContext = { componentMetaManager: SvelteComponentMetaManager };

// What the source says of the component a story file documents: its name, and the docs in its
// `@component` comment. `undefined` when the story file documents no Svelte component.
async function describeStoryComponent(input: DocgenProviderInput) {
  const component = await resolveStoryComponent(input.entry);
  return (
    component && {
      component,
      docs: {
        name: component.name,
        // The code of a story finds the component's tag by it.
        ...(component.codeName ? { codeName: component.codeName } : {}),
        ...(await readDocs(component.componentPath)),
      },
    }
  );
}

const titleName = ({ entry }: DocgenProviderInput) => entry.title.split('/').at(-1) ?? entry.title;

const failure = (error: unknown) => ({
  name: 'Svelte docgen failed',
  message: error instanceof Error ? error.message : String(error),
});

const basePayload = (input: DocgenProviderInput, path: string) => ({
  id: getComponentIdFromEntry(input.entry),
  name: titleName(input),
  path,
  jsDocTags: {},
  renderer: 'svelte',
});

// The part of `buildDocgenPayload` that comes from source, which needs no type checker.
export async function buildBasicDocgen(
  input: DocgenProviderInput
): Promise<DocgenPayload | undefined> {
  const path = getStoryImportPathFromEntry(input.entry);
  if (!path) return undefined;
  try {
    const described = await describeStoryComponent(input);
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
    const described = await describeStoryComponent(input);
    if (!described) return undefined;
    const { component } = described;
    docs = described.docs;
    const props = componentProps(component.componentPath, component.name, context);
    const subcomponents: Record<string, DocgenSubcomponent> = {};
    for (const [name, subcomponent] of Object.entries(
      await resolveStorySubcomponents(input.entry)
    )) {
      try {
        subcomponents[name] = {
          name,
          path: componentPathFromStory(path, resolve(path), subcomponent.componentPath),
          ...(await readDocs(subcomponent.componentPath)),
          ...componentProps(subcomponent.componentPath, name, context),
        };
      } catch {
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
    return {
      ...base,
      ...docs,
      error: failure(error),
    };
  }
}

// The answer to an input that asks for `storyComponents`. A component whose props cannot be read is
// left out, so that the others keep their answer. `undefined` when the story file cannot be read.
export async function buildStoryComponentsPayload(
  input: DocgenProviderInput,
  context: BuildDocgenContext
): Promise<DocgenPayload | undefined> {
  const path = getStoryImportPathFromEntry(input.entry);
  if (!path) return undefined;
  const components = await resolveStoryComponents(input.entry).catch((error) => {
    logger.debug(`The components ${path} names could not be resolved: ${error}`);
    return undefined;
  });
  if (!components) return undefined;

  // Two names can lead to one component, which is read once.
  const read = new Map<string, Promise<StoryComponent | undefined>>();
  const storyComponents: Record<string, StoryComponent> = {};
  for (const [name, { componentPath }] of Object.entries(components)) {
    if (!read.has(componentPath))
      read.set(componentPath, readStoryComponent(componentPath, context));
    const component = await read.get(componentPath);
    if (component) storyComponents[name] = component;
  }
  return { ...basePayload(input, path), storyComponents };
}

async function readStoryComponent(
  componentPath: string,
  context: BuildDocgenContext
): Promise<StoryComponent | undefined> {
  try {
    const docgen = context.componentMetaManager.generateDocgen(componentPath, { server: true });
    const { description } = await readDocs(componentPath);
    return { ...(description ? { description } : {}), argTypes: createServerArgTypes(docgen) };
  } catch (error) {
    logger.debug(`The props of ${componentPath} could not be read: ${error}`);
    return undefined;
  }
}

// What the source says of a component, in its `@component` comment.
const readDocs = async (componentPath: string) =>
  readComponentDescription(await readFile(componentPath, 'utf8'));

// The props of a component, which the type checker finds.
function componentProps(componentPath: string, name: string, context: BuildDocgenContext) {
  const docgen = context.componentMetaManager.generateDocgen(componentPath, { server: true });
  return {
    argTypes: createServerArgTypes(docgen),
    apiDescription: buildApiDescription(name, docgen),
  };
}
