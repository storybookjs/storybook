import { getCodeDialect } from './dialect.ts';
import type { CodeDialect, CodeLanguage } from './types.ts';

export type * from './types.ts';

/**
 * Reads and writes the elements of code in the language of the renderer, or of `dialect`: which
 * element a place of the code is in, what its tag gives it, and the code with one of its props
 * written another way. `undefined` where the renderer registered no dialect.
 *
 * The parser has the grammar CodeMirror colours that language with. It loads with the first call,
 * so nothing pays for it before an element is read.
 */
export async function codeLanguage(dialect: CodeDialect): Promise<CodeLanguage>;
export async function codeLanguage(): Promise<CodeLanguage | undefined>;
export async function codeLanguage(dialect = getCodeDialect()) {
  if (!dialect) {
    return undefined;
  }
  return dialect.grammar === 'jsx'
    ? (await import('./jsx.ts')).jsx(dialect)
    : (await import('./html.ts')).html(dialect);
}
