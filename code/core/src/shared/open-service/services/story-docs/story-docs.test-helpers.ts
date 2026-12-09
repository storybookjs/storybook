import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { Tag } from '../../../constants/tags.ts';
import type { PrintedStoryDoc, StoryDocsPayload } from './types.ts';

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

export function makeStoryDocsPayload(
  overrides: Partial<StoryDocsPayload<PrintedStoryDoc>> = {}
): StoryDocsPayload<PrintedStoryDoc> {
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
