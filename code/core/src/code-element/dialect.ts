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

/**
 * Of `names`, the one the component `element` draws is called, as `dialect` finds it: by `draws`,
 * or else by the names its tag finds a component by, in their order.
 */
export function componentOf(
  element: CodeElement,
  names: readonly string[],
  dialect = getCodeDialect()
): string | undefined {
  if (dialect?.draws) {
    return names.find((name) => dialect.draws!(element, name));
  }
  return (dialect?.names?.(element.name) ?? [element.name]).find((name) => names.includes(name));
}
