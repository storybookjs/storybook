import { componentPathFromStory, getComponentIdFromEntry } from 'storybook/internal/common';
import {
  SourceEditor,
  buildImportStatements,
  createStoryReferenceResolver,
  extractComponentDescription,
  extractDescription,
  prependStatement,
  storyShapeError,
} from 'storybook/internal/csf-tools';
import type {
  ComponentManifest,
  ComponentSubcomponentManifest,
  IndexEntry,
  StoryDocsPayload,
} from 'storybook/internal/types';

import path from 'pathe';

import type { ComponentDoc, PropItem } from './componentMeta/componentMetaExtractor.ts';
import type { ComponentRef } from './getComponentImports.ts';
import type { DocObj } from './reactDocgen.ts';
import type { ComponentDocWithExportName } from './reactDocgenTypescript.ts';
import {
  type ParsedCsf,
  type ResolvedSubcomponent,
  extractStorySnippets,
} from './resolveComponents.ts';
import { cachedFindUp, cachedReadTextFileSync } from './utils.ts';

export type DocgenEngine = 'react-docgen' | 'react-docgen-typescript' | 'react-component-meta';

// One instance per process, so the module-resolution cache is shared; each build opens its own.
const openStoryReferences = createStoryReferenceResolver();

/** React subcomponent manifest with engine-specific docgen fields attached. */
export interface ReactSubcomponentManifest extends ComponentSubcomponentManifest {
  reactDocgen?: DocObj;
  reactDocgenTypescript?: ComponentDocWithExportName;
  reactComponentMeta?: ComponentDoc;
  [key: string]: unknown;
}

/**
 * React component manifest with engine-specific docgen fields attached.
 *
 * This is the output shape for both the experimental components manifest and the docgen open
 * service provider — there is no separate mapping step between "resolved docgen" and "manifest".
 */
export interface ReactComponentManifest extends ComponentManifest {
  reactDocgen?: DocObj;
  reactDocgenTypescript?: ComponentDocWithExportName;
  reactComponentMeta?: ComponentDoc;
  subcomponents?: Record<string, ReactSubcomponentManifest>;
  [key: string]: unknown;
}

const ROOT_ENTRY_FIELDS = ['main', 'module', 'types', 'typings', 'browser'];

// Whether the bare package name resolves: `exports` decides when present, the main fields otherwise.
function hasRootEntry(pkg: Record<string, unknown>) {
  const { exports } = pkg;
  if (exports === undefined) {
    return ROOT_ENTRY_FIELDS.some((field) => field in pkg);
  }
  // A string, or an array of fallbacks, is the root entry itself.
  if (typeof exports !== 'object' || Array.isArray(exports)) {
    return true;
  }
  if (exports === null) {
    return false;
  }
  // An object lists either subpaths (`"."`, `"./button"`) or conditions (`"import"`, `"default"`).
  // Conditions describe the root.
  const subpaths = Object.keys(exports).filter((key) => key.startsWith('.'));
  return subpaths.length === 0 || subpaths.includes('.');
}

// An app's own package (private, with no root entry) cannot be imported by name, so its
// components keep the import the story wrote.
function getImportablePackageName(componentPath: string | undefined, fallbackPath: string) {
  const nearestPkg = cachedFindUp('package.json', {
    cwd: path.dirname(componentPath ?? fallbackPath),
  });

  try {
    if (!nearestPkg) {
      return undefined;
    }

    const parsed = JSON.parse(cachedReadTextFileSync(nearestPkg));
    if (typeof parsed !== 'object' || !parsed || typeof parsed.name !== 'string') {
      return undefined;
    }
    const importable = parsed.private !== true || hasRootEntry(parsed);
    return importable ? parsed.name : undefined;
  } catch {
    return undefined;
  }
}

function getFallbackImport(packageName: string | undefined, componentName: string | undefined) {
  const exportName = componentName?.split('.').at(-1);
  return packageName && exportName
    ? buildImportStatements({
        refs: [{ importId: packageName, importName: exportName, localImportName: exportName }],
      }).join('\n')
    : '';
}

const relativize = (fileName: string) => path.relative(process.cwd(), fileName);

/**
 * Rewrites the absolute `filePath` and the `fileName`s the RCM extractor records on each prop's
 * `parent` / `declarations` into paths relative to the current working directory, so the emitted
 * docgen (both the component manifest and the docgen service) stays portable and
 * machine-independent. Returns a new {@link ComponentDoc}; the cached extractor result is left
 * untouched.
 */
