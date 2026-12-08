/** What a tag gives a prop: the value the code writes out, or the code where it says it another way. */
export type CodeValue = { value: unknown } | { code: string };

/** An element of a story's code, as its tag is written. */
export interface CodeElement {
  /** The name its tag is opened with: `Button`, `Menu.Item`, `my-button`. */
  name: string;
  /** Where its tag starts in the code. Writing one of its props leaves that where it is. */
  at: number;
  /** What its tag gives, by prop. What stands between its tags is `children`. */
  props: Record<string, CodeValue>;
}

/** Reads and writes the elements of code in one language; see `codeLanguage`. */
export interface CodeLanguage {
  /** The innermost element the place `at` is in, or touches. */
  elementAt(code: string, at: number): CodeElement | undefined;
  /** The first element of the code, or with a `name`, the first one of that name. */
  firstElement(code: string, name?: string): CodeElement | undefined;
  /**
   * The code with `value` for `prop` of the element at `at`, or without the prop for `undefined`.
   * Nothing else of the code changes. `undefined` when the code stays as it is: no element at `at`
   * or one whose tag is not closed yet, a value the language has no code for, children that are
   * more than a value, or a prop that is as asked already.
   */
  withProp(code: string, at: number, prop: string, value: unknown): string | undefined;
  /**
   * Whether the code is a function that takes something, as a render that takes the story's args
   * does. Code that takes nothing has all it draws written in it.
   */
  takesArgs(code: string): boolean;
}

/**
 * The prop an attribute gives. What it `holds` when that is not what it looks like: an
 * `'expression'` between its quotes, as in Vue's `:count="3"`, or `'code'` that is no value at all,
 * such as a listener or a directive. `alone` is the code it stands for without a value of its own,
 * where that is not `true`: `label` for Svelte's `{label}`.
 */
export interface AttributeReading {
  prop: string;
  holds?: 'expression' | 'code';
  alone?: string;
}

/**
 * How a language writes its tags, for `codeLanguage`. A renderer owns the dialect of its language
 * and registers it with `registerCodeDialect`.
 *
 * Its tags are parsed as JSX or as HTML. In HTML:
 *
 * - `components` says its tags can be components, as in a template: `/>` closes any tag, and a
 *   capitalised name is no element of html, so `<Input>` has children.
 * - `code` is what opens and closes code in the markup, such as `['{', '}']` in Svelte. Code runs to
 *   the brace that matches its first one, and what it holds is never read as markup.
 * - `blocks` matches what else makes the text between two tags code, such as `@if (on) {` in Angular.
 */
export type CodeDialect = (
  | { grammar: 'jsx' }
  | {
      grammar: 'html';
      components?: boolean;
      code?: readonly [open: string, close: string];
      blocks?: RegExp;
    }
) & {
  /**
   * Reads an attribute by what stands before its `=`, which is its name, or code where the language
   * has attributes of code alone. `undefined` for one that gives no prop of its own, such as a
   * spread.
   */
  attribute(name: string): AttributeReading | undefined;
  /**
   * The attribute that gives `value` to `prop`, or `''` where the language leaves it out for that
   * value.
   *
   * @throws {UnprintableArgError} For a value, or a prop, the language has no code for.
   */
  printAttribute(prop: string, value: unknown): string;
  /**
   * A value as it stands between an element's tags.
   *
   * @throws {UnprintableArgError} For a value the language has no code for.
   */
  printChildren(value: unknown): string;
};
