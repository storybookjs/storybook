import os from 'node:os';

import { HandledError, effects, formatFileContent } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { realpath, stat } from 'node:fs/promises';
import { posix } from 'node:path';

import { expand } from 'brace-expansion';
import { isAbsolute, resolve } from 'pathe';
import picocolors from 'picocolors';
// eslint-disable-next-line depend/ban-dependencies
import slash from 'slash';
import { escapePath, glob, isDynamicPattern } from 'tinyglobby';

export const maxConcurrentTasks = Math.max(1, os.cpus().length - 1);

export interface FileInfo {
  path: string;
  source: string;
  [key: string]: any;
}

const isDirectory = (path: string) =>
  stat(path).then(
    (stats) => stats.isDirectory(),
    () => false
  );

// tinyglobby applies no ignores above its cwd, so a pattern that starts there gets its own cwd.
const splitCwd = (pattern: string): [cwd: string, pattern: string] => {
  const normalized = posix.normalize(pattern);
  if (!isAbsolute(normalized) && !/^\.\.(\/|$)/.test(normalized)) {
    return [process.cwd(), normalized];
  }
  const segments = normalized.split('/');
  const firstDynamic = segments.findIndex(
    (segment) => segment.includes('\\') || isDynamicPattern(segment)
  );
  const split = firstDynamic === -1 ? segments.length - 1 : firstDynamic;
  return [resolve(`${segments.slice(0, split).join('/')}/`), segments.slice(split).join('/')];
};

export async function findFiles(globPattern: string): Promise<string[]> {
  // glob only supports forward slashes
  const pattern = slash(globPattern);
  const isDirectoryPattern = pattern !== '' && (await isDirectory(resolve(pattern)));
  // tinyglobby matches the wrong files for `{1..9}` and none for `{src,../shared}`. The `./` keeps
  // the empty choice of `{src,}/**` from becoming `/**`, the whole disk.
  const patterns = isDirectoryPattern
    ? [posix.join(escapePath(pattern), '**')]
    : expand(isAbsolute(pattern) ? pattern : `./${pattern}`);

  const patternsByCwd = new Map<string, string[]>();
  for (const [cwd, rest] of patterns.map(splitCwd)) {
    patternsByCwd.set(cwd, [...(patternsByCwd.get(cwd) ?? []), rest]);
  }
  const matches = await Promise.all(
    [...patternsByCwd].map(([cwd, rest]) =>
      glob(rest, {
        cwd,
        absolute: true,
        ignore: ['**/node_modules/**', '**/dist/**', '**/storybook-static/**', '**/build/**'],
        // Otherwise `*.stories.tsx` also matches the screenshots that Vitest browser mode puts in
        // `__screenshots__/Button.stories.tsx/`.
        expandDirectories: false,
      })
    )
  );
  const files = [...new Set(matches.flat())];

  if (!files.length) {
    logger.error(
      `No files found for glob pattern "${globPattern}".\nPlease try a different pattern.\n`
    );
    // Handled, so the CLI exits without repeating the message above.
    throw new HandledError('No files matched');
  }
  return files;
}

/**
 * Runs a codemod transformation on files matching the specified glob pattern.
 *
 * The function processes each file matching the glob pattern, applies the transform function, and
 * writes the transformed source back to the file if it has changed.
 *
 * @example
 *
 * ```
 * await runCodemod('*.stories.tsx', async (fileInfo) => {
 *   // Transform the file source return
 *   return fileInfo.source.replace(/foo/g, 'bar');
 * });
 * ```
 */
export async function runCodemod(
  // A list of files is used as is, so a path with `(` or `[` in it is not read as a glob.
  globPattern: string | string[] = '**/*.{stories,story}.{js,jsx,ts,tsx,mjs,mjsx,mts,mtsx}',
  transform: (source: FileInfo, ...rest: any) => string | Promise<string>,
  { skipFormatting = false }: { skipFormatting?: boolean } = {}
) {
  let modifiedCount = 0;
  let unmodifiedCount = 0;
  let errorCount = 0;

  const files = typeof globPattern === 'string' ? await findFiles(globPattern) : globPattern;

  try {
    const pLimit = (await import('p-limit')).default;

    const limit = pLimit(maxConcurrentTasks);

    await Promise.all(
      files.map((file: string) =>
        limit(async () => {
          try {
            let filePath = file;
            try {
              filePath = await realpath(file);
            } catch (err) {
              // if anything goes wrong when resolving the file, fallback to original path as is set above
            }

            const source = await effects.readFile(filePath);
            const fileInfo: FileInfo = { path: filePath, source };
            const transformedSource = await transform(fileInfo);

            if (transformedSource !== source) {
              const fileContent = skipFormatting
                ? transformedSource
                : await formatFileContent(file, transformedSource);
              await effects.writeFile(file, fileContent);
              modifiedCount++;
            } else {
              unmodifiedCount++;
            }
          } catch (fileError) {
            logger.error(`Error processing file ${file}: ${String(fileError)}`);
            errorCount++;
          }
        })
      )
    );
  } catch (error) {
    logger.error(`Error applying transform: ${String(error)}`);
    errorCount++;
  }

  logger.log(
    `Summary: ${picocolors.green(`${modifiedCount} transformed`)}, ${picocolors.yellow(`${unmodifiedCount} unmodified`)}, ${picocolors.red(`${errorCount} errors`)}`
  );

  return { files, errorCount };
}
