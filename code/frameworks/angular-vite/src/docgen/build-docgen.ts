import {
  componentPathFromStory,
  getComponentIdFromEntry,
  getStoryImportPathFromEntry,
  type TypeScriptSpecifierForDocgen,
} from 'storybook/internal/common';
import type { MetaComponentResolution, ResolvedMetaComponent } from 'storybook/internal/common';
import type {
  DocgenJsDocTags,
  DocgenPayload,
  DocgenProviderInput,
  DocgenSubcomponent,
} from 'storybook/internal/types';

import { resolve } from 'node:path';

import type {
  AngularClassMeta,
  AngularComponentMetaResult,
  ParsingLogger,
  PropsTableMode,
} from '@storybook/angular-cm';
import { extractArgTypesFromData } from '@storybook/angular-cm';
import { buildApiDescription } from './api-description.ts';
import { type ResolvedStorySubcomponent, resolveStoryComponents } from './resolve-component.ts';

// Structured-cloned onto the worker thread, so every field must be plain JSON data.
export interface AngularDocgenOptions {
  propsTable: PropsTableMode;
  typeScriptSpecifier?: TypeScriptSpecifierForDocgen;
}

export interface SnippetEnum {
  name: string;
  members: { name: string; value?: string | number }[];
}

/** Everything the story-docs provider needs to render a component snippet. */
export interface AngularComponentSnippetMeta {
  name: string;
  selector: string | undefined;
  // `true`/`false` for a resolvable decorator value, `undefined` when metadata couldn't be read.
  standalone: boolean | undefined;
  inputs: string[];
  // Output binding names in `outputsClass` order, `model()` outputs `Change`-suffixed.
  outputs: string[];
  enums: SnippetEnum[];
}

export type AngularDocgenPayload = DocgenPayload & {
  // The analyzer's record for the class, never filtered by `propsTable`.
  angularComponentMeta?: AngularComponentSnippetMeta;
};

// Structural on purpose: tests hand in a stub instead of a real TypeScript-backed analyzer.
export interface AngularComponentMetaSource {
  extractComponentMeta(
    componentPath: string,
    names: { exportName: string; localName?: string }
  ): AngularComponentMetaResult | undefined;
}

export interface BuildDocgenContext {
  manager: AngularComponentMetaSource;
  options: AngularDocgenOptions;
  logger: ParsingLogger;
  resolvePath?: (importPath: string) => string;
}

const inputsOf = (entry: AngularClassMeta) =>
  'inputsClass' in entry ? (entry.inputsClass ?? []) : [];

const outputsOf = (entry: AngularClassMeta) =>
  'outputsClass' in entry ? (entry.outputsClass ?? []) : [];

const describedBy = (text: string | undefined): string | undefined => text?.trim() || undefined;

// An example that already has a fence (possibly after a caption such as "Basic usage:") is Markdown
// already; wrapping it again would nest the fences.
const asCodeBlock = (example: string) =>
  example.includes('```') ? example : ['```', example, '```'].join('\n');

// Compodoc keeps `@example` in the description, so Angular docs pages show it. The examples go in
// `docsDescription` rather than `description`, because the manifest already renders `@example`
// tags on its own and would list them twice.
const withExamples = (description: string | undefined, examples: string[] = []) => {
  const blocks = examples.filter(Boolean).map(asCodeBlock);
  return blocks.length > 0 ? [description, ...blocks].filter(Boolean).join('\n\n') : undefined;
};

const analyzerJsDocTags = (entry: AngularClassMeta): DocgenJsDocTags => {
  const tags: DocgenJsDocTags = {};
  for (const tag of entry.jsdoctags ?? []) {
    const name = tag.tagName?.escapedText;
    if (!name) {
      continue;
    }
    const value = tag.comment === undefined ? '' : String(tag.comment).trim();
    (tags[name] ??= []).push(value);
  }
  return tags;
};

export const metaToSnippetMeta = (
  meta: AngularComponentMetaResult
): AngularComponentSnippetMeta => {
  const { entry } = meta;
  const inputs = inputsOf(entry).map((input) => input.name);
  const inputNames = new Set(inputs);
  const outputs: string[] = [];
  for (const output of outputsOf(entry)) {
    // model() lands under the same bare name in both arrays; its output binds as `${name}Change`.
    const bindingName = inputNames.has(output.name) ? `${output.name}Change` : output.name;
    if (!outputs.includes(bindingName)) {
      outputs.push(bindingName);
    }
  }
  return {
    name: entry.name,
    selector: entry.selector,
    standalone: entry.standalone,
    inputs,
    outputs,
    enums: (meta.json.miscellaneous?.enumerations ?? []).map((enumeration) => ({
      name: enumeration.name,
      members: enumeration.childs.map((child) => ({ name: child.name, value: child.value })),
    })),
  };
};

