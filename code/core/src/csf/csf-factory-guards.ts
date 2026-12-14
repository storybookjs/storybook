import type { Renderer } from 'storybook/internal/types';

import type { Meta, Preview, Story } from './csf-factories.ts';

export function isPreview(input: unknown): input is Preview<Renderer> {
  return input != null && typeof input === 'object' && '_tag' in input && input?._tag === 'Preview';
}

export function isMeta(input: unknown): input is Meta<Renderer> {
  return input != null && typeof input === 'object' && '_tag' in input && input?._tag === 'Meta';
}

export function isStory<TRenderer extends Renderer>(input: unknown): input is Story<TRenderer> {
  return input != null && typeof input === 'object' && '_tag' in input && input?._tag === 'Story';
}

export function getStoryChildren<TRenderer extends Renderer>(
  story: Story<TRenderer>
): Story<TRenderer>[] {
  if ('__children' in story) {
    return story.__children as Story<TRenderer>[];
  }
  return [];
}
