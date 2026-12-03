import type { FC, ReactElement } from 'react';
import React, { useContext } from 'react';

import { Tag } from 'storybook/internal/preview-api';

import { DocsContext } from './DocsContext';
import { DocsStory } from './DocsStory';
import { Heading } from './Heading';
import { withMdxComponentOverride } from './with-mdx-component-override';
import type { DocsParameters } from '../../types.ts';

export interface StoriesProps {
  title?: ReactElement | string;
  includePrimary?: boolean;
  /**
   * Whether stories in the list are forced to always display their initial args, making them
   * non-interactive in autodocs. Set to `false` if your stories use `useArgs` to manage state
   * (controlled components), to make them interactive in autodocs.
   *
   * Note: when disabled, changing Controls will affect ALL instances of the story on the page,
   * including the primary story shown above the Controls table.
   *
   * Takes precedence over the `docs.stories.forceInitialArgs` parameter.
   *
   * @default true
   * @see https://storybook.js.org/docs/api/doc-blocks/doc-block-stories#forceinitialargs
   */
  forceInitialArgs?: boolean;
}

/**
 * Resolve whether stories in a <Stories> block are forced to display their initial args.
 * A prop passed directly to the block wins over the `docs.stories.forceInitialArgs` parameter,
 * which wins over the default of `true` (preserving the current autodocs behavior).
 *
 * The parameter is read from each story's merged parameters (global, component, then story),
 * so a component or story can opt out of frozen args without touching the block.
 */
export const resolveStoriesForceInitialArgs = (
  props: Pick<StoriesProps, 'forceInitialArgs'>,
  parameters?: DocsParameters
): boolean => props.forceInitialArgs ?? parameters?.docs?.stories?.forceInitialArgs ?? true;

const StoriesImpl: FC<StoriesProps> = ({ title = 'Stories', includePrimary = true, ...props }) => {
  const { componentStories, projectAnnotations, getStoryContext } = useContext(DocsContext);

  let stories = componentStories();
  const parameters = projectAnnotations.parameters as DocsParameters | undefined;
  const filter = parameters?.docs?.stories?.filter;
  if (filter) {
    stories = stories.filter((story) => filter(story, getStoryContext(story)));
  }
  // NOTE: this should be part of the default filter function. However, there is currently
  // no way to distinguish a Stories block in an autodocs page from Stories in an MDX file
  // making https://github.com/storybookjs/storybook/pull/26634 an unintentional breaking change.
  //
  // The new behavior here is that if NONE of the stories in the autodocs page are tagged
  // with 'autodocs', we show all stories. If ANY of the stories have autodocs then we use
  // the new behavior.
  const hasAutodocsTaggedStory = stories.some((story) => story.tags?.includes(Tag.AUTODOCS));
  if (hasAutodocsTaggedStory) {
    // Don't show stories where mount is used in docs.
    // As the play function is not running in docs, and when mount is used, the mounting is happening in play itself.
    stories = stories.filter((story) => story.tags?.includes(Tag.AUTODOCS) && !story.usesMount);
  }

  if (!includePrimary) {
    stories = stories.slice(1);
  }

  if (!stories || stories.length === 0) {
    return null;
  }
  return (
    <>
      {typeof title === 'string' ? <Heading>{title}</Heading> : title}
      {stories.map(
        (story) =>
          story && (
            <DocsStory
              key={story.id}
              of={story.moduleExport}
              expanded
              // Resolve per story from its merged parameters, so a component or story level
              // `docs.stories.forceInitialArgs` is honored. The block prop still wins.
              forceInitialArgs={resolveStoriesForceInitialArgs(
                props,
                getStoryContext(story).parameters as DocsParameters
              )}
            />
          )
      )}
    </>
  );
};

export const Stories = withMdxComponentOverride('Stories', StoriesImpl);
