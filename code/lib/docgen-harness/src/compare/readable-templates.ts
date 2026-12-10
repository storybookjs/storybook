import { type SnippetTemplate, formatTemplate } from 'storybook/internal/docs-tools';
import type { PrintedStoryDoc, StoryDocsPayload } from 'storybook/internal/types';

/**
 * A story-docs payload as a snapshot reads it best: each story's `template` and `markup` written as
 * one string by `formatTemplate`, so it shows each hole in place in the code, and without its
 * `markupRange`, which `markup` shows, or its `narrow`, which core formats and tests, not the
 * renderer. For snapshots only; it is not read back.
 */
export function withReadableTemplates<Payload>(payload: Payload): Payload;
export function withReadableTemplates(payload: unknown): unknown {
  if (typeof payload !== 'object' || payload === null || !('stories' in payload)) {
    return payload;
  }
  const { stories } = payload as StoryDocsPayload<PrintedStoryDoc>;
  const readable = (code: unknown) =>
    Array.isArray(code) ? formatTemplate(code as SnippetTemplate) : code;
  return {
    ...payload,
    stories: Object.fromEntries(
      Object.entries(stories).map(
        ([id, { markupRange: _markupRange, narrow: _narrow, ...story }]) => [
          id,
          {
            ...story,
            ...(story.template !== undefined && { template: readable(story.template) }),
            ...(story.markup !== undefined && { markup: readable(story.markup) }),
          },
        ]
      )
    ),
  };
}
