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

function keysOmittedFromUrl(values: Record<string, unknown>): string[] {
  return Object.keys(values).filter((key) => !buildArgsParam({}, { [key]: values[key] }));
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
    const { props = {}, globals = {} } = story.input;
    let previewUrl = `${origin}/?path=/story/${indexEntry.id}`;

    const argsParam = buildArgsParam({}, props);
    if (argsParam) {
      previewUrl += `&args=${argsParam}`;
    }

    const globalsParam = buildArgsParam({}, globals);
    if (globalsParam) {
      previewUrl += `&globals=${globalsParam}`;
    }

    const omittedProps = keysOmittedFromUrl(props);
    const omittedGlobals = keysOmittedFromUrl(globals);

    result.push({
      title: indexEntry.title,
      name: indexEntry.name,
      previewUrl,
      ...(omittedProps.length > 0 && { omittedProps }),
      ...(omittedGlobals.length > 0 && { omittedGlobals }),
    });
  }

  return { stories: result };
}
