import {
  findTsconfigPathForPath,
  getTsconfigPathsBaseDir,
  supportedExtensions,
} from 'storybook/internal/common';
import { extractJSDocInfo } from 'storybook/internal/csf-tools';

import { dirname, isAbsolute } from 'pathe';
import * as TsconfigPaths from 'tsconfig-paths';

import { cached, cachedResolveImport } from './utils.ts';

/**
 * Helpers that every docgen engine uses to resolve component imports. They live apart from
 * `reactDocgen.ts`, so loading them does not load the optional `react-docgen` package.
 */

export function matchPath(id: string, importerPath?: string) {
  importerPath ??= process.cwd();
  const tsconfig = getTsConfig(importerPath);

  if (tsconfig.resultType === 'success') {
    const match = TsconfigPaths.createMatchPath(
      getTsconfigPathsBaseDir(tsconfig.configFileAbsolutePath),
      tsconfig.paths,
      ['browser', 'module', 'main']
    );
    return match(id, undefined, undefined, supportedExtensions) ?? id;
  }
  return id;
}

// A `paths` value such as `${configDir}/src/*` can miss on disk while the key still names a local alias.
export function matchesTsconfigPathKey(id: string, importerPath?: string): boolean {
  importerPath ??= process.cwd();
  const tsconfig = getTsConfig(importerPath);
  if (tsconfig.resultType !== 'success') {
    return false;
  }

  return Object.keys(tsconfig.paths ?? {}).some((pattern) => pathKeyMatches(pattern, id));
}

function pathKeyMatches(pattern: string, id: string): boolean {
  const star = pattern.indexOf('*');
  if (star === -1) {
    return pattern === id;
  }

  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  // Ignore catch-all `*` entries so arbitrary external specifiers stay treated as packages.
  if (prefix.length === 0 && suffix.length === 0) {
    return false;
  }

  return id.length > prefix.length + suffix.length && id.startsWith(prefix) && id.endsWith(suffix);
}

export function isLocalImportSpecifier(importId: string, importerFilePath?: string): boolean {
  if (
    importId.startsWith('.') ||
    importId.startsWith('~') ||
    importId.startsWith('#') ||
    importId.startsWith('@/') ||
    isAbsolute(importId)
  ) {
    return true;
  }

  if (!importerFilePath) {
    return false;
  }

  const matched = matchPath(importId, importerFilePath);
  const pathsMatch = matched !== importId || matchesTsconfigPathKey(importId, importerFilePath);
  if (!pathsMatch) {
    return false;
  }

  // Monorepo workspace packages often appear in `paths` while also resolving from `node_modules`.
  try {
    cachedResolveImport(importId, { basedir: dirname(importerFilePath) });
    return false;
  } catch {
    return true;
  }
}

export const getTsConfig = cached(
  (path: string) => {
    // `path` may be a source file (export resolution) or a directory (makeFsImporter basedir).
    const tsconfigPath = findTsconfigPathForPath(path);
    if (!tsconfigPath) {
      return { resultType: 'failed' as const, message: "Couldn't find tsconfig.json" };
    }
    return TsconfigPaths.loadConfig(tsconfigPath);
  },
  { name: 'getTsConfig' }
);

export function getImportTag(docgen: { description?: string }) {
  const jsdocComment = docgen?.description;
  const tags = jsdocComment ? extractJSDocInfo(jsdocComment).tags : undefined;
  return tags?.import?.[0];
}
