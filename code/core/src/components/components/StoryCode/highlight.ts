import type { Parser } from '@lezer/common';
import { highlightCode, tagHighlighter, tags } from '@lezer/highlight';

import { kindClass } from './code-colours.ts';

export type CodeParser = Pick<Parser, 'parse'>;

// Which kind a token is. The editor and the code that stands there before it read the kinds from
// here, and `StoryCode` colours their classes, so the two draw every token alike.
export const highlighter = tagHighlighter([
  { tag: tags.keyword, class: kindClass('keyword') },
  { tag: [tags.atom, tags.number, tags.bool, tags.null], class: kindClass('static') },
  { tag: tags.heading, class: kindClass('keyword') },
  { tag: tags.standard(tags.tagName), class: kindClass('tag') },
  {
    tag: [
      tags.function(tags.variableName),
      tags.definition(tags.function(tags.variableName)),
      tags.tagName,
      tags.className,
    ],
    class: kindClass('definition'),
  },
  { tag: tags.propertyName, class: kindClass('property') },
  { tag: [tags.literal, tags.inserted, tags.url, tags.monospace], class: kindClass('string') },
  { tag: [tags.comment, tags.quote], class: kindClass('comment') },
]);

export interface Piece {
  text: string;
  // The class of its kind, or nothing for plain code.
  kind: string;
}

// The lines of `code` as the pieces `parser` tells apart.
export function highlightLines(parser: CodeParser, code: string): Piece[][] {
  const lines: Piece[][] = [[]];
  highlightCode(
    code,
    parser.parse(code),
    highlighter,
    (text, kind) => lines[lines.length - 1].push({ text, kind }),
    () => lines.push([])
  );
  return lines;
}
