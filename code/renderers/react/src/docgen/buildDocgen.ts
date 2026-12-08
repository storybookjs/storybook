import type { DocgenPropType } from 'storybook/internal/docs-tools';
import type {
  DocgenPayload,
  DocgenProviderInput,
  DocgenSubcomponent,
  StoryComponent,
  StrictArgTypes,
} from 'storybook/internal/types';

import {
  type DocgenResult,
  getComponentIdFromEntry,
  getStoryImportPathFromEntry,
} from 'storybook/internal/common';
import { extractComponentDescription } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';
import path from 'pathe';

import {
  buildComponentDocgenFromResolved,
  describeComponent,
} from '../componentManifest/buildReactComponentDocgen.ts';
import {
  type ComponentMetaManager,
  isExtractable,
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
  type ResolvedStoryComponents,
  type ResolvedStoryFile,
  resolvePrimaryComponent,
  resolveStoryComponents,
  resolveStoryFileComponents,
} from '../componentManifest/resolveComponents.ts';
import { isInNodeModules } from '../componentManifest/utils.ts';
import { extractArgTypes } from '../extractArgTypes.ts';

export interface BuildDocgenContext {
  componentMetaManager: ComponentMetaManager;
  typescriptOptions?: Partial<TypescriptOptions>;
  /** Resolve a CSF import path to an absolute file path. Defaults to `process.cwd()` join. */
  resolvePath?: (importPath: string) => string;
  batchFiles?: ReturnType<ComponentMetaManager['groupFilesByProject']>;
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
    isInNodeModules(prop.parent.fileName)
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
    const table = argTypes?.[name]?.table;
    if (prop.type.element && table) {
      table.type = { summary: prop.type.name };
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
  { entry, storyComponents }: DocgenProviderInput,
  context: Pick<BuildDocgenContext, 'typescriptOptions' | 'resolvePath'>
) {
  const storyFilePath = getStoryImportPathFromEntry(entry);
  if (!storyFilePath) {
    return undefined;
  }
  const storyPath = resolveStoryPath(storyFilePath, context);
  try {
    const options = { storyPath, title: entry.title, typescriptOptions: context.typescriptOptions };
    const resolved: ResolvedStoryFile & Partial<ResolvedStoryComponents> = storyComponents
      ? await resolveStoryComponents(options)
      : await resolveStoryFileComponents({ ...options, docgenEngine: 'react-component-meta' });
    // The refs whose props the input needs. Those of the docgen come first: the checker lists the
    // props of a type in an order that follows what it resolved before.
    const refs = toStoryRefs(storyPath, resolved);
    const documented = new Set(refs.map((ref) => ref.component));
    for (const component of resolved.storyComponents ?? []) {
      if (!documented.has(component)) {
        refs.push({ storyPath, component });
      }
    }
    return { storyFilePath, storyPath, resolved, refs };
  } catch {
    return undefined;
  }
}

type ResolvedStory = NonNullable<Awaited<ReturnType<typeof resolveStory>>>;

const resolveStoryPath = (
  storyFilePath: string,
  { resolvePath }: Pick<BuildDocgenContext, 'resolvePath'>
) => (resolvePath ? resolvePath(storyFilePath) : path.join(process.cwd(), storyFilePath));

async function extractStory(input: DocgenProviderInput, context: BuildDocgenContext) {
  const story = await resolveStory(input, context);
  if (story && story.refs.length > 0) {
    context.componentMetaManager.batchExtract(story.refs, context.batchFiles);
  }
  return story;
}

const settle = async <T>(run: () => T | Promise<T>): Promise<PromiseSettledResult<T>> => {
  try {
    return { status: 'fulfilled', value: await run() };
  } catch (reason) {
    return { status: 'rejected', reason };
  }
};

export async function buildDocgenPayloads(
  inputs: DocgenProviderInput[],
  context: BuildDocgenContext
): Promise<DocgenResult[]> {
  // The inputs of one story file, such as the one for its docgen and the one for its story
  // components, share one parse of the file and one extraction of its components.
  const storyFiles = Array.from(
    Map.groupBy(
      inputs,
      ({ entry }) => `${getStoryImportPathFromEntry(entry)}\n${entry.title}`
    ).values(),
    (fileInputs) => ({
      fileInputs,
      asked: {
        entry: fileInputs[0].entry,
        storyComponents: fileInputs.some((input) => input.storyComponents),
      },
    })
  );

  let batchFiles: BuildDocgenContext['batchFiles'];
  if (storyFiles.length > 1) {
    const refs = (
      await Promise.all(
        storyFiles.map(async ({ asked }) => (await resolveStory(asked, context))?.refs ?? [])
      )
    ).flat();
    // The native TypeScript backend can throw when a file joins the inferred project.
    try {
      batchFiles = context.componentMetaManager.groupFilesByProject(
        refs.filter(isExtractable).map(({ storyPath, component }) => ({
          projectFile: storyPath,
          files: [storyPath, component.path],
        }))
      );
    } catch (err) {
      logger.debug(`[reactComponentMeta] Grouping the batch files failed: ${err}`);
    }
  }

  const results = new Map<DocgenProviderInput, DocgenResult>();
  for (const { fileInputs, asked } of storyFiles) {
    const story = await settle(() => extractStory(asked, { ...context, batchFiles }));
    for (const input of fileInputs) {
      results.set(
        input,
        story.status === 'rejected'
          ? story
          : await settle(() => story.value && toDocgenPayload(input, story.value))
      );
    }
  }
  return inputs.map((input) => results.get(input)!);
}

// The part of `buildDocgenPayload` that comes from source, which needs no type checker.
export async function buildBasicDocgen(
  input: DocgenProviderInput,
  context: Pick<BuildDocgenContext, 'resolvePath'> = {}
): Promise<DocgenPayload | undefined> {
  const storyFilePath = getStoryImportPathFromEntry(input.entry);
  if (!storyFilePath) {
    return undefined;
  }
  const resolved = await resolvePrimaryComponent({
    storyPath: resolveStoryPath(storyFilePath, context),
    title: input.entry.title,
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
 *
 * An input that asks for `storyComponents` gets a basic payload with that field: the props of every
 * component the story file can name, extracted in the same batch.
 */
export async function buildDocgenPayload(
  input: DocgenProviderInput,
  context: BuildDocgenContext
): Promise<DocgenPayload | undefined> {
  const story = await extractStory(input, context);
  return story && toDocgenPayload(input, story);
}

// A ref the type checker finds no component for is another kind of value. A component whose props
// cannot be converted is left out, so that the file's other components keep their answer.
function toStoryComponent(ref: ComponentRef): StoryComponent | undefined {
  const { componentName, jsDoc, reactComponentMeta } = ref;
  if (!reactComponentMeta) {
    return undefined;
  }
  try {
    return {
      description: extractComponentDescription(undefined, jsDoc?.description, jsDoc?.tags)
        .description,
      argTypes: extractArgTypesFromComponentMeta(reactComponentMeta) ?? {},
    };
  } catch (error) {
    logger.debug(`[reactComponentMeta] The props of ${componentName} could not be read: ${error}`);
    return undefined;
  }
}

// The payload of an input, from a story file whose components are extracted.
function toDocgenPayload(
  input: DocgenProviderInput,
  { storyFilePath, storyPath, resolved }: ResolvedStory
): DocgenPayload {
  const { csf, componentName, component, subcomponents, storyFile } = resolved;

  if (input.storyComponents) {
    return {
      id: getComponentIdFromEntry(input.entry),
      path: storyFilePath,
      ...describeComponent({ entry: input.entry, csf, componentName, component }),
      storyComponents: Object.fromEntries(
        (resolved.storyComponents ?? []).flatMap((ref) => {
          const storyComponent = toStoryComponent(ref);
          return storyComponent ? [[ref.componentName, storyComponent]] : [];
        })
      ),
    };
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
