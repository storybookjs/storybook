import {
  type ExportReader,
  type ResolvedMetaComponent,
  createMetaComponentResolver,
  extractDeclaredSubcomponents,
  isInNodeModules,
  readDeclarationDocs,
  resolveFileOrUndefined,
  supportedExtensions,
} from 'storybook/internal/common';
import { storyNameFromExport } from 'storybook/internal/csf/csf-utils';
import {
  type ComponentImportRef,
  type ESTreeNode,
  type ImportRef,
  type ReferenceModule,
  type StoryReferences,
  collectImportBindings,
  createStoryArgsResolver,
  extractStoryJSDocInfo,
  loadCsf,
  parseReferenceModule,
  resolveComponentImport,
  unresolvedWarning,
} from 'storybook/internal/csf-tools';

import { logger } from 'storybook/internal/node-logger';
import type { PrintedStoryDoc } from 'storybook/internal/types';

import { getCodeSnippet, markupRangeOf } from './generateCodeSnippet.ts';
import {
  type ComponentRef,
  type DocgenEngine,
  type DocgenTarget,
  type TypescriptOptions,
  getComponents,
  isDeclaredInStoryFile,
  moduleResolvers,
  readExportDocs,
} from './getComponentImports.ts';
import { findExactComponentMatch } from './subcomponents.ts';
import { cachedReadTextFileSync } from './utils.ts';

export type ParsedCsf = ReturnType<ReturnType<typeof loadCsf>['parse']>;

/** A declared subcomponent paired with the component ref it resolved to (if any). */
export interface ResolvedSubcomponent {
  name: string;
  component: ComponentRef | undefined;
}

/**
 * Everything resolved from a single CSF story file, before any output-specific shaping.
 *
 * This is the unit the manifest generator maps over (once per component) and the docgen provider
 * runs for a single file. It deliberately stops short of `ComponentMetaManager.batchExtract`: the
 * manifest batches extraction across *all* files in one call (its main perf win), while the docgen
 * provider batches its single file — so the extraction step stays with each caller.
 */
export interface ResolvedStoryFile {
  storyPath: string;
  /** Raw source text of the story file (used by the manifest generator for error frames). */
  storyFile: string;
  csf: ParsedCsf;
  /** `meta.component`'s local name, if the story file declares one. */
  componentName: string | undefined;
  /** Every component ref discovered in the story file. */
  allComponents: ComponentRef[];
  /** The primary component for this file, matched from `meta.component` or the title. */
  component: ComponentRef | undefined;
  /** Declared subcomponents, each paired with its resolved ref (or undefined when unresolved). */
  subcomponents: ResolvedSubcomponent[];
}

/**
 * Pick the component a story file documents.
 *
 * When `meta.component` is set, find the exact match. `meta.component` is the local variable name
 * (e.g. "Button", "Accordion"), and `getComponents` adds it to the component set as-is when it maps
 * cleanly to a component ref. If that strict lookup misses (for example `const Root =
 * Accordion.Root`), fall back to title-based candidate selection.
 */
export function findMatchingComponent(
  components: ComponentRef[],
  componentName: string | undefined,
  title: string
) {
  const exactMatch = findExactComponentMatch(components, componentName);
  if (exactMatch) {
    return exactMatch;
  }

  // No meta.component — guess by title match.
  const trimmedTitle = title.replace(/\s+/g, '');
  const matches = components.filter(
    (it) =>
      trimmedTitle.includes(it.componentName) ||
      (it.localImportName && trimmedTitle.includes(it.localImportName)) ||
      (it.importName && trimmedTitle.includes(it.importName))
  );

  if (matches.length <= 1) {
    return matches[0];
  }

  // Prefer the outermost component (shallowest JSX nesting depth).
  // jsxDepth 0 means top-level JSX — can't get shallower, so pick it immediately.
  let best = matches[0];
  for (const cur of matches) {
    if (cur.jsxDepth === 0) {
      return cur;
    }
    if ((cur.jsxDepth ?? Infinity) < (best.jsxDepth ?? Infinity)) {
      best = cur;
    }
  }
  return best;
}

