import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { svelte2tsx } from 'svelte2tsx';
import { VERSION } from 'svelte/compiler';
import defaultTypeScript from 'typescript';
import type ts from 'typescript';
import { createCompilerDocgenTypeScript } from '@storybook/component-meta-typescript';

import { type Docgen, type DocgenOptions, extractDocgen } from './extract-docgen.ts';

export type { Docgen, Type } from './extract-docgen.ts';

// Without `jsx`, TypeScript resolves `import Inner from './Inner.svelte'` to `Inner.svelte.tsx` but
// leaves that file out of the program (TS6142). Builder docgen shares this on purpose; svelte2tsx
// output has no JSX, so its output does not change. A function, because TypeScript 7 has no `JsxEmit`.
const defaultOptions = (typescript: typeof ts): ts.CompilerOptions => ({
  jsx: typescript.JsxEmit.Preserve,
});

export const FORCED_OPTIONS = {
  sourceMap: false,
  noEmit: true,
  strict: true,
  allowJs: true,
  checkJs: true,
  skipLibCheck: true,
  skipDefaultLibCheck: true,
} satisfies ts.CompilerOptions;

/**
 * A parsed config. `rootNames`, what builder docgen's program is built from, are the config's
 * `.svelte` files as svelte2tsx `.svelte.tsx` files, then the svelte2tsx shim; `fileNames` and
 * `projectReferences` are what core's component-meta manager matches components against and picks
 * the server program's roots from.
 */
export interface SvelteCommandLine {
  fileNames: string[];
  rootNames: string[];
  options: ts.CompilerOptions;
  projectReferences?: readonly ts.ProjectReference[];
}

/** Map a `.svelte` component to the `.svelte.tsx` file svelte2tsx compiles it to. */
export function virtualFileName(fileName: string): string {
  return fileName.endsWith('.svelte') ? `${fileName}.tsx` : fileName;
}

export function shimFileName(server: boolean): string {
  const shimFilename = import.meta.resolve('svelte2tsx/svelte-shims-v4.d.ts');
  return server ? fileURLToPath(shimFilename) : shimFilename;
}

// A tsconfig anywhere up the tree wins over a closer jsconfig.
function findSvelteConfig(basepath: string, typescript: typeof ts): string | undefined {
  return (
    typescript.findConfigFile(basepath, typescript.sys.fileExists) ||
    typescript.findConfigFile(basepath, typescript.sys.fileExists, 'jsconfig.json')
  );
}

export function parseSvelteConfig(
  configPath: string,
  server = true,
  typescript: typeof ts = defaultTypeScript
): SvelteCommandLine {
  const configFile = typescript.readConfigFile(configPath, typescript.sys.readFile);
  const config = typescript.parseJsonConfigFileContent(
    configFile.config,
    typescript.sys,
    path.dirname(configPath),
    undefined,
    configPath,
    undefined,
    [
      {
        extension: 'svelte',
        isMixedContent: true,
        scriptKind: typescript.ScriptKind.Deferred,
      },
    ]
  );

  return {
    fileNames: config.fileNames,
    projectReferences: config.projectReferences,
    rootNames: [
      ...config.fileNames
        .filter((fileName) => fileName.endsWith('.svelte'))
        .map((fileName) => fileName + '.tsx'),
      shimFileName(server),
    ],
    options: {
      ...defaultOptions(typescript),
      ...config.options,
      ...FORCED_OPTIONS,
    },
  };
}

/** Build the config for a component no tsconfig or jsconfig covers. */
export function inferredCommandLine(
  server = true,
  typescript: typeof ts = defaultTypeScript
): SvelteCommandLine {
  return {
    fileNames: [],
    rootNames: [shimFileName(server)],
    options: { ...defaultOptions(typescript), ...FORCED_OPTIONS },
  };
}

function loadConfig(basepath: string, server: boolean): SvelteCommandLine {
  const configPath = findSvelteConfig(basepath, defaultTypeScript);
  return configPath ? parseSvelteConfig(configPath, server) : inferredCommandLine(server);
}

export interface DocgenCache {
  filenameToModifiedTime: Record<string, Date | undefined>;
  filenameToSourceFile: Record<string, ts.SourceFile>;
  fileCache: Record<string, string>;
  oldProgram?: ts.Program;
  options?: ts.CompilerOptions;
  rootNames?: Set<string>;
}

export function createDocgenCache(): DocgenCache {
  return {
    filenameToModifiedTime: {},
    filenameToSourceFile: {},
    fileCache: {},
  };
}

// TypeScript 7's `typescript` package exports only its version, without the compiler API.
export function assertCompilerApi(typescript: typeof ts = defaultTypeScript) {
  if (typeof typescript.createProgram !== 'function') {
    // eslint-disable-next-line local-rules/no-uncategorized-errors
    throw new Error(
      `Svelte docgen needs the TypeScript compiler API, which \`typescript@${typescript.version}\` does not have. ` +
        'Install TypeScript 6 next to TypeScript 7, as described in ' +
        'https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6.0'
    );
  }
}

