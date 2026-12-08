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
 * Retry the imports of `files` that found no module but find a file on disk the program lacks now.
 * An import whose file the program still lacks after the retry goes into `refused`, and stays there.
 */
export const retryImportsOfCreatedFiles = (
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  files: readonly ts.SourceFile[],
  options: {
    resolve: (specifier: ts.StringLiteral, file: ts.SourceFile) => string | undefined;
    inProgram: (fileName: string) => boolean;
    retry: (importers: string[], found: string[]) => void;
    refused: Set<string>;
  }
): boolean => {
  const found = files.flatMap((file) =>
    file.statements.flatMap((statement) => {
      const specifier =
        typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)
          ? statement.moduleSpecifier
          : undefined;
      if (
        !specifier ||
        !typescript.isStringLiteral(specifier) ||
        checker.getSymbolAtLocation(specifier)
      ) {
        return [];
      }
      const resolved = options.resolve(specifier, file);
      const key = `${file.fileName}\n${specifier.text}\n${resolved}`;
      return resolved && !options.inProgram(resolved) && !options.refused.has(key)
        ? [{ importer: file.fileName, resolved, key }]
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
  for (const { resolved, key } of found) {
    if (!options.inProgram(resolved)) {
      options.refused.add(key);
    }
  }
  return true;
};
