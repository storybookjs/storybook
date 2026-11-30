/** The columns a snippet line holds before an opening tag on it breaks, as Prettier's default. */
export const SNIPPET_PRINT_WIDTH = 80;

/** One level of indentation in a snippet. */
export const SNIPPET_INDENT = '  ';

/** Whether `line` fits on one line of a snippet. */
export const fitsOnLine = (line: string) =>
  line.length <= SNIPPET_PRINT_WIDTH && !line.includes('\n');

/** An opening tag, as a renderer prints it. */
export interface OpeningTag {
  /** `<` and the tag name, with anything it prints before its attributes, such as `<div #ref`. */
  open: string;
  attributes: string[];
  /**
   * Holes that print nothing in the static snippet, such as the one for the attributes a control
   * adds, given the whitespace that stands before each attribute.
   */
  holes?: (separator: string) => string;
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
 * that spans no lines stays on the tag's line, however long.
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
    broken = !fitsOnLine(`${before}${measure(inlineTag(tag))}${measure(after)}`),
  }: TagPosition = {}
): { text: string; broken: boolean } {
  const { open, attributes, holes = () => '', close } = tag;
  const lone = attributes.length === 1 && !measure(attributes[0]).includes('\n');
  if (attributes.length === 0 || lone || !broken) {
    return { text: inlineTag(tag), broken: false };
  }
  const separator = `\n${indent}${SNIPPET_INDENT}`;
  return {
    text: `${open}${attributes.map((attribute) => `${separator}${attribute}`).join('')}${holes(
      separator
    )}\n${indent}${close}`,
    broken: true,
  };
}

const inlineTag = ({ open, attributes, holes = () => '', close }: OpeningTag) =>
  `${open}${attributes.map((attribute) => ` ${attribute}`).join('')}${holes(' ')}${
    close === '/>' ? ' />' : '>'
  }`;
