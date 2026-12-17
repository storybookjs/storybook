import { statSync } from 'node:fs';

import { getActiveDocgenTrace, isInNodeModules, slash } from 'storybook/internal/common';

import type ts from 'typescript';

import type { DocgenTypeChecker, DocgenTypeScript } from './docgen-typescript.ts';

/**
 * List `entryFiles` and the files they import or re-export, directly or through each other.
 *
 * Only `import … from` and `export … from` are followed, so files reached through `import()`
 * types, `import x = require()`, triple-slash references or ambient declarations are left out.
 *
 * `node_modules` is the boundary: a dependency's sources do not change under a running dev server.
 */
export const importClosure = (
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  entryFiles: readonly ts.SourceFile[],
  /** Files to leave out, with what only they import. */
  known?: ReadonlySet<string>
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
  }
  return [...closure];
};

// The specifiers of the `import … from` and `export … from` statements of a file.
const moduleSpecifiers = (typescript: DocgenTypeScript, file: ts.SourceFile): ts.Expression[] =>
  file.statements.flatMap((statement) =>
    (typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)) &&
    statement.moduleSpecifier
      ? [statement.moduleSpecifier]
      : []
  );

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
  },
  getOptions: () => ts.CompilerOptions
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
      comparedForProject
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

const NON_CODE_ASSET_EXTENSION =
  /\.(?:css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|eot|otf|mp4|webm|ogg|mp3|wav|json|mdx?|txt|csv|xml|html|wasm|graphql|gql)(?:\?.*)?$/i;

const COMPONENT_WILDCARD_EXTENSION = /\.(?:vue|svelte)$/i;

const statMtime = (fileName: string): number | undefined =>
  statSync(fileName, { throwIfNoEntry: false })?.mtimeMs;

const isMissingLocalCodeImport = (
  specifier: ts.StringLiteral,
  file: ts.SourceFile,
  checker: DocgenTypeChecker,
  host: RefreshHost
): boolean => {
  const text = specifier.text;
  if (NON_CODE_ASSET_EXTENSION.test(text)) {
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

// Records the component's entry files, tsconfig file list, and deduplicated local import graph into
// the active worker batch trace so the main-thread docgen store can check freshness without a live
// TypeScript program. No-op outside a traced worker extraction.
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
  const toDisk = (fileName: string) =>
    slash(host.toDiskPath ? host.toDiskPath(fileName) : fileName);
  const projectInfo = project as {
    configFileName?: string;
    getCommandLine?: () => { fileNames?: string[] };
  };
  const tsconfig = projectInfo.configFileName ? slash(projectInfo.configFileName) : undefined;
  if (tsconfig) {
    trace.input.tsconfig ??= tsconfig;
    trace.input.entryFiles.add(tsconfig);
    if (!trace.batch.files.has(tsconfig)) {
      trace.batch.files.set(tsconfig, { mtimeMs: statMtime(tsconfig), imports: [] });
    }
    if (!trace.batch.projects.has(tsconfig)) {
      const fileNames = projectInfo.getCommandLine?.()?.fileNames;
      if (fileNames) {
        trace.batch.projects.set(tsconfig, fileNames.map(slash));
      }
    }
  }

  for (const entryFile of entryFileNames) {
    const diskPath = toDisk(entryFile);
    if (!isInNodeModules(diskPath)) {
      trace.input.entryFiles.add(diskPath);
    }
  }

  const checker = program.getTypeChecker();
  const queue = entryFileNames.flatMap((fileName) => program.getSourceFile(fileName) ?? []);
  const seen = new Set<string>();
  while (queue.length > 0) {
    const file = queue.pop()!;
    const diskPath = toDisk(file.fileName);
    if (seen.has(diskPath) || isInNodeModules(diskPath) || trace.batch.files.has(diskPath)) {
      continue;
    }
    seen.add(diskPath);
    const directImports = new Set<string>();
    let hasMissingImport = false;
    for (const specifier of moduleSpecifiers(typescript, file)) {
      const resolvedFiles = importedFiles(typescript, checker, specifier);
      if (resolvedFiles.length > 0) {
        for (const target of resolvedFiles) {
          const targetDisk = toDisk(target.fileName);
          if (!isInNodeModules(targetDisk)) {
            directImports.add(targetDisk);
            queue.push(target);
          }
        }
      } else if (
        typescript.isStringLiteral(specifier) &&
        isMissingLocalCodeImport(specifier, file, checker, host)
      ) {
        hasMissingImport = true;
      }
    }
    trace.batch.files.set(diskPath, {
      mtimeMs: statMtime(diskPath),
      imports: [...directImports],
      ...(hasMissingImport ? { hasMissingImport: true } : {}),
    });
  }

  for (const entryFile of entryFileNames) {
    const diskPath = toDisk(entryFile);
    if (!isInNodeModules(diskPath) && !trace.batch.files.has(diskPath)) {
      trace.batch.files.set(diskPath, { mtimeMs: statMtime(diskPath), imports: [] });
    }
  }
};
