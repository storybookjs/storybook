import { isInNodeModules } from 'storybook/internal/common';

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
  entryFiles: readonly ts.SourceFile[]
): string[] => {
  const closure = new Set<string>();
  const queue = [...entryFiles];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (closure.has(file.fileName) || isInNodeModules(file.fileName)) {
      continue;
    }
    closure.add(file.fileName);
    for (const statement of file.statements) {
      const specifier =
        typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)
          ? statement.moduleSpecifier
          : undefined;
      if (!specifier) {
        continue;
      }
      for (const declaration of checker.getSymbolAtLocation(specifier)?.declarations ?? []) {
        if (typescript.isSourceFile(declaration)) {
          queue.push(declaration);
        }
      }
    }
  }
  return [...closure];
};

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
  /** The imports that still found no file after a retry. They are not retried again. */
  refused: Set<string>;
  /** Whether the program holds a file in a way an import can see. Defaults to holding it. */
  inProgram?(fileName: string): boolean;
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
 * Make a program current for a docs request. Every file that `entryFileNames` import, directly or
 * through each other, is compared with the disk, and an import that failed but finds a file now is
 * resolved again. An edit or a created file can bring more files into reach, so it looks up to
 * three times.
 *
 * Checking every file of the program instead costs one stat per project file per request.
 */
export const refreshImports = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  entryFileNames: readonly string[]
): void => {
  for (let pass = 0; pass < 3; pass++) {
    const program = host.getProgram();
    if (!program) {
      return;
    }
    const closure = importClosure(
      typescript,
      program.getTypeChecker(),
      entryFileNames.flatMap((fileName) => program.getSourceFile(fileName) ?? [])
    );
    if (!host.ensureFresh(closure) && !retryFailedImports(typescript, host, program, closure)) {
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
    file.statements.flatMap((statement) => {
      const specifier =
        typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)
          ? statement.moduleSpecifier
          : undefined;
      if (!specifier || !typescript.isStringLiteral(specifier)) {
        return [];
      }
      // A wildcard such as `declare module '*.vue'` answers an import whose file is missing.
      const declarations = checker.getSymbolAtLocation(specifier)?.declarations ?? [];
      return declarations.some((declaration) => typescript.isSourceFile(declaration))
        ? []
        : [specifier];
    });
  const inProgram =
    host.inProgram?.bind(host) ?? ((fileName) => !!host.getProgram()?.getSourceFile(fileName));
  const checker = program.getTypeChecker();
  const found = closure
    .flatMap((fileName) => program.getSourceFile(fileName) ?? [])
    .flatMap((file) =>
      failedImports(file, checker).flatMap((specifier) => {
        const resolved = host.resolve(specifier, file);
        const key = `${file.fileName}\n${specifier.text}\n${resolved}`;
        // `node_modules` is the boundary, as in `importClosure`: an untyped package stays untyped.
        return resolved &&
          !isInNodeModules(resolved) &&
          !inProgram(resolved) &&
          !host.refused.has(key)
          ? [{ importer: file.fileName, specifier: specifier.text, resolved, key }]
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
  for (const { importer, specifier, key } of found) {
    const file = retried?.getSourceFile(importer);
    if (
      !retried ||
      !file ||
      failedImports(file, retried.getTypeChecker()).some(({ text }) => text === specifier)
    ) {
      host.refused.add(key);
    }
  }
  return true;
};
