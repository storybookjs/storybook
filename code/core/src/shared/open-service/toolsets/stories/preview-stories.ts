import { buildArgsParam } from '../../../../router/utils.ts';
import type { ResolvedStory } from '../../services/module-graph/schemas.ts';
import type { PreviewStoriesOutput } from './definition.ts';
import type { StoryInput } from './story-input.ts';

export type PreviewStoriesParams = {
  origin: string;
  stories: StoryInput[];
  /** What `core/module-graph`'s `findStories` resolved each of `stories` to, in the same order. */
  found: ResolvedStory[];
};

/**
 * Turns resolved story selectors into preview URLs (and per-input errors).
 *
 * Pure helper: callers supply origin + the resolved stories; no I/O.
 */
export function previewStories({
  origin,
  stories,
  found,
}: PreviewStoriesParams): Pick<PreviewStoriesOutput, 'stories'> {
  const result: PreviewStoriesOutput['stories'] = stories.map((input, position) => {
    const story = found[position];
    if ('error' in story) {
      return { input, error: story.error };
    }

    let previewUrl = `${origin}/?path=/story/${story.id}`;

    const argsParam = buildArgsParam({}, input.props ?? {});
    if (argsParam) {
      previewUrl += `&args=${argsParam}`;
    }

    const globalsParam = buildArgsParam({}, input.globals ?? {});
    if (globalsParam) {
      previewUrl += `&globals=${globalsParam}`;
    }

    return { title: story.title, name: story.name, previewUrl };
  });

  return { stories: result };
}