// Reads a story file and resolves the component its meta names, as both resolvers below start.
function openStoryFile({
  storyPath,
  title,
  docgenEngine,
}: {
  storyPath: string;
  title: string;
  docgenEngine: DocgenEngine;
}) {
  const resolver =
    docgenEngine === 'react-component-meta' ? moduleResolvers.types : moduleResolvers.source;
  // Following a component to its declaration and reading the docblock there parse the same
  // modules, so they share one parse per call.
  const modules = new Map<string, ReferenceModule | undefined>();
  const reader: ExportReader = {
    resolver,
    readModule: (filePath) => {
      if (!modules.has(filePath)) {
        modules.set(filePath, parseReferenceModule(filePath));
      }
      return modules.get(filePath);
    },
  };
  const resolveMetaComponent = createMetaComponentResolver({ reader });

  const storyFile = cachedReadTextFileSync(storyPath);
  const csf = loadCsf(storyFile, { makeTitle: () => title, fileName: storyPath }).parse();
  const componentName = csf._meta?.component;

  // The meta's component and subcomponents resolve as in every other renderer, so a name the story
  // file's import cannot reach, such as a barrel's `export * as UI`, still finds its declaration.
  // `declarations` has where each is declared, by the name the story file refers to it by.
  // `docgenTargets` has those that their module exports, for the engines that parse that module.
  // react-component-meta gets no targets: it follows such names through the TypeScript checker.
  const declarations = new Map<string, ResolvedMetaComponent>();
  const docgenTargets = new Map<string, DocgenTarget>();
  const storyImports = collectImportBindings(csf.editor.program);
  // The name the story file refers to the component by. `parts.Button` after
  // `const parts = { Button }` is the file's own `Button` import, so the ref, the snippets and the
  // import lines all use `Button`.
  const resolveName = (name: string, node?: ESTreeNode) => {
    const resolved = resolveMetaComponent(csf, storyPath, node);
    if ('reason' in resolved) {
      if (resolved.reason === 'missing-export') {
        docgenTargets.set(name, {
          missing: `"${resolved.importId}" has no export "${resolved.exportName}", which ${resolved.expression} reads.`,
        });
      }
      return name;
    }
    const { localName, importId, importer, path, exportName } = resolved.component;
    // Core landed on a binding the story file imports itself, through an object the file declares.
    const throughLocalObject =
      importer === storyPath &&
      storyImports.get(localName)?.importId === importId &&
      !storyImports.has(name.split('.')[0]);
    const ownName = throughLocalObject ? localName : name;
    declarations.set(ownName, resolved.component);
    if (importId && path) {
      docgenTargets.set(ownName, { path, exportName });
    }
    return ownName;
  };

  // react-component-meta reads the props through the type checker. The docs come from the docblock
  // on the declaration: where the meta's expression leads, or else where the import of the story
  // file leads, as for a component picked by the title.
  const readImportDocs = (ref: ComponentImportRef) => {
    const filePath = ref.importId && resolveFileOrUndefined(resolver, storyPath, ref.importId);
    return filePath && ref.importName
      ? readExportDocs(reader, filePath, ref.importName)
      : undefined;
  };
  const readDocs = (ref: ComponentImportRef) => {
    const declaration = declarations.get(ref.componentName);
    if (declaration?.path) {
      return readDeclarationDocs(declaration, reader.readModule);
    }
    // `Tabs.Root` of an imported `Tabs` is declared somewhere that the import does not say.
    const isMemberOfImport = !!ref.member && !ref.namespace;
    return declaration || isMemberOfImport ? undefined : readImportDocs(ref);
  };

  return {
    storyPath,
    title,
    docgenEngine,
    storyFile,
    csf,
    componentName,
    metaComponentName: componentName && resolveName(componentName),
    storyImports,
    docgenTargets,
    resolveName,
    readDocs,
    readImportDocs,
  };
}

type OpenedStoryFile = ReturnType<typeof openStoryFile>;

