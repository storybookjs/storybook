import { readFile } from 'node:fs/promises';

import type { Plugin } from 'vite';

export const JSX_IN_JS_STORY_HINT =
  'If you are using JSX, make sure to name the file with the .jsx or .tsx extension.';

type BundlerError = Error & { id?: string; code?: string; errors?: BundlerError[] };

const STORY_FILE = /\.stories\.js$/;
// Rollup marks syntax errors with a `PARSE_ERROR` code, Rolldown, esbuild and oxc only name them in the message.
const SYNTAX_ERROR = /\[PARSE_ERROR\]|\bJSX\b/;
// Rollup (Vite 7 and older) reads `jsx` and Rolldown (Vite 8) reads `lang`, each ignores the other.
const JSX_PARSE_OPTIONS = { jsx: true, lang: 'jsx' };

/**
 * Whether a failure in a `.stories.js` file is caused by JSX in it. This only runs after Vite or
 * the bundler failed, so the project's own transforms have had their chance first. The failure
 * has to look like a syntax error, and the file has to parse once JSX is enabled, which keeps real
 * syntax errors free of the hint.
 */
async function isJsxFailure(error: BundlerError) {
  const file = error.id?.split('?')[0];
  if (!file || !STORY_FILE.test(file) || error.message.includes(JSX_IN_JS_STORY_HINT)) {
    return false;
  }
  if (error.code !== 'PARSE_ERROR' && !SYNTAX_ERROR.test(error.message)) {
    return false;
  }
  try {
    const { parseAst } = await import('vite');
    parseAst(await readFile(file, 'utf8'), JSX_PARSE_OPTIONS);
    return true;
  } catch {
    return false;
  }
}

/**
 * Explains why a `.js` story file with JSX fails.
 *
 * Vite does not compile JSX in `.js` files by default. `vite build` then fails with a bare parse
 * error from the bundler, and in dev the error of whichever plugin parses the file first can come
 * without a hint too. The plugin never parses or rejects a file up front, so everything that builds
 * today keeps building, including `.js` files that the project compiles with its own plugin or with
 * the `oxc`/`esbuild` options. After a failure it appends the hint to the original error, which
 * keeps its message, location and code frame.
 */
export function jsxInJsStoryPlugin() {
  return {
    name: 'storybook:jsx-in-js-story-plugin',
    async buildEnd(error?: Error) {
      if (!error) {
        return;
      }
      const failure: BundlerError = error;
      // Rolldown (Vite 8) reports an aggregate error and Rollup (Vite 7 and older) the error itself.
      for (const item of failure.errors ?? [failure]) {
        if (!(await isJsxFailure(item))) {
          continue;
        }
        if (failure.errors) {
          // Rolldown builds its message from its own copy of the errors, so the hint is an added error.
          this.error({ message: `${item.id}: ${JSX_IN_JS_STORY_HINT}`, id: item.id });
        } else {
          item.message += `\n${JSX_IN_JS_STORY_HINT}`;
        }
      }
    },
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
            if (await isJsxFailure(error)) {
              error.message += `\n${JSX_IN_JS_STORY_HINT}`;
            }
            next(error);
          }
        );
      };
    },
  } satisfies Plugin;
}
