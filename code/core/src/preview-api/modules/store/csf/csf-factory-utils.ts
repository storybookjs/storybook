import type {
  Args,
  ComponentAnnotations,
  LegacyStoryAnnotationsOrFn,
  ProjectAnnotations,
  Renderer,
} from 'storybook/internal/types';

import type { Meta, Story } from '../../../../csf/csf-factories.ts';
import { isMeta, isStory } from '../../../../csf/csf-factory-guards.ts';

export function getCsfFactoryAnnotations<
  TRenderer extends Renderer = Renderer,
  TArgs extends Args = Args,
>(
  story: LegacyStoryAnnotationsOrFn<TRenderer> | Story<Renderer>,
  meta?: ComponentAnnotations<TRenderer, TArgs> | Meta<Renderer>,
  projectAnnotations?: ProjectAnnotations<TRenderer>
) {
  return isStory(story)
    ? {
        story: story.input,
        meta: story.meta.input,
        preview: story.meta.preview.composed,
      }
    : { story, meta: isMeta(meta) ? meta.input : meta, preview: projectAnnotations };
}
