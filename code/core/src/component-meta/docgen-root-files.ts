import { STORY_FILE_TEST_REGEXP } from '../common/utils/select-component-entry.ts';

const GLOBAL_EFFECT =
  /\bdeclare\s+(?:global|module)\b|\bexport\s+as\s+namespace\b|^\/\/\/\s*<reference\s|^import\s+(?:type\s+)?\{\s*\}\s+from\s/m;
const SIDE_EFFECT_IMPORT = /^import\s+['"](?![./])[^'"]+['"]/m;
const DECLARATION_FILE = /\.d\.[cm]?ts$/;
// Only at the start of a line: an indented `export` can belong to a namespace in a script.
const ES_MODULE_SYNTAX = /^(?:import[\s{*'"]|export[\s{*=])|\bimport\.meta\b/m;
// `import A = NS.B` aliases a namespace and leaves a script a script.
const NAMESPACE_ALIAS = /^import\s+[\w$]+\s*=[ \t]*(?![ \t]|require\b)[^\n]*$/gm;
// A file that imports a story, such as a test of composed stories, decides which tsconfig types it.
const STORY_IMPORT = /\bfrom\s+['"][^'"]*\.(?:stories|story)(?:\.[cm]?[jt]sx?)?['"]/;
const COMMONJS_SYNTAX = /\brequire\s*\(\s*['"`]|\bmodule\.exports\b|\bexports\.[\w$]+\s*=/;
const MODULE_BY_EXTENSION = /\.(?:[cm][jt]s|json)$/;
const JAVASCRIPT = /\.[cm]?jsx?$/;

/**
 * Whether a docgen program roots on `fileName`: a story file that `ownsFile` accepts, or a file
 * that can change types elsewhere without being imported.
 *
 * Those are a script, whose top-level declarations are global, and a file that augments a module or
 * the global scope, declares a UMD global, references other files with `///`, imports a package for
 * its augmentations (`import type {} from 'pkg'`, or `import 'pkg'` in a declaration file), or
 * imports a story. A text test decides and leans towards `true`: a needless root only costs memory,
 * a missing one can change a type.
 */
export function isDocgenRootFile(
  fileName: string,
  readFile: (fileName: string) => string | undefined,
  ownsFile: (fileName: string) => boolean
): boolean {
  if (STORY_FILE_TEST_REGEXP.test(fileName) && ownsFile(fileName)) {
    return true;
  }
  const text = readFile(fileName);
  if (text === undefined) {
    return false;
  }
  if (
    GLOBAL_EFFECT.test(text) ||
    STORY_IMPORT.test(text) ||
    (DECLARATION_FILE.test(fileName) && SIDE_EFFECT_IMPORT.test(text))
  ) {
    return true;
  }
  const isModule =
    MODULE_BY_EXTENSION.test(fileName) ||
    ES_MODULE_SYNTAX.test(text.replace(NAMESPACE_ALIAS, '')) ||
    (JAVASCRIPT.test(fileName) && COMMONJS_SYNTAX.test(text));
  return !isModule;
}