function relativizeComponentMetaPaths(doc: ComponentDoc): ComponentDoc {
  const relativizeProp = (prop: PropItem): PropItem => ({
    ...prop,
    parent: prop.parent
      ? { ...prop.parent, fileName: relativize(prop.parent.fileName) }
      : prop.parent,
    declarations: prop.declarations?.map((declaration) => ({
      ...declaration,
      fileName: relativize(declaration.fileName),
    })),
  });

  return {
    ...doc,
    filePath: relativize(doc.filePath),
    props: Object.fromEntries(
      Object.entries(doc.props).map(([name, prop]) => [name, relativizeProp(prop)])
    ),
    ...(doc.hiddenProps && {
      hiddenProps: doc.hiddenProps.map((hidden) => ({
        ...hidden,
        fileName: relativize(hidden.fileName),
      })),
    }),
  };
}

// The docblock of a component: as read from the source on its declaration, or as react-docgen
// reports it of the component it found.
const getJsDoc = (component: Pick<ComponentRef, 'jsDoc' | 'reactDocgen'> | undefined) =>
  component?.jsDoc ??
  (component?.reactDocgen?.type === 'success'
    ? { description: component.reactDocgen.data.description, tags: undefined }
    : undefined);

function getComponentDocgenData(component: ComponentRef | undefined, docgenEngine: DocgenEngine) {
  let reactDocgen;
  let reactDocgenTypescript;
  let reactComponentMeta;
  let docgenError;

  if (docgenEngine === 'react-docgen') {
    const result = component?.reactDocgen;
    reactDocgen =
      result?.type === 'success'
        ? { ...result.data, definedInFile: relativize(result.data.definedInFile) }
        : undefined;
    docgenError = result?.type === 'error' ? result.error : undefined;
  } else if (docgenEngine === 'react-docgen-typescript') {
    reactDocgenTypescript = component?.reactDocgenTypescript && {
      ...component.reactDocgenTypescript,
      filePath: relativize(component.reactDocgenTypescript.filePath),
    };
    docgenError = component?.reactDocgenTypescriptError;
  } else {
    reactComponentMeta = component?.reactComponentMeta
      ? relativizeComponentMetaPaths(component.reactComponentMeta)
      : undefined;
  }

  return {
    docgenError,
    reactComponentMeta,
    reactDocgen,
    reactDocgenTypescript,
  };
}

function createSubcomponentDocgen({
  component,
  declaredName,
  docgenEngine,
  packageName,
  storyPath,
  storyFilePath,
}: {
  component: ComponentRef | undefined;
  declaredName: string;
  docgenEngine: DocgenEngine;
  packageName: string | undefined;
  storyPath: string;
  storyFilePath: string;
}): ReactSubcomponentManifest {
  const imports =
    buildImportStatements({ refs: component ? [component] : [], packageName })
      .join('\n')
      .trim() || getFallbackImport(packageName, component?.componentName);
  const { reactDocgen, reactDocgenTypescript, reactComponentMeta, docgenError } =
    getComponentDocgenData(component, docgenEngine);
  const jsDoc = getJsDoc(component);
  const { description, summary, jsDocTags } = extractComponentDescription(
    undefined,
    jsDoc?.description,
    jsDoc?.tags
  );

  return {
    name: declaredName,
    path: component?.path
      ? componentPathFromStory(storyFilePath, storyPath, component.path)
      : storyFilePath,
    description,
    summary,
    import: imports || undefined,
    jsDocTags,
    reactDocgen,
    reactDocgenTypescript,
    reactComponentMeta,
    error:
      docgenError ??
      (!component
        ? {
            name: 'No component import found',
            message: `No component file found for the "${declaredName}" subcomponent.`,
          }
        : undefined),
  };
}

// The part of the docgen of a component that the source gives, which needs no engine. The docblock
// on the meta wins over the one on the component's declaration.
export function describeComponent({
  entry,
  csf,
  componentName,
  component,
}: {
  entry: IndexEntry;
  csf: ParsedCsf;
  componentName: string | undefined;
  component: Pick<ComponentRef, 'jsDoc' | 'reactDocgen'> | undefined;
}) {
  const jsDoc = getJsDoc(component);
  return {
    name: componentName ?? entry.title.split('/').at(-1)!.replace(/\s+/g, ''),
    ...extractComponentDescription(
      extractDescription(csf._metaStatement, csf.editor) || undefined,
      jsDoc?.description,
      jsDoc?.tags
    ),
  };
}

