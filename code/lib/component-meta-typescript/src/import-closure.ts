import { isInNodeModules, slash } from 'storybook/internal/common';
import { dirname, resolve } from 'pathe';

import type ts from 'typescript';

import type { DocgenTypeChecker, DocgenTypeScript } from './docgen-typescript.ts';
import { recordImportTrace } from './import-trace.ts';

/** Per-file resolved local targets and unresolved module specifiers from one closure walk. */
export interface FileImportEdges {
  targets: ts.SourceFile[];
  unresolved: ts.StringLiteral[];
}

/** Result of one {@link walkImportClosure} traversal. */
export interface ImportClosureWalk {
  files: string[];
  edges: Map<string, FileImportEdges>;
}

// Bundler resource queries (`?raw`, `?url`, `?inline`, `?worker`, etc.) are never resolved by
// TypeScript's module resolver to local TS/JS files; ignoring them avoids unnecessary disk probes
// and avoids marking stories with Vite/Webpack asset imports (e.g. `*.handlebars?raw`) uncacheable.
const BUNDLER_RESOURCE_QUERY = /\?/;

const NON_CODE_ASSET_EXTENSION =
  /\.(?:css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|eot|otf|mp4|webm|ogg|mp3|wav|json|mdx?|txt|csv|xml|html|handlebars|hbs|ya?ml|toml|wasm|graphql|gql)$/i;

const LOCAL_AMBIENT_DECLARATION = /\.d\.[cm]?ts$/i;

const ambientFilesCache = new WeakMap<readonly string[], { length: number; files: string[] }>();

/** Whether a module specifier carries a bundler resource query (`?raw`, `?url`, etc.). */
export const isBundlerResourceQuery = (specifier: string): boolean =>
  BUNDLER_RESOURCE_QUERY.test(specifier);

/** Whether a module specifier points at a bundler resource query or non-code asset file. */
export const isNonCodeAssetSpecifier = (specifier: string): boolean =>
  isBundlerResourceQuery(specifier) || NON_CODE_ASSET_EXTENSION.test(specifier);

/** Whether `fileName` is a local (non-`node_modules`) ambient declaration file. */
export const isLocalAmbientDeclaration = (fileName: string): boolean =>
  LOCAL_AMBIENT_DECLARATION.test(fileName) && !isInNodeModules(fileName);

/** Local ambient declaration files (`.d.ts` outside `node_modules`) from a project file list. */
export const getLocalAmbientDeclarationFiles = (
  fileNames: readonly string[] | undefined
): string[] => {
  if (!fileNames || fileNames.length === 0) {
    return [];
  }
  const cached = ambientFilesCache.get(fileNames);
  if (cached && cached.length === fileNames.length) {
    return cached.files;
  }
  const files = fileNames.map(slash).filter(isLocalAmbientDeclaration);
  ambientFilesCache.set(fileNames, { length: fileNames.length, files });
  return files;
};

const fileSpecifiersCache = new WeakMap<ts.SourceFile, ts.Expression[]>();

// The module specifiers of a file: `import … from`, `export … from`, `import x = require(…)`,
// and `import('…').Type` type nodes (including spaced `import ('…')` or comment forms).
// Cached per immutable `SourceFile`.
const moduleSpecifiers = (typescript: DocgenTypeScript, file: ts.SourceFile): ts.Expression[] => {
  const cached = fileSpecifiersCache.get(file);
  if (cached) {
    return cached;
  }
  const specifiers: ts.Expression[] = [];
  for (const statement of file.statements) {
    if (
      (typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)) &&
      statement.moduleSpecifier
    ) {
      specifiers.push(statement.moduleSpecifier);
    } else if (
      typescript.isImportEqualsDeclaration(statement) &&
      typescript.isExternalModuleReference(statement.moduleReference)
    ) {
      specifiers.push(statement.moduleReference.expression);
    }
  }
  const visit = (node: ts.Node): void => {
    if (
      typescript.isImportTypeNode(node) &&
      typescript.isLiteralTypeNode(node.argument) &&
      typescript.isStringLiteral(node.argument.literal)
    ) {
      specifiers.push(node.argument.literal);
    }
    typescript.forEachChild(node, visit);
  };
  typescript.forEachChild(file, visit);
  fileSpecifiersCache.set(file, specifiers);
  return specifiers;
};