async function resolveComponents(
  file: OpenedStoryFile,
  typescriptOptions?: Partial<TypescriptOptions>
): Promise<ResolvedStoryFile> {
  const { storyPath, title, docgenEngine, storyFile, csf, componentName, metaComponentName } = file;
  const { docgenTargets, resolveName } = file;

  const declared = extractDeclaredSubcomponents(csf).map((subcomponent) => ({
    name: subcomponent.name,
    componentName: resolveName(subcomponent.componentName, subcomponent.node),
  }));

  const allComponents = await getComponents({
    additionalComponentNames: [
      ...(metaComponentName ? [metaComponentName] : []),
      ...declared.map((subcomponent) => subcomponent.componentName),
    ],
    csf,
    storyFilePath: storyPath,
    typescriptOptions,
    docgenEngine,
    docgenTargets: docgenEngine === 'react-component-meta' ? undefined : docgenTargets,
  });

  const component = findMatchingComponent(allComponents, metaComponentName, title);
  const subcomponents = declared.map((subcomponent) => ({
    name: subcomponent.name,
    component: findExactComponentMatch(allComponents, subcomponent.componentName),
  }));

  if (docgenEngine === 'react-component-meta') {
    for (const ref of new Set([component, ...subcomponents.map((sub) => sub.component)])) {
      if (!ref) {
        continue;
      }
      ref.jsDoc = file.readDocs(ref);
      // A member of a compound component is imported as the component itself is.
      const importTag =
        ref.jsDoc?.tags.import ?? (ref.member ? file.readImportDocs(ref)?.tags.import : undefined);
      ref.importOverride = importTag?.[0]?.trim();
    }
  }

  return { storyPath, storyFile, csf, componentName, allComponents, component, subcomponents };
}

export interface ResolvedStoryComponents extends ResolvedStoryFile {
  // The refs the story file can name in JSX, each with the docs of its declaration. A ref need not
  // be a component: an import can be any value.
  storyComponents: ComponentRef[];
}

// What a story file can name in JSX beyond `known`: what it imports from the project under a name
// JSX reads as a component, and what its stories render of the project. A package documents its own
// components. A namespace is no component: its members are, where a story renders them. A file
// that is no script, such as an image, declares none.
async function resolveImportedComponents(file: OpenedStoryFile, known: ComponentRef[]) {
  const knownNames = new Set(known.map((ref) => ref.componentName));
  const refs = await getComponents({
    csf: file.csf,
    storyFilePath: file.storyPath,
    docgenEngine: 'react-component-meta',
    additionalComponentNames: Array.from(file.storyImports).flatMap(([localName, binding]) =>
      /[A-Z]/.test(localName.charAt(0)) && binding.importName !== '*' ? [localName] : []
    ),
  });
  return refs
    .filter(
      ({ componentName, path }) =>
        !knownNames.has(componentName) &&
        path !== undefined &&
        !isInNodeModules(path) &&
        supportedExtensions.some((extension) => path.endsWith(extension))
    )
    .map((ref) => ({ ...ref, jsDoc: file.readDocs(ref) }));
}

// Resolves a story file as `resolveStoryFileComponents` does for react-component-meta, and with it
// what the file can name in JSX: what its meta names, and what it imports and renders of the
// project. When those cannot be resolved, the file still names what its meta does.
export async function resolveStoryComponents(options: {
  storyPath: string;
  title: string;
  typescriptOptions?: Partial<TypescriptOptions>;
}): Promise<ResolvedStoryComponents> {
  const file = openStoryFile({ ...options, docgenEngine: 'react-component-meta' });
  const resolved = await resolveComponents(file, options.typescriptOptions);
  const namedByMeta = [
    ...new Set([resolved.component, ...resolved.subcomponents.map((sub) => sub.component)]),
  ].filter((ref) => ref !== undefined);

  const imported = await resolveImportedComponents(file, namedByMeta).catch((error) => {
    logger.debug(`The components ${options.storyPath} imports could not be resolved: ${error}`);
    return [];
  });
  const storyComponents = [...namedByMeta, ...imported].sort((a, b) =>
    a.componentName.localeCompare(b.componentName)
  );
  return { ...resolved, storyComponents };
}