function insertMissingImports(snippet: string, missingImports: string): string {
  try {
    const editor = new SourceEditor(snippet, 'snippet.tsx');
    prependStatement(editor, missingImports);
    return editor.toString();
  } catch {
    return `${missingImports}\n${snippet}`;
  }
}

/**
 * Builds story snippets, descriptions, and file-level import statements from a parsed CSF file.
 * Used by the story-docs open service and composed into the legacy combined manifest.
 */
export function buildStoryDocsFromResolved({
  entry,
  storyPath,
  storyFilePath,
  csf,
  componentName,
  component,
  allComponents,
  filterStoryIds,
  withTemplate,
}: {
  entry: IndexEntry;
  storyPath: string;
  storyFilePath: string;
  csf: ParsedCsf;
  componentName: string | undefined;
  component: ComponentRef | undefined;
  allComponents: ComponentRef[];
  /** When set, only stories whose ids are in the set are included (manifest tag filtering). */
  filterStoryIds?: ReadonlySet<string>;
  // Whether each story gets the `template` the preview fills with its args.
  withTemplate?: boolean;
}): StoryDocsPayload {
  const id = getComponentIdFromEntry(entry);
  const title = entry.title.split('/').at(-1)!.replace(/\s+/g, '');

  const packageName = getImportablePackageName(component?.path, storyPath);
  const fallbackImport = getFallbackImport(packageName, componentName);
  const storyEntries = extractStorySnippets(
    csf,
    component?.componentName ?? componentName,
    filterStoryIds,
    {
      filePath: storyPath,
      ...openStoryReferences(),
    },
    withTemplate
  );
  // An arg value that kept the name another module gave it only compiles once the import block
  // names that module too. `packageName` rewriting is for the component, so those refs opt out of
  // it. They come after the component refs, so a name both declare keeps the package import.
  const argRefs = storyEntries.imports.map((ref) => ({ ...ref, isPackage: true }));
  const imports = storyEntries.needsFileImport
    ? buildImportStatements({ refs: [...allComponents, ...argRefs], packageName })
        .join('\n')
        .trim() || fallbackImport
    : '';

  const stories = storyEntries.stories.map((story) => {
    const need = storyEntries.authoredImportNeeds.get(story.id);
    if (!need || story.snippet === undefined) {
      return story;
    }
    const missingComponentRefs = allComponents.filter((ref) => {
      const rootName = ref.localImportName ?? ref.componentName.split('.')[0];
      return rootName !== undefined && need.unbound.has(rootName);
    });
    const missingArgRefs = need.imports.map((ref) => ({ ...ref, isPackage: true }));
    const missingImportLines = buildImportStatements({
      refs: [...missingComponentRefs, ...missingArgRefs],
      packageName,
    });
    const componentRootName = componentName?.split('.')[0];
    const hasComponentImport =
      missingComponentRefs.length > 0 ||
      (componentRootName !== undefined &&
        missingArgRefs.some(
          (ref) => (ref.localImportName ?? ref.namespace ?? ref.importName) === componentRootName
        ));
    if (
      !hasComponentImport &&
      componentRootName !== undefined &&
      need.unbound.has(componentRootName) &&
      fallbackImport
    ) {
      missingImportLines.unshift(fallbackImport);
    }
    const missingImports = missingImportLines.join('\n').trim();
    if (!missingImports) {
      return story;
    }
    return {
      ...story,
      snippet: insertMissingImports(story.snippet, missingImports),
    };
  });

  return {
    id,
    name: componentName ?? title,
    path: storyFilePath,
    ...(imports ? { import: imports } : {}),
    stories: Object.fromEntries(stories.map((story) => [story.id, story])),
  };
}

/**
 * Component docgen fields without story snippets or file-level imports.
 */
// Derive from the base `ComponentManifest` (which has no index signature) rather than
// `Omit<ReactComponentManifest, …>`: `ReactComponentManifest` carries a `[key: string]: unknown`
// index signature (needed so it stays assignable to `DocgenPayload`), and `Omit` over an
// index-signature type collapses to just the index signature, dropping the named props. We re-add
// the React docgen fields and the index signature explicitly.
export type ComponentDocgenFromResolved = Omit<
  ComponentManifest,
  'stories' | 'import' | 'subcomponents'
