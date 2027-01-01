import { existsSync } from 'node:fs';
import { isBuiltin } from 'node:module';

import { isInNodeModules } from 'storybook/internal/common';

import { dirname, join, resolve } from 'pathe';
import type ts from 'typescript';

import type { DocgenTypeChecker, DocgenTypeScript } from './docgen-typescript.ts';

/**
 * List `entryFiles` and the files they import or re-export, directly or through each other.
 *
 * `import … from`, `export … from`, `import()` types and `/// <reference path>` are followed, so
 * files reached through `import x = require()` or ambient declarations are left out.
 *
 * `node_modules` is the boundary: a dependency's sources do not change under a running dev server.
 */
export const importClosure = (
  typescript: DocgenTypeScript,
  program: RefreshedProgram,
  entryFiles: readonly ts.SourceFile[],
  /** Files to leave out, with what only they import. */
  known?: ReadonlySet<string>
): string[] => {
  const checker = program.getTypeChecker();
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
    for (const { fileName } of file.referencedFiles) {
      const referenced = program.getSourceFile(resolve(dirname(file.fileName), fileName));
      if (referenced) {
        queue.push(referenced);
      }
    }
  }
  return [...closure];
};

// The specifiers of the `import … from` and `export … from` statements and the `import()` types of a
// file.
const moduleSpecifiers = (
  typescript: DocgenTypeScript,
  file: ts.SourceFile
): ts.StringLiteral[] => {
  const specifiers: ts.Expression[] = file.statements.flatMap((statement) =>
    (typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)) &&
    statement.moduleSpecifier
      ? [statement.moduleSpecifier]
      : []
  );
  const collectImportTypes = (node: ts.Node): void => {
    if (typescript.isImportTypeNode(node) && typescript.isLiteralTypeNode(node.argument)) {
      specifiers.push(node.argument.literal as ts.Expression);
    }
    const { jsDoc, moduleSpecifier } = node as ts.Node & {
      jsDoc?: readonly ts.Node[];
      moduleSpecifier?: ts.Expression;
    };
    // `forEachChild` leaves out JSDoc, where JavaScript writes its types. An `@import` tag has a
    // module specifier, as the statements above have.
    if (moduleSpecifier && !specifiers.includes(moduleSpecifier)) {
      specifiers.push(moduleSpecifier);
    }
    jsDoc?.forEach(collectImportTypes);
    typescript.forEachChild(node, collectImportTypes);
  };
  if (/\bimport\s*\(|@import\b/.test(file.text)) {
    collectImportTypes(file);
  }
  return specifiers.filter((specifier) => typescript.isStringLiteral(specifier));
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
 * The files that the components of one call found to be as on disk, by project, and where their
 * imports that find no file looked. Make one for the components that a call asks for together, and
 * pass it to every {@link refreshImports} of the call.
 */
export type ComparedFiles = Map<object, Set<string>>;

/** Records that the files `project` read in this call are not all known, as a path no disk has. */
export const markIncomplete = (compared: ComparedFiles | undefined, project: object): void => {
  compared?.set(project, new Set([...(compared.get(project) ?? []), '']));
};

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
      break;
    }
    const closure = importClosure(
      typescript,
      program,
      entryFileNames.flatMap((fileName) => program.getSourceFile(fileName) ?? []),
      comparedForProject
    );
    if (host.ensureFresh(closure)) {
      continue;
    }
    const failed = failedImports(typescript, host, program, closure);
    if (!retryFailedImports(typescript, host, failed)) {
      // Only now are they as on disk: a pass that changed something looks again.
      closure.forEach((fileName) => comparedForProject?.add(fileName));
      failed.forEach(({ missing }) => missing.forEach((path) => comparedForProject?.add(path)));
      return;
    }
  }
  markIncomplete(compared, project);
};

interface FailedImport {
  importer: string;
  specifier: string;
  /** The file it finds on disk now. */
  resolved?: string;
  /** Where it looked, when a file created there can change the types. */
  missing: string[];
}

const failedSpecifiers = (
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  file: ts.SourceFile
) =>
  moduleSpecifiers(typescript, file).filter(
    (specifier) => importedFiles(typescript, checker, specifier).length === 0
  );

// The imports of `closure` that found no file.
const failedImports = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  program: RefreshedProgram,
  closure: string[]
): FailedImport[] => {
  const checker = program.getTypeChecker();
  return closure
    .flatMap((fileName) => program.getSourceFile(fileName) ?? [])
    .flatMap((file) =>
      failedSpecifiers(typescript, checker, file).map((specifier) => {
        const resolved = host.resolve(specifier, file);
        const declared = checker.getSymbolAtLocation(specifier) !== undefined;
        return {
          importer: file.fileName,
          specifier: specifier.text,
          resolved,
          missing: resolved ? [] : missingPaths(specifier.text, file.fileName, declared),
        };
      })
    );
};

// The folder in which a relative import looks, and the one it names, for an index file. An import that is no installed package, asset or
// declared module may be an alias, whose folder is not known: it gives a path that is not on disk.
const missingPaths = (specifier: string, importer: string, declared: boolean): string[] => {
  const name = specifier.replace(/\?.*$/, '');
  const path = resolve(dirname(importer), name);
  if (name.startsWith('.')) {
    return existsSync(path) ? [dirname(path), path] : [dirname(path)];
  }
  // A wildcard such as `declare module '*.vue'` declares a component whose file is missing too.
  const isDeclared = declared && !/\.(?:[cm]?tsx?|vue|svelte)$/.test(name);
  return isDeclared || isBuiltin(name) || isAsset(name) || isInstalled(name, dirname(importer))
    ? []
    : [path];
};

// Only known ones: `@app/size.types` can name a TypeScript file.
const isAsset = (name: string) =>
  /\.(?:css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm|mp3|mdx?|json)$/i.test(
    name
  );

const isInstalled = (name: string, directory: string): boolean => {
  const packageName = name
    .split('/')
    .slice(0, name.startsWith('@') ? 2 : 1)
    .join('/');
  for (let current = directory; ; current = dirname(current)) {
    if (existsSync(join(current, 'node_modules', packageName))) {
      return true;
    }
    if (current === dirname(current)) {
      return false;
    }
  }
};

// Retries the failed imports that find a file on disk which the program lacks now.
const retryFailedImports = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  failed: FailedImport[]
): boolean => {
  const inProgram =
    host.inProgram?.bind(host) ?? ((fileName) => !!host.getProgram()?.getSourceFile(fileName));
  const found = failed.flatMap(({ importer, specifier, resolved }) =>
    // `node_modules` is the boundary, as in `importClosure`: an untyped package stays untyped.
    resolved && !isInNodeModules(resolved) && !inProgram(resolved) && !host.refused.has(resolved)
      ? [{ importer, specifier, resolved }]
      : []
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
      failedSpecifiers(typescript, retried.getTypeChecker(), file).some(
        ({ text }) => text === specifier
      )
    ) {
      // Such as a `.js` file without `allowJs`: every file that imports it would retry in vain.
      host.refused.add(resolved);
    }
  }
  return true;
};
