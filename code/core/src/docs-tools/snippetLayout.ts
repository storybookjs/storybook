/** The columns a snippet line holds before an opening tag on it breaks, as Prettier's default. */
export const SNIPPET_PRINT_WIDTH = 80;

/** One level of indentation in a snippet. */
export const SNIPPET_INDENT = '  ';

/** Whether `line` fits on one line of a snippet. */
export const fitsOnLine = (line: string) =>
  line.length <= SNIPPET_PRINT_WIDTH && !line.includes('\n');

/**
 * An attribute as a snippet prints it, or a hole that prints nothing in the static snippet, such as
 * the one for the attributes a control adds, given the whitespace that stands before an attribute.
 */
export type TagAttribute = string | ((separator: string) => string);

/** An opening tag, as a renderer prints it. */
export interface OpeningTag {
  /** `<` and the tag name, with anything it prints before its attributes, such as `<div #ref`. */
  open: string;
  attributes: TagAttribute[];
  /** `/>` for a tag that closes itself. */
  close: '>' | '/>';
}

/** Where an opening tag stands. */
export interface TagPosition {
  /** The indentation of the line the tag starts on. */
  indent?: string;
  /** What stands before the tag on its line, `indent` unless given. */
  before?: string;
  /** What must fit on the tag's line after it, such as its content and closing tag. */
  after?: string;
  /** The text the static snippet prints for code that holds hole marks. */
  measure?: (code: string) => string;
  /** The layout decided for the same tag printed without marks, which overrides the width. */
  broken?: boolean;
}

/**
 * Print an opening tag on one line while that line fits, else with each attribute on a line of its
 * own one level deeper, and the bracket that ends the tag on a line of its own. A lone attribute
 * with a quoted value that spans no lines stays on the tag's line, however long, and an attribute
 * that prints nothing in the static snippet does not count.
 *
 * This follows Prettier's layout of a tag, but does not call Prettier: a template's holes must stand
 * where the static snippet prints them, and the preview prints a changed arg with no formatter.
 */
export function printOpeningTag(
  tag: OpeningTag,
  {
    indent = '',
    before = indent,
    after = '',
    measure = (code) => code,
    broken = !fitsOnLine(`${before}${measure(printAttributes(tag, ' '))}${measure(after)}`),
  }: TagPosition = {}
): { text: string; broken: boolean } {
  const shown = tag.attributes.flatMap((attribute) =>
    typeof attribute === 'string' && measure(attribute) !== '' ? [measure(attribute)] : []
  );
  const lone = shown.length === 1 && /^[^\s="]+="[^"\n]*"$/.test(shown[0]);
  if (shown.length === 0 || lone || !broken) {
    return { text: printAttributes(tag, ' '), broken: false };
  }
  return {
    text: printAttributes(tag, `\n${indent}${SNIPPET_INDENT}`, `\n${indent}`),
    broken: true,
  };
}

const printAttributes = (
  { open, attributes, close }: OpeningTag,
  separator: string,
  beforeClose = close === '/>' ? ' ' : ''
) =>
  `${open}${attributes
    .map((attribute) =>
      typeof attribute === 'string' ? `${separator}${attribute}` : attribute(separator)
    )
    .join('')}${beforeClose}${close}`;

/** A one-line opening tag the story writes, by where it stands in the story's code. */
export interface WrittenTag {
  /** Where its `<` stands. */
  start: number;
  /** Where its name ends, and its attributes begin. */
  nameEnd: number;
  /** Where the bracket that ends it starts. */
  closeStart: number;
  close: '>' | '/>';
}

/**
 * The text between the name and the bracket of an opening tag the story writes on one line, with
 * each attribute on a line of its own, once the attributes the snippet prints make the line too
 * long. `undefined` while the line fits, or where the story writes the tag over several lines.
 * `before` gives what the snippet prints before the tag on its line, from what the story writes.
 */
export function layOutWrittenTag(
  code: string,
  { start, nameEnd, closeStart, close }: WrittenTag,
  attributes: TagAttribute[],
  {
    measure,
    before = (written) => written,
  }: { measure?: (code: string) => string; before?: (written: string) => string } = {}
): string | undefined {
  if (code.slice(start, closeStart).includes('\n')) {
    return undefined;
  }
  const written = code.slice(code.lastIndexOf('\n', start - 1) + 1, start);
  const open = code.slice(start, nameEnd);
  const { text, broken } = printOpeningTag(
    { open, attributes, close },
    { indent: /^[ \t]*/.exec(written)![0], before: before(written), measure }
  );
  return broken ? text.slice(open.length, -close.length) : undefined;
}
