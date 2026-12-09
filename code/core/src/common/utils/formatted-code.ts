import { sliceTemplate, stripHoles } from '../../docs-tools/snippetTemplate.ts';
import type {
  MarkupRange,
  PrintedStoryDoc,
} from '../../shared/open-service/services/story-docs/types.ts';
import { type CodeLanguageName, formatCode } from './formatter.ts';
import { formattedTemplate } from './formattedTemplate.ts';

// How wide the Storybook UI shows a story's code, in columns: where there is room for it, and
// where there is not, such as on a phone. A phone 360 pixels wide has room for 30 columns of code in
// a docs page: 238 pixels, after the page's gutters and the code's buttons, of 7.8 a character.
const WIDE = 80;
const NARROW = 30;

/**
 * The story with its `markup` and `narrow`: its code, the part of its snippet its `markupRange`
 * names, as the project's Prettier writes it in `language`; see `StoryDoc.markup`. Each is a
 * template with the holes of the story's `template`, so it follows the controls as the snippet
 * does, or code where the story has no template whose holes it can keep. Code Prettier cannot write
 * is shown as it is printed.
 */
export async function withFormattedCode(
  story: PrintedStoryDoc,
  filePath: string,
  language: CodeLanguageName
): Promise<PrintedStoryDoc> {
  const { snippet, template, markupRange } = story;
  if (snippet === undefined) {
    return story;
  }
  // A template that does not print the snippet would not fill as it.
  const fills = template !== undefined && stripHoles(template) === snippet;
  // A range that cuts through a hole leaves all of the snippet to be the markup, which follows.
  const range =
    markupRange && !(fills && !sliceTemplate(template, markupRange.start, markupRange.end))
      ? markupRange
      : { start: 0, end: snippet.length };
  const read = reader(snippet, range);
  const markup = read(snippet.slice(range.start, range.end));
  // The holes as the markup reads, each around what it prints there.
  const holes = fills
    ? sliceTemplate(template, range.start, range.end)?.map((segment) =>
        typeof segment === 'string' ? read(segment) : { ...segment, text: read(segment.text) }
      )
    : undefined;
  const written = (code: string) => (holes ? formattedTemplate(holes, code) : code);
  const codes = await Promise.all(
    [WIDE, NARROW].map((width) => formatCode(filePath, markup, width, language))
  );
  const [wide, narrow] = codes.map((code) => (code === undefined ? undefined : written(code)));
  if (wide === undefined || narrow === undefined) {
    return { ...story, markup: written(markup) ?? holes ?? markup };
  }
  return { ...story, markup: wide, ...(codes[1] !== codes[0] && { narrow }) };
}

/**
 * `markup`, the part of `snippet` in `range`, as it reads by itself: every line after its first
 * without the indent of the line the markup starts on, which is what a provider that indents its
 * markup added to the lines of its code. A line of a multi-line string loses that indent too, so a
 * provider names a range only where that changes no string.
 */
export const readMarkup = (markup: string, snippet: string, range: MarkupRange): string =>
  reader(snippet, range)(markup);

// Reads code of the part of `snippet` in `range` as it reads by itself; see `readMarkup`.
function reader(snippet: string, range: MarkupRange) {
  const lineStart = snippet.lastIndexOf('\n', range.start - 1) + 1;
  const indent = /^[ \t]*/.exec(snippet.slice(lineStart, range.start))![0].length;
  const lineIndent = indent > 0 && new RegExp(`\\n[ \\t]{1,${indent}}`, 'g');
  return (code: string) => {
    const dedented = lineIndent ? code.replace(lineIndent, '\n') : code;
    // Out of a template literal, without the escapes of `\\`, `` ` `` and `${`.
    return range.templateLiteral ? dedented.replace(/\\(\\|`|\$\{)/g, '$1') : dedented;
  };
}