export function generateDocgen(
  targetFileName: string,
  cache: DocgenCache,
  options: DocgenOptions = {}
): Docgen {
  assertCompilerApi();
  targetFileName = virtualFileName(targetFileName);

  if (cache.options === undefined || !cache.rootNames?.has(targetFileName)) {
    const commandLine = loadConfig(targetFileName, !!options.server);
    cache.options = commandLine.options;
    cache.rootNames = new Set([...commandLine.rootNames, targetFileName]);
  }

  const program = createDocgenProgram(
    Array.from(cache.rootNames),
    cache.options,
    cache,
    cache.oldProgram
  );
  cache.oldProgram = program;
  const sourceFile = program.getSourceFile(targetFileName);
  return sourceFile
    ? extractDocgen(
        createCompilerDocgenTypeScript(defaultTypeScript),
        program.getTypeChecker(),
        sourceFile,
        options
      )
    : { props: [] };
}

// Whether `fileName` is on disk, counting a virtual `.svelte.tsx` file as its `.svelte` file.
export function svelteFileExists(
  fileName: string,
  typescript: typeof ts = defaultTypeScript
): boolean {
  return typescript.sys.fileExists(fileName) || typescript.sys.fileExists(diskFileName(fileName));
}

// The file on disk behind a program file: a virtual `.svelte.tsx` file is its `.svelte` file.
export function diskFileName(fileName: string): string {
  return /\.svelte\.[jt]sx$/.test(fileName) ? fileName.slice(0, -4) : fileName;
}

/**
 * Build a program over `rootNames` whose host compiles `.svelte` files with svelte2tsx, reusing every
 * source file whose mtime has not moved since `cache` saw it.
 */
export function createDocgenProgram(
  rootNames: string[],
  compilerOptions: ts.CompilerOptions,
  cache: DocgenCache,
  oldProgram?: ts.Program,
  typescript: typeof ts = defaultTypeScript
): ts.Program {
  assertCompilerApi(typescript);
  // Create a custom host
  const originalHost = typescript.createCompilerHost(compilerOptions);
  const host: ts.CompilerHost = {
    ...originalHost,
    readFile(fileName) {
      // Cache package.json
      const isCacheTarget = fileName.endsWith(path.sep + 'package.json');
      if (isCacheTarget && cache.fileCache[fileName]) {
        return cache.fileCache[fileName];
      }
      const content = originalHost.readFile(fileName);
      if (content && isCacheTarget) {
        cache.fileCache[fileName] = content;
      }
      return content;
    },
    fileExists(fileName) {
      const isCacheTarget = fileName.endsWith(path.sep + 'package.json');
      if (isCacheTarget && cache.fileCache[fileName]) {
        return true;
      }

      return svelteFileExists(fileName, typescript);
    },
    getSourceFile(fileName, languageVersion, onError) {
      if (fileName.endsWith('.svelte.tsx') || fileName.endsWith('.svelte.jsx')) {
        // .svelte file (`import ... from './path/to/file.svelte'`)

        const realFileName = fileName.slice(0, -4); // remove .tsx or .jsx

        const modifiedTime: Date | undefined = typescript.sys.getModifiedTime
          ? typescript.sys.getModifiedTime(realFileName)
          : undefined;
        if (modifiedTime) {
          const cachedModifiedTime = cache.filenameToModifiedTime[fileName];
          if (cachedModifiedTime?.getTime() === modifiedTime.getTime()) {
            return cache.filenameToSourceFile[fileName];
          }
        }

        const content = originalHost.readFile(realFileName);
        if (content === undefined) {
          return;
        }

        const isTsFile = /<script\s+[^>]*?lang=('|")(ts|typescript)('|")/.test(content);

        const tsx = svelte2tsx(content, {
          version: VERSION,
          isTsFile,
          mode: 'dts',
        });

        const sourceFile = typescript.createSourceFile(
          fileName,
          tsx.code,
          languageVersion,
          true,
          isTsFile ? typescript.ScriptKind.TS : typescript.ScriptKind.JS // Set to 'JS' to enable TypeScript to parse JSDoc.
        );

        // update cache
        cache.filenameToSourceFile[fileName] = sourceFile;
        cache.filenameToModifiedTime[fileName] = modifiedTime;

        return sourceFile;
      } else {
        // non-svelte file

        let staticCaching = false;
        staticCaching ||= fileName
          .split(path.sep)
          .some((part) => part.toLowerCase() === 'node_modules');

        // We can significantly speed up the docgen process by caching source files.
        const cachedSourceFile = cache.filenameToSourceFile[fileName];
        if (cachedSourceFile && staticCaching) {
          return cachedSourceFile;
        }
        const modifiedTime: Date | undefined = typescript.sys.getModifiedTime
          ? typescript.sys.getModifiedTime(fileName)
          : undefined;
        if (modifiedTime) {
          const cachedModifiedTime = cache.filenameToModifiedTime[fileName];
          if (cachedModifiedTime?.getTime() === modifiedTime.getTime()) {
            return cache.filenameToSourceFile[fileName];
          }
        }

        const content = originalHost.readFile(fileName);
        if (content === undefined) {
          return;
        }

        const sourceFile = typescript.createSourceFile(fileName, content, languageVersion, true);

        // update cache
        cache.filenameToSourceFile[fileName] = sourceFile;
        cache.filenameToModifiedTime[fileName] = modifiedTime;

        return sourceFile;
      }
    },
    writeFile() {
      // Write nothing
    },
  };

  return typescript.createProgram({ rootNames, options: compilerOptions, host, oldProgram });
}
