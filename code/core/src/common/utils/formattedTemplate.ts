import { diffChars } from 'diff';

import type { SnippetTemplate } from '../../docs-tools/snippetTemplate.ts';

// The characters of `text` that are not whitespace, and where each stands in it.
function visible(text: string) {
  let chars = '';
  const at: number[] = [];
  for (let index = 0; index < text.length; index++) {
    if (!/\s/.test(text[index])) {
      chars += text[index];
      at.push(index);
    }
  }
  return { chars, at };
}

// Where each of the characters `from` stands among the characters `to`: kept, or changed into
// one other character, such as a quote into another quote.
function follow(from: string, to: string): (number | undefined)[] {
  const moved: (number | undefined)[] = [];
  let at = 0;
  const parts = diffChars(from, to);
  parts.forEach((part, index) => {
    const { length } = part.value;
    if (part.added) {
      at += length;
    } else if (!part.removed) {
      for (let offset = 0; offset < length; offset++) {
        moved.push(at + offset);
      }
      at += length;
    } else {
      // A change is told as what it removed, then what it added.
      const added = parts[index + 1]?.added ? parts[index + 1].value.length : 0;
      for (let offset = 0; offset < length; offset++) {
        moved.push(offset < added ? at + offset : undefined);
      }
    }
  });
  return moved;
}

const QUOTES = `'"\``;
const alike = (a: string, b: string) => a === b || (QUOTES.includes(a) && QUOTES.includes(b));

// The template that prints `formatted`: the code `template` prints, as a formatter wrote it again
// with other whitespace, quotes, parentheses or commas. Each hole stands around the code it stood
// around, as the formatter wrote it, and a hole with a `space` takes the whitespace before it. A
// hole that prints nothing stands after the code it stood after. `undefined` when the formatter
// changed the first or the last character of a hole other than from one quote into another.
export function formattedTemplate<Template extends SnippetTemplate<any>>(
  template: Template,
  formatted: string
): Template | undefined {
  const written = visible(
    template.map((segment) => (typeof segment === 'string' ? segment : segment.text)).join('')
  );
  const shown = visible(formatted);
  const moved = follow(written.chars, shown.chars);
  const result: SnippetTemplate<any> = [];
  // Where the template is in `formatted`, in the code it prints, and in its visible characters.
  let cursor = 0;
  let offset = 0;
  let next = 0;
  for (const segment of template) {
    if (typeof segment === 'string') {
      offset += segment.length;
      continue;
    }
    const inside = (end: number) => next < written.at.length && written.at[next] < end;
    while (inside(offset)) {
      next++;
    }
    const first = next;
    offset += segment.text.length;
    while (inside(offset)) {
      next++;
    }
    let start: number;
    let end: number;
    if (first === next) {
      // Whitespace that is a hole has no place a formatter keeps.
      if (segment.text !== '') {
        return undefined;
      }
      const after = first === 0 ? -1 : moved[first - 1];
      if (after === undefined) {
        return undefined;
      }
      start = end = after < 0 ? 0 : shown.at[after] + 1;
    } else {
      const from = moved[first];
      const to = moved[next - 1];
      if (
        from === undefined ||
        to === undefined ||
        !alike(written.chars[first], shown.chars[from]) ||
        !alike(written.chars[next - 1], shown.chars[to])
      ) {
        return undefined;
      }
      start = shown.at[from];
      end = shown.at[to] + 1;
    }
    const takesSpace = segment.space !== undefined && segment.text !== '';
    const space = takesSpace ? /\s*$/.exec(formatted.slice(cursor, start))![0] : '';
    start -= space.length;
    if (start < cursor) {
      return undefined;
    }
    if (start > cursor) {
      result.push(formatted.slice(cursor, start));
    }
    const hole = { ...segment, text: formatted.slice(start, end) };
    if (takesSpace) {
      hole.space = space;
    } else if (segment.space !== undefined && formatted[start] === '\n') {
      // A hole that prints nothing yet stands where the formatter broke the line: once it prints,
      // it starts a line of its own, as indented as the deeper of the lines around it.
      const indent = (from: number) => /^[ \t]*/.exec(formatted.slice(from))![0];
      const [here, below] = [indent(formatted.lastIndexOf('\n', start - 1) + 1), indent(start + 1)];
      hole.space = `\n${here.length > below.length ? here : below}`;
      // A spread hole that puts whitespace between its args puts the same, one per line.
      if (typeof hole.separator === 'string' && /^\s+$/.test(hole.separator)) {
        hole.separator = hole.space;
      }
    }
    result.push(hole);
    cursor = end;
  }
  if (cursor < formatted.length) {
    result.push(formatted.slice(cursor));
  }
  return result as Template;
}
