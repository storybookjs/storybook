import { stripHoles } from '../../../../docs-tools/snippetTemplate.ts';
import type { MarkupRange, StoryDoc, StoryDocsPayload } from './types.ts';

/** The code a CSF file import block puts before a story snippet: the block and a blank line. */
export function importPrefix(importBlock: string | undefined): string {
  const trimmedImport = importBlock?.trim();
  return trimmedImport ? `${trimmedImport}\n\n` : '';
}

/** Prepends a CSF file import block to a story snippet. */
export function prependImportToSnippet(importBlock: string | undefined, snippet: string): string {
  return importPrefix(importBlock) + snippet;
}

/** Resolves the story-docs entry for one story from a story-docs payload. */
export function selectStoryDoc(
  payload: StoryDocsPayload | undefined,
  storyId: string
): StoryDoc | undefined {
  return payload?.stories[storyId];
}

/** Resolves the display snippet for one story from a story-docs payload. */
export function selectSnippetForStory(
  payload: StoryDocsPayload | undefined,
  storyId: string
): string | undefined {
  const story = payload?.stories[storyId];
  if (story?.snippet === undefined) {
    return undefined;
  }
  return prependImportToSnippet(payload?.import, story.snippet);
}

/**
 * How one story is drawn, as the Storybook UI shows it: the part of its snippet its provider names
 * with `markupRange`, or all of the snippet, without the import block of its file, as `formatted`
 * writes it where there is room for 80 columns.
 */
export function selectMarkupForStory(
  payload: StoryDocsPayload | undefined,
  storyId: string
): string | undefined {
  const story = payload?.stories[storyId];
  if (story?.snippet === undefined) {
    return undefined;
  }
  const { snippet, markupRange, formatted } = story;
  if (formatted?.wide) {
    return stripHoles(formatted.wide);
  }
  return markupRange
    ? readMarkup(snippet.slice(markupRange.start, markupRange.end), snippet, markupRange)
    : snippet;
}

/**
 * `markup`, the part of `snippet` in `range` or that part with args filled in, as it reads by
 * itself: every line after its first without the indent of the line the markup starts on, which is
 * what a provider that indents its markup added to the lines of its code. A line of a multi-line
 * string loses that indent too, so a provider names a range only where that changes no string.
 */
export function readMarkup(markup: string, snippet: string, range: MarkupRange): string {
  const lineStart = snippet.lastIndexOf('\n', range.start - 1) + 1;
  const indent = /^[ \t]*/.exec(snippet.slice(lineStart, range.start))![0].length;
  const dedented =
    indent === 0 ? markup : markup.replace(new RegExp(`\\n[ \\t]{1,${indent}}`, 'g'), '\n');
  return range.templateLiteral ? unescapeTemplateLiteral(dedented) : dedented;
}

/** Code out of a template literal, as it reads: without the escapes of `\\`, `` ` `` and `${`. */
export const unescapeTemplateLiteral = (code: string) => code.replace(/\\(\\|`|\$\{)/g, '$1');

/** Resolves the incomplete-snippet warning for one story from a story-docs payload. */
export function selectWarningForStory(
  payload: StoryDocsPayload | undefined,
  storyId: string
): string | undefined {
  return payload?.stories[storyId]?.warning;
}