// Local files referenced via triple-slash `/// <reference path="..." />` directives.
const referencedFiles = (
  program: Pick<RefreshedProgram, 'getSourceFile'>,
  file: ts.SourceFile
): ts.SourceFile[] => {
  const refs = (file as { referencedFiles?: readonly { fileName: string }[] }).referencedFiles;
  if (!refs || refs.length === 0) {
    return [];
  }
  const baseDir = dirname(file.fileName);
  const resolved: ts.SourceFile[] = [];
  for (const ref of refs) {
    const target = program.getSourceFile(slash(resolve(baseDir, ref.fileName)));
    if (target) {
      resolved.push(target);
    }
  }
  return resolved;
};

// The files an import found. A wildcard such as `declare module '*.vue'` answers an import whose
// file is missing, so it counts as finding none.
const importedFiles = (
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  specifier: ts.Expression
): ts.SourceFile[] =>
  (checker.getSymbolAtLocation(specifier)?.declarations ?? []).filter((declaration) =>
    typescript.isSourceFile(declaration)
  );

// Per-program cache of resolved file edges so shared barrels are only resolved once per program.
const programEdgesCache = new WeakMap<RefreshedProgram, Map<string, FileImportEdges>>();

/** Resolves and memoizes local targets and unresolved specifiers for one file in `program`. */
export const getFileImportEdges = (
  typescript: DocgenTypeScript,
  program: RefreshedProgram,
  checker: DocgenTypeChecker,
  file: ts.SourceFile
): FileImportEdges => {
  let cache = programEdgesCache.get(program);
  if (!cache) {
    cache = new Map();
    programEdgesCache.set(program, cache);
  }
  const cached = cache.get(file.fileName);
  if (cached) {
    return cached;
  }
  const targets: ts.SourceFile[] = [];
  const unresolved: ts.StringLiteral[] = [];
  for (const specifier of moduleSpecifiers(typescript, file)) {
    const resolved = importedFiles(typescript, checker, specifier);
    if (resolved.length > 0) {
      for (const target of resolved) {
        if (!isInNodeModules(target.fileName)) {
          targets.push(target);
        }
      }
    } else if (typescript.isStringLiteral(specifier)) {
      unresolved.push(specifier);
    }
  }
  for (const refTarget of referencedFiles(program, file)) {
    if (!isInNodeModules(refTarget.fileName)) {
      targets.push(refTarget);
    }
  }
  const edges: FileImportEdges = { targets, unresolved };
  cache.set(file.fileName, edges);
  return edges;
};

/**
 * Walks `entryFiles` and the local files they import, re-export, or reference, returning both the
 * visited file names and the resolved/unresolved edges of every visited file in one pass.
 *
 * When `host` is provided, also follows resolved in-program non-module scripts (e.g. side-effect
 * `import './setup'` whose file has no exports and therefore no module symbol) so both warm-worker
 * refreshes and trace recording see their transitive `/// <reference>` and import dependencies.
 */
export const walkImportClosure = (
  typescript: DocgenTypeScript,
  program: RefreshedProgram,
  entryFiles: readonly ts.SourceFile[],
  known?: ReadonlySet<string>,
  host?: Pick<RefreshHost, 'resolve' | 'inProgram'>
): ImportClosureWalk => {
  const checker = program.getTypeChecker();
  const inProgram =
    host?.inProgram?.bind(host) ?? ((fileName: string) => !!program.getSourceFile(fileName));
  const edges = new Map<string, FileImportEdges>();
  const queue = [...entryFiles];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (edges.has(file.fileName) || known?.has(file.fileName) || isInNodeModules(file.fileName)) {
      continue;
    }
    const fileEdges = getFileImportEdges(typescript, program, checker, file);
    edges.set(file.fileName, fileEdges);
    for (const target of fileEdges.targets) {
      if (!edges.has(target.fileName) && !known?.has(target.fileName)) {
        queue.push(target);
      }
    }
    if (host && fileEdges.unresolved.length > 0) {
      for (const specifier of fileEdges.unresolved) {
        if (isBundlerResourceQuery(specifier.text)) {
          continue;
        }
        const resolved = host.resolve(specifier, file);
        if (resolved && !isInNodeModules(resolved) && inProgram(resolved)) {
          const scriptTarget = program.getSourceFile(resolved);
          if (
            scriptTarget &&
            !edges.has(scriptTarget.fileName) &&
            !known?.has(scriptTarget.fileName)
          ) {
            queue.push(scriptTarget);
          }
        }
      }
    }
  }
  return { files: [...edges.keys()], edges };
};

