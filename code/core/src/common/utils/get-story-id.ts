import { relative } from 'node:path';

import { sanitize, storyNameFromExport, toId } from 'storybook/internal/csf/csf-utils';
import type { Options, StoriesEntry } from 'storybook/internal/types';

import { dedent } from 'ts-dedent';

import { userOrAutoTitleFromSpecifier } from '../../shared/story-index/autoTitle.ts';
import { normalizeStories, toSpecifierPath } from './normalize-stories.ts';
import { normalizeStoryPath } from './paths.ts';
import { posix } from './posix.ts';

interface StoryIdData {
  storyFilePath: string;
  exportedStoryName: string;
}

type GetStoryIdOptions = StoryIdData & {
  configDir: string;
  stories: StoriesEntry[];
  workingDir?: string;
  userTitle?: string;
  storyFilePath: string;
};

export async function getStoryId(data: StoryIdData, options: Options) {
  const stories = await options.presets.apply('stories', [], options);

  const autoTitle = getStoryTitle({
    ...data,
    stories,
    configDir: options.configDir,
  });

  if (autoTitle === undefined) {
    // eslint-disable-next-line local-rules/no-uncategorized-errors
    throw new Error(dedent`
    The new story file was successfully generated, but we are unable to index it. Please ensure that the new Story file is matched by the 'stories' glob pattern in your Storybook configuration.
    `);
  }

  const storyName = storyNameFromExport(data.exportedStoryName);

  const storyId = toId(autoTitle as string, storyName);
  const kind = sanitize(autoTitle);

  return { storyId, kind };
}

export function getStoryTitle({
  storyFilePath,
  configDir,
  stories,
  workingDir = process.cwd(),
  userTitle,
}: Omit<GetStoryIdOptions, 'exportedStoryName'>) {
  const normalizedStories = normalizeStories(stories, {
    configDir,
    workingDir,
  });

  const relativePath = relative(workingDir, storyFilePath);
  const importPath = posix(normalizeStoryPath(relativePath));

  return normalizedStories
    .map((normalizeStory) =>
      userOrAutoTitleFromSpecifier(
        toSpecifierPath(normalizeStory, importPath, workingDir),
        normalizeStory,
        userTitle
      )
    )
    .filter(Boolean)[0];
}
