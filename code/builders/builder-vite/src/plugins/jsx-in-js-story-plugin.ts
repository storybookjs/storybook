import { readFile } from 'node:fs/promises';

export const JSX_IN_JS_STORY_HINT =
  'If you are using JSX, make sure to name the file with the .jsx or .tsx extension.';

type BundlerError = Error & { id?: string; code?: string; errors?: unknown };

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

// Confirm JSX in the original file only after Vite and user transforms have failed.
async function isJsxFailure(error: unknown) {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const { id, message, code } = error as Partial<BundlerError>;
  if (typeof id !== 'string' || typeof message !== 'string') {
    return false;
  }
  const file = id.split('?')[0];
  if (!file || !STORY_FILE.test(file) || message.includes(JSX_IN_JS_STORY_HINT)) {
    return false;
  }
  if (code !== 'PARSE_ERROR' && !JSX_MESSAGE.test(message)) {
    return false;
  }
  try {
    const source = await readFile(file, 'utf8');
    return !(await parses(source, WITHOUT_JSX)) && (await parses(source, WITH_JSX));
  } catch {
    return false;
  }
}

// Rolldown can report failures in an aggregate; Rollup also reports the error itself.
export async function addJsxInJsStoryHint(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }
  const failure: BundlerError = error;
  try {
    const errors: unknown[] = Array.isArray(failure.errors) ? failure.errors : [];
    for (const candidate of [failure, ...errors]) {
      if (await isJsxFailure(candidate)) {
        failure.message += `\n${JSX_IN_JS_STORY_HINT}`;
        return true;
      }
    }
  } catch {
    // Diagnostics must not replace the original build error.
  }
  return false;
}
