import { dirname, isAbsolute } from 'node:path';

import {
  type CsfFile,
  type ESTree,
  type ESTreeNode,
  buildImportStatements,
  collectImportBindings,
  resolveComponentImport,
  walk,
} from 'storybook/internal/csf-tools';
import {
  type ExportReader,
  type ModuleResolver,
  createDocsModuleResolver,
  createModuleResolver,
  findTsconfigPathForFile,
  followExport,
  getTsconfigCustomConditions,
  isModuleNotFoundError,
  readDeclarationDocs,
  supportedExtensions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { TypescriptOptions as TypescriptOptionsBase } from 'storybook/internal/types';

import { relative } from 'pathe';
import type { ParserOptions } from 'react-docgen-typescript';

import { getDocgenPackageMissingError, loadReactDocgen } from './loadReactDocgen.ts';
import {
  type ComponentDocWithExportName,
  getReactDocgenTypescriptError,
  matchComponentDoc,
  parseWithReactDocgenTypescript,
} from './reactDocgenTypescript.ts';
import type { ReactDocgenConfig } from './reactDocgen/utils.ts';
import { getImportTag, matchPath, matchesTsconfigPathKey } from './resolveComponentPath.ts';
import type { ComponentRef } from './types.ts';
import { cachedResolveImport } from './utils.ts';

/** `react-docgen-typescript` is an optional peer dependency of this package. */
const isReactDocgenTypescriptResolvable = () => {
  try {
    import.meta.resolve('react-docgen-typescript');
    return true;
  } catch {
    return false;
  }
};

export type { ReactDocgenConfig };
export type DocgenEngine = 'react-docgen' | 'react-docgen-typescript' | 'react-component-meta';

export interface TypescriptOptions extends TypescriptOptionsBase {
  reactDocgen: ReactDocgenConfig;
  reactDocgenTypescriptOptions: ParserOptions;
}

export type { ComponentRef } from './types.ts';

// The file that declares a component and the export it declares it under, or why the module the
// story reads it from has no such export.
export type DocgenTarget = { path: string; exportName: string } | { missing: string };

/** Selected component for a story file; `storyPath` is the absolute path on disk. */
export type StoryRef = {
  storyPath: string;
  component?: ComponentRef;
};

const baseIdentifier = (component: string) => component.split('.')[0] ?? component;

// How a component is followed to its declaration, by what the engine documents. One instance of
// each per process: a resolver caches its module resolutions.
export const moduleResolvers = {
  // react-docgen and react-docgen-typescript document the source. Extensions are tried in the order
  // React's own lookup does, `.js` first as Vite does, so when `ui.js` sits next to `ui.tsx` both
  // pick the same file.
  source: createModuleResolver({
    extensions: [...supportedExtensions],
    extensionAlias: {
      '.js': ['.js', '.ts', '.tsx'],
      '.jsx': ['.jsx', '.tsx'],
      '.mjs': ['.mjs', '.mts'],
      '.cjs': ['.cjs', '.cts'],
    },
    mainFields: ['module', 'main'],
    tsconfig: 'auto',
  }),
};

// react-component-meta resolves with the `customConditions` of a tsconfig. One declaration-file
// resolver per set of conditions: a resolver caches its module resolutions.
const docsResolvers = new Map<string, ModuleResolver>();

const docsResolverFor = (conditions: string[]) => {
  const key = conditions.join('\0');
  let resolver = docsResolvers.get(key);
  if (!resolver) {
    resolver = createDocsModuleResolver(conditions);
    docsResolvers.set(key, resolver);
  }
  return resolver;
};

/** How server docgen resolves the imports of one story file. */
export interface StoryResolution {
  /** Follows a component through re-exports to the file the engine documents. */
  resolver: ModuleResolver;
  /**
   * The conditions a component's `path` is resolved with, before the default ones. For
   * react-component-meta, the `customConditions` of the tsconfig that the TypeScript program uses.
   */
  conditions: string[];
}

/**
 * How server docgen resolves the imports of the story file at `storyPath`.
 *
 * react-component-meta resolves as its TypeScript program does: with the `customConditions` of
 * `docgenTsconfig` (`typescript.docgenTsconfig`, made absolute) when it is set, or else of the
 * closest tsconfig that includes the story file. That tsconfig is looked up and read on every call,
 * so a long-lived docgen worker follows an edited or a new tsconfig. With
 * those conditions, a workspace package that exports its source under one of them is documented
 * from its source rather than its build.
 */
export function resolveStoryImports(
  storyPath: string,
  docgenEngine: DocgenEngine,
  docgenTsconfig?: string
): StoryResolution {
  if (docgenEngine !== 'react-component-meta') {
    return { resolver: moduleResolvers.source, conditions: [] };
  }
  const tsconfigPath = findTsconfigPathForFile(dirname(storyPath), storyPath, docgenTsconfig);
  const conditions = tsconfigPath ? getTsconfigCustomConditions(tsconfigPath) : [];
  return { resolver: docsResolverFor(conditions), conditions };
}

// The docs on the declaration of what the module at `filePath` exports as `exportName`, which it
// can re-export from the module that declares it.
export function readExportDocs(reader: ExportReader, filePath: string, exportName: string) {
  const origin = followExport(reader, filePath, exportName);
  return origin?.kind === 'declaration'
    ? readDeclarationDocs(
        { path: origin.filePath, exportName: origin.exportName },
        reader.readModule
      )
    : undefined;
}

// Whether the story file binds the base of `componentName` itself, other than by an import. A name it
// never binds, such as a global, is not declared in it.
export function isDeclaredInStoryFile(
  csf: CsfFile,
  storyImports: ReadonlyMap<string, unknown>,
  componentName: string
): boolean {
  const base = baseIdentifier(componentName);
  // An imported name is bound by its import. Checking that first spares the scope analysis.
  if (storyImports.has(base)) {
    return false;
  }
  const binding = csf.editor.scopes.program.bindings.get(base);
  return !!binding && binding.kind !== 'import';
}

/**
 * Classifies whether an import specifier refers to an external package rather than a local path
 * (`.`, `~`, `#`, absolute) or tsconfig `paths` alias. Unmatched bare specifiers are treated as
 * packages.
 */
export function isPackageImport(importId: string | undefined, importerPath?: string): boolean {
  if (
    !importId ||
    importId.startsWith('.') ||
    importId.startsWith('~') ||
    importId.startsWith('#') ||
    isAbsolute(importId)
  ) {
    return false;
  }
  if (matchesTsconfigPathKey(importId, importerPath)) {
    if (!importerPath) {
      return false;
    }
    try {
      cachedResolveImport(importId, { basedir: dirname(importerPath) });
      return true;
    } catch {
      return false;
    }
  }
  return matchPath(importId, importerPath) === importId;
}

/**
 * Collects all React component references used by a CSF story file and resolves as much import and
 * docgen information as possible.
 *
 * Behavior:
 *
 * - Scans the AST for JSX opening elements and meta.component to discover component identifiers.
 * - Filters out components that are locally defined without an import (these are not public imports).
 * - Maps local identifiers back to their import source/specifier when available.
 * - Optionally resolves the absolute file path of each component import (using storyFilePath) and
 *   augments the result with react-docgen info and an import override tag when present.
 *
 * Notes:
 *
 * - Member expressions like Foo.Bar are supported; namespace imports are represented accordingly.
 * - react-docgen and react-docgen-typescript populate `importOverride` for every component, from
 *   its `@import` tag. For react-component-meta, `resolveStoryFileComponents` reads it from the
 *   docblock of the components the story file documents.
 */
export const getComponents = async ({
  csf,
  storyFilePath,
  typescriptOptions = {},
  docgenEngine,
  additionalComponentNames = [],
  docgenTargets,
  conditions = [],
}: {
  csf: CsfFile;
  storyFilePath?: string;
  typescriptOptions?: Partial<TypescriptOptions>;
  docgenEngine: DocgenEngine;
  additionalComponentNames?: string[];
  // The declaring file and export of a component, by its name, as core's resolver finds them.
  docgenTargets?: ReadonlyMap<string, DocgenTarget>;
  // The conditions a component's `path` is resolved with, from `resolveStoryImports`.
  conditions?: string[];
}): Promise<ComponentRef[]> => {
  const { reactDocgenTypescriptOptions } = typescriptOptions;

  const componentSet = new Set<string>();
  /** Minimum JSX nesting depth per component name (1 = outermost JSX element). */
  const componentDepth = new Map<string, number>();
  const localToImport = collectImportBindings(csf.program);

  // Gather components from all JSX opening elements, tracking how many JSX elements enclose each.
  const jsxDepth = new Map<ESTreeNode, number>();
  walk(csf.program, (node, parent) => {
    const depth = (parent ? (jsxDepth.get(parent) ?? 0) : 0) + (node.type === 'JSXElement' ? 1 : 0);
    jsxDepth.set(node, depth);
    if (node.type !== 'JSXOpeningElement') {
      return;
    }
    const n = node.name;
    let name: string | undefined;
    if (n.type === 'JSXIdentifier') {
      name = n.name;
      if (name && /[A-Z]/.test(name.charAt(0))) {
        componentSet.add(name);
      }
    } else if (n.type === 'JSXMemberExpression') {
      const jsxNameToString = (nm: ESTree.JSXIdentifier | ESTree.JSXMemberExpression): string =>
        nm.type === 'JSXIdentifier'
          ? nm.name
          : `${jsxNameToString(nm.object)}.${jsxNameToString(nm.property)}`;
      name = jsxNameToString(n);
      componentSet.add(name);
    }

    if (name) {
      // The opening element shares its JSXElement's depth, which counts that element itself.
      const wrappingDepth = depth - 1;
      const existing = componentDepth.get(name);
      if (existing === undefined || wrappingDepth < existing) {
        componentDepth.set(name, wrappingDepth);
      }
    }
  });

  // Add meta.component if present
  const metaComp = csf._meta?.component;
  if (metaComp) {
    componentSet.add(metaComp);
  }

  for (const componentName of additionalComponentNames) {
    componentSet.add(componentName);
  }

  const components = Array.from(componentSet).sort((a, b) => a.localeCompare(b));

  // Filter out locally defined components (those whose base identifier has a local, non-import binding)
  const filteredComponents = components.filter(
    (c) => !isDeclaredInStoryFile(csf, localToImport, c)
  );

  const componentObjs = (
    await Promise.all(
      filteredComponents.map(async (c) => {
        const component = {
          ...resolveComponentImport(c, localToImport),
          jsxDepth: componentDepth.get(c),
        };

        let path;
        let isPackage = false;
        try {
          if (component.importId && storyFilePath) {
            // With customConditions, react-component-meta documents the file they pick, as
            // TypeScript does, such as the source of a workspace package rather than its build.
            path = cachedResolveImport(matchPath(component.importId, dirname(storyFilePath)), {
              basedir: dirname(storyFilePath),
              conditions,
            });
          }
        } catch (e) {
          logger.debug(e);
        }

        try {
          if (component.importId && !component.importId.startsWith('.') && storyFilePath) {
            // throws when it can not be resolved
            cachedResolveImport(component.importId, {
              basedir: dirname(storyFilePath),
              conditions,
            });
            isPackage = true;
          }
        } catch {}

        const componentWithPackage = { ...component, isPackage };

        // Core's resolver decides which file and export the engines document, as in every other
        // renderer. The ref keeps the story file's own import, which the import lines need.
        const target = docgenTargets?.get(c);
        // An export core found missing is an error, not a reason to document another component.
        if (target && 'missing' in target) {
          const error = { name: 'Component export not found', message: target.missing };
          return docgenEngine === 'react-docgen'
            ? { ...componentWithPackage, path, reactDocgen: { type: 'error' as const, error } }
            : { ...componentWithPackage, path, reactDocgenTypescriptError: error };
        }
        const docgenRef = target
          ? {
              ...componentWithPackage,
              importName: target.exportName,
              localImportName: target.exportName,
              member: undefined,
              namespace: undefined,
            }
          : componentWithPackage;
        const docgenPath = target?.path ?? path;
        path ??= docgenPath;

        if (path && docgenPath) {
          if (docgenEngine === 'react-docgen-typescript') {
            let reactDocgenTypescript: ComponentDocWithExportName | undefined;
            let reactDocgenTypescriptError: { name: string; message: string } | undefined;
            let jsDoc: ComponentRef['jsDoc'];
            try {
              const docs = await parseWithReactDocgenTypescript(
                docgenPath,
                reactDocgenTypescriptOptions
              );
              reactDocgenTypescript = matchComponentDoc(docs, docgenRef);
              // The engine reports the props. The docs come from the docblock on the declaration
              // of the export it matched.
              jsDoc =
                reactDocgenTypescript &&
                readExportDocs(
                  { resolver: moduleResolvers.source },
                  docgenPath,
                  reactDocgenTypescript.exportName
                );
              if (!reactDocgenTypescript) {
                reactDocgenTypescriptError = getReactDocgenTypescriptError(
                  docgenPath,
                  docgenRef,
                  docs
                );
              }
            } catch (e) {
              const message = e instanceof Error ? e.message : String(e);
              logger.debug(`react-docgen-typescript failed for ${docgenPath}: ${message}`);
              // A missing `typescript` also fails the import, but has its own startup warning.
              reactDocgenTypescriptError =
                isModuleNotFoundError(e) && !isReactDocgenTypescriptResolvable()
                  ? getDocgenPackageMissingError('react-docgen-typescript')
                  : {
                      name: 'react-docgen-typescript parse error',
                      message: `File: ${relative(process.cwd(), docgenPath)}\n${message}`,
                    };
            }
            return {
              ...componentWithPackage,
              path,
              ...(reactDocgenTypescript ? { reactDocgenTypescript } : {}),
              ...(reactDocgenTypescriptError ? { reactDocgenTypescriptError } : {}),
              ...(jsDoc ? { jsDoc } : {}),
              importOverride: jsDoc?.tags.import?.[0]?.trim(),
            };
          }

          if (docgenEngine === 'react-docgen') {
            const reactDocgenEngine = await loadReactDocgen();
            const reactDocgen = reactDocgenEngine
              ? reactDocgenEngine.getReactDocgen(docgenPath, docgenRef)
              : { type: 'error' as const, error: getDocgenPackageMissingError('react-docgen') };
            return {
              ...componentWithPackage,
              path,
              reactDocgen,
              importOverride:
                reactDocgen.type === 'success' ? getImportTag(reactDocgen.data) : undefined,
            };
          }

          if (docgenEngine === 'react-component-meta') {
            return {
              ...componentWithPackage,
              path,
            };
          }
        }
        return componentWithPackage;
      })
    )
  ).sort((a, b) => a.componentName.localeCompare(b.componentName));

  return componentObjs;
};

/** Discover the component references of a CSF file and the import declarations they need. */
export async function getComponentData({
  csf,
  packageName,
  storyFilePath,
  typescriptOptions,
  docgenEngine,
}: {
  csf: CsfFile;
  packageName?: string;
  storyFilePath?: string;
  typescriptOptions?: Partial<TypescriptOptions>;
  docgenEngine: DocgenEngine;
}): Promise<{
  components: ComponentRef[];
  imports: string[];
}> {
  const components = await getComponents({
    csf,
    storyFilePath,
    typescriptOptions,
    docgenEngine,
  });
  const imports = buildImportStatements({ refs: components, packageName });
  return { components, imports };
}
