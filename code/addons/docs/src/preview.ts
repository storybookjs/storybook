import type { PreparedStory, TagOptions } from 'storybook/internal/types';

import { PRELOAD_ENTRIES, STORY_FINISHED } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';

import { DocsRenderer } from './DocsRenderer.ts';

const loadDocs = () => import('./render-docs.tsx').catch(() => {});

if (new URLSearchParams(globalThis.location?.search).get('viewMode') === 'docs') {
  // A docs page needs the docs blocks: start loading them now, not after the index and the CSF file.
  loadDocs();
} else {
  // The manager preloads what the user may open next. The docs blocks must not compete with the
  // first story, so they wait until it has finished.
  addons
    .ready()
    .then((channel) => channel.once(STORY_FINISHED, () => channel.once(PRELOAD_ENTRIES, loadDocs)));
}

const excludeTags = Object.entries<Partial<TagOptions>>(globalThis.TAGS_OPTIONS ?? {}).reduce(
  (acc, [tag, option]) => {
    if (option.hideFromAutodocs) {
      acc[tag] = true;
    }
    return acc;
  },
  {} as Record<string, boolean>
);

export const parameters: any = {
  docs: {
    renderer: async () => new DocsRenderer(),
    stories: {
      filter: (story: PreparedStory) => {
        const tags = story.tags || [];
        return (
          tags.filter((tag) => excludeTags[tag]).length === 0 && !story.parameters.docs?.disable
        );
      },
    },
  },
};