type DocgenError = NonNullable<DocgenPayload['error']>;

// A payload names files by `importPath`, never by `filePath`, which is a path on the build machine.
interface StoryFile {
  importPath: string;
  filePath: string;
}

// The docs of one resolved class, or why there are none.
type ClassDocgen =
  | { error: DocgenError }
  | (Pick<DocgenPayload, 'name' | 'description' | 'summary' | 'jsDocTags' | 'apiDescription'> &
      Required<Pick<DocgenPayload, 'argTypes'>> & {
        angularComponentMeta: AngularComponentSnippetMeta;
      });

const notFound = (message: string): { error: DocgenError } => ({
  error: { name: 'AngularComponentMetaNotFound', message },
});

// Why a reference in the meta did not resolve to a class. `reference` is how the story file writes
// it, such as `component` or `subcomponents.Header`.
const unresolvedError = (
  resolution: Exclude<MetaComponentResolution, { component: unknown }>,
  reference: string,
  storyImportPath: string
): { error: DocgenError } => {
  switch (resolution.reason) {
    case 'unreadable-component-expression':
      return notFound(
        `The story file sets \`${reference}: ${resolution.expression}\`, which does not resolve to a class.\n` +
          `Storybook follows an imported name, a namespace-import property access, or a chain of ` +
          `property accesses and spreads through modules it can resolve. ` +
          `Assign the component to a name in ${storyImportPath}.`
      );
    case 'no-component-import':
      // The reference may reach this binding through another module (e.g. a spread config object),
      // so the type-only or namespace import is not necessarily written in the story file itself -
      // naming it here would send the reader to the wrong file.
      return notFound(
        `Resolving \`meta.${reference}\` from ${storyImportPath} reached a binding that is a type-only ` +
          `or namespace import, which carries no class to document.\n` +
          `Import the component as a value in whichever module declares that binding.`
      );
    case 'missing-export':
      return notFound(
        `The story file sets \`${reference}: ${resolution.expression}\`, but "${resolution.importId}" ` +
          `has no export "${resolution.exportName}".\n` +
          `Check the name against the module's exports, and any barrel that re-exports it.`
      );
    case 'no-meta-component':
      return notFound(`The story file ${storyImportPath} sets no \`meta.${reference}\`.`);
    default: {
      const unhandled: never = resolution;
      throw new Error(`Unhandled resolution ${JSON.stringify(unhandled)}`);
    }
  }
};

// The docs of one resolved class, for the meta's component or one of its subcomponents.
const extractClassDocgen = (
  component: ResolvedMetaComponent,
  displayName: string,
  reference: string,
  story: StoryFile,
  { manager, options, logger }: BuildDocgenContext
): ClassDocgen => {
  const pathLikeStory = (file: string) =>
    componentPathFromStory(story.importPath, story.filePath, file);

  // A component declared in the story file resolves to the story file itself, so no path at all can
  // only mean the import specifier did not resolve.
  if (!component.path) {
    return notFound(
      // The import can be written in another module the reference reaches, such as a barrel, so the
      // message names the module that writes it.
      `Storybook could not resolve the import "${component.importId}" of "${displayName}" in ` +
        `${component.importer ? pathLikeStory(component.importer) : story.importPath}, reached ` +
        `while resolving \`meta.${reference}\` from ${story.importPath}.\n` +
        `Check the import specifier there, and any tsconfig path aliases it relies on.`
    );
  }

  // The language service can throw a TS Debug Failure on a single pathological file.
  let meta: AngularComponentMetaResult | undefined;
  try {
    meta = manager.extractComponentMeta(component.path, {
      exportName: component.exportName,
      localName: component.localName,
    });
  } catch (err) {
    return {
      error: {
        name: 'AngularComponentMetaExtractionFailed',
        message:
          `The analyzer threw while extracting "${component.exportName}" from ` +
          `${pathLikeStory(component.path)}: ` +
          `${err instanceof Error ? err.message : String(err)}`,
      },
    };
  }
  if (!meta) {
    return notFound(
      `No metadata was extracted for the "${component.exportName}" export of ` +
        `${pathLikeStory(component.path)}.\n` +
        `Check that the file exports the component class and is covered by a tsconfig.json in or above its directory.`
    );
  }

  const argTypes = extractArgTypesFromData(meta.entry, {
    metadataJson: meta.json,
    propsTable: options.propsTable,
    logger,
    // Named-type table detail resolves against the analyzer's live context; absent for stubbed
    // analyzers, which keeps those payloads flat.
    context: meta.context,
  });

  // Agent documentation is pinned to `api` whatever the user chose for their props table: `all`
  // would hand an agent private wiring it cannot bind, and `inputs` would empty the Outputs section.
  const apiArgTypes =
    options.propsTable === 'api'
      ? argTypes
      : extractArgTypesFromData(meta.entry, {
          metadataJson: meta.json,
          propsTable: 'api',
          logger,
          context: meta.context,
        });

  const jsDocTags: DocgenJsDocTags = meta.jsDocInfo?.jsDocTags ?? analyzerJsDocTags(meta.entry);
  const description =
    describedBy(meta.jsDocInfo?.description) ??
    describedBy(meta.entry.rawdescription) ??
    describedBy(meta.entry.description);

  return {
    // The analyzer knows the class name even when the story file imported it as a default export.
    name: meta.entry.name,
    description,
    docsDescription: withExamples(description, jsDocTags.example),
    summary: jsDocTags.summary?.[0],
    jsDocTags,
    argTypes,
    apiDescription: buildApiDescription(apiArgTypes, meta.entry.name),
    angularComponentMeta: metaToSnippetMeta(meta),
  };
};

