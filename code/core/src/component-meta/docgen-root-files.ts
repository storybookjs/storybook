import { STORY_FILE_TEST_REGEXP } from '../common/utils/select-component-entry.ts';

export { DOCGEN_TSCONFIG_STORIES_ONLY } from '../common/utils/typescript-for-docgen.ts';

const GLOBAL_EFFECT =
  /\bdeclare\s+(?:global|module)\b|\bexport\s+as\s+namespace\b|^\/\/\/\s*<reference\s|^import\s+(?:type\s+)?\{\s*\}\s+from\s/m;
const SIDE_EFFECT_IMPORT = /^import\s+['"](?![./])[^'"]+['"]/m;
const DECLARATION_FILE = /\.d\.[cm]?ts$/;
const ES_MODULE_STATEMENT = /^[ \t]*(?:import[\s{*'"]|export[\s{*=])/m;
const IMPORT_META = /\bimport\.meta\b/;
// `import A = NS.B` aliases a namespace and leaves a script a script.
const NAMESPACE_ALIAS = /^[ \t]*import\s+[\w$]+\s*=[ \t]*(?![ \t]|require\b)[^\n]*$/gm;
// A file that imports a story, such as a test of composed stories, decides which tsconfig types it.
const STORY_IMPORT = /\bfrom\s+['"][^'"]*\.(?:stories|story)(?:\.[cm]?[jt]sx?)?['"]/;
const COMMONJS_SYNTAX = /\brequire\s*\(\s*['"`]|\bmodule\.exports\b|\bexports\.[\w$]+\s*=/;
const MODULE_BY_EXTENSION = /\.(?:[cm][jt]s|json)$/;
const JAVASCRIPT = /\.[cm]?jsx?$/;

/**
 * Picks the files a TypeScript-based docgen program roots on, out of a tsconfig's files: the story
 * files that `ownsFile` gives this tsconfig, and the files that can change types elsewhere without
 * being imported.
 *
 * Those are a script, whose top-level declarations are global, and a file that augments a module or
 * the global scope, declares a UMD global, references other files with `///`, imports a package for
 * its augmentations (`import type {} from 'pkg'`, or `import 'pkg'` in a declaration file), or
 * imports a story. A text test decides and leans towards a root: a needless root only costs memory,
 * a missing one can change a type. The text decision is cached until `invalidate`; ownership is
 * asked every time, because a tsconfig can appear or change.
 */
export function createDocgenRootSelector({
  ownsFile,
  readFile,
}: {
  ownsFile: (fileName: string) => boolean;
  readFile: (fileName: string) => string | undefined;
}): DocgenRootSelector {
  const byText = new Map<string, boolean>();
  return {
    isRoot(fileName) {
      if (STORY_FILE_TEST_REGEXP.test(fileName)) {
        return ownsFile(fileName);
      }
      let isRoot = byText.get(fileName);
      if (isRoot === undefined) {
        const text = readFile(fileName);
        isRoot = text !== undefined && changesTypesWithoutImport(fileName, text);
        byText.set(fileName, isRoot);
      }
      return isRoot;
    },
    invalidate(fileName) {
      byText.delete(fileName);
    },
  };
}

export interface DocgenRootSelector {
  isRoot(fileName: string): boolean;
  /** Forget what the file's text said, after it changed on disk. */
  invalidate(fileName: string): void;
}

function changesTypesWithoutImport(fileName: string, text: string): boolean {
  const code = withoutCommentsAndStrings(text);
  if (
    GLOBAL_EFFECT.test(text) ||
    STORY_IMPORT.test(text) ||
    (DECLARATION_FILE.test(fileName) && SIDE_EFFECT_IMPORT.test(text))
  ) {
    return true;
  }
  const isModule =
    MODULE_BY_EXTENSION.test(fileName) ||
    ES_MODULE_STATEMENT.test(topLevel(code).replace(NAMESPACE_ALIAS, '')) ||
    IMPORT_META.test(code) ||
    (JAVASCRIPT.test(fileName) && COMMONJS_SYNTAX.test(code));
  return !isModule;
}

// Blanks comments and the contents of strings, keeping the quotes and line breaks, so that text in
// them cannot pass for code.
function withoutCommentsAndStrings(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') {
        i++;
      }
    } else if (char === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else if (char === '"' || char === "'" || char === '`') {
      out += char;
      i++;
      while (i < text.length && text[i] !== char && (char === '`' || text[i] !== '\n')) {
        out += text[i] === '\\' ? '  ' : text[i] === '\n' ? '\n' : ' ';
        i += text[i] === '\\' ? 2 : 1;
      }
      out += text[i] ?? '';
      i++;
    } else {
      out += char;
      i++;
    }
  }
  return out;
}

// Keeps the code outside braces: a statement inside a namespace or a block is not top-level.
function topLevel(code: string): string {
  let depth = 0;
  let out = '';
  for (const char of code) {
    if (char === '{') {
      depth++;
    }
    out += depth === 0 || char === '\n' ? char : ' ';
    if (char === '}') {
      depth = Math.max(0, depth - 1);
    }
  }
  return out;
}
