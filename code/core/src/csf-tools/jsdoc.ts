import type { BlockMarkers, Spec } from 'comment-parser';
import { parse } from 'comment-parser';

/** Compact JSDoc tag map: tag name → list of tag values (e.g. `@example a` → `{ example: ['a'] }`). */
export type JsDocTagMap = Record<string, string[]>;

function groupByTag(specs: Spec[]): Map<string, Spec[]> {
  const groups = new Map<string, Spec[]>();
  for (const spec of specs) {
    const group = groups.get(spec.tag);
    if (group) {
      group.push(spec);
    } else {
      groups.set(spec.tag, [spec]);
    }
  }
  return groups;
}

function hasTags(tags: JsDocTagMap | undefined): tags is JsDocTagMap {
  return !!tags && Object.keys(tags).length > 0;
}

function mergeTags(
  docgenJsDocTags: JsDocTagMap | undefined,
  extractedTags: JsDocTagMap | undefined
): JsDocTagMap {
  if (!hasTags(docgenJsDocTags)) {
    return extractedTags ?? {};
  }
  return { ...(extractedTags ?? {}), ...docgenJsDocTags };
}

/**
 * Splits a bare docblock body (no `/**` markers) into its description and a compact tag map.
 *
 * For CSF story and meta docblocks. The docblocks on a component's declaration are read by
 * {@link extractDeclarationJSDocInfo}; the two differ on malformed input (this one only treats
 * line-leading `@tags` as tags).
 */
export function extractJSDocInfo(jsdocComment: string) {
  const lines = jsdocComment.split('\n');
  // The text does not always come from a JS comment. The HTML comment above a Svelte story is one
  // example, and a line in it can end in `*/`. comment-parser closes the block at the first line that
  // ends in its end marker, so only the closing line that we add carries it: a line of source text
  // never ends in a NUL (`\u0000`) followed by `*/`. comment-parser checks the start marker only
  // before the block opens, so the default is safe.
  const markers: BlockMarkers = { start: '/**', nostart: '/***', delim: '*', end: '\u0000*/' };
  const jsDoc = ['/**', ...lines.map((line) => ` * ${line}`), ` ${markers.end}`].join('\n');

  // `comment-parser` applies one `spacing` mode to the whole block, so we parse twice on purpose.
  // `preserve` keeps blank lines and line breaks in the block description so multi-paragraph
  // component comments still render as Markdown (matching react-docgen's legacy `__docgenInfo`).
  // `compact` collapses each tag value onto a single line, which is the shape tag consumers and
  // snapshots already expect — using `preserve` for both would change multi-line tag values too.
  const preserved = parse(jsDoc, { spacing: 'preserve', markers })[0];
  const parsed = parse(jsDoc, { spacing: 'compact', markers });

  const stringifyTag = (spec: Spec) =>
    (spec.type ? `{${spec.type}} ` : '') + `${spec.name} ${spec.description}`;

  // Tag values containing fenced code blocks (e.g. `@example`) must keep their line breaks:
  // collapsing puts the fences on one line, so the Markdown never renders a code block and a
  // fence's language tag (```tsx) leaks into the text. Both parses see the same tags in the
  // same order, so the preserved counterpart is looked up by index.
  const valueBySpec = new Map(
    parsed[0].tags.map((spec, index) => [
      spec,
      (stringifyTag(spec).includes('```')
        ? stringifyTag(preserved.tags[index])
        : stringifyTag(spec)
      ).trim(),
    ])
  );

  return {
    description: preserved.description,
    tags: Object.fromEntries(
      Array.from(groupByTag(parsed[0].tags), ([tag, specs]) => [
        tag,
        specs.map((spec) => valueBySpec.get(spec)!),
      ])
    ) as JsDocTagMap,
  };
}

/** A docblock, from `/**` to its end, and the column that it starts at. */
export interface Docblock {
  text: string;
  column: number;
}

// The text of a docblock's description, or of one of its tags, as TypeScript keeps it: without the
// `*` that opens a line, and without the indentation up to the margin, which is the column where
// the text starts. A line that is indented further keeps what goes beyond the margin, so code in
// an `@example` keeps its shape.
class DocblockText {
  private readonly parts: string[] = [];
  private margin: number | undefined;
  private sawAsterisk = true;
  // A text begins after `/**` or after the name of a tag, where no `*` opens the line.
  atLineStart = true;
  inBackticks = false;

  constructor(public column: number) {}

  whitespace(text: string) {
    if (this.margin !== undefined && this.column + text.length > this.margin) {
      this.parts.push(text.slice(this.margin - this.column));
    }
    this.column += text.length;
  }

  // Whether the `*` opens the line. One that does not is text.
  asterisk() {
    if (!this.atLineStart || this.sawAsterisk) {
      return false;
    }
    this.sawAsterisk = true;
    this.column += 1;
    return true;
  }

  text(text: string) {
    this.margin ||= this.column;
    this.parts.push(text);
    this.column += text.length;
    this.atLineStart = false;
  }

  newline() {
    this.parts.push('\n');
    this.column = 0;
    this.atLineStart = true;
    this.sawAsterisk = false;
    this.inBackticks = false;
  }

  toString() {
    return this.parts.join('').trim();
  }
}