/**
 * List `entryFiles` and the files they import, re-export, or reference via `import()` types,
 * `import x = require()`, or triple-slash `/// <reference path="..." />`, directly or through
 * each other.
 *
 * `node_modules` is the boundary: a dependency's sources do not change under a running dev server.
 */
export const importClosure = (
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  entryFiles: readonly ts.SourceFile[],
  /** Files to leave out, with what only they import. */
  known?: ReadonlySet<string>,
  program?: Pick<RefreshedProgram, 'getSourceFile'>
): string[] => {
  const closure = new Set<string>();
  const queue = [...entryFiles];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (closure.has(file.fileName) || known?.has(file.fileName) || isInNodeModules(file.fileName)) {
      continue;
    }
    closure.add(file.fileName);
    for (const specifier of moduleSpecifiers(typescript, file)) {
      queue.push(...importedFiles(typescript, checker, specifier));
    }
    if (program) {
      queue.push(...referencedFiles(program, file));
    }
  }
  return [...closure];
};

/** Explicit project metadata exposed by a {@link RefreshHost} for docgen freshness tracing. */
export interface RefreshHostProjectInfo {
  /** Configured tsconfig path, when this project comes from a tsconfig file. */
  readonly configFileName?: string;
  /** File names included by this project's tsconfig (`commandLine.fileNames`). */
  getFileNames(): readonly string[];
  /**
   * File names in this tsconfig that its owning manager actually assigns to this project
   * (excluding files owned by a closer nested tsconfig or higher-priority project reference).
   * Defaults to {@link getFileNames}.
   */
  getOwnedFileNames?(): readonly string[];
}

/** What {@link refreshImports} needs from a project. */
export interface RefreshHost {
  /** The current program: a new one after `ensureFresh` or `retry` changed something. */
  getProgram(): RefreshedProgram | undefined;
  /** Reads again the files whose text on disk changed. True when one did. */
  ensureFresh(fileNames: string[]): boolean;
  /** The file an import finds on disk now. */
  resolve(specifier: ts.StringLiteral, file: ts.SourceFile): string | undefined;
  /** Makes the next program resolve the imports of `importers`, which now find `found`. */
  retry(importers: string[], found: string[]): void;
  /** The files on disk that the program did not take after a retry. They are not retried again. */
  refused: Set<string>;
  /** Whether the program holds a file in a way an import can see. Defaults to holding it. */
  inProgram?(fileName: string): boolean;
  /** Maps a virtual program file name (e.g. Svelte's `.svelte.ts`) back to its real path on disk. */
  toDiskPath?(fileName: string): string;
  /** Returns the disk mtime recorded when the program read `fileName`, if tracked by the host. */
  getTrackedMtime?(fileName: string): number | undefined;
  /** Optional project metadata for docgen caching and per-tsconfig sweeping. */
  projectInfo?: RefreshHostProjectInfo;
}

/** The slice of a program {@link refreshImports} reads. */
export interface RefreshedProgram {
  getSourceFile(fileName: string): ts.SourceFile | undefined;
  getTypeChecker(): DocgenTypeChecker;
}

/** The {@link RefreshHost} of a project that builds its programs with a language service. */
export const createLanguageServiceRefreshHost = (
  typescript: typeof ts,
  service: ts.LanguageService,
  files: {
    ensureFresh(fileNames: string[]): boolean;
    invalidateResolutions(fileNames: string[]): void;
    getTrackedMtime?(fileName: string): number | undefined;
  },
  getOptions: () => ts.CompilerOptions,
  projectInfo?: RefreshHostProjectInfo
): RefreshHost => ({
  getProgram: () => service.getProgram(),
  ensureFresh: (fileNames) => files.ensureFresh(fileNames),
  resolve: (specifier, file) =>
    typescript.resolveModuleName(
      specifier.text,
      file.fileName,
      getOptions(),
      typescript.sys,
      undefined,
      undefined,
      service.getProgram()?.getModeForUsageLocation(file, specifier)
    ).resolvedModule?.resolvedFileName,
  retry: (importers) => files.invalidateResolutions(importers),
  refused: new Set(),
  ...(files.getTrackedMtime
    ? { getTrackedMtime: (fileName) => files.getTrackedMtime!(fileName) }
    : {}),
  ...(projectInfo ? { projectInfo } : {}),
});

