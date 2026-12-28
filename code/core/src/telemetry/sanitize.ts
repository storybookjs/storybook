import os from 'node:os';
import path from 'node:path';

import { oneWayHash } from './one-way-hash.ts';

export interface IErrorWithStdErrAndStdOut {
  stderr?: Buffer | string;
  stdout?: Buffer | string;
  [key: string]: unknown;
}

const REMOVED_PATH = '$SNIP';

// Removes all user paths
function regexpEscape(str: string): string {
  return str.replace(/[-[/{}()*+?.\\^$|]/g, `\\$&`);
}

export function removeAnsiEscapeCodes(input = ''): string {
  return input.replace(/\u001B\[[0-9;]*m/g, '');
}

/**
 * Removes all user-specific file system paths from the input string, replacing them with "$SNIP".
 * This helps sanitize sensitive user information from output (such as error messages or logs). e.g.
 * `/Users/username/storybook-app/src/pages/index.js` -> `$SNIP/src/pages/index.js`
 */
export function cleanPaths(str: string, separator: string = path.sep): string {
  if (!str) {
    return str;
  }

  // Generate target strings to sanitize using both cwd and home dir
  const separators = Array.from(new Set([separator, `/`, `\\`]));
  const basePaths = [process.cwd(), os.homedir()].filter(Boolean);
  const targets = basePaths.flatMap((basePath) =>
    separators.map((sep) => ({
      separator: sep,
      normalizedPath: basePath.split(/[\\/]/).join(sep),
    }))
  );

  // For each target paths, generalize up its parent directories
  // and sanitize all such occurrences from the string.
  targets.forEach(({ separator: sep, normalizedPath }) => {
    // Split normalized path into its segments and iterate up the hierarchy.
    const stack = normalizedPath.split(sep);
    while (stack.length > 1 && stack.some(Boolean)) {
      const currentPath = stack.join(sep);

      // Replace all case-insensitive occurrences of this path with "$SNIP".
      const currentRegex = new RegExp(regexpEscape(currentPath), `gi`);
      str = str.replace(currentRegex, REMOVED_PATH);

      // Also handle the Windows case of doubled separators (e.g., "//", "\\"),
      const doubledSeparatorPath = stack.join(sep + sep);
      const doubledSeparatorRegex = new RegExp(regexpEscape(doubledSeparatorPath), `gi`);
      str = str.replace(doubledSeparatorRegex, REMOVED_PATH);

      stack.pop();
    }
  });

  return str;
}

// Takes an Error and returns a sanitized JSON String
export function sanitizeError(error: Error, pathSeparator: string = path.sep) {
  try {
    error = {
      ...JSON.parse(JSON.stringify(error)),
      message: removeAnsiEscapeCodes(error.message),
      stack: removeAnsiEscapeCodes(error.stack),
      cause: error.cause,
      name: error.name,
    };

    // Removes all user paths
    const errorString = cleanPaths(JSON.stringify(error), pathSeparator);

    return JSON.parse(errorString);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return `Sanitization error: ${message}`;
  }
}

// The normalized message is only hashed, never sent. sanitize.test.ts lists what each step replaces.

// An indented stack frame line that ends in a location, such as `    at foo (/app/x.js:1:2)` or
// `    at node:internal/main:3:4`.
const STACK_FRAME_LINE = /^\s+at\s.*(?:\)|:\d+:\d+)$/gm;
// A path that starts after a space, quote, bracket, `=` or `,`: absolute, `./`, `../`, `~/`, a drive
// letter, a network path (`\\server\share`), a `file://` URL or a path that `cleanPaths` already
// shortened. A lone `/` is not a path. It ends at the next space, quote, bracket or comma. A package
// subpath in Node's `Package subpath './node' is not defined by "exports"` stays: it names the cause.
const PATH = new RegExp(
  String.raw`(?<=^|[\s'"\`(=,[])(?<!subpath ')(?:file:\/\/\/?)?(?:${regexpEscape(REMOVED_PATH)}|[A-Za-z]:[\\/]|\.{1,2}[\\/]|~[\\/]|[\\/]{1,2}(?=[^\s'"\`()[\],\\/]))[^\s'"\`()[\],]*`,
  'g'
);
// Everything up to and including the last `node_modules/` in a path, so the package part stays.
const UP_TO_PACKAGE = /^.*node_modules[\\/]/;
// A Windows separator between two path characters, as in `@storybook\react-vite`.
const PATH_BACKSLASH = /(?<=[\w.@-])\\(?=[\w.@-])/g;
// A parser position in parentheses, `(3:10)`.
const POSITION_IN_PARENS = /\(\d+:\d+\)/g;
// A position after a name, `main.ts:12:5` or `<stdin>:2:39:`, or a port such as `localhost:6006`.
const POSITION_AFTER_NAME = /:\d+(:\d+)?(?=$|[\s'"`)\],:])/gm;

export function normalizeErrorMessage(message: string): string {
  return cleanPaths(removeAnsiEscapeCodes(message))
    .replace(STACK_FRAME_LINE, '')
    .replace(PATH, (match) =>
      UP_TO_PACKAGE.test(match) ? match.replace(UP_TO_PACKAGE, 'node_modules/') : '<path>'
    )
    .replace(PATH_BACKSLASH, '/')
    .replace(POSITION_IN_PARENS, '(<line>:<col>)')
    .replace(POSITION_AFTER_NAME, (_, column) => (column ? ':<line>:<col>' : ':<line>'))
    .replace(/\s+/g, ' ')
    .trim();
}

export function getErrorHash(error: unknown): string {
  if (!error || typeof error !== 'object' || !('message' in error)) {
    return 'NO_MESSAGE';
  }
  if (!error.message) {
    return 'EMPTY_MESSAGE';
  }
  // `MainFileEvaluationError` and `MainFileMissingError` put their config file path, such as
  // `.storybook/main.ts`, in the message. `PATH` does not match a relative path without `./`.
  const location = (error as { data?: { location?: unknown } }).data?.location;
  const message =
    typeof location === 'string' && location
      ? String(error.message).replaceAll(location, '<path>')
      : String(error.message);
  const normalized = normalizeErrorMessage(message);
  return normalized ? oneWayHash(normalized) : 'EMPTY_MESSAGE';
}
