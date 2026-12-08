import { afterEach, describe, expect, it, vi } from 'vitest';

import { createTestChannel } from '../../../../channels/test-channel.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { buildStaticFiles, clearRegistry, getService } from '../../server.ts';
import type { DocgenPayload, DocgenProvider, StoryComponent } from '../docgen/types.ts';
import { registerTestModuleGraphService } from '../module-graph/module-graph.test-helpers.ts';
import {
  registerStoryComponentsService,
  subscribeStoryComponentsToModuleGraphChanges,
} from './server.ts';

afterEach(() => {
  clearRegistry();
});

function makeStoryEntry(id: string, title: string, importPath: string): IndexEntry {
  return { id, name: 'Default', title, type: 'story', subtype: 'story', importPath };
}

function makeGetIndex(entries: IndexEntry[]) {
  const index: StoryIndex = {
    v: 5,
    entries: Object.fromEntries(entries.map((entry) => [entry.id, entry])),
  };
  return () => Promise.resolve(index);
}

const component = (description: string): StoryComponent => ({ description, argTypes: {} });

// What a provider answers for one story file.
const answer = (storyComponents: Record<string, StoryComponent>): DocgenPayload => ({
  id: 'toggle-group',
  name: 'ToggleGroup',
  path: './toggle-group.stories.tsx',
  jsDocTags: {},
  storyComponents,
});

const toggleGroupEntry = makeStoryEntry(
  'toggle-group--default',
  'ToggleGroup',
  './toggle-group.stories.tsx'
);

describe('story components open service', () => {
  it('asks the provider for the story components of the story file and stores them', async () => {
    const storyComponents = {
      ToggleGroup: component('A group of toggles.'),
      ToggleGroupItem: component('One toggle.'),
    };
    const provider = vi.fn<DocgenProvider>(async () => answer(storyComponents));
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry]),
      docgenProvider: provider,
    });

    expect(service.queries.storyComponents.get({ id: 'toggle-group' })).toBeUndefined();

    await expect(service.queries.storyComponents.loaded({ id: 'toggle-group' })).resolves.toEqual({
      id: 'toggle-group',
      components: storyComponents,
    });
    expect(provider.mock.calls).toEqual([[{ entry: toggleGroupEntry, storyComponents: true }]]);
  });

  it('stores nothing when no provider names story components', async () => {
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry]),
      docgenProvider: async () => undefined,
    });

    await expect(
      service.queries.storyComponents.loaded({ id: 'toggle-group' })
    ).resolves.toBeUndefined();
  });

  it('names the components of every story file that shares the component id, the file that the index entry of the component stands for winning a name', async () => {
    const documentedEntry = makeStoryEntry(
      'toggle-group--pressed',
      'ToggleGroup',
      './toggle-group.interactions.stories.tsx'
    );
    const provider = vi.fn<DocgenProvider>(async ({ entry }) =>
      entry.importPath === documentedEntry.importPath
        ? answer({ ToggleGroup: component('From the file of the entry.') })
        : answer({
            ToggleGroup: component('From the other file.'),
            Tooltip: component('Only the other file imports it.'),
          })
    );
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry, documentedEntry]),
      docgenProvider: provider,
    });

    await expect(service.queries.storyComponents.loaded({ id: 'toggle-group' })).resolves.toEqual({
      id: 'toggle-group',
      components: {
        ToggleGroup: component('From the file of the entry.'),
        Tooltip: component('Only the other file imports it.'),
      },
    });
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('keeps the components of the other story files when the provider fails for one that the index entry does not stand for', async () => {
    const documentedEntry = makeStoryEntry(
      'toggle-group--pressed',
      'ToggleGroup',
      './toggle-group.interactions.stories.tsx'
    );
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry, documentedEntry]),
      docgenProvider: async ({ entry }) => {
        if (entry.importPath !== documentedEntry.importPath) {
          throw new Error('This story file cannot be read.');
        }
        return answer({ ToggleGroup: component('From the file of the entry.') });
      },
    });

    await expect(service.queries.storyComponents.loaded({ id: 'toggle-group' })).resolves.toEqual({
      id: 'toggle-group',
      components: { ToggleGroup: component('From the file of the entry.') },
    });
  });

  it('fails when the provider fails for the story file that the index entry stands for', async () => {
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry]),
      docgenProvider: async () => {
        throw new Error('This story file cannot be read.');
      },
    });

    await expect(service.queries.storyComponents.loaded({ id: 'toggle-group' })).rejects.toThrow(
      'This story file cannot be read.'
    );
    expect(service.queries.storyComponents.get({ id: 'toggle-group' })).toBeUndefined();
  });

  it('extracts a loaded component id again when one of its story files changes, and no component id that was never asked for', async () => {
    const channel = createTestChannel();
    registerTestModuleGraphService();
    const provider = vi.fn<DocgenProvider>(async () =>
      answer({ ToggleGroup: component('A group of toggles.') })
    );
    const getIndex = makeGetIndex([
      toggleGroupEntry,
      makeStoryEntry('card--default', 'Card', './card.stories.tsx'),
    ]);
    const service = registerStoryComponentsService({ getIndex, docgenProvider: provider });
    subscribeStoryComponentsToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
    await service.queries.storyComponents.loaded({ id: 'toggle-group' });

    provider.mockImplementation(async () =>
      answer({ ToggleGroup: component('A group of toggles, with a new prop.') })
    );
    await getService('core/module-graph', { internal: true }).commands._applyGraphUpdate({
      bumpedStoryFiles: ['./toggle-group.stories.tsx', './card.stories.tsx'],
    });

    await vi.waitFor(() =>
      expect(
        service.queries.storyComponents.get({ id: 'toggle-group' })?.components.ToggleGroup
          .description
      ).toBe('A group of toggles, with a new prop.')
    );
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('writes one static snapshot per component id', async () => {
    registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry]),
      docgenProvider: async () => answer({ ToggleGroup: component('A group of toggles.') }),
    });

    const store = await buildStaticFiles();

    expect(store['core/story-components/toggle-group.json']).toEqual({
      components: {
        'toggle-group': {
          id: 'toggle-group',
          components: { ToggleGroup: component('A group of toggles.') },
        },
      },
    });
  });
});
