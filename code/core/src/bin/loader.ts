/**
 * This is an isolated file that is registered as a loader in Node. It is used to convert TS to ESM
 * using esbuild. Do _not_ import from other modules in core unless strictly necessary, as it will
 * cause the dist to get huge.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { deprecate } from 'storybook/internal/node-logger';

import { transformSync } from 'esbuild';
import { dedent } from 'ts-dedent';

import { NODE_TARGET } from '../shared/constants/environments-support.ts';

type LoadHookSync = (url: string, context: any, nextLoad: any) => any;

type Esbuild = typeof import('esbuild');

export const supportedExtensions = [
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.mts',
  '.cts',
  '.tsx',
] as const;

const jsToTsExtensionMap: Record<string, readonly string[]> = {
  '.js': ['.ts', '.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
  '.jsx': ['.tsx'],
};

const directoryCache = new Map<string, Set<string>>();

export function clearDirectoryCache(): void {
  directoryCache.clear();
}

function getDirectoryFiles(dir: string): Set<string> {
  if (!directoryCache.has(dir)) {
    try {
      directoryCache.set(dir, new Set(readdirSync(dir)));
    } catch {
      directoryCache.set(dir, new Set());
    }
  }
  return directoryCache.get(dir)!;
}

/**
 * Resolves an extensionless file path by trying different extensions. Returns the path with the
 * correct extension if found, otherwise returns the original path. Also handles .js → .ts
 * resolution for TypeScript projects using moduleResolution "Node16" or "NodeNext", where imports
 * use .js extensions but source files are .ts.
 */
export function resolveWithExtension(importPath: string, currentFilePath: string): string {
  const extImportPath = path.extname(importPath);
  const currentDir = path.dirname(currentFilePath);

  // Handle .js/.mjs/.cjs/.jsx imports that might need to resolve to TypeScript files
  // TypeScript Node16/NodeNext resolution order: .ts → .tsx → .d.ts → .js
  // So we check TypeScript alternatives FIRST, then fall back to JS
  if (extImportPath && extImportPath in jsToTsExtensionMap) {
    const basePath = importPath.slice(0, -extImportPath.length);
    const tsExtensions = jsToTsExtensionMap[extImportPath];

    // Try TypeScript alternatives first (.js → .ts/.tsx, .mjs → .mts, etc.)
    const absoluteBase = path.resolve(currentDir, basePath);
    const dirFiles = getDirectoryFiles(path.dirname(absoluteBase));
    const baseFileName = path.basename(absoluteBase);
    for (const tsExt of tsExtensions) {
      if (dirFiles.has(`${baseFileName}${tsExt}`)) {
        return `${basePath}${tsExt}`;
      }
    }

    // No TypeScript alternative found, fall back to original JS path
    return importPath;
  }

  // If the import has a non-JS extension, return it as-is
  if (extImportPath) {
    return importPath;
  }

  deprecate(dedent`
    One or more extensionless imports detected: "${importPath}" in file "${currentFilePath}".
    For more information on how to resolve the issue: 
    https://storybook.js.org/docs/faq#extensionless-imports-in-storybookmaints-and-required-ts-extensions
  `);

  const absolutePath = path.resolve(currentDir, importPath);

  const dirFiles = getDirectoryFiles(path.dirname(absolutePath));
  const baseFileName = path.basename(absolutePath);
  for (const ext of supportedExtensions) {
    if (dirFiles.has(`${baseFileName}${ext}`)) {
      return `${importPath}${ext}`;
    }
  }

  return importPath;
}

/**
 * Adds extensions to relative imports in the source code. This is necessary because Node.js ESM
 * requires explicit extensions for relative imports.
 */
