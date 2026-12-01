/**
 * This is an isolated file that is registered as a loader in Node. It is used to convert TS to ESM
 * using esbuild. Do _not_ import from other modules in core unless strictly necessary, as it will
 * cause the dist to get huge.
 */
import { readFileSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { deprecate } from 'storybook/internal/node-logger';

import { transformSync } from 'esbuild';
import { dedent } from 'ts-dedent';

import { NODE_TARGET } from '../shared/constants/environments-support.ts';
import {
  relativeImportCandidates,
  transformedExtensions,
} from '../shared/utils/relative-import-candidates.ts';

type LoadHookSync = (url: string, context: any, nextLoad: any) => any;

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
  if (!path.extname(importPath)) {
    deprecate(dedent`
      One or more extensionless imports detected: "${importPath}" in file "${currentFilePath}".
      For more information on how to resolve the issue: 
      https://storybook.js.org/docs/faq#extensionless-imports-in-storybookmaints-and-required-ts-extensions
    `);
  }

  const currentDir = path.dirname(currentFilePath);
  for (const candidate of relativeImportCandidates(importPath)) {
    const absolutePath = path.resolve(currentDir, candidate);
    if (getDirectoryFiles(path.dirname(absolutePath)).has(path.basename(absolutePath))) {
      return candidate;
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

export const load: LoadHookSync = (url, context, nextLoad) => {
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
  if (transformedExtensions.some((extension) => urlWithoutQuery.endsWith(extension))) {
    const filePath = fileURLToPath(url);
    const rawSource = readFileSync(filePath, 'utf-8');
    const transformedSource = transformSync(rawSource, {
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
