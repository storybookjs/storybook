import type { CodeDialect } from './types.ts';

// On `globalThis`, not in this module: the manager bundles a renderer's dialect with its own copy
// of this file.
const CODE_DIALECT = Symbol.for('storybook/code-element/dialect');

type GlobalWithCodeDialect = typeof globalThis & { [CODE_DIALECT]?: CodeDialect };

/** Registers how the renderer's language writes its tags, for `codeLanguage`. */
export function registerCodeDialect(dialect: CodeDialect): void {
  (globalThis as GlobalWithCodeDialect)[CODE_DIALECT] = dialect;
}

/** The dialect the renderer registered with {@link registerCodeDialect}. */
export const getCodeDialect = (): CodeDialect | undefined =>
  (globalThis as GlobalWithCodeDialect)[CODE_DIALECT];