/**
 * The files that the components of one call found to be as on disk, by project. Make one for the
 * components that a call asks for together, and pass it to every {@link refreshImports} of the
 * call.
 */
export type ComparedFiles = Map<object, Set<string>>;

/**
 * Make a program current for a docs request. Every file that `entryFileNames` import, directly or
 * through each other, is compared with the disk, and an import that failed but finds a file now is
 * resolved again. An edit or a created file can bring more files into reach, so it looks up to
 * three times.
 *
 * Checking every file of the program instead costs one stat per project file per request.
 *
 * With `compared`, a file is compared once for the components of a call, however many of them
 * reach it: the stories of a library import the same files through its barrels. `project` is what
 * the files are compared for, the same object on every call.
 */
export const refreshImports = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  entryFileNames: readonly string[],
  compared?: ComparedFiles,
  project: object = host
): void => {
  const comparedForProject = compared && (compared.get(project) ?? new Set<string>());
  if (comparedForProject) {
    compared.set(project, comparedForProject);
  }
  for (let pass = 0; pass < 3; pass++) {
    const program = host.getProgram();
    if (!program) {
      return;
    }
    const ambientFiles = getLocalAmbientDeclarationFiles(host.projectInfo?.getFileNames());
    const walkRoots =
      ambientFiles.length > 0 ? [...entryFileNames, ...ambientFiles] : entryFileNames;
    const walk = walkImportClosure(
      typescript,
      program,
      walkRoots.flatMap(
        (fileName) =>
          program.getSourceFile(fileName) ?? program.getSourceFile(slash(fileName)) ?? []
      ),
      comparedForProject,
      host
    );
    if (!host.ensureFresh(walk.files) && !retryFailedImports(typescript, host, program, walk)) {
      // Only now are they as on disk: a pass that changed something looks again.
      walk.files.forEach((fileName) => comparedForProject?.add(fileName));
      recordImportTrace(typescript, host, program, entryFileNames, project, walk);
      return;
    }
  }
};

// Retries the unresolved imports from `walk` that find a file on disk the program lacks now.
const retryFailedImports = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  program: RefreshedProgram,
  walk: ImportClosureWalk
): boolean => {
  const inProgram =
    host.inProgram?.bind(host) ?? ((fileName) => !!host.getProgram()?.getSourceFile(fileName));
  const found: Array<{ importer: string; specifier: string; resolved: string }> = [];
  for (const [fileName, edges] of walk.edges) {
    if (edges.unresolved.length === 0) {
      continue;
    }
    const file = program.getSourceFile(fileName);
    if (!file) {
      continue;
    }
    for (const specifier of edges.unresolved) {
      if (isBundlerResourceQuery(specifier.text)) {
        continue;
      }
      const resolved = host.resolve(specifier, file);
      // `node_modules` is the boundary, as in `importClosure`: an untyped package stays untyped.
      if (
        resolved &&
        !isInNodeModules(resolved) &&
        !inProgram(resolved) &&
        !host.refused.has(resolved)
      ) {
        found.push({ importer: file.fileName, specifier: specifier.text, resolved });
      }
    }
  }
  if (found.length === 0) {
    return false;
  }
  host.retry(
    [...new Set(found.map(({ importer }) => importer))],
    found.map(({ resolved }) => resolved)
  );
  const retried = host.getProgram();
  for (const { importer, specifier, resolved } of found) {
    const file = retried?.getSourceFile(importer);
    if (
      !inProgram(resolved) &&
      (!retried ||
        !file ||
        getFileImportEdges(typescript, retried, retried.getTypeChecker(), file).unresolved.some(
          ({ text }) => text === specifier
        ))
    ) {
      // Such as a `.js` file without `allowJs`: every file that imports it would retry in vain.
      host.refused.add(resolved);
    }
  }
  return true;
};
