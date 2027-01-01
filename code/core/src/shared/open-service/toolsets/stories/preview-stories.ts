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

function encodeForUrl(values: Record<string, unknown> = {}) {
  return {
    param: buildArgsParam({}, values),
    omitted: Object.keys(values).filter((key) => !buildArgsParam({}, { [key]: values[key] })),
  };
}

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
    const args = encodeForUrl(story.input.props);
    const globals = encodeForUrl(story.input.globals);
    let previewUrl = `${origin}/?path=/story/${indexEntry.id}`;

    if (args.param) {
      previewUrl += `&args=${args.param}`;
    }

    if (globals.param) {
      previewUrl += `&globals=${globals.param}`;
    }

    result.push({
      title: indexEntry.title,
      name: indexEntry.name,
      previewUrl,
      ...(args.omitted.length > 0 && { omittedProps: args.omitted }),
      ...(globals.omitted.length > 0 && { omittedGlobals: globals.omitted }),
    });
  }

  return { stories: result };
}