// `default` is an export name, not a class name, so the local binding is the best name so far.
const displayNameOf = (component: ResolvedMetaComponent) =>
  component.exportName === 'default' ? component.localName : component.exportName;

// One declared subcomponent's entry. A failure stays in the entry's `error`, so one broken
// subcomponent cannot fail the payload that documents the main component.
const buildSubcomponentDocgen = (
  { name, resolution }: ResolvedStorySubcomponent,
  story: StoryFile,
  context: BuildDocgenContext
): DocgenSubcomponent => {
  const reference = `subcomponents.${name}`;
  if ('reason' in resolution) {
    const { error } = unresolvedError(resolution, reference, story.importPath);
    return { name, path: story.importPath, jsDocTags: {}, error };
  }

  const docgen = extractClassDocgen(
    resolution.component,
    displayNameOf(resolution.component),
    reference,
    story,
    context
  );
  if ('error' in docgen) {
    return { name, path: story.importPath, jsDocTags: {}, error: docgen.error };
  }
  const { angularComponentMeta: _, ...entry } = docgen;
  // Like Vue and Svelte, a documented subcomponent points at the file that declares it.
  const { path } = resolution.component;
  return {
    ...entry,
    path: path ? componentPathFromStory(story.importPath, story.filePath, path) : story.importPath,
    renderer: 'angular',
  };
};

// `undefined` means "no Angular component here", so callers fall through to the next provider,
// while a payload carrying `error` means "mine, but extraction failed".
export const buildDocgenPayload = (
  input: DocgenProviderInput,
  context: BuildDocgenContext
): AngularDocgenPayload | undefined => {
  const storyImportPath = getStoryImportPathFromEntry(input.entry);
  if (!storyImportPath) {
    return undefined;
  }

  // The index writes `importPath` relative to the Storybook working directory, the worker's cwd.
  const resolvePath =
    context.resolvePath ?? ((importPath: string) => resolve(process.cwd(), importPath));
  const storyFilePath = resolvePath(storyImportPath);
  const { component: resolved, subcomponents } = resolveStoryComponents(
    storyFilePath,
    input.entry.title
  );
  const id = getComponentIdFromEntry(input.entry);

  if ('reason' in resolved) {
    // A story file with no `component` at all documents no Angular component, so the next provider
    // gets its turn. A `component` that is there but unreadable is this provider's failure to
    // report: staying quiet would be indistinguishable from a story that documents nothing.
    if (resolved.reason === 'no-meta-component') {
      context.logger.debug(
        `No Angular component resolved from ${storyFilePath}: ${resolved.reason}.`
      );
      return undefined;
    }

    const { error } = unresolvedError(resolved, 'component', storyImportPath);
    return {
      id,
      name:
        resolved.reason === 'unreadable-component-expression'
          ? resolved.expression
          : (input.entry.title.split('/').at(-1) ?? input.entry.title),
      path: storyImportPath,
      jsDocTags: {},
      error,
    };
  }

  const story: StoryFile = { importPath: storyImportPath, filePath: storyFilePath };
  const base = { id, name: displayNameOf(resolved.component), path: storyImportPath };
  const docgen = extractClassDocgen(resolved.component, base.name, 'component', story, context);
  if ('error' in docgen) {
    return { ...base, jsDocTags: {}, error: docgen.error };
  }

  // The key is left out when nothing is declared, so payloads without subcomponents stay the same.
  const subcomponentEntries = Object.fromEntries(
    subcomponents.map((subcomponent) => [
      subcomponent.name,
      buildSubcomponentDocgen(subcomponent, story, context),
    ])
  );

  return {
    ...base,
    ...docgen,
    renderer: 'angular',
    ...(subcomponents.length > 0 ? { subcomponents: subcomponentEntries } : {}),
  };
};
