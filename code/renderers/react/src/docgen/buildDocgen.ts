import type { DocgenPropType } from 'storybook/internal/docs-tools';
import { joinEnumMembers } from 'storybook/internal/docs-tools';
import type {
  DocgenPayload,
  DocgenProviderInput,
  DocgenSubcomponent,
  StrictArgTypes,
} from 'storybook/internal/types';

import {
  type DocgenResult,
  getComponentIdFromEntry,
  getStoryImportPathFromEntry,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import path from 'pathe';

import type { ComparedFiles } from '@storybook/component-meta-typescript';

import {
  buildComponentDocgenFromResolved,
  describeComponent,
} from '../componentManifest/buildReactComponentDocgen.ts';
import {
  type ComponentMetaManager,
  isExtractable,
  projectFilesOf,
} from '../componentManifest/componentMeta/ComponentMetaManager.ts';
import type {
  ComponentDoc,
  PropItemType,
} from '../componentManifest/componentMeta/componentMetaExtractor.ts';
import type {
  ComponentRef,
  StoryRef,
  TypescriptOptions,
} from '../componentManifest/getComponentImports.ts';
import {
  type ResolvedStoryFile,
  type StoryReaders,
  createStoryReaders,
  resolvePrimaryComponent,
  resolveStoryFileComponents,
} from '../componentManifest/resolveComponents.ts';
import { extractArgTypes } from '../extractArgTypes.ts';

export interface BuildDocgenContext {
  componentMetaManager: ComponentMetaManager;
  typescriptOptions?: Partial<TypescriptOptions>;
  /** Resolve a CSF import path to an absolute file path. Defaults to `process.cwd()` join. */
  resolvePath?: (importPath: string) => string;
  batchFiles?: ReturnType<ComponentMetaManager['groupFilesByProject']>;
  /** `typescript.docgenTsconfig`, made absolute, when it names a tsconfig. */
  docgenTsconfig?: string;
  /** What the call that extracts this component with others read and compared already. */
  readers?: StoryReaders;
  compared?: ComparedFiles;
}

type ReactDocgenPayload = DocgenPayload & {
  reactComponentMeta?: ComponentDoc;
  subcomponents?: Record<string, DocgenSubcomponent & { reactComponentMeta?: ComponentDoc }>;
};

const REACT_ATTRIBUTE_INTERFACES = new Set(['Attributes', 'RefAttributes', 'ClassAttributes']);

/** `key` and `ref` that React's own types add to every element, not props the component reads. */
function isReactAttribute(prop: ComponentDoc['props'][string]) {
  return (
    !!prop.parent &&
    REACT_ATTRIBUTE_INTERFACES.has(prop.parent.name) &&
    /(^|[\\/])node_modules[\\/]/.test(prop.parent.fileName)
  );
}

// The shared conversion reads `string[]` as `other`; it needs `array` with the element as `value`.
function toDocgenType({ element, ...type }: PropItemType): DocgenPropType {
  return element ? { name: 'array', raw: type.name, value: toDocgenType(element) } : type;
}

/** Converts one RCM `ComponentDoc` into the `StrictArgTypes` shape consumed by args tables. */
export function extractArgTypesFromComponentMeta(
  componentMeta: ComponentDoc | undefined
): StrictArgTypes | undefined {
  if (!componentMeta) {
    return undefined;
  }
  // RCM defaults are source text, so a string default already carries its quotes. Without
  // `computed`, the shared conversion mistakes them for react-docgen-typescript output and quotes
  // any unquoted value (such as an unresolved identifier) a second time.
  const props = Object.fromEntries(
    Object.entries(componentMeta.props)
      .filter(([, prop]) => !isReactAttribute(prop))
      .map(([name, prop]) => [
        name,
        {
          ...prop,
          type: toDocgenType(prop.type),
          defaultValue: prop.defaultValue && { ...prop.defaultValue, computed: false },
        },
      ])
  );
  const argTypes = extractArgTypes({ __docgenInfo: { ...componentMeta, props } }) ?? undefined;

  for (const [name, prop] of Object.entries(componentMeta.props)) {
    const argType = argTypes?.[name];
    // A `className` is written as a string, whatever else its type lets it be (clsx's
    // `ClassValue`), but for a set of class names to choose from.
    if (name === 'className' && argType && argType.type?.name !== 'enum') {
      argType.type = { name: 'string', required: prop.required };
    }
    const table = argType?.table;
    if (prop.type.element && table) {
      table.type = { summary: prop.type.name };
    }
    const members = prop.type.value?.map((member) => member.value) ?? [];
    // Enum summaries join the values, which would spell a nullable boolean `true | false | null`.
    if (members.includes('true') && members.includes('false') && table) {
      table.type = { ...table.type, summary: joinEnumMembers(members) };
    }
  }
  return argTypes;
}

/**
 * Adds renderer-converted argTypes to the manifest-shaped React docgen payload.
 *
 * The service keeps the raw `reactComponentMeta` data for non-UI consumers, but UI consumers should
 * read `argTypes` so they do not need to know about React-specific docgen engine output.
 */
function addArgTypesFromComponentMeta(payload: ReactDocgenPayload): DocgenPayload {
  const argTypes = extractArgTypesFromComponentMeta(payload.reactComponentMeta);
  const subcomponents = payload.subcomponents
    ? Object.fromEntries(
        Object.entries(payload.subcomponents).map(([name, subcomponent]) => [
          name,
          {
            ...subcomponent,
            argTypes: extractArgTypesFromComponentMeta(subcomponent.reactComponentMeta),
          },
        ])
      )
    : undefined;

  return {
    ...payload,
    ...(argTypes ? { argTypes } : {}),
    ...(subcomponents ? { subcomponents } : {}),
  };
}

export function toStoryRefs(
  storyPath: string,
  { component, subcomponents }: Pick<ResolvedStoryFile, 'component' | 'subcomponents'>
): StoryRef[] {
  return [component, ...subcomponents.map((sub) => sub.component)]
    .filter((ref): ref is ComponentRef => ref !== undefined)
    .map((ref) => ({ storyPath, component: ref }));
}

async function resolveStory(
  { entry }: DocgenProviderInput,
  context: Pick<
    BuildDocgenContext,
    'typescriptOptions' | 'resolvePath' | 'docgenTsconfig' | 'readers'
  >
) {
  const storyFilePath = getStoryImportPathFromEntry(entry);
  if (!storyFilePath) {
    return undefined;
  }
  const storyPath = resolveStoryPath(storyFilePath, context);
  try {
    const resolved = await resolveStoryFileComponents({
      storyPath,
      title: entry.title,
      typescriptOptions: context.typescriptOptions,
      docgenEngine: 'react-component-meta',
      docgenTsconfig: context.docgenTsconfig,
      readers: context.readers,
    });
    return { storyFilePath, storyPath, resolved };
  } catch {
    return undefined;
  }
}

const resolveStoryPath = (
  storyFilePath: string,
  { resolvePath }: Pick<BuildDocgenContext, 'resolvePath'>
) => (resolvePath ? resolvePath(storyFilePath) : path.join(process.cwd(), storyFilePath));

async function extractEach(
  inputs: readonly DocgenProviderInput[],
  extractOne: (input: DocgenProviderInput) => Promise<DocgenPayload | undefined>
): Promise<DocgenResult[]> {
  const results: DocgenResult[] = [];
  for (const input of inputs) {
    try {
      results.push({ status: 'fulfilled', value: await extractOne(input) });
    } catch (reason) {
      results.push({ status: 'rejected', reason });
    }
  }
  return results;
}

/**
 * Builds the payloads of the components that a call asks for together. They read the barrels they
 * share once, compare a file with the disk once, and join their programs together.
 */
export async function buildDocgenPayloads(
  inputs: readonly DocgenProviderInput[],
  callerContext: BuildDocgenContext
): Promise<DocgenResult[]> {
  const context: BuildDocgenContext = {
    ...callerContext,
    readers: callerContext.readers ?? createStoryReaders(),
    compared: callerContext.compared ?? new Map(),
  };
  if (inputs.length === 1) {
    return extractEach(inputs, (input) => buildDocgenPayload(input, context));
  }
  const refs = (
    await Promise.all(
      inputs.map(async (input) => {
        const story = await resolveStory(input, context);
        return story ? toStoryRefs(story.storyPath, story.resolved) : [];
      })
    )
  ).flat();
  let batchFiles: BuildDocgenContext['batchFiles'];
  // The native TypeScript backend can throw when a file joins the inferred project.
  try {
    batchFiles = context.componentMetaManager.groupFilesByProject(
      refs.filter(isExtractable).map((ref) => ({
        projectFiles: projectFilesOf(ref),
        files: [ref.storyPath, ref.component.path],
      }))
    );
  } catch (err) {
    logger.debug(`[reactComponentMeta] Grouping the batch files failed: ${err}`);
  }
  return extractEach(inputs, (input) => buildDocgenPayload(input, { ...context, batchFiles }));
}

// The part of `buildDocgenPayload` that comes from source, which needs no type checker.
export async function buildBasicDocgen(
  input: DocgenProviderInput,
  context: Pick<BuildDocgenContext, 'resolvePath' | 'docgenTsconfig' | 'readers'> = {}
): Promise<DocgenPayload | undefined> {
  const storyFilePath = getStoryImportPathFromEntry(input.entry);
  if (!storyFilePath) {
    return undefined;
  }
  const resolved = await resolvePrimaryComponent({
    storyPath: resolveStoryPath(storyFilePath, context),
    title: input.entry.title,
    docgenTsconfig: context.docgenTsconfig,
    readers: context.readers,
  }).catch(() => undefined);
  return (
    resolved && {
      id: getComponentIdFromEntry(input.entry),
      path: storyFilePath,
      ...describeComponent({ entry: input.entry, ...resolved }),
    }
  );
}

/**
 * Build a {@link DocgenPayload} for the component found in one CSF story file.
 *
 * Uses {@link resolveStoryFileComponents} and {@link buildComponentDocgenFromResolved} for
 * shared field shaping, runs RCM `batchExtract` for the props, then returns component docgen
 * without story snippets (those live in `core/story-docs`).
 *
 * Returns `undefined` when the story file cannot be read or parsed — the docgen-service provider
 * chain treats undefined as "no docgen here, fall through to the next provider". Resolution errors
 * surfaced on the resolved docgen are returned as a payload (not undefined).
 */
export async function buildDocgenPayload(
  input: DocgenProviderInput,
  context: BuildDocgenContext
): Promise<DocgenPayload | undefined> {
  const story = await resolveStory(input, context);
  if (!story) {
    return undefined;
  }
  const { storyFilePath, storyPath, resolved } = story;
  const { csf, componentName, component, subcomponents, storyFile } = resolved;

  const storyRefs = toStoryRefs(storyPath, resolved);
  if (storyRefs.length > 0) {
    context.componentMetaManager.batchExtract(storyRefs, context.batchFiles, context.compared);
  }

  const componentDocgen = buildComponentDocgenFromResolved({
    entry: input.entry,
    storyPath,
    storyFilePath,
    storyFile,
    csf,
    componentName,
    component,
    subcomponents,
    docgenEngine: 'react-component-meta',
  });

  return addArgTypesFromComponentMeta(componentDocgen);
}