const WHITESPACE = /[ \t]+/y;
const TEXT = /[^\n`@]+/y;
const TEXT_IN_BACKTICKS = /[^\n`]+/y;
// As TypeScript names a tag: an identifier that can have a `-` after its start, or nothing.
const TAG_NAME = /(?:[\p{ID_Start}$_][\p{ID_Continue}$‌‍-]*)?/uy;
// What follows a tag's name up to its text: spaces, and line breaks with the `*` that opens a line.
const BEFORE_TAG_TEXT = /[ \t]*(?:\n[ \t]*\*?[ \t]*)*/y;

function match(pattern: RegExp, source: string, position: number) {
  pattern.lastIndex = position;
  return pattern.exec(source)?.[0] ?? '';
}

// Within a line, an `@` starts a tag between a space and text, as in `see @angular/cdk`.
const startsTagWithinLine = (source: string, position: number) =>
  /[ \t]/.test(source[position - 1] ?? '') && !/\s/.test(source[position + 1] ?? '');

// Returns the position of the next tag, or the end of the docblock.
function readText(source: string, start: number, text: DocblockText, isTag: boolean) {
  let position = start;
  while (position < source.length) {
    const char = source[position];
    if (char === '\n') {
      text.newline();
      position += 1;
    } else if (text.atLineStart && (char === ' ' || char === '\t')) {
      const whitespace = match(WHITESPACE, source, position);
      text.whitespace(whitespace);
      position += whitespace.length;
    } else if (char === '*' && text.asterisk()) {
      position += 1;
    } else if (
      char === '@' &&
      !text.inBackticks &&
      (text.atLineStart || startsTagWithinLine(source, position))
    ) {
      return position;
    } else if (char === '`') {
      // In the text of a tag, an `@` between backticks on one line starts no tag.
      text.inBackticks = isTag && !text.inBackticks;
      text.text(char);
      position += 1;
    } else {
      const part = match(text.inBackticks ? TEXT_IN_BACKTICKS : TEXT, source, position) || char;
      text.text(part);
      position += part.length;
    }
  }
  return position;
}

function parseDocblock({ text, column }: Docblock) {
  const source = text.slice(3, -2);
  // The first line starts where text after `/** ` does, however many spaces come before it.
  const description = new DocblockText(column + 4);
  let position = readText(source, match(WHITESPACE, source, 0).length, description, false);

  // TypeScript measures every tag from the column of the first one.
  const tagColumn = description.column;
  const tags: [name: string, value: string][] = [];
  while (position < source.length) {
    const name = match(TAG_NAME, source, position + 1);
    const skipped = match(BEFORE_TAG_TEXT, source, position + 1 + name.length);
    const textStart = position + 1 + name.length + skipped.length;
    // Text that starts on a later line has its margin at the tag, and keeps what it is indented
    // beyond that.
    const indentation = skipped.includes('\n') ? skipped.slice(skipped.lastIndexOf('\n') + 1) : '';
    const value = new DocblockText(indentation ? tagColumn : tagColumn + textStart - position);
    if (indentation.length > tagColumn) {
      value.text(indentation.slice(tagColumn));
    }
    position = readText(source, textStart, value, true);
    tags.push([name, value.toString()]);
  }

  return { description: description.toString(), tags };
}

/**
 * The description and tag map of a declaration, from its docblocks, as an editor shows them on
 * hover. A tag can start mid-sentence, and a name declared more than once, as a component with
 * overloads or with a type of its name, has the descriptions of its docblocks on a line each.
 *
 * This is how docgen reads the docs of a component. It follows TypeScript for docblocks as they
 * are usually written, and is not its checker: an inline `{@link}` and the type of a tag, as in
 * `@param {Props} props`, stay as written.
 *
 * The docblocks have `\n` line endings, and the text within one gets `lineEnding`.
 */
export function extractDeclarationJSDocInfo(docblocks: Docblock[], lineEnding = '\n') {
  const withLineEnding = (text: string) =>
    lineEnding === '\n' ? text : text.replaceAll('\n', lineEnding);
  const descriptions = new Set<string>();
  const tags: JsDocTagMap = {};
  for (const docblock of docblocks) {
    const parsed = parseDocblock(docblock);
    if (parsed.description) {
      descriptions.add(withLineEnding(parsed.description));
    }
    for (const [name, value] of parsed.tags) {
      (tags[name] ??= []).push(withLineEnding(value));
    }
  }
  return { description: [...descriptions].join('\n'), tags };
}

/**
 * Resolves the description, summary, and tag map a docgen payload reports.
 *
 * The CSF `meta` docblock wins over the docgen engine's own component description, and an explicit
 * `@describe` / `@desc` tag wins over the block description. Docgen/provider tags win over same
 * named docblock tags, but a provider that found no tags must not suppress the docblock's own.
 * `extractStoryJSDocInfo` reuses this for story docblocks, so both resolve tags identically.
 */
export function extractComponentDescription(
  metaJsDoc: string | undefined,
  docgenDescription: string | undefined,
  docgenJsDocTags?: JsDocTagMap
) {
  const jsdocComment = metaJsDoc || docgenDescription;
  const extracted = jsdocComment ? extractJSDocInfo(jsdocComment) : undefined;
  const tags = mergeTags(docgenJsDocTags, extracted?.tags);
  const description = extracted?.description;

  return {
    description: ((tags?.describe?.[0] || tags?.desc?.[0]) ?? description)?.trim(),
    summary: tags.summary?.[0],
    jsDocTags: tags,
  };
}
