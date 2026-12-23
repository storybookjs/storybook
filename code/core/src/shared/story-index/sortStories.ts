import type {
  Addon_Comparator,
  Addon_StorySortParameter,
  Addon_StorySortObjectParameter,
  Addon_StorySortParameterV7,
  IndexEntry,
  IndexEntryLegacy,
  StoryIndexEntry,
} from 'storybook/internal/types';
import type { Parameters, Path, Renderer } from 'storybook/internal/types';
import type { PreparedStory } from 'storybook/internal/types';

import { dedent } from 'ts-dedent';

import { storySort } from './storySort.ts';

const toComparator = (storySortParameter: Addon_StorySortParameterV7): Addon_Comparator<any> =>
  typeof storySortParameter === 'function'
    ? storySortParameter
    : storySort(
        Array.isArray(storySortParameter)
          ? { order: storySortParameter }
          : (storySortParameter as Addon_StorySortObjectParameter)
      );

// Each sorter breaks the ties of the ones before it.
export const combineStorySorts = (
  storySorts: Addon_StorySortParameterV7[]
): Addon_StorySortParameterV7 | undefined => {
  if (storySorts.length <= 1) {
    return storySorts[0];
  }
  const comparators = storySorts.map(toComparator);
  return (a: IndexEntry, b: IndexEntry) => {
    for (const comparator of comparators) {
      // A comparator that returns nothing (or `false`) considers the stories equal, as in Array.sort.
      const result = Number(comparator(a, b)) || 0;
      if (result !== 0) {
        return result;
      }
    }
    return 0;
  };
};

const sortStoriesCommon = (
  stories: IndexEntry[],
  storySortParameter: Addon_StorySortParameterV7 | undefined,
  fileNameOrder: Path[]
) => {
  if (storySortParameter) {
    stories.sort(toComparator(storySortParameter) as (a: IndexEntry, b: IndexEntry) => number);
  } else {
    // Absolute filenames and relative imports cannot match. All ranks are -1.
    if (
      fileNameOrder.every((path) => path.startsWith('/')) &&
      stories.every(({ importPath }) => !importPath.startsWith('/'))
    ) {
      return stories;
    }

    // Iterate backwards so repeated filenames keep their first index.
    const ranks = new Map<Path, number>();
    for (let i = fileNameOrder.length - 1; i >= 0; i--) {
      ranks.set(fileNameOrder[i], i);
    }
    stories.sort((a, b) => (ranks.get(a.importPath) ?? -1) - (ranks.get(b.importPath) ?? -1));
  }
  return stories;
};

export const sortStoriesV7 = (
  stories: IndexEntry[],
  storySortParameter: Addon_StorySortParameterV7 | undefined,
  fileNameOrder: Path[]
) => {
  try {
    return sortStoriesCommon(stories, storySortParameter, fileNameOrder);
  } catch (err) {
    throw new Error(dedent`
    Error sorting stories with sort parameter ${storySortParameter}:

    > ${(err as Error).message}

    Are you using a V6-style sort function in V7 mode?

    More info: https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#v7-style-story-sort
  `);
  }
};

const toIndexEntry = (story: any): StoryIndexEntry => {
  const { id, title, name, parameters, type, subtype, parent } = story;
  return { id, title, name, importPath: parameters.fileName, type, subtype, parent };
};

export const sortStoriesV6 = <TRenderer extends Renderer>(
  stories: [string, PreparedStory<TRenderer>, Parameters, Parameters][],
  storySortParameter: Addon_StorySortParameter,
  fileNameOrder: Path[]
) => {
  if (storySortParameter && typeof storySortParameter === 'function') {
    stories.sort(storySortParameter as (a: IndexEntryLegacy, b: IndexEntryLegacy) => number);
    return stories.map((s) => toIndexEntry(s[1]));
  }

  const storiesV7 = stories.map((s) => toIndexEntry(s[1]));
  return sortStoriesCommon(
    storiesV7,
    storySortParameter as Addon_StorySortParameterV7,
    fileNameOrder
  );
};
