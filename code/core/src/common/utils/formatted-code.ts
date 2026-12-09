import { sliceTemplate, stripHoles } from '../../docs-tools/snippetTemplate.ts';
import type {
  MarkupRange,
  PrintedStoryDoc,
} from '../../shared/open-service/services/story-docs/types.ts';
import { type CodeLanguageName, formatCode } from './formatter.ts';
import { formattedTemplate } from './formattedTemplate.ts';

// How wide the Storybook UI shows a story's code, in columns: where there is room for it, and
// where there is not, such as on a phone.
const WIDE = 80;
const NARROW = 40;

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
  const range = markupRange ?? { start: 0, end: snippet.length };
  const markup = readMarkup(snippet.slice(range.start, range.end), snippet, range);
  // A template that does not print the snippet would not fill as it.
  const sliced =
    template && stripHoles(template) === snippet
      ? sliceTemplate(template, range.start, range.end)
      : undefined;
  // Each hole holds what it prints as the markup reads, out of its template literal.
  const holes =
    sliced && range.templateLiteral
      ? sliced.map((segment) =>
          typeof segment === 'string'
            ? unescapeTemplateLiteral(segment)
            : { ...segment, text: unescapeTemplateLiteral(segment.text) }
        )
      : sliced;
  const written = (code: string) => (holes ? formattedTemplate(holes, code) : code);
  const codes = await Promise.all(
    [WIDE, NARROW].map((width) => formatCode(filePath, markup, width, language))
  );
  const [wide, narrow] = codes.map((code) => (code === undefined ? undefined : written(code)));
  if (wide === undefined || narrow === undefined) {
    return { ...story, markup: written(markup) ?? markup };
  }
  return { ...story, markup: wide, ...(codes[1] !== codes[0] && { narrow }) };
}

/**
 * `markup`, the part of `snippet` in `range`, as it reads by itself: every line after its first
 * without the indent of the line the markup starts on, which is what a provider that indents its
 * markup added to the lines of its code. A line of a multi-line string loses that indent too, so a
 * provider names a range only where that changes no string.
 */
export function readMarkup(markup: string, snippet: string, range: MarkupRange): string {
  const lineStart = snippet.lastIndexOf('\n', range.start - 1) + 1;
  const indent = /^[ \t]*/.exec(snippet.slice(lineStart, range.start))![0].length;
  const dedented =
    indent === 0 ? markup : markup.replace(new RegExp(`\\n[ \\t]{1,${indent}}`, 'g'), '\n');
  return range.templateLiteral ? unescapeTemplateLiteral(dedented) : dedented;
}

/** Code out of a template literal, as it reads: without the escapes of `\\`, `` ` `` and `${`. */
const unescapeTemplateLiteral = (code: string) => code.replace(/\\(\\|`|\$\{)/g, '$1');
