import { sliceTemplate } from '../../docs-tools/snippetTemplate.ts';
import { readMarkup } from '../../shared/open-service/services/story-docs/snippet.ts';
import type { StoryDoc } from '../../shared/open-service/services/story-docs/types.ts';
import { type CodeLanguageName, formatCode } from './formatter.ts';
import { formattedTemplate } from './formattedTemplate.ts';

// How wide the Storybook UI shows a story's code, in columns: where there is room for it, and
// where there is not, such as on a phone.
const WIDE = 80;
const NARROW = 40;

/**
 * The story with its code, the part of its snippet its `markupRange` names, as the project's
 * Prettier writes it in `language`; see `StoryDoc.formatted`. A story whose code Prettier cannot
 * write, or whose holes it cannot keep, is shown as it is printed.
 */
export async function withFormattedCode(
  story: StoryDoc,
  filePath: string,
  language: CodeLanguageName
): Promise<StoryDoc> {
  const { snippet, template, markupRange } = story;
  if (snippet === undefined) {
    return story;
  }
  const range = markupRange ?? { start: 0, end: snippet.length };
  const markup = readMarkup(snippet.slice(range.start, range.end), snippet, range);
  const holes = template ? sliceTemplate(template, range.start, range.end) : [markup];
  const [wide, narrow] = await Promise.all(
    [WIDE, NARROW].map((width) => formatCode(filePath, markup, width, language))
  );
  if (!holes || wide === undefined || narrow === undefined) {
    return story;
  }
  const formatted = {
    ...(wide !== markup && { wide: formattedTemplate(holes, wide) }),
    ...(narrow !== wide && { narrow: formattedTemplate(holes, narrow) }),
  };
  const forms = Object.values(formatted);
  return forms.length > 0 && forms.every(Boolean) ? { ...story, formatted } : story;
}
