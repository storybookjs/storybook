import type { InputType } from 'storybook/internal/types';

/** What a tag gives a prop: the value the code writes out, or the code where it says it another way. */
export type CodeValue = { value: unknown } | { code: string };

/** An element of a story's code, as its tag is written. */
export interface CodeElement {
  /** The name its tag is opened with: `Button`, `Menu.Item`, `my-button`. */
  name: string;
  /** Where its tag starts in the code. Writing one of its props leaves that where it is. */
  at: number;
  /** What its tag gives, by prop. What stands between its tags is under its language's `content`. */
  props: Record<string, CodeValue>;
}

/**
 * What is being written at a place of the code, from `from` on: the name of a `tag`, or in the tag
 * of `element`, the name of a `prop` or the `text` of one between its quotes. `prop` is the prop
 * that is written there, and `''` in the room between two props. A name that is more than its
 * prop, as Vue's `:count`, is no place.
 */
export type CodePlace = { from: number } & (
  | { writes: 'tag' }
  | { writes: 'prop' | 'text'; element: CodeElement; prop: string }
);

/** Reads and writes the elements of code in one language; see `codeLanguage`. */
export interface CodeLanguage {
  /** Whether the code reads whole: nothing in it is half typed, as an open quote or tag. */
  reads(code: string): boolean;
  /** The innermost element the place `at` is in, or touches. */
  elementAt(code: string, at: number): CodeElement | undefined;
  /** The first element of the code, or with a `name`, the first that draws that component. */
  firstElement(code: string, name?: string): CodeElement | undefined;
  /** The names the tags of the code open with, each once. */
  tagNames(code: string): string[];
  /**
   * The code with `value` for `prop` of the element at `at`, or without the prop for `undefined`.
   * Nothing else of the code changes. `undefined` when the code stays as it is: no element at `at`
   * or one whose tag is not closed yet, a value the language has no code for, children that are
   * more than a value, or a prop that is as asked already.
   */
  withProp(code: string, at: number, prop: string, value: unknown): string | undefined;
  /**
   * Whether the code is a function that takes something, as a render that takes the story's args
   * does. Code that takes nothing has all it draws written in it. Markup never does.
   */
  takesArgs(code: string): boolean;
  /** Whether a bare attribute gives its prop `true`, so that a tag writes a flag as `disabled`. */
  readonly flags: boolean;
  /** What is being written at `at`, where that is something an editor can complete. */
  placeAt(code: string, at: number): CodePlace | undefined;
  /**
   * A prop as a tag first writes it, as what stands before and after the place its value is typed:
   * `['label="', '"']`, and for a prop that `holds` code or listens to an event, what the dialect
   * opens such a prop with.
   */
  openProp(
    prop: string,
    holds: 'text' | 'code' | 'event'
  ): readonly [before: string, after: string];
  /** The prop the content between an element's tags is given as: `children`, or the dialect's. */
  readonly content: string;
  /** Of `names`, the one the component `element` draws is called, as the language finds it. */
  component(element: CodeElement, names: readonly string[]): string | undefined;
  /** How a head names `element`, which draws the component the code calls `name`; see `CodeDialect`. */
  head(element: CodeElement, name: string | undefined): string;
  /** Whether a tag gives `prop`, which its component documents as `argType`; see `CodeDialect`. */
  gives(prop: string, argType: InputType): boolean;
  /** Whether an attribute holds a number as its text; see `CodeDialect`. */
  readonly textNumbers: boolean;
}

/**
 * The prop an attribute gives. What it `holds` when that is not what it looks like: an
 * `'expression'` between its quotes, as in Vue's `:count="3"`, or `'code'` that is no value at all,
 * such as a listener or a directive. `alone` is the code it stands for without a value of its own,
 * where that is not `true`: `label` for Svelte's `{label}`, `''` for a bare attribute in Angular.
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
   * The attribute that gives `prop` code that is still to be typed, or for an `event`, that listens
   * to it, as what stands before and after that code: `['count={', '}']` in JSX, `(clicked)=""` for
   * an Angular output. Without it such a prop is written as one that holds text, `count=""`.
   */
  openAttribute?(prop: string, holds: 'code' | 'event'): readonly [before: string, after: string];
  /**
   * The slot the content between an element's tags fills, where the language fills its slots
   * between the tags, as Vue's `default`. Without it the content is the prop `children`.
   */
  content?: string;
  /** The names a tag finds its component by, in the order it tries them, where that is not the tag. */
  names?(tag: string): readonly string[];
  /**
   * Whether a tag gives `prop`, which its component documents as `argType`. Without it a tag gives
   * every prop. A custom element documents what no attribute gives, such as a slot or a CSS part,
   * and an editor neither offers nor controls those in its tag.
   */
  gives?(prop: string, argType: InputType): boolean;
  /**
   * Whether `element` draws the component the code calls `name`, where its tag alone does not say:
   * Angular calls a component by its CSS selector, which an element matches by its tag and
   * attributes. It takes the place of `names`.
   */
  draws?(element: CodeElement, name: string): boolean;
  /**
   * What a tag opens with to draw the component the code calls `name`, or `undefined` where no tag
   * alone draws it: `button sbButton` for Angular's `button[sbButton]`. Without it a tag opens with
   * `name`, which is then a name of the story's file.
   */
  opens?(name: string): string | undefined;
  /**
   * How a head names `element`, which draws the component the code calls `name`, where its tag
   * alone does not say what it draws: `button hlmBtn` for Angular's `button[hlmBtn]`. Without it, or
   * for `undefined`, a head names the tag.
   */
  head?(element: CodeElement, name: string): string | undefined;
  /**
   * Typed code is markup that the story's own render returns and draws with the args it takes,
   * which markup cannot say: an Angular template. Where the story has a render of its own
   * (`StoryCodeState.ownRender`) that takes args, the args then keep their controls.
   */
  drawnByRender?: true;
  /**
   * An attribute holds text, also for a prop that takes a number: `count="3"` gives the number 3,
   * as html gives an element its attributes.
   */
  textNumbers?: true;
  /**
   * A value as it stands between an element's tags.
   *
   * @throws {UnprintableArgError} For a value the language has no code for.
   */
  printChildren(value: unknown): string;
};
