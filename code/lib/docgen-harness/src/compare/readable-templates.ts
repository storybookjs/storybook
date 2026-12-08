import { type SnippetTemplate, formatTemplate } from 'storybook/internal/docs-tools';
import type { StoryDocsPayload } from 'storybook/internal/types';
import { selectMarkupForStory } from 'storybook/open-service';

/**
 * A story-docs payload as a snapshot reads it best: each story's `template` written as one string
 * by `formatTemplate`, so it shows each hole in place in the code, and its `markupRange` as the
 * `markup` the range names, which is what the Storybook UI shows of the story. For snapshots only;
 * it is not read back.
 */
export function withReadableTemplates<Payload>(payload: Payload): Payload;
export function withReadableTemplates(payload: unknown): unknown {
  if (typeof payload !== 'object' || payload === null || !('stories' in payload)) {
    return payload;
  }
  const { stories } = payload as StoryDocsPayload;
  return {
    ...payload,
    stories: Object.fromEntries(
      Object.entries(stories).map(([id, { markupRange, ...story }]) => [
        id,
        {
          ...story,
          ...(markupRange && { markup: selectMarkupForStory(payload as StoryDocsPayload, id) }),
          ...(Array.isArray(story.template) && {
            template: formatTemplate(story.template as SnippetTemplate),
          }),
        },
      ])
    ),
  };
}
