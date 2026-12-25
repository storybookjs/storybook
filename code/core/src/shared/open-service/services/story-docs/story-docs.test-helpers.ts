import { forEachInput } from '../../../../common/utils/provider-list.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { Tag } from '../../../constants/tags.ts';
import { type RegisterStoryDocsServiceOptions, registerStoryDocsService } from './server.ts';
import type { StoryDocsPayload, StoryDocsProviderInput } from './types.ts';

/** A story-docs provider as most tests write one: it extracts one story file per call. */
export type StoryDocsProviderForOneInput = {
  extract: (input: StoryDocsProviderInput) => Promise<StoryDocsPayload | undefined>;
};

/** `registerStoryDocsService` for a provider that extracts one story file per call. */
export const registerStoryDocsServiceForEachInput = ({
  storyDocsProvider,
  ...options
}: Omit<RegisterStoryDocsServiceOptions, 'storyDocsProvider'> & {
  storyDocsProvider: StoryDocsProviderForOneInput['extract'];
}) => registerStoryDocsService({ ...options, storyDocsProvider: forEachInput(storyDocsProvider) });

export function makeStoryEntry(id: string, title = 'Comp'): IndexEntry {
  return {
    id,
    name: id.split('--').slice(1).join('--') || 'Default',
    title,
    type: 'story',
    subtype: 'story',
    importPath: `./${title.toLowerCase()}.stories.tsx`,
    tags: [Tag.MANIFEST],
  };
}

export function makeStoryDocsPayload(overrides: Partial<StoryDocsPayload> = {}): StoryDocsPayload {
  return {
    id: 'button',
    name: 'Button',
    path: './button.stories.tsx',
    stories: {},
    ...overrides,
  };
}

export function makeGetIndex(entries: IndexEntry[]) {
  const index: StoryIndex = {
    v: 5,
    entries: Object.fromEntries(entries.map((entry) => [entry.id, entry])),
  };
  return () => Promise.resolve(index);
}
