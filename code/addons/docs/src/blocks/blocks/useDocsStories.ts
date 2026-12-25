import { useContext } from 'react';

import { Tag } from 'storybook/internal/preview-api';
import type { PreparedStory } from 'storybook/internal/types';

import { DocsContext } from './DocsContext.ts';
import { usePrimaryStory } from './usePrimaryStory.ts';
import type { DocsParameters } from '../../types.ts';

// The stories the `Stories` block lists on the current docs page.
export const useDocsStories = ({ includePrimary = true } = {}): PreparedStory[] => {
  const { componentStories, projectAnnotations, getStoryContext } = useContext(DocsContext);
  const primaryStory = usePrimaryStory();

  let stories = componentStories();
  const filter = (projectAnnotations.parameters as DocsParameters | undefined)?.docs?.stories
    ?.filter;
  if (filter) {
    stories = stories.filter((story) => filter(story, getStoryContext(story)));
  }
  // NOTE: `DocsContext.filterByAutodocs` tells autodocs pages from MDX pages, and `usePrimaryStory`
  // uses it. This list still keys off whether ANY story has the 'autodocs' tag: when none does, all
  // stories are shown, as before https://github.com/storybookjs/storybook/pull/26634. Switching to
  // `filterByAutodocs` would change which stories `Stories` lists on MDX pages.
  const hasAutodocsTaggedStory = stories.some((story) => story.tags?.includes(Tag.AUTODOCS));
  if (hasAutodocsTaggedStory) {
    // Don't show stories where mount is used in docs.
    // As the play function is not running in docs, and when mount is used, the mounting is happening in play itself.
    stories = stories.filter((story) => story.tags?.includes(Tag.AUTODOCS) && !story.usesMount);
  }
  return includePrimary ? stories : stories.filter((story) => story.id !== primaryStory?.id);
};
