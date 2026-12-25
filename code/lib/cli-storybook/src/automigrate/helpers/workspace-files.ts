import { parseJsonText } from 'storybook/internal/cli';
import { getProjectRoot } from 'storybook/internal/common';

import type { FixFiles } from '../fix-files.ts';

/** `null` when the file cannot be read or is not valid JSON with comments. */
export const readJsonFile = async (
  files: Pick<FixFiles, 'read'>,
  path: string
): Promise<any | null> => {
  try {
    return parseJsonText(await files.read(path));
  } catch {
    return null;
  }
};

/**
 * Absolute paths of the project files that match `patterns`, outside dependencies and builds. The
 * search starts at `cwd`, the project root by default. With `gitignore`, files that `.gitignore`
 * files leave out are skipped too. `ignoreDirectories` are paths relative to `cwd` whose contents
 * are skipped; glob characters in them, as in `packages/(web)`, are taken literally. With
 * `directories`, it returns directories instead of files, without following symbolic links by default. File scans can also opt out of following links.
 */
export const globWorkspaceFiles = async (
  patterns: string[],
  {
    cwd = getProjectRoot(),
    gitignore = false,
    directories = false,
    followSymbolicLinks = !directories,
    ignoreDirectories = [],
  }: {
    cwd?: string;
    gitignore?: boolean;
    directories?: boolean;
    followSymbolicLinks?: boolean;
    ignoreDirectories?: string[];
  } = {}
): Promise<string[]> => {
  // eslint-disable-next-line depend/ban-dependencies
  const { globby, convertPathToPattern } = await import('globby');
  return globby(patterns, {
    cwd,
    ignore: [
      '**/node_modules/**',
      '**/dist/**',
      '**/storybook-static/**',
      ...ignoreDirectories.map((dir) => `${convertPathToPattern(dir)}/**`),
    ],
    absolute: true,
    gitignore,
    followSymbolicLinks,
    ...(directories ? { onlyFiles: false, onlyDirectories: true } : {}),
  });
};

export const findWorkspaceFiles = (basename: string): Promise<string[]> =>
  globWorkspaceFiles([`**/${basename}`]);
