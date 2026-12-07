import { readFile } from 'node:fs/promises';

import type { Plugin } from 'vite';

export const JSX_IN_JS_STORY_HINT =
  'If you are using JSX, make sure to name the file with the .jsx or .tsx extension.';

type BundlerError = Error & { id?: string; code?: string; errors?: BundlerError[] };

const STORY_FILE = /\.stories\.js$/;
// Matches the message of esbuild ("The JSX syntax extension is not currently enabled") and of oxc
// ("Unexpected JSX expression"). The syntax errors of the bundler itself carry the `PARSE_ERROR` code.
const JSX_MESSAGE = /\bJSX\b/;
// Rollup (Vite 7 and older) reads `jsx` and Rolldown (Vite 8) reads `lang`, each ignores the other.
const WITHOUT_JSX = { jsx: false, lang: 'js' } as const;
const WITH_JSX = { jsx: true, lang: 'jsx' } as const;

async function parses(source: string, options: typeof WITHOUT_JSX | typeof WITH_JSX) {
  const { parseAst } = await import('vite');
  try {
    parseAst(source, options);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether a failure in a `.stories.js` file is caused by JSX in it. This only runs after Vite or
 * the bundler failed, so the project's own transforms have had their chance first. The failure
 * has to look like a syntax error, and the file on disk has to fail to parse as plain JavaScript
 * and parse once JSX is enabled. A file that is valid JavaScript, or one that is broken for another
 * reason, never gets the hint.
 */
async function isJsxFailure(error: BundlerError) {
  const file = error.id?.split('?')[0];
  if (!file || !STORY_FILE.test(file) || error.message.includes(JSX_IN_JS_STORY_HINT)) {
    return false;
  }
  if (error.code !== 'PARSE_ERROR' && !JSX_MESSAGE.test(error.message)) {
    return false;
  }
  try {
    const source = await readFile(file, 'utf8');
    return !(await parses(source, WITHOUT_JSX)) && (await parses(source, WITH_JSX));
  } catch {
    return false;
  }
}

/**
 * Adds the JSX hint to the error that a failed Vite build throws, when a `.js` story file with JSX
 * caused it. The hint is appended to the message of the thrown error, so the original message, its
 * location and its code frame stay as the bundler wrote them.
 *
 * The thrown error is the failing error itself on Rollup (Vite 7 and older), and on Rolldown
 * (Vite 8) an aggregate whose `errors` hold the failures. The aggregate builds its message up
 * front, which is why the hint is added here and not by a plugin hook of the failed build.
 */
export async function addJsxInJsStoryHint(error: unknown) {
  if (!(error instanceof Error)) {
    return;
  }
  const failure: BundlerError = error;
  for (const candidate of [failure, ...(failure.errors ?? [])]) {
    if (await isJsxFailure(candidate)) {
      failure.message += `\n${JSX_IN_JS_STORY_HINT}`;
      return;
    }
  }
}

/**
 * Explains why a `.js` story file with JSX fails in dev.
 *
 * Vite does not compile JSX in `.js` files by default. The plugin never parses or rejects a file
 * up front, so everything that builds today keeps building, including `.js` files that the project
 * compiles with its own plugin or with the `oxc`/`esbuild` options. For `storybook build` the hint
 * is added where the build error is thrown, see `addJsxInJsStoryHint`.
 */
export function jsxInJsStoryPlugin() {
  return {
    name: 'storybook:jsx-in-js-story-plugin',
    configureServer(server) {
      // Added after Vite's own middlewares, so it sees the errors of the module requests that fail.
      return () => {
        server.middlewares.use(
          async (
            error: BundlerError,
            _request: unknown,
            _response: unknown,
            next: (e?: unknown) => void
          ) => {
            try {
              if (await isJsxFailure(error)) {
                error.message += `\n${JSX_IN_JS_STORY_HINT}`;
              }
            } finally {
              next(error);
            }
          }
        );
      };
    },
  } satisfies Plugin;
}
