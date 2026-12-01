import {
  type ExportReader,
  type ResolvedMetaComponent,
  createMetaComponentResolver,
  extractDeclaredSubcomponents,
  readDeclarationDocs,
  resolveFileOrUndefined,
} from 'storybook/internal/common';
import { storyNameFromExport } from 'storybook/internal/csf/csf-utils';
import {
  type ESTreeNode,
  type ImportRef,
  type ReferenceModule,
  type StoryReferences,
  collectImportBindings,
  createStoryArgsResolver,
  extractStoryJSDocInfo,
  loadCsf,
  parseReferenceModule,
  unresolvedWarning,
} from 'storybook/internal/csf-tools';

import type { StoryDoc } from 'storybook/internal/types';

import { getCodeSnippet } from './generateCodeSnippet.ts';
import {
  type ComponentRef,
  type DocgenEngine,
  type DocgenTarget,
  type TypescriptOptions,
  getComponents,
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
  /**
   * Every component ref discovered in the story file. With `componentOnly`, only the primary when
   * `meta.component` has a ref.
   */
  allComponents: ComponentRef[];
  /** The primary component for this file, matched from `meta.component` or the title. */
  component: ComponentRef | undefined;
  /**
   * Declared subcomponents, each paired with its resolved ref (or undefined when unresolved). Empty
   * with `componentOnly` when `meta.component` has a ref.
   */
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

/**
 * Resolve a single CSF story file into its primary component and declared subcomponents.
 *
 * Reads + parses the file, scans it for component references via {@link getComponents}, then
 * matches the primary component and resolves each declared subcomponent. Throws if the file
 * cannot be read or parsed — callers decide whether that is fatal (manifest) or a skip (docgen).
 *
 * With `componentOnly`, for a caller that reads only the primary component: when `meta.component`
 * has a ref, that is the only component resolved, without the stories' JSX or the subcomponents.
 */
export async function resolveStoryFileComponents(options: {
  storyPath: string;
  title: string;
  typescriptOptions?: Partial<TypescriptOptions>;
  docgenEngine: DocgenEngine;
  componentOnly?: boolean;
}): Promise<ResolvedStoryFile> {
  const { storyPath, title, typescriptOptions, docgenEngine, componentOnly = false } = options;

  const resolver =
    docgenEngine === 'react-component-meta' ? moduleResolvers.types : moduleResolvers.source;
  // Following a component to its declaration and reading the docs there read the same modules, so
  // this call parses each module once.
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
  const metaComponentName = componentName && resolveName(componentName);
  const findComponents = (names: string[], scanJsx: boolean) =>
    getComponents({
      additionalComponentNames: names,
      csf,
      storyFilePath: storyPath,
      typescriptOptions,
      docgenEngine,
      docgenTargets: docgenEngine === 'react-component-meta' ? undefined : docgenTargets,
      scanJsx,
    });
  // The other names change only the `jsxDepth` of a name's ref, which only the title match reads.
  const primaryOnly =
    componentOnly && metaComponentName
      ? findExactComponentMatch(await findComponents([metaComponentName], false), metaComponentName)
      : undefined;

  const declared = primaryOnly
    ? []
    : extractDeclaredSubcomponents(csf).map((subcomponent) => ({
        name: subcomponent.name,
        componentName: resolveName(subcomponent.componentName, subcomponent.node),
      }));
  const allComponents = primaryOnly
    ? [primaryOnly]
    : await findComponents(
        [
          ...(metaComponentName ? [metaComponentName] : []),
          ...declared.map((subcomponent) => subcomponent.componentName),
        ],
        true
      );

  const component = findMatchingComponent(allComponents, metaComponentName, title);
  const subcomponents = declared.map((subcomponent) => ({
    name: subcomponent.name,
    component: findExactComponentMatch(allComponents, subcomponent.componentName),
  }));

  // react-component-meta reads the props through the type checker. The docs come from the docblock
  // on the declaration: where the meta's expression leads, or else where the import of the story
  // file leads, as for a component picked by the title.
  if (docgenEngine === 'react-component-meta') {
    const readImportDocs = (ref: ComponentRef) => {
      const filePath = ref.importId && resolveFileOrUndefined(resolver, storyPath, ref.importId);
      return filePath && ref.importName
        ? readExportDocs(reader, filePath, ref.importName)
        : undefined;
    };
    for (const ref of new Set([component, ...subcomponents.map((sub) => sub.component)])) {
      if (!ref) {
        continue;
      }
      // `Tabs.Root` of an imported `Tabs` is declared somewhere that the import does not say.
      const isMemberOfImport = !!ref.member && !ref.namespace;
      const declaration = declarations.get(ref.componentName);
      if (declaration?.path) {
        ref.jsDoc = readDeclarationDocs(declaration, reader.readModule);
      } else if (!declaration && !isMemberOfImport) {
        ref.jsDoc = readImportDocs(ref);
      }
      // A member of a compound component is imported as the component itself is.
      const importTag =
        ref.jsDoc?.tags.import ?? (ref.member ? readImportDocs(ref)?.tags.import : undefined);
      ref.importOverride = importTag?.[0]?.trim();
    }
  }

  return { storyPath, storyFile, csf, componentName, allComponents, component, subcomponents };
}

/** Every story's snippet, plus the imports they need beyond the components in the file. */
export interface ExtractedStorySnippets {
  stories: StoryDoc[];
  imports: ImportRef[];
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
          ...(withTemplate && { template }),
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
