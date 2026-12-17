import { statSync } from 'node:fs';

import {
  getActiveDocgenTrace,
  getTsconfigExtendsChain,
  isInNodeModules,
  slash,
} from 'storybook/internal/common';
import { dirname, resolve } from 'pathe';

import type ts from 'typescript';

import type { DocgenTypeChecker, DocgenTypeScript } from './docgen-typescript.ts';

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

const fileSpecifiersCache = new WeakMap<ts.SourceFile, ts.Expression[]>();

// The module specifiers of a file: `import … from`, `export … from`, `import x = require(…)`,
// and `import('…').Type` type nodes. Cached per immutable `SourceFile`.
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
  // Only walk the full AST when the source text actually contains an `import(` type expression.
  if (file.text.includes('import(')) {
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
  }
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

/** Explicit project metadata exposed by a {@link RefreshHost} for docgen freshness tracing. */
export interface RefreshHostProjectInfo {
  /** Configured tsconfig path, when this project comes from a tsconfig file. */
  readonly configFileName?: string;
  /** File names included by this project's tsconfig (`commandLine.fileNames`). */
  getFileNames(): readonly string[];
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
    const closure = importClosure(
      typescript,
      program.getTypeChecker(),
      entryFileNames.flatMap((fileName) => program.getSourceFile(fileName) ?? []),
      comparedForProject,
      program
    );
    if (!host.ensureFresh(closure) && !retryFailedImports(typescript, host, program, closure)) {
      // Only now are they as on disk: a pass that changed something looks again.
      closure.forEach((fileName) => comparedForProject?.add(fileName));
      recordImportTrace(typescript, host, program, entryFileNames, project);
      return;
    }
  }
};

// Retries the imports of `closure` that found no file but find one on disk the program lacks now.
const retryFailedImports = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  program: RefreshedProgram,
  closure: string[]
): boolean => {
  const failedImports = (file: ts.SourceFile, checker: DocgenTypeChecker) =>
    moduleSpecifiers(typescript, file)
      .filter((specifier) => typescript.isStringLiteral(specifier))
      .filter((specifier) => importedFiles(typescript, checker, specifier).length === 0);
  const inProgram =
    host.inProgram?.bind(host) ?? ((fileName) => !!host.getProgram()?.getSourceFile(fileName));
  const checker = program.getTypeChecker();
  const found = closure
    .flatMap((fileName) => program.getSourceFile(fileName) ?? [])
    .flatMap((file) =>
      failedImports(file, checker).flatMap((specifier) => {
        const resolved = host.resolve(specifier, file);
        // `node_modules` is the boundary, as in `importClosure`: an untyped package stays untyped.
        return resolved &&
          !isInNodeModules(resolved) &&
          !inProgram(resolved) &&
          !host.refused.has(resolved)
          ? [{ importer: file.fileName, specifier: specifier.text, resolved }]
          : [];
      })
    );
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
      !retried ||
      !file ||
      failedImports(file, retried.getTypeChecker()).some(({ text }) => text === specifier)
    ) {
      // Such as a `.js` file without `allowJs`: every file that imports it would retry in vain.
      host.refused.add(resolved);
    }
  }
  return true;
};

// Bundler resource queries (`?raw`, `?url`, `?inline`, `?worker`, etc.) are never resolved by
// TypeScript's module resolver to local TS/JS files; ignoring them avoids marking stories with
// Vite/Webpack asset imports (e.g. `*.handlebars?raw`) as uncacheable.
const BUNDLER_RESOURCE_QUERY = /\?/;

const NON_CODE_ASSET_EXTENSION =
  /\.(?:css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|eot|otf|mp4|webm|ogg|mp3|wav|json|mdx?|txt|csv|xml|html|handlebars|hbs|ya?ml|toml|wasm|graphql|gql)$/i;

const COMPONENT_WILDCARD_EXTENSION = /\.(?:vue|svelte)$/i;

const LOCAL_AMBIENT_DECLARATION = /\.d\.[cm]?ts$/i;

interface DiskStatInfo {
  mtimeMs: number | undefined;
  size?: number;
  mtimeDateMs?: number;
}

const statDisk = (fileName: string): DiskStatInfo => {
  const stats = statSync(fileName, { throwIfNoEntry: false });
  return stats
    ? { mtimeMs: stats.mtimeMs, size: stats.size, mtimeDateMs: stats.mtime.valueOf() }
    : { mtimeMs: undefined };
};

