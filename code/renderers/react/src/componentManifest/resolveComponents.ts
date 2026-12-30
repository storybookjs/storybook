import {
  type ExportReader,
  type ResolvedMetaComponent,
  createExportIndex,
  createMetaComponentResolver,
  extractDeclaredSubcomponents,
  readDeclarationDocs,
  resolveFileOrUndefined,
} from 'storybook/internal/common';
import { storyNameFromExport } from 'storybook/internal/csf/csf-utils';
import {
  type ComponentImportRef,
  type ESTree,
  type ESTreeNode,
  type ImportBinding,
  type ImportRef,
  type StoryReferences,
  SourceEditor,
  authoredSource,
  collectImportBindings,
  createStoryArgsResolver,
  extractStoryJSDocInfo,
  loadCsf,
  resolveComponentImport,
  unresolvedWarning,
  walk,
} from 'storybook/internal/csf-tools';
import type { StoryDoc } from 'storybook/internal/types';
import { hasLeadingImport } from 'storybook/open-service';

import { getCodeSnippet } from './generateCodeSnippet.ts';
import {
  type ComponentRef,
  type DocgenEngine,
  type DocgenTarget,
  type TypescriptOptions,
  getComponents,
  isDeclaredInStoryFile,
  readExportDocs,
  resolveStoryImports,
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

interface StoryFileOptions {
  storyPath: string;
  title: string;
  docgenEngine: DocgenEngine;
  /** `typescript.docgenTsconfig`, made absolute, when it names a tsconfig. */
  docgenTsconfig?: string;
  /** The readers of the call that resolves this story file with others. */
  readers?: StoryReaders;
}

/**
 * What follows the components of story files to their declarations: one reader per module
 * resolver, which reads each module once. The story files that one call resolves together share
 * one, so they read the barrels they share once. It sees the files as they are when it first reads
 * them: make one per call, and do not keep it after the call.
 */
export type StoryReaders = (resolver: ExportReader['resolver']) => ExportReader;

export function createStoryReaders(): StoryReaders {
  const readers = new Map<ExportReader['resolver'], ExportReader>();
  return (resolver) => {
    let reader = readers.get(resolver);
    if (!reader) {
      reader = createExportIndex({ resolver });
      readers.set(resolver, reader);
    }
    return reader;
  };
}

// Reads a story file and resolves the component its meta names, as both resolvers below start.
function openStoryFile({
  storyPath,
  title,
  docgenEngine,
  docgenTsconfig,
  readers = createStoryReaders(),
}: StoryFileOptions) {
  const imports = resolveStoryImports(storyPath, docgenEngine, docgenTsconfig);
  const { conditions } = imports;
  // Following a component to its declaration and reading the docblock there read the same modules,
  // so they share one reader, as do the story files that one call resolves.
  const reader = readers(imports.resolver);
  const { resolver } = reader;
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
    conditions,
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
  const { conditions, docgenTargets, resolveName } = file;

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
    conditions,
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

/**
 * Resolve a single CSF story file into its primary component and declared subcomponents.
 *
 * Reads + parses the file, scans it for component references via {@link getComponents}, then
 * matches the primary component and resolves each declared subcomponent. Throws if the file
 * cannot be read or parsed — callers decide whether that is fatal (manifest) or a skip (docgen).
 */
export async function resolveStoryFileComponents(
  options: StoryFileOptions & { typescriptOptions?: Partial<TypescriptOptions> }
): Promise<ResolvedStoryFile> {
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
export async function resolvePrimaryComponent(
  options: Omit<StoryFileOptions, 'docgenEngine'>
): Promise<ResolvedPrimaryComponent> {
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

/** Unbound identifiers and non-component imports still needed by an authored snippet with its own imports. */
export interface AuthoredSnippetImportNeed {
  unbound: ReadonlySet<string>;
  imports: ImportRef[];
}

/** Every story's snippet, plus the imports they need beyond the components in the file. */
export interface ExtractedStorySnippets {
  stories: StoryDoc[];
  imports: ImportRef[];
  /** Whether at least one story needs the file-level generated import block. */
  needsFileImport: boolean;
  /** Stories whose authored snippet already declares imports but may still reference unbound imports. */
  authoredImportNeeds: Map<string, AuthoredSnippetImportNeed>;
}

function rootTypeIdentifier(node: ESTreeNode | null | undefined): string | undefined {
  let target = node;
  while (target?.type === 'TSQualifiedName' || target?.type === 'MemberExpression') {
    target = target.type === 'TSQualifiedName' ? target.left : target.object;
  }
  return target?.type === 'Identifier' ? target.name : undefined;
}

function collectAllImportBindings(program: ESTree.Program): Map<string, ImportBinding> {
  const bindings = collectImportBindings(program);
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') {
      continue;
    }
    const importId = statement.source.value;
    for (const s of statement.specifiers) {
      if (bindings.has(s.local.name)) {
        continue;
      }
      if (s.type === 'ImportDefaultSpecifier') {
        bindings.set(s.local.name, { importId, importName: 'default' });
      } else if (s.type === 'ImportNamespaceSpecifier') {
        bindings.set(s.local.name, { importId, importName: '*' });
      } else {
        const importName =
          s.imported.type === 'Identifier'
            ? s.imported.name
            : (s.imported as ESTree.StringLiteral).value;
        bindings.set(s.local.name, { importId, importName });
      }
    }
  }
  return bindings;
}

function collectUnboundNames(editor: SourceEditor): Set<string> {
  const unbound = new Set(editor.scopes.unbound);
  const localTypeNames = new Set(editor.scopes.tsDeclarationNames);
  const annotations: ESTreeNode[] = [];

  walk(editor.program, (node) => {
    switch (node.type) {
      case 'TSTypeAliasDeclaration':
      case 'TSInterfaceDeclaration':
      case 'TSEnumDeclaration':
      case 'TSModuleDeclaration': {
        const id = (node as { id?: ESTreeNode | null }).id;
        if (id?.type === 'Identifier') {
          localTypeNames.add(id.name);
        }
        break;
      }
      case 'TSTypeParameter': {
        const paramName = (node as { name?: ESTreeNode | string }).name;
        if (typeof paramName === 'string') {
          localTypeNames.add(paramName);
        } else if (paramName?.type === 'Identifier') {
          localTypeNames.add(paramName.name);
        }
        break;
      }
      case 'TSTypeAnnotation':
        annotations.push(node);
        break;
    }
  });

  for (const annotation of annotations) {
    const scope = editor.scopes.scopeOf(annotation);
    walk(annotation, (node) => {
      switch (node.type) {
        case 'TSTypeReference': {
          const name = rootTypeIdentifier(node.typeName);
          if (name && name !== 'const' && !localTypeNames.has(name) && !scope.lookup(name)) {
            unbound.add(name);
          }
          break;
        }
        case 'TSTypeQuery': {
          const name = rootTypeIdentifier(node.exprName);
          if (name && !scope.lookup(name)) {
            unbound.add(name);
          }
          break;
        }
        case 'TSClassImplements':
        case 'TSInterfaceHeritage': {
          const name = rootTypeIdentifier(node.expression);
          if (name && !localTypeNames.has(name) && !scope.lookup(name)) {
            unbound.add(name);
          }
          break;
        }
      }
    });
  }

  return unbound;
}

function collectAuthoredSnippetImports(
  code: string,
  storyBindings: Map<string, ImportBinding>,
  resolvedImports: readonly ImportRef[],
  componentName?: string
): { imports: ImportRef[]; hasImports: boolean; unbound: ReadonlySet<string> } {
  let editor: SourceEditor;
  try {
    editor = new SourceEditor(code, 'snippet.tsx');
  } catch {
    return { imports: [], hasImports: hasLeadingImport(code), unbound: new Set() };
  }

  const hasImports = editor.program.body.some((stmt) => stmt.type === 'ImportDeclaration');
  const unbound = collectUnboundNames(editor);
  if (unbound.size === 0) {
    return { imports: [], hasImports, unbound };
  }

  const componentRootName = componentName?.split('.')[0];
  const candidates = new Map<string, ImportRef>();
  for (const localName of storyBindings.keys()) {
    if (localName === componentRootName) {
      continue;
    }
    const resolved = resolveComponentImport(localName, storyBindings);
    if (resolved.importId) {
      candidates.set(localName, resolved);
    }
  }
  for (const ref of resolvedImports) {
    const localName = ref.localImportName ?? ref.importName;
    if (localName && localName !== componentRootName) {
      candidates.set(localName, ref);
    }
  }

  const used: ImportRef[] = [];
  for (const name of unbound) {
    const ref = candidates.get(name);
    if (ref) {
      used.push(ref);
    }
  }

  return { imports: used, hasImports, unbound };
}

/**
 * Extract per-story code snippets + JSDoc metadata from a parsed CSF file.
 *
 * Pass `filterStoryIds` to limit the result to a subset (the manifest generator only emits stories
 * carrying the manifest tag); omit it to include every story in the file (the docgen provider).
 * Pass `references` to let a story's args resolve names other modules own; without it only the story
 * file itself is read, and anything it reaches for elsewhere is reported as unresolved.
 * Pass `withTemplate` to give each story the `template` the preview fills with its changed args.
 */
export function extractStorySnippets(
  csf: ParsedCsf,
  componentName: string | undefined,
  filterStoryIds?: ReadonlySet<string>,
  references?: StoryReferences,
  withTemplate = false
): ExtractedStorySnippets {
  const imports: ImportRef[] = [];
  const authoredImportNeeds = new Map<string, AuthoredSnippetImportNeed>();
  let needsFileImport = false;
  const storyBindings = collectAllImportBindings(csf.editor.program);
  const resolver = createStoryArgsResolver(csf, references);
  const stories = Object.entries(csf._stories)
    .filter(([, story]) => !filterStoryIds || filterStoryIds.has(story.id))
    .map(([storyExport, story]): StoryDoc => {
      const name = story.name ?? storyNameFromExport(storyExport);
      try {
        const { description, summary } = extractStoryJSDocInfo(
          csf._storyStatements[storyExport],
          csf.editor
        );
        const resolved = resolver.resolve(storyExport);
        const authored = authoredSource(resolved, resolver.ctx);
        if (authored.kind === 'code') {
          const authoredImports = collectAuthoredSnippetImports(
            authored.code,
            storyBindings,
            resolved.imports,
            componentName
          );
          if (authoredImports.hasImports) {
            if (authoredImports.unbound.size > 0) {
              authoredImportNeeds.set(story.id, {
                unbound: authoredImports.unbound,
                imports: authoredImports.imports,
              });
            }
          } else {
            needsFileImport = true;
            imports.push(...authoredImports.imports);
          }
          return {
            id: story.id,
            name,
            snippet: authored.code,
            description,
            summary,
          };
        }
        if (authored.kind === 'disabled') {
          return {
            id: story.id,
            name,
            description,
            summary,
          };
        }
        needsFileImport = true;
        const {
          snippet,
          template,
          imports: needs,
          unresolved,
        } = getCodeSnippet(csf, storyExport, componentName, resolver, resolved);
        imports.push(...needs);
        const warning = unresolvedWarning(
          authored.kind === 'unresolvable' ? [authored.source, ...unresolved] : unresolved
        );

        return {
          id: story.id,
          name,
          snippet,
          ...(withTemplate && { template }),
          description,
          summary,
          ...(warning ? { warning } : {}),
        };
      } catch (e) {
        needsFileImport = true;
        const err = e instanceof Error ? e : new Error(String(e));
        return { id: story.id, name, error: { name: err.name, message: err.message } };
      }
    });

  return {
    stories,
    imports,
    needsFileImport: stories.length === 0 || needsFileImport,
    authoredImportNeeds,
  };
}