export function addExtensionsToRelativeImports(source: string, filePath: string): string {
  // Regex patterns to match different import/export syntaxes with relative paths
  const patterns = [
    // import/export ... from './path' or "../path" (including side-effect imports)
    /(\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"])(\.[^'"]+)(['"])/g,
    // import('./path') or import("../path") - dynamic imports with quotes (with closing paren, no concatenation)
    /(\bimport\s*\(\s*['"])(\.[^'"]+)(['"]\s*\))/g,
    // import(`./path`) - dynamic imports with backticks (with closing paren, no template interpolation)
    /(\bimport\s*\(\s*`)(\.[^`$]+)(`\s*\))/g,
  ];

  let result = source;
  for (const pattern of patterns) {
    result = result.replace(pattern, (match, prefix, path, suffix) => {
      // Only process relative paths (starting with ./ or ../)
      if (path.startsWith('./') || path.startsWith('../')) {
        const resolvedPath = resolveWithExtension(path, filePath);
        return `${prefix}${resolvedPath}${suffix}`;
      }
      return match;
    });
  }

  return result;
}

/**
 * Loads a private copy of esbuild whose sync API runs each call in a short-lived child process
 * instead of a worker thread that stays alive. esbuild reads `ESBUILD_WORKER_THREADS` only while its
 * module loads, so the shared copy and the environment are left as they were.
 */
export function loadEsbuildWithoutWorkerThread(): Esbuild {
  const require = createRequire(import.meta.url);
  const id = require.resolve('esbuild');
  const sharedModule = require.cache[id];
  const workerThreads = process.env.ESBUILD_WORKER_THREADS;
  delete require.cache[id];
  process.env.ESBUILD_WORKER_THREADS = '0';
  try {
    return require(id);
  } finally {
    if (workerThreads === undefined) {
      delete process.env.ESBUILD_WORKER_THREADS;
    } else {
      process.env.ESBUILD_WORKER_THREADS = workerThreads;
    }
    if (sharedModule) {
      require.cache[id] = sharedModule;
    } else {
      delete require.cache[id];
    }
  }
}

const createLoadHook =
  (getTransformSync: () => Esbuild['transformSync']): LoadHookSync =>
  (url, context, nextLoad) => {
    // In-thread `module.registerHooks()` hooks also run for `require()`, which `module.register()`
    // hooks never see. Leave `require()` to Node, so a CommonJS `.ts` file loads the same with both.
    // Checked on `import` rather than `require`, because a user's `--conditions=require` adds
    // `require` to every request.
    if (context.conditions && !context.conditions.includes('import')) {
      return nextLoad(url, context);
    }

    // Strip any query string (e.g. the cache-busting `?<timestamp>` importModule appends for
    // skipCache) before checking the extension, otherwise a cache-busted URL like
    // `file:///main.ts?123` no longer ends with `.ts` and silently skips the esbuild transform below.
    const urlWithoutQuery = url.split('?')[0];

    /** Convert TS to ESM using esbuild */
    if (
      urlWithoutQuery.endsWith('.ts') ||
      urlWithoutQuery.endsWith('.tsx') ||
      urlWithoutQuery.endsWith('.mts') ||
      urlWithoutQuery.endsWith('.cts') ||
      urlWithoutQuery.endsWith('.mtsx') ||
      urlWithoutQuery.endsWith('.ctsx')
    ) {
      const filePath = fileURLToPath(url);
      const rawSource = readFileSync(filePath, 'utf-8');
      const transformedSource = getTransformSync()(rawSource, {
        loader: 'ts',
        target: NODE_TARGET,
        format: 'esm',
        platform: 'neutral',
      });

      // Add extensions to relative imports so Node.js ESM can resolve them
      const sourceWithExtensions = addExtensionsToRelativeImports(transformedSource.code, filePath);

      return {
        format: 'module',
        shortCircuit: true,
        source: sourceWithExtensions,
      };
    }

    return nextLoad(url, context);
  };

export const load: LoadHookSync = createLoadHook(() => transformSync);

let transformSyncWithoutWorkerThread: Esbuild['transformSync'] | undefined;

/**
 * `load` without a long-lived worker thread. On Windows, a native addon such as @tailwindcss/oxide
 * can corrupt the heap when it loads while a worker thread runs and another thread starts (#38338).
 */
export const loadWithoutWorkerThread: LoadHookSync = createLoadHook(
  () => (transformSyncWithoutWorkerThread ??= loadEsbuildWithoutWorkerThread().transformSync)
);