const mtimeMatches = (tracked: number, info: DiskStatInfo): boolean =>
  tracked === info.mtimeMs || tracked === info.mtimeDateMs;

const isMissingLocalCodeImport = (
  specifier: ts.StringLiteral,
  file: ts.SourceFile,
  checker: DocgenTypeChecker,
  host: RefreshHost
): boolean => {
  const text = specifier.text;
  if (BUNDLER_RESOURCE_QUERY.test(text) || NON_CODE_ASSET_EXTENSION.test(text)) {
    return false;
  }
  if (!COMPONENT_WILDCARD_EXTENSION.test(text) && checker.getSymbolAtLocation(specifier)) {
    return false;
  }
  const resolved = host.resolve(specifier, file);
  if (resolved && (isInNodeModules(resolved) || host.refused.has(resolved))) {
    return false;
  }
  return true;
};

interface ResolvedFileEdges {
  targets: ts.SourceFile[];
  imports: string[];
  hasMissingImport: boolean;
}

// Per-program cache of resolved file edges so a barrel reached by 1,500 components is only
// resolved once per program (O(N) instead of O(N^2)) while remaining isolated per project/program.
const programEdgesCache = new WeakMap<RefreshedProgram, Map<string, ResolvedFileEdges>>();
const batchDiskStatsCache = new WeakMap<object, Map<string, DiskStatInfo>>();
// Tracks projects where at least one file in the current batch was uncacheable (missing import or
// mid-extraction mtime change). When absent, any node already recorded in `projectTrace.files`
// during this batch has a completely recorded, clean subgraph and needs no re-walk.
const batchUncacheableProjects = new WeakMap<object, WeakSet<object>>();

const getResolvedFileEdges = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  program: RefreshedProgram,
  checker: DocgenTypeChecker,
  file: ts.SourceFile,
  toDisk: (fileName: string) => string
): ResolvedFileEdges => {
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
  const imports = new Set<string>();
  let hasMissingImport = false;

  for (const specifier of moduleSpecifiers(typescript, file)) {
    const resolvedFiles = importedFiles(typescript, checker, specifier);
    if (resolvedFiles.length > 0) {
      for (const target of resolvedFiles) {
        const targetDisk = toDisk(target.fileName);
        if (!isInNodeModules(targetDisk)) {
          imports.add(targetDisk);
          targets.push(target);
        }
      }
    } else if (
      typescript.isStringLiteral(specifier) &&
      isMissingLocalCodeImport(specifier, file, checker, host)
    ) {
      hasMissingImport = true;
    }
  }
  for (const refTarget of referencedFiles(program, file)) {
    const targetDisk = toDisk(refTarget.fileName);
    if (!isInNodeModules(targetDisk)) {
      imports.add(targetDisk);
      targets.push(refTarget);
    }
  }

  const edges: ResolvedFileEdges = { targets, imports: [...imports], hasMissingImport };
  cache.set(file.fileName, edges);
  return edges;
};