/**
 * Resolve a single CSF story file into its primary component and declared subcomponents.
 *
 * Reads + parses the file, scans it for component references via {@link getComponents}, then
 * matches the primary component and resolves each declared subcomponent. Throws if the file
 * cannot be read or parsed — callers decide whether that is fatal (manifest) or a skip (docgen).
 */
export async function resolveStoryFileComponents(options: {
  storyPath: string;
  title: string;
  typescriptOptions?: Partial<TypescriptOptions>;
  docgenEngine: DocgenEngine;
}): Promise<ResolvedStoryFile> {
  return resolveComponents(openStoryFile(options), options.typescriptOptions);
}

// The component a story file documents, with the docs react-component-meta reads from source.
export interface ResolvedPrimaryComponent extends Pick<
  ResolvedStoryFile,
  'storyPath' | 'storyFile' | 'csf' | 'componentName'
> {
  component: (ComponentImportRef & Pick<ComponentRef, 'jsDoc'>) | undefined;
}

// Resolves the component a story file documents and reads its docs, for react-component-meta, which
// reads them from source. When `meta.component` names a component the story file does not declare
// itself, that is the only one it resolves; otherwise the title picks among the components the
// stories render, as `resolveStoryFileComponents` does.
export async function resolvePrimaryComponent(options: {
  storyPath: string;
  title: string;
}): Promise<ResolvedPrimaryComponent> {
  const file = openStoryFile({ ...options, docgenEngine: 'react-component-meta' });
  const { storyPath, storyFile, csf, componentName, metaComponentName, storyImports } = file;

  // The full resolution keeps this name too, and a name's ref does not depend on the others.
  if (metaComponentName && !isDeclaredInStoryFile(csf, storyImports, metaComponentName)) {
    const ref = resolveComponentImport(metaComponentName, storyImports);
    const component = { ...ref, jsDoc: file.readDocs(ref) };
    return { storyPath, storyFile, csf, componentName, component };
  }

  const { component } = await resolveComponents(file);
  return { storyPath, storyFile, csf, componentName, component };
}

/** Every story's snippet, plus the imports they need beyond the components in the file. */
export interface ExtractedStorySnippets {
  stories: PrintedStoryDoc[];
  imports: ImportRef[];
}

/**
 * Extract per-story code snippets + JSDoc metadata from a parsed CSF file.
 *
 * Pass `filterStoryIds` to limit the result to a subset (the manifest generator only emits stories
 * carrying the manifest tag); omit it to include every story in the file (the docgen provider).
 * Pass `references` to let a story's args resolve names other modules own; without it only the story
 * file itself is read, and anything it reaches for elsewhere is reported as unresolved.
 * Pass `withTemplate` to give each story the `template` the preview fills with its changed args,
 * and the `markupRange` of what the Storybook UI shows of it.
 */
export function extractStorySnippets(
  csf: ParsedCsf,
  componentName: string | undefined,
  filterStoryIds?: ReadonlySet<string>,
  references?: StoryReferences,
  withTemplate = false
): ExtractedStorySnippets {
  const imports: ImportRef[] = [];
  const resolver = createStoryArgsResolver(csf, references);
  const stories = Object.entries(csf._stories)
    .filter(([, story]) => !filterStoryIds || filterStoryIds.has(story.id))
    .map(([storyExport, story]): PrintedStoryDoc => {
      const name = story.name ?? storyNameFromExport(storyExport);
      try {
        const { description, summary } = extractStoryJSDocInfo(
          csf._storyStatements[storyExport],
          csf.editor
        );
        const {
          snippet,
          template,
          imports: needs,
          unresolved,
        } = getCodeSnippet(csf, storyExport, componentName, resolver);
        imports.push(...needs);
        const warning = unresolvedWarning(unresolved);

        return {
          id: story.id,
          name,
          snippet,
          ...(withTemplate && { template, markupRange: markupRangeOf(snippet) }),
          description,
          summary,
          ...(warning ? { warning } : {}),
        };
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        return { id: story.id, name, error: { name: err.name, message: err.message } };
      }
    });

  return { stories, imports };
}
