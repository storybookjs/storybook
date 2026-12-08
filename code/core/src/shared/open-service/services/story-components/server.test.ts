import { afterEach, describe, expect, it, vi } from 'vitest';

import { createTestChannel } from '../../../../channels/test-channel.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { buildStaticFiles, clearRegistry, getService } from '../../server.ts';
import type { DocgenPayload, DocgenProvider, StoryComponent } from '../docgen/types.ts';
import { registerTestModuleGraphService } from '../module-graph/module-graph.test-helpers.ts';
import type { StoryComponentsPayload, StoryComponentsService } from './definition.ts';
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
const cardEntry = makeStoryEntry('card--default', 'Card', './card.stories.tsx');

// The docgen of each component that the story files of a component id name, by that name.
async function namedComponents(service: StoryComponentsService, id: string) {
  const named = await service.queries.storyComponents.loaded({ id });
  return Object.fromEntries(
    Object.entries(named?.components ?? {}).map(([name, key]) => [
      name,
      service.queries.storyComponent.get({ key }),
    ])
  );
}

describe('story components open service', () => {
  it('stores for a component id the names its story file can write, each with the key of a component, and the docgen of each component under its key', async () => {
    const provider = vi.fn<DocgenProvider>(async () =>
      answer({
        ToggleGroup: component('A group of toggles.'),
        ToggleGroupItem: component('One toggle.'),
      })
    );
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry]),
      docgenProvider: provider,
    });

    expect(service.queries.storyComponents.get({ id: 'toggle-group' })).toBeUndefined();

    const named = await service.queries.storyComponents.loaded({ id: 'toggle-group' });

    expect(named).toEqual({
      id: 'toggle-group',
      components: { ToggleGroup: expect.any(String), ToggleGroupItem: expect.any(String) },
    });
    expect(service.queries.storyComponent.get({ key: named!.components.ToggleGroup })).toEqual(
      component('A group of toggles.')
    );
    expect(service.queries.storyComponent.get({ key: named!.components.ToggleGroupItem })).toEqual(
      component('One toggle.')
    );
    expect(provider.mock.calls).toEqual([[{ entry: toggleGroupEntry, storyComponents: true }]]);
  });

  it('gives a component one key, however many component ids name it', async () => {
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry, cardEntry]),
      docgenProvider: async ({ entry }) =>
        entry.importPath === cardEntry.importPath
          ? answer({ Card: component('A card.'), Icon: component('An icon.') })
          : answer({ ToggleGroup: component('A group of toggles.'), Icon: component('An icon.') }),
    });

    const ofToggleGroup = await service.queries.storyComponents.loaded({ id: 'toggle-group' });
    const ofCard = await service.queries.storyComponents.loaded({ id: 'card' });

    expect(ofCard!.components.Icon).toBe(ofToggleGroup!.components.Icon);
    expect(ofCard!.components.Card).not.toBe(ofToggleGroup!.components.ToggleGroup);
  });

  it('answers undefined for a key that no loaded component id names', () => {
    const service = registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry]),
      docgenProvider: async () => undefined,
    });

    expect(service.queries.storyComponent.get({ key: 'constructor' })).toBeUndefined();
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

    await expect(namedComponents(service, 'toggle-group')).resolves.toEqual({
      ToggleGroup: component('From the file of the entry.'),
      Tooltip: component('Only the other file imports it.'),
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

    await expect(namedComponents(service, 'toggle-group')).resolves.toEqual({
      ToggleGroup: component('From the file of the entry.'),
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

  it('extracts a loaded component id again when one of its story files changes, forgets the docgen that no component id names any more, and extracts no component id that was never asked for', async () => {
    const channel = createTestChannel();
    registerTestModuleGraphService();
    const provider = vi.fn<DocgenProvider>(async () =>
      answer({ ToggleGroup: component('A group of toggles.') })
    );
    const getIndex = makeGetIndex([toggleGroupEntry, cardEntry]);
    const service = registerStoryComponentsService({ getIndex, docgenProvider: provider });
    subscribeStoryComponentsToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
    const before = await service.queries.storyComponents.loaded({ id: 'toggle-group' });

    provider.mockImplementation(async () =>
      answer({ ToggleGroup: component('A group of toggles, with a new prop.') })
    );
    await getService('core/module-graph', { internal: true }).commands._applyGraphUpdate({
      bumpedStoryFiles: ['./toggle-group.stories.tsx', './card.stories.tsx'],
    });

    await vi.waitFor(async () =>
      expect(await namedComponents(service, 'toggle-group')).toEqual({
        ToggleGroup: component('A group of toggles, with a new prop.'),
      })
    );
    expect(
      service.queries.storyComponent.get({ key: before!.components.ToggleGroup })
    ).toBeUndefined();
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('keeps the docgen that another component id still names when a component id is extracted again', async () => {
    const channel = createTestChannel();
    registerTestModuleGraphService();
    const provider = vi.fn<DocgenProvider>(async () => answer({ Icon: component('An icon.') }));
    const getIndex = makeGetIndex([toggleGroupEntry, cardEntry]);
    const service = registerStoryComponentsService({ getIndex, docgenProvider: provider });
    subscribeStoryComponentsToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
    await service.queries.storyComponents.loaded({ id: 'toggle-group' });
    await service.queries.storyComponents.loaded({ id: 'card' });

    provider.mockImplementation(async () => answer({ Icon: component('An icon, in a new size.') }));
    await getService('core/module-graph', { internal: true }).commands._applyGraphUpdate({
      bumpedStoryFiles: ['./toggle-group.stories.tsx'],
    });

    await vi.waitFor(async () =>
      expect(await namedComponents(service, 'toggle-group')).toEqual({
        Icon: component('An icon, in a new size.'),
      })
    );
    const ofCard = service.queries.storyComponents.get({ id: 'card' });
    expect(service.queries.storyComponent.get({ key: ofCard!.components.Icon })).toEqual(
      component('An icon.')
    );
  });

  it('writes one static file per component id that names its components, and one per component', async () => {
    registerStoryComponentsService({
      getIndex: makeGetIndex([toggleGroupEntry, cardEntry]),
      docgenProvider: async ({ entry }) =>
        entry.importPath === cardEntry.importPath
          ? answer({ Card: component('A card.'), Icon: component('An icon.') })
          : answer({ ToggleGroup: component('A group of toggles.'), Icon: component('An icon.') }),
    });

    const store = (await buildStaticFiles()) as Record<
      string,
      { components: Record<string, StoryComponentsPayload> }
    >;

    const { ToggleGroup, Icon } =
      store['core/story-components/toggle-group.json'].components['toggle-group'].components;
    const { Card } = store['core/story-components/card.json'].components.card.components;
    expect(store).toEqual({
      'core/story-components/toggle-group.json': {
        components: { 'toggle-group': { id: 'toggle-group', components: { ToggleGroup, Icon } } },
      },
      'core/story-components/card.json': {
        components: { card: { id: 'card', components: { Card, Icon } } },
      },
      [`core/story-components/components/${ToggleGroup}.json`]: {
        docs: { [ToggleGroup]: component('A group of toggles.') },
      },
      [`core/story-components/components/${Card}.json`]: {
        docs: { [Card]: component('A card.') },
      },
      [`core/story-components/components/${Icon}.json`]: {
        docs: { [Icon]: component('An icon.') },
      },
    });
  });
});
