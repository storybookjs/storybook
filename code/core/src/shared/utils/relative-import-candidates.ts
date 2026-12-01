// Not pathe: its `extname('./.config')` is `.config`, while the loader has always treated a
// dotfile name as having no extension, as `node:path` does.
import { extname } from 'node:path';

/** Extensions Storybook's TypeScript loader tries, in order, for a relative import without one. */
const supportedExtensions = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'] as const;

/** Extensions of the files Storybook's TypeScript loader transforms before Node.js runs them. */
export const transformedExtensions = ['.ts', '.tsx', '.mts', '.cts', '.mtsx', '.ctsx'] as const;

// TypeScript's Node16/NodeNext resolution: an import of `./a.js` means `./a.ts` when that exists.
const jsToTsExtensionMap: Record<string, readonly string[]> = {
  '.js': ['.ts', '.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
  '.jsx': ['.tsx'],
};

/**
 * The files Storybook's TypeScript loader tries, in order, for a relative import that Node.js would
 * take literally: the TypeScript siblings of a `.js`-like import, or every supported extension for
 * an import without one. Empty for any other extension, which the loader leaves alone.
 *
 * Kept free of dependencies, so the error explanation of the native loader can share it without
 * loading the esbuild-backed loader.
 */
export function relativeImportCandidates(importPath: string): string[] {
  const extension = extname(importPath);
  if (!extension) {
    return supportedExtensions.map((ext) => `${importPath}${ext}`);
  }
  const base = importPath.slice(0, -extension.length);
  return (jsToTsExtensionMap[extension] ?? []).map((ts) => `${base}${ts}`);
}