// Records this input's project-scoped dependency graph into the active worker batch trace so the
// main-thread docgen store can check freshness without a live TypeScript program.
const recordImportTrace = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  program: RefreshedProgram,
  entryFileNames: readonly string[],
  project: object
): void => {
  const trace = getActiveDocgenTrace();
  if (!trace) {
    return;
  }
  let diskStats = batchDiskStatsCache.get(trace.batch);
  if (!diskStats) {
    diskStats = new Map();
    batchDiskStatsCache.set(trace.batch, diskStats);
  }
  const getStat = (diskPath: string): DiskStatInfo => {
    let info = diskStats.get(diskPath);
    if (!info) {
      info = statDisk(diskPath);
      diskStats.set(diskPath, info);
    }
    return info;
  };
  const toDisk = (fileName: string) =>
    slash(host.toDiskPath ? host.toDiskPath(fileName) : fileName);

  let projectTrace = trace.batch.projects.get(project);
  if (!projectTrace) {
    const tsconfig = host.projectInfo?.configFileName
      ? slash(host.projectInfo.configFileName)
      : undefined;
    const fileNames = host.projectInfo?.getFileNames().map(slash);
    projectTrace = {
      ...(tsconfig ? { tsconfig } : {}),
      ...(fileNames ? { fileNames } : {}),
      files: new Map(),
    };
    trace.batch.projects.set(project, projectTrace);
  }

  let inputRoots = trace.input.rootsByProject.get(project);
  if (!inputRoots) {
    inputRoots = new Set<string>();
    trace.input.rootsByProject.set(project, inputRoots);
  }

  const recordLeafRoot = (diskPath: string, programFileName?: string): void => {
    if (isInNodeModules(diskPath)) {
      return;
    }
    inputRoots.add(diskPath);
    const info = getStat(diskPath);
    if (programFileName && host.getTrackedMtime) {
      const tracked = host.getTrackedMtime(programFileName);
      if (tracked !== undefined && !mtimeMatches(tracked, info)) {
        trace.input.uncacheable = true;
      }
    }
    if (!projectTrace.files.has(diskPath)) {
      projectTrace.files.set(diskPath, {
        mtimeMs: info.mtimeMs,
        ...(info.size !== undefined ? { size: info.size } : {}),
        imports: [],
      });
    }
  };

  if (projectTrace.tsconfig) {
    const tsconfig = projectTrace.tsconfig;
    trace.input.tsconfigs.add(tsconfig);
    let chain = trace.batch.tsconfigChains.get(tsconfig);
    if (!chain) {
      chain = getTsconfigExtendsChain(tsconfig).map(slash);
      if (!chain.includes(tsconfig)) {
        chain.push(tsconfig);
      }
      trace.batch.tsconfigChains.set(tsconfig, chain);
    }
    for (const configFile of chain) {
      recordLeafRoot(configFile);
    }
  }

  // Include local ambient declaration files (`.d.ts` outside `node_modules`) in the project's
  // roots so edits to global types or module augmentations invalidate cached payloads.
  const ambientFiles = projectTrace.fileNames
    ? projectTrace.fileNames.filter(
        (fileName) => LOCAL_AMBIENT_DECLARATION.test(fileName) && !isInNodeModules(fileName)
      )
    : [];

  const allEntryFiles = [...entryFileNames, ...ambientFiles];
  for (const entryFile of allEntryFiles) {
    const diskPath = toDisk(entryFile);
    if (!isInNodeModules(diskPath)) {
      inputRoots.add(diskPath);
    }
  }

  let uncacheableProjects = batchUncacheableProjects.get(trace.batch);
  if (!uncacheableProjects) {
    uncacheableProjects = new WeakSet();
    batchUncacheableProjects.set(trace.batch, uncacheableProjects);
  }
  const checker = program.getTypeChecker();
  const queue = allEntryFiles.flatMap((fileName) => program.getSourceFile(fileName) ?? []);
  const seen = new Set<string>();
  while (queue.length > 0) {
    const file = queue.pop()!;
    const diskPath = toDisk(file.fileName);
    if (seen.has(diskPath) || isInNodeModules(diskPath)) {
      continue;
    }
    seen.add(diskPath);

    const alreadyInProject = projectTrace.files.has(diskPath);
    if (alreadyInProject && !uncacheableProjects.has(project)) {
      // Every node reachable from `diskPath` was already recorded into `projectTrace.files` and
      // verified clean during this batch — skip re-walking shared barrel subgraphs.
      continue;
    }

    const edges = getResolvedFileEdges(typescript, host, program, checker, file, toDisk);
    if (edges.hasMissingImport) {
      trace.input.uncacheable = true;
      uncacheableProjects.add(project);
    }

    const info = getStat(diskPath);
    if (host.getTrackedMtime) {
      const tracked = host.getTrackedMtime(file.fileName);
      if (tracked !== undefined && !mtimeMatches(tracked, info)) {
        trace.input.uncacheable = true;
        uncacheableProjects.add(project);
      }
    }

    if (!alreadyInProject) {
      projectTrace.files.set(diskPath, {
        mtimeMs: info.mtimeMs,
        ...(info.size !== undefined ? { size: info.size } : {}),
        imports: edges.imports,
      });
    }

    for (const target of edges.targets) {
      const targetDisk = toDisk(target.fileName);
      if (!isInNodeModules(targetDisk) && !seen.has(targetDisk)) {
        queue.push(target);
      }
    }
  }

  for (const entryFile of allEntryFiles) {
    recordLeafRoot(toDisk(entryFile), entryFile);
  }
};
