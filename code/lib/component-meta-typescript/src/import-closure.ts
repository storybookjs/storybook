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

/**
 * Retry the imports of `files` that found no file but find one on disk the program lacks now. An
 * import that still finds no file after the retry goes into `refused`, and stays there.
 */
export const retryImportsOfCreatedFiles = (
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  files: readonly ts.SourceFile[],
  options: {
    resolve: (specifier: ts.StringLiteral, file: ts.SourceFile) => string | undefined;
    inProgram: (fileName: string) => boolean;
    retry: (importers: string[], found: string[]) => void;
    /** The program after the retry. */
    program: () => RetriedProgram | undefined;
    refused: Set<string>;
  }
): boolean => {
  const failedImports = (file: ts.SourceFile, fileChecker: DocgenTypeChecker) =>
    file.statements.flatMap((statement) => {
      const specifier =
        typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)
          ? statement.moduleSpecifier
          : undefined;
      // A wildcard such as `declare module '*.vue'` answers an import whose file is missing.
      const declarations =
        specifier && typescript.isStringLiteral(specifier)
          ? (fileChecker.getSymbolAtLocation(specifier)?.declarations ?? [])
          : undefined;
      return declarations &&
        !declarations.some((declaration) => typescript.isSourceFile(declaration))
        ? [specifier as ts.StringLiteral]
        : [];
    });
  const found = files.flatMap((file) =>
    failedImports(file, checker).flatMap((specifier) => {
      const resolved = options.resolve(specifier, file);
      const key = `${file.fileName}\n${specifier.text}\n${resolved}`;
      // `node_modules` is the boundary, as in `importClosure`: an untyped package stays untyped.
      return resolved &&
        !isInNodeModules(resolved) &&
        !options.inProgram(resolved) &&
        !options.refused.has(key)
        ? [{ importer: file.fileName, specifier: specifier.text, resolved, key }]
        : [];
    })
  );
  if (found.length === 0) {
    return false;
  }
  options.retry(
    [...new Set(found.map(({ importer }) => importer))],
    found.map(({ resolved }) => resolved)
  );
  const program = options.program();
  for (const { importer, specifier, key } of found) {
    const file = program?.getSourceFile(importer);
    if (
      !program ||
      !file ||
      failedImports(file, program.getTypeChecker()).some(({ text }) => text === specifier)
    ) {
      options.refused.add(key);
    }
  }
  return true;
};

/** The slice of a program {@link retryImportsOfCreatedFiles} reads after the retry. */
export interface RetriedProgram {
  getSourceFile(fileName: string): ts.SourceFile | undefined;
  getTypeChecker(): DocgenTypeChecker;
}