> & {
  reactDocgen?: DocObj;
  reactDocgenTypescript?: ComponentDocWithExportName;
  reactComponentMeta?: ComponentDoc;
  subcomponents?: Record<string, ReactSubcomponentManifest>;
  [key: string]: unknown;
};

/**
 * Builds component docgen fields (props, descriptions, subcomponents) without story snippets or
 * file-level imports. Used by the docgen open service.
 */
export function buildComponentDocgenFromResolved({
  entry,
  storyPath,
  storyFilePath,
  storyFile,
  csf,
  componentName,
  component,
  subcomponents,
  docgenEngine,
}: {
  entry: IndexEntry;
  storyPath: string;
  storyFilePath: string;
  storyFile: string;
  csf: ParsedCsf;
  componentName: string | undefined;
  component: ComponentRef | undefined;
  subcomponents: ResolvedSubcomponent[];
  docgenEngine: DocgenEngine;
}): ComponentDocgenFromResolved {
  const packageName = getImportablePackageName(component?.path, storyPath);

  const base = {
    id: getComponentIdFromEntry(entry),
    path: storyFilePath,
    ...describeComponent({ entry, csf, componentName, component }),
  } satisfies Partial<ComponentDocgenFromResolved>;

  const { reactDocgen, reactDocgenTypescript, reactComponentMeta, docgenError } =
    getComponentDocgenData(component, docgenEngine);

  if (!reactDocgen && !reactDocgenTypescript && !reactComponentMeta) {
    const error = !csf._meta?.component
      ? {
          name: 'No component found',
          message:
            'We could not detect the component from your story file. Specify meta.component.',
        }
      : {
          name: 'No component import found',
          message: `No component file found for the "${csf.meta.component}" component.`,
        };

    return {
      ...base,
      error: docgenError ?? {
        name: error.name,
        message:
          (csf._metaStatement
            ? storyShapeError(error.message, csf._metaStatement, csf.editor).message
            : error.message) + `\n\n${entry.importPath}:\n${storyFile}`,
      },
    };
  }

  const subcomponentEntries = Object.fromEntries(
    subcomponents.map((subcomponent) => [
      subcomponent.name,
      createSubcomponentDocgen({
        component: subcomponent.component,
        declaredName: subcomponent.name,
        docgenEngine,
        packageName,
        storyPath,
        storyFilePath,
      }),
    ])
  );

  return {
    ...base,
    reactDocgen,
    reactDocgenTypescript,
    reactComponentMeta,
    ...(Object.keys(subcomponentEntries).length > 0 ? { subcomponents: subcomponentEntries } : {}),
    error: docgenError,
  };
}

/**
 * Builds resolved React component docgen from a parsed CSF file and index entry. Shared by the
 * docgen provider (RCM) and the experimental manifest generator (all docgen engines).
 */
export function buildReactComponentDocgenFromResolved({
  entry,
  storyPath,
  storyFilePath,
  storyFile,
  csf,
  componentName,
  component,
  allComponents,
  subcomponents,
  docgenEngine,
  filterStoryIds,
}: {
  entry: IndexEntry;
  storyPath: string;
  storyFilePath: string;
  storyFile: string;
  csf: ParsedCsf;
  componentName: string | undefined;
  component: ComponentRef | undefined;
  allComponents: ComponentRef[];
  subcomponents: ResolvedSubcomponent[];
  docgenEngine: DocgenEngine;
  /** When set, only stories whose ids are in the set are included (manifest tag filtering). */
  filterStoryIds?: ReadonlySet<string>;
}): ReactComponentManifest {
  const storyDocs = buildStoryDocsFromResolved({
    entry,
    storyPath,
    storyFilePath,
    csf,
    componentName,
    component,
    allComponents,
    filterStoryIds,
  });
  const componentDocgen = buildComponentDocgenFromResolved({
    entry,
    storyPath,
    storyFilePath,
    storyFile,
    csf,
    componentName,
    component,
    subcomponents,
    docgenEngine,
  });

  return {
    ...componentDocgen,
    // Legacy inline manifests keep CSF-ordered arrays; story-docs open-service payloads use Records.
    stories: Object.values(storyDocs.stories),
    ...(storyDocs.import ? { import: storyDocs.import } : {}),
  };
}
