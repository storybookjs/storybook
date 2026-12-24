import type { StoryIndex } from 'storybook/internal/types';

import { buildArgsParam } from '../../../../router/utils.ts';
import type { PreviewStoriesOutput } from './definition.ts';
import { findStoryIds } from './find-story-ids.ts';
import type { PreviewStoryInput } from './story-input.ts';

export type PreviewStoriesParams = {
  origin: string;
  index: StoryIndex;
  stories: PreviewStoryInput[];
};

/**
 * Resolves story selectors to preview URLs (and per-input errors).
 *
 * Pure helper: callers supply origin + index; no I/O.
 */
export function previewStories({
  origin,
  index,
  stories,
}: PreviewStoriesParams): Pick<PreviewStoriesOutput, 'stories'> {
  const resolvedStories = findStoryIds(index, stories);
  const result: PreviewStoriesOutput['stories'] = [];

  for (const story of resolvedStories) {
    if ('errorMessage' in story) {
      result.push({
        input: story.input,
        error: story.errorMessage,
      });
      continue;
    }

    const indexEntry = story.entry;
    let previewUrl = `${origin}/?path=/story/${indexEntry.id}`;

    const argsParam = buildArgsParam({}, story.input.props ?? {});
    if (argsParam) {
      previewUrl += `&args=${argsParam}`;
    }

    const globalsParam = buildArgsParam({}, story.input.globals ?? {});
    if (globalsParam) {
      previewUrl += `&globals=${globalsParam}`;
    }

    result.push({
      title: indexEntry.title,
      name: indexEntry.name,
      previewUrl,
    });
  }

  return { stories: result };
}
