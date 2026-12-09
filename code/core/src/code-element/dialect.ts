import type { CodeDialect, CodeElement } from './types.ts';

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

/** Whether `element` draws the component the code calls `name`, as `dialect` says. */
export const draws = (element: CodeElement, name: string, dialect = getCodeDialect()): boolean =>
  dialect?.draws?.(element, name) ?? element.name === name;
