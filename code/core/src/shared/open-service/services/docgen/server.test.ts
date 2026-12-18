import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { STORY_INDEX_INVALIDATED } from 'storybook/internal/core-events';

import { createTestChannel, type SpiedTestChannel } from '../../../../channels/test-channel.ts';
import { forEachInput } from '../../../../common/utils/provider-list.ts';
import { Tag } from '../../../../shared/constants/tags.ts';
import type { DocsIndexEntry, IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { buildStaticFiles, clearRegistry, getService } from '../../server.ts';
import { parseManifestRef } from '../../toolsets/docs/access-provider.ts';
import { readAllComponents } from '../component-state-key.ts';
import type { FileChangeEvent } from '../module-graph/engine/adapters/types.ts';
import { registerTestModuleGraphService } from '../module-graph/module-graph.test-helpers.ts';
import {
  resetChangeDetectionAdapterForTests,
  resolveChangeDetectionAdapter,
} from '../module-graph/server.ts';
import { docgenServiceDef } from './definition.ts';
import { docgenManifestRef } from './paths.ts';
import {
  type DocgenProviderForOneInput as DocgenProvider,
  registerDocgenServiceForEachInput as registerDocgenService,
} from './docgen.test-helpers.ts';
import {
  registerDocgenService as registerDocgenServiceWithLists,
  subscribeDocgenToModuleGraphChanges,
} from './server.ts';
import type { DocgenPayload, DocgenProvider as DocgenListProvider } from './types.ts';

afterEach(() => {
  clearRegistry();
});

function makeStoryEntry(id: string, title = 'Comp'): IndexEntry {
  return {
    id,
    name: id.split('--').slice(1).join('--') || 'Default',
    title,
    type: 'story',
    subtype: 'story',
    importPath: `./${title.toLowerCase()}.stories.tsx`,
  };
}

function makeDocgenPayload(overrides: Partial<DocgenPayload> = {}): DocgenPayload {
  return {
    id: 'button',
    name: 'Button',
    path: './button.stories.tsx',
    jsDocTags: {},
    ...overrides,
  };
}

function makeGetIndex(entries: IndexEntry[]) {
  const index: StoryIndex = {
    v: 5,
    entries: Object.fromEntries(entries.map((entry) => [entry.id, entry])),
  };
  return () => Promise.resolve(index);
}

describe('docgen open service', () => {
  describe('extractDocgen command', () => {
    it('hands the resolved index entry to the provider, stores its payload, and returns it', async () => {
      const entry = makeStoryEntry('button--secondary', 'Button');
      const payload = makeDocgenPayload({ description: 'A button' });
      const provider = vi.fn<DocgenProvider>(async () => payload);

      const service = registerDocgenService({
        getIndex: makeGetIndex([entry]),
        docgenProvider: provider,
      });

      const returned = await service.commands.extractDocgen({ id: 'button' });

      expect(returned).toEqual(payload);
      expect(service.queries.docgen.get({ id: 'button' })).toEqual(payload);

      expect(provider).toHaveBeenCalledTimes(1);
      expect(provider.mock.calls[0][0]).toEqual({ entry, detail: 'full' });
    });

    it('prefers a story index entry over attached docs for the same component id', async () => {
      const storyEntry = makeStoryEntry('comp--default', 'Comp');
      const docsEntry = {
        id: 'comp--docs',
        name: 'Docs',
        title: 'Comp/Docs',
        type: 'docs',
        importPath: './comp.mdx',
        storiesImports: ['./wrong.stories.tsx'],
        tags: [Tag.ATTACHED_MDX, 'docs'],
      } satisfies DocsIndexEntry;

      const provider = vi.fn<DocgenProvider>(async () => makeDocgenPayload({ id: 'comp' }));

      const service = registerDocgenService({
        getIndex: makeGetIndex([docsEntry, storyEntry]),
        docgenProvider: provider,
      });

      await service.commands.extractDocgen({ id: 'comp' });

      expect(provider.mock.calls[0][0]).toEqual({ entry: storyEntry, detail: 'full' });
    });

    it('returns undefined and leaves state untouched when the provider returns undefined', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: async () => undefined,
      });

      const returned = await service.commands.extractDocgen({ id: 'button' });

      expect(returned).toBeUndefined();
      expect(service.queries.docgen.get({ id: 'button' })).toBeUndefined();
    });

    it('throws when no entry exists for the component id', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: async () => undefined,
      });

      await expect(service.commands.extractDocgen({ id: 'unknown' })).rejects.toThrow(
        /No story or attached docs entry was found for component id "unknown"/
      );
    });

    it('propagates provider errors out of the command', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: async () => {
          throw new Error('provider blew up');
        },
      });

      await expect(service.commands.extractDocgen({ id: 'button' })).rejects.toThrow(
        'provider blew up'
      );
    });
  });

  describe('docgenForAllComponents query', () => {
    it('returns every extracted component without filtering', async () => {
      const manifestStory = {
        ...makeStoryEntry('button--primary', 'Button'),
        tags: [Tag.MANIFEST],
      };
      const otherStory = makeStoryEntry('card--default', 'Card');

      const service = registerDocgenService({
        getIndex: makeGetIndex([manifestStory, otherStory]),
        docgenProvider: async ({ entry }) =>
          makeDocgenPayload({
            id: entry.importPath.includes('button') ? 'button' : 'card',
            name: entry.importPath.includes('button') ? 'Button' : 'Card',
            path: entry.importPath,
          }),
      });

      await expect(service.queries.docgenForAllComponents.loaded()).resolves.toEqual({
        button: makeDocgenPayload({
          id: 'button',
          name: 'Button',
          path: './button.stories.tsx',
        }),
        card: makeDocgenPayload({
          id: 'card',
          name: 'Card',
          path: './card.stories.tsx',
        }),
      });
    });
  });

  describe('extractAllDocgen command', () => {
    it('records one component`s failure without dropping every other component`s payload', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([
          makeStoryEntry('button--primary', 'Button'),
          makeStoryEntry('card--default', 'Card'),
        ]),
        docgenProvider: async ({ entry }) => {
          if (entry.importPath.includes('button')) {
            throw new TypeError('provider blew up');
          }
          return makeDocgenPayload({ id: 'card', name: 'Card', path: entry.importPath });
        },
      });

      await service.commands.extractAllDocgen(undefined);

      expect(service.queries.docgen.get({ id: 'card' })).toEqual(
        makeDocgenPayload({ id: 'card', name: 'Card', path: './card.stories.tsx' })
      );
      expect(service.queries.docgen.get({ id: 'button' })).toEqual({
        id: 'button',
        name: 'Button',
        path: './button.stories.tsx',
        jsDocTags: {},
        error: { name: 'TypeError', message: 'provider blew up' },
      });
    });
  });

  describe('overlapping extractions', () => {
    it.each(['bulk', 'single'] as const)(
      'resolves docgenForAllComponents.loaded() with the newer payload when the %s extraction finishes first',
      async (finishesFirst) => {
        const bulk = Promise.withResolvers<DocgenPayload>();
        const single = Promise.withResolvers<DocgenPayload>();
        const provider = vi
          .fn<DocgenProvider>()
          .mockReturnValueOnce(bulk.promise)
          .mockReturnValueOnce(single.promise);
        const service = registerDocgenService({
          getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
          docgenProvider: provider,
        });

        const loading = service.queries.docgenForAllComponents.loaded();
        await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
        const extracting = service.commands.extractDocgen({ id: 'button' });
        await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
        const [first, second] = finishesFirst === 'bulk' ? [bulk, single] : [single, bulk];
        first.resolve(makeDocgenPayload({ description: finishesFirst === 'bulk' ? 'old' : 'new' }));
        await new Promise((resolve) => setTimeout(resolve, 20));
        second.resolve(
          makeDocgenPayload({ description: finishesFirst === 'bulk' ? 'new' : 'old' })
        );

        await expect(loading).resolves.toEqual({
          button: makeDocgenPayload({ description: 'new' }),
        });
        await extracting;
      }
    );
  });

  describe('detail', () => {
    const argTypes = { label: { name: 'label' } };
    const basic = makeDocgenPayload({ description: 'A button' });
    const full = makeDocgenPayload({ description: 'A button', argTypes });
    // Reads the props for a full request only, as a renderer does.
    const leveledProvider = () =>
      vi.fn<DocgenProvider>(async ({ detail }) => (detail === 'basic' ? basic : full));
    const register = (docgenProvider: DocgenProvider) =>
      registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider,
      });

    it('stores a basic request as basic, which only a basic request reads', async () => {
      const provider = leveledProvider();
      const service = register(provider);

      await service.commands.extractDocgen({ id: 'button', detail: 'basic' });

      expect(provider.mock.calls[0][0]).toMatchObject({ detail: 'basic' });
      expect(service.queries.docgen.get({ id: 'button' })).toBeUndefined();
      expect(service.queries.docgen.get({ id: 'button', detail: 'basic' })).toEqual({
        ...basic,
        detail: 'basic',
      });
    });

    it('stores a basic request as basic when the provider ignores the detail', async () => {
      const service = register(async () => full);

      await service.commands.extractDocgen({ id: 'button', detail: 'basic' });

      expect(service.queries.docgen.get({ id: 'button' })).toBeUndefined();
    });

    it('replaces a basic payload with a full one, which has no detail', async () => {
      const service = register(leveledProvider());

      await service.commands.extractDocgen({ id: 'button', detail: 'basic' });
      await service.commands.extractDocgen({ id: 'button' });

      expect(service.queries.docgen.get({ id: 'button' })).toEqual(full);
      expect(service.queries.docgen.get({ id: 'button' })).not.toHaveProperty('detail');
    });

    it('keeps a full payload when a basic one is extracted after it', async () => {
      const service = register(leveledProvider());

      await service.commands.extractDocgen({ id: 'button' });
      await service.commands.extractDocgen({ id: 'button', detail: 'basic' });

      expect(service.queries.docgen.get({ id: 'button' })).toEqual(full);
      expect(service.queries.docgen.get({ id: 'button', detail: 'basic' })).toEqual(full);
    });

    it('answers a basic request from a full extraction that is running', async () => {
      const extraction = Promise.withResolvers<DocgenPayload>();
      const provider = vi.fn<DocgenProvider>(() => extraction.promise);
      const service = register(provider);

      const extractingFull = service.commands.extractDocgen({ id: 'button' });
      const extractingBasic = service.commands.extractDocgen({ id: 'button', detail: 'basic' });
      extraction.resolve(full);

      await expect(extractingBasic).resolves.toEqual(full);
      await extractingFull;
      expect(provider).toHaveBeenCalledTimes(1);
    });

    it.each(['basic', 'full'] as const)(
      'stores the full payload when a full request finds a basic extraction running and the %s one finishes first',
      async (finishesFirst) => {
        const extractions = {
          basic: Promise.withResolvers<DocgenPayload>(),
          full: Promise.withResolvers<DocgenPayload>(),
        };
        const service = register(({ detail = 'full' }) => extractions[detail].promise);

        const extractingBasic = service.commands.extractDocgen({ id: 'button', detail: 'basic' });
        const extractingFull = service.commands.extractDocgen({ id: 'button' });
        const [first, second] = finishesFirst === 'basic' ? [basic, full] : [full, basic];
        extractions[finishesFirst].resolve(first);
        await new Promise((resolve) => setTimeout(resolve, 20));
        extractions[finishesFirst === 'basic' ? 'full' : 'basic'].resolve(second);

        await expect(extractingFull).resolves.toEqual(full);
        await extractingBasic;
        expect(service.queries.docgen.get({ id: 'button' })).toEqual(full);
      }
    );

    it('returns from docgenForAllComponents only the payloads that cover the detail asked for', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([
          makeStoryEntry('button--primary', 'Button'),
          makeStoryEntry('card--primary', 'Card'),
        ]),
        docgenProvider: async ({ entry, detail }) =>
          makeDocgenPayload({
            id: entry.id.split('--')[0],
            ...(detail === 'basic' ? {} : { argTypes }),
          }),
      });

      await service.commands.extractDocgen({ id: 'button' });
      await service.commands.extractDocgen({ id: 'card', detail: 'basic' });

      expect(Object.keys(service.queries.docgenForAllComponents.get())).toEqual(['button']);
      expect(Object.keys(service.queries.docgenForAllComponents.get({ detail: 'basic' }))).toEqual([
        'button',
        'card',
      ]);
    });

    it('extracts at basic detail only the components that have no payload', async () => {
      const provider = vi.fn<DocgenProvider>(async ({ entry, detail }) =>
        makeDocgenPayload({
          id: entry.id.split('--')[0],
          ...(detail === 'basic' ? {} : { argTypes }),
        })
      );
      const service = registerDocgenService({
        getIndex: makeGetIndex([
          makeStoryEntry('button--primary', 'Button'),
          makeStoryEntry('card--primary', 'Card'),
        ]),
        docgenProvider: provider,
      });
      await service.commands.extractDocgen({ id: 'button' });

      const listed = await service.queries.docgenForAllComponents.loaded({ detail: 'basic' });
      await service.queries.docgenForAllComponents.loaded({ detail: 'basic' });

      expect(listed).toEqual({
        button: makeDocgenPayload({ argTypes }),
        card: makeDocgenPayload({ id: 'card', detail: 'basic' }),
      });
      expect(provider.mock.calls.map(([input]) => [input.entry.title, input.detail])).toEqual([
        ['Button', 'full'],
        ['Card', 'basic'],
      ]);
    });

    it.each(['basic', 'full'] as const)(
      'keeps the full payloads of an extract-all when a listing starts during it and the %s one finishes first',
      async (finishesFirst) => {
        const extractions = {
          basic: Promise.withResolvers<DocgenPayload>(),
          full: Promise.withResolvers<DocgenPayload>(),
        };
        const provider = vi.fn<DocgenProvider>(
          ({ detail = 'full' }) => extractions[detail].promise
        );
        const service = register(provider);

        const loadingFull = service.queries.docgenForAllComponents.loaded();
        await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
        const listing = service.queries.docgenForAllComponents.loaded({ detail: 'basic' });
        await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
        const [first, second] = finishesFirst === 'basic' ? [basic, full] : [full, basic];
        extractions[finishesFirst].resolve(first);
        await new Promise((resolve) => setTimeout(resolve, 20));
        extractions[finishesFirst === 'basic' ? 'full' : 'basic'].resolve(second);

        await expect(loadingFull).resolves.toEqual({ button: full });
        await expect(listing).resolves.toMatchObject({ button: basic });
        expect(service.queries.docgen.get({ id: 'button' })).toEqual(full);
      }
    );

    it('lists a component that a failing full extraction is running for', async () => {
      const extracting = Promise.withResolvers<DocgenPayload>();
      const provider = vi.fn<DocgenProvider>(({ detail }) =>
        detail === 'basic' ? Promise.resolve(basic) : extracting.promise
      );
      const service = register(provider);

      const extractingFull = service.commands.extractDocgen({ id: 'button' });
      const listing = service.queries.docgenForAllComponents.loaded({ detail: 'basic' });
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
      extracting.reject(new Error('The docgen worker exited'));

      await expect(extractingFull).rejects.toThrow('The docgen worker exited');
      await expect(listing).resolves.toEqual({ button: { ...basic, detail: 'basic' } });
    });

    it('extracts a basic payload that has an error again on the next listing', async () => {
      const provider = vi
        .fn<DocgenProvider>(async () => basic)
        .mockRejectedValueOnce(new Error('The docgen worker exited'));
      const service = register(provider);

      const failed = await service.queries.docgenForAllComponents.loaded({ detail: 'basic' });
      const listed = await service.queries.docgenForAllComponents.loaded({ detail: 'basic' });

      expect(failed.button.error?.message).toBe('The docgen worker exited');
      expect(listed).toEqual({ button: { ...basic, detail: 'basic' } });
    });
  });

  describe('docgen query', () => {
    it('returns undefined synchronously when nothing has been extracted yet', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: async () => makeDocgenPayload(),
      });

      expect(service.queries.docgen.get({ id: 'button' })).toBeUndefined();
    });

    it('.loaded() drives the load body which calls extractDocgen', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: async () => makeDocgenPayload({ description: 'from-loaded' }),
      });

      await expect(service.queries.docgen.loaded({ id: 'button' })).resolves.toEqual(
        makeDocgenPayload({ description: 'from-loaded' })
      );
    });

    it('.loaded() surfaces missing-component errors from the command', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: async () => undefined,
      });

      await expect(service.queries.docgen.loaded({ id: 'unknown' })).rejects.toThrow(
        /No story or attached docs entry was found for component id "unknown"/
      );
    });

    it.each(['Constructor', 'Prototype'])(
      'emits and lists the payload of a component titled %s, whose id is a reserved key',
      async (title) => {
        const id = title.toLowerCase();
        const payload = makeDocgenPayload({ id, name: title });
        const service = registerDocgenService({
          getIndex: makeGetIndex([makeStoryEntry(`${id}--primary`, title)]),
          docgenProvider: async () => payload,
        });
        const emitted: Array<DocgenPayload | undefined> = [];

        const unsubscribe = service.queries.docgen.subscribe({ id }, (state) =>
          emitted.push(state.data)
        );

        await vi.waitFor(() => expect(emitted.at(-1)).toEqual(payload));
        expect(readAllComponents(service.queries.docgenForAllComponents.get())).toEqual({
          [id]: payload,
        });
        unsubscribe();
      }
    );
  });

  describe('manifestIndex command', () => {
    const attachedDocs = (id: string, title: string, tags: string[]): DocsIndexEntry => ({
      id,
      name: 'Docs',
      title,
      type: 'docs',
      importPath: `./${title.toLowerCase()}.mdx`,
      storiesImports: [`./${title.toLowerCase()}.stories.tsx`],
      tags: [Tag.ATTACHED_MDX, ...tags],
    });
    const tagged = (entry: IndexEntry): IndexEntry => ({ ...entry, tags: [Tag.MANIFEST] });

    it('returns the manifest-tagged components and standalone docs in index order', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([
          tagged(makeStoryEntry('zebra--primary', 'Zebra')),
          tagged(makeStoryEntry('alpha--primary', 'Alpha')),
          makeStoryEntry('untagged--primary', 'Untagged'),
          attachedDocs('alpha--docs', 'Alpha', [Tag.MANIFEST]),
          attachedDocs('alpha--private', 'Alpha', []),
          attachedDocs('only-docs--docs', 'Only-Docs', [Tag.MANIFEST]),
          {
            id: 'guide--docs',
            name: 'Guide',
            title: 'Guides/Intro',
            type: 'docs',
            importPath: './guide.mdx',
            storiesImports: [],
            tags: [Tag.UNATTACHED_MDX, Tag.MANIFEST],
          },
        ]),
        docgenProvider: async () => undefined,
      });

      await expect(service.commands.manifestIndex(undefined)).resolves.toEqual({
        components: [
          { id: 'zebra', title: 'Zebra', storyBased: true, attachedDocIds: [] },
          { id: 'alpha', title: 'Alpha', storyBased: true, attachedDocIds: ['alpha--docs'] },
          {
            id: 'only-docs',
            title: 'Only-Docs',
            storyBased: false,
            attachedDocIds: ['only-docs--docs'],
          },
        ],
        docs: [{ id: 'guide--docs', name: 'Guide', title: 'Guides/Intro' }],
      });
    });

    it('returns the name and id of each manifest story only when story ids are asked for', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([
          tagged(makeStoryEntry('button--primary', 'Button')),
          makeStoryEntry('button--hidden', 'Button'),
          tagged(makeStoryEntry('button--secondary', 'Button')),
        ]),
        docgenProvider: async () => undefined,
      });

      const listed = await service.commands.manifestIndex({ withStoryIds: true });
      const plain = await service.commands.manifestIndex(undefined);

      expect(listed.components[0].stories).toEqual([
        { id: 'button--primary', name: 'primary' },
        { id: 'button--secondary', name: 'secondary' },
      ]);
      expect(plain.components[0]).not.toHaveProperty('stories');
    });

    it('reads the index again on every call', async () => {
      const entries = [tagged(makeStoryEntry('button--primary', 'Button'))];
      const service = registerDocgenService({
        getIndex: () => makeGetIndex(entries)(),
        docgenProvider: async () => undefined,
      });

      await service.commands.manifestIndex(undefined);
      entries.push(tagged(makeStoryEntry('card--primary', 'Card')));
      const { components } = await service.commands.manifestIndex(undefined);

      expect(components.map(({ id }) => id)).toEqual(['button', 'card']);
    });

    it('lists a docs entry tagged both attached and unattached as a standalone doc only', async () => {
      const service = registerDocgenService({
        getIndex: makeGetIndex([
          tagged(makeStoryEntry('button--primary', 'Button')),
          attachedDocs('button--docs', 'Button', [Tag.UNATTACHED_MDX, Tag.MANIFEST]),
        ]),
        docgenProvider: async () => undefined,
      });

      await expect(service.commands.manifestIndex(undefined)).resolves.toEqual({
        components: [{ id: 'button', title: 'Button', storyBased: true, attachedDocIds: [] }],
        docs: [{ id: 'button--docs', name: 'Docs', title: 'Button' }],
      });
    });
  });

  describe('module graph hot refresh', () => {
    let channel: SpiedTestChannel;

    beforeEach(() => {
      channel = createTestChannel();
      registerTestModuleGraphService();
    });

    // The module graph reports the changed file, and its refresh reads the index, before the story
    // index is invalidated.
    const changeButtonStoryFile = async (applyChange: () => void) => {
      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({ bumpedStoryFiles: ['./button.stories.tsx'] });
      await new Promise((resolve) => setTimeout(resolve, 20));
      applyChange();
      channel.emitExternal(STORY_INDEX_INVALIDATED);
    };

    it('does not re-extract on registration alone', async () => {
      const provider = vi.fn<DocgenProvider>(async () => makeDocgenPayload());
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: provider,
      });
      await service.queries.docgen.loaded({ id: 'button' });

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({
        bumpedStoryFiles: ['./button.stories.tsx'],
      });

      await expect(
        vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2), { timeout: 200 })
      ).rejects.toThrow();
    });

    it('refreshes already-extracted components without loading every bumped component', async () => {
      const buttonEntry = makeStoryEntry('button--primary', 'Button');
      const cardEntry = makeStoryEntry('card--primary', 'Card');
      const provider = vi.fn<DocgenProvider>(async ({ entry }) =>
        makeDocgenPayload({
          id: entry.id.split('--')[0],
          name: entry.title,
          path: entry.importPath,
        })
      );
      const getIndex = makeGetIndex([buttonEntry, cardEntry]);
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });

      await service.queries.docgen.loaded({ id: 'button' });

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({
        bumpedStoryFiles: ['./button.stories.tsx', './card.stories.tsx'],
      });

      await vi.waitFor(() =>
        expect(provider.mock.calls.map(([input]) => input.entry.importPath)).toEqual([
          './button.stories.tsx',
          './button.stories.tsx',
        ])
      );
    });

    it('refreshes already-extracted components when their story file changes', async () => {
      const buttonEntry = makeStoryEntry('button--primary', 'Button');
      const cardEntry = makeStoryEntry('card--primary', 'Card');
      const provider = vi.fn<DocgenProvider>(async ({ entry }) =>
        makeDocgenPayload({
          id: entry.id.split('--')[0],
          name: entry.title,
          path: entry.importPath,
        })
      );
      const getIndex = makeGetIndex([buttonEntry, cardEntry]);
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });

      await service.queries.docgen.loaded({ id: 'button' });

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({
        bumpedStoryFiles: ['./button.stories.tsx'],
      });

      await vi.waitFor(() =>
        expect(provider.mock.calls.map(([input]) => input.entry.importPath)).toEqual([
          './button.stories.tsx',
          './button.stories.tsx',
        ])
      );
    });

    it('asks the provider once for the components that one change refreshes', async () => {
      const entries = Array.from({ length: 10 }, (_, i) =>
        makeStoryEntry(`comp${i}--primary`, `Comp${i}`)
      );
      const provider = vi.fn<DocgenListProvider>(
        forEachInput(async ({ entry }) => makeDocgenPayload({ id: entry.id.split('--')[0] }))
      );
      const getIndex = makeGetIndex(entries);
      const service = registerDocgenServiceWithLists({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.commands.extractAllDocgen(undefined);
      provider.mockClear();

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({
        bumpedStoryFiles: entries.map((entry) => entry.importPath),
      });

      await vi.waitFor(() => expect(provider).toHaveBeenCalled());
      expect(provider.mock.calls.map(([inputs]) => inputs.length)).toEqual([10]);
    });

    it('reads the stored components once per change, not once per changed component', async () => {
      const entries = Array.from({ length: 10 }, (_, i) =>
        makeStoryEntry(`comp${i}--primary`, `Comp${i}`)
      );
      const provider = vi.fn<DocgenProvider>(async ({ entry }) =>
        makeDocgenPayload({ id: entry.id.split('--')[0] })
      );
      const getIndex = makeGetIndex(entries);
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.commands.extractAllDocgen(undefined);
      const readAll = vi.spyOn(docgenServiceDef.queries.docgenForAllComponents, 'handler');
      onTestFinished(() => readAll.mockRestore());

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({
        bumpedStoryFiles: entries.map((entry) => entry.importPath),
      });

      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(20));
      expect(readAll).toHaveBeenCalledTimes(1);
    });

    it('refreshes a payload at the detail it is stored at', async () => {
      const descriptions = ['old', 'new'];
      const provider = vi.fn<DocgenProvider>(async () =>
        makeDocgenPayload({ description: descriptions.shift() })
      );
      const getIndex = makeGetIndex([makeStoryEntry('button--primary', 'Button')]);
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.queries.docgen.loaded({ id: 'button', detail: 'basic' });

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({ bumpedStoryFiles: ['./button.stories.tsx'] });

      await vi.waitFor(() =>
        expect(service.queries.docgen.get({ id: 'button', detail: 'basic' })).toEqual(
          makeDocgenPayload({ description: 'new', detail: 'basic' })
        )
      );
      expect(provider.mock.calls.map(([input]) => input.detail)).toEqual(['basic', 'basic']);
    });

    it('refreshes a basic payload at full detail while a full extraction of it is running', async () => {
      const stale = Promise.withResolvers<DocgenPayload>();
      const provider = vi
        .fn<DocgenProvider>()
        .mockResolvedValueOnce(makeDocgenPayload({ description: 'old' }))
        .mockReturnValueOnce(stale.promise)
        .mockResolvedValueOnce(makeDocgenPayload({ description: 'new' }));
      const getIndex = makeGetIndex([makeStoryEntry('button--primary', 'Button')]);
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.queries.docgen.loaded({ id: 'button', detail: 'basic' });
      const loadingAll = service.queries.docgenForAllComponents.loaded();
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({ bumpedStoryFiles: ['./button.stories.tsx'] });
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(3));
      stale.resolve(makeDocgenPayload({ description: 'old' }));

      await expect(loadingAll).resolves.toEqual({
        button: makeDocgenPayload({ description: 'new' }),
      });
      expect(provider.mock.calls.map(([input]) => input.detail)).toEqual(['basic', 'full', 'full']);
    });

    it('refreshes a component that a listing is extracting for the first time', async () => {
      const stale = Promise.withResolvers<DocgenPayload>();
      const provider = vi
        .fn<DocgenProvider>()
        .mockReturnValueOnce(stale.promise)
        .mockResolvedValueOnce(makeDocgenPayload({ description: 'new' }));
      const getIndex = makeGetIndex([makeStoryEntry('button--primary', 'Button')]);
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      const listing = service.queries.docgenForAllComponents.loaded({ detail: 'basic' });
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({ bumpedStoryFiles: ['./button.stories.tsx'] });
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
      stale.resolve(makeDocgenPayload({ description: 'old' }));

      await expect(listing).resolves.toEqual({
        button: makeDocgenPayload({ description: 'new', detail: 'basic' }),
      });
      expect(provider.mock.calls.map(([input]) => input.detail)).toEqual(['basic', 'basic']);
    });

    it('extracts a component that is back in the index at the detail it was stored at', async () => {
      const button = makeStoryEntry('button--primary', 'Button');
      let entries = [button];
      const getIndex = () => makeGetIndex(entries)();
      const provider = vi.fn<DocgenProvider>(async () => makeDocgenPayload());
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.queries.docgen.loaded({ id: 'button', detail: 'basic' });

      entries = [];
      channel.emitExternal(STORY_INDEX_INVALIDATED);
      await vi.waitFor(() =>
        expect(service.queries.docgen.get({ id: 'button', detail: 'basic' })).toBeUndefined()
      );
      entries = [button];
      channel.emitExternal(STORY_INDEX_INVALIDATED);

      await vi.waitFor(() =>
        expect(service.queries.docgen.get({ id: 'button', detail: 'basic' })).toBeDefined()
      );
      expect(provider.mock.calls.map(([input]) => input.detail)).toEqual(['basic', 'basic']);
    });

    it('lists again a component whose refresh failed', async () => {
      let entries = [makeStoryEntry('button--primary', 'Button')];
      const getIndex = () => makeGetIndex(entries)();
      const provider = vi.fn<DocgenProvider>(async ({ entry }) =>
        makeDocgenPayload({ path: entry.importPath })
      );
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.queries.docgenForAllComponents.loaded({ detail: 'basic' });
      provider.mockRejectedValueOnce(new Error('The docgen worker exited'));

      entries = [
        { ...makeStoryEntry('button--secondary', 'Button'), importPath: './more.stories.tsx' },
      ];
      channel.emitExternal(STORY_INDEX_INVALIDATED);
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
      await new Promise((resolve) => setTimeout(resolve, 20));

      await expect(
        service.queries.docgenForAllComponents.loaded({ detail: 'basic' })
      ).resolves.toMatchObject({ button: { path: './more.stories.tsx' } });
    });

    it('skips the refresh when the story index cannot be built', async () => {
      const onUnhandledRejection = vi.fn();
      process.on('unhandledRejection', onUnhandledRejection);
      const provider = vi.fn<DocgenProvider>(async () => makeDocgenPayload());
      const resolveIndex = makeGetIndex([makeStoryEntry('button--primary', 'Button')]);
      let indexBroken = false;
      const getIndex = vi.fn(() =>
        indexBroken
          ? Promise.reject(new Error('Syntax error in button.stories.tsx'))
          : resolveIndex()
      );
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });

      await service.queries.docgen.loaded({ id: 'button' });
      const callsBeforeUpdate = getIndex.mock.calls.length;
      indexBroken = true;

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({
        bumpedStoryFiles: ['./button.stories.tsx'],
      });

      await vi.waitFor(() => expect(getIndex.mock.calls.length).toBeGreaterThan(callsBeforeUpdate));
      await new Promise((resolve) => setTimeout(resolve, 0));
      process.off('unhandledRejection', onUnhandledRejection);
      expect(onUnhandledRejection).not.toHaveBeenCalled();
      expect(provider).toHaveBeenCalledTimes(1);
    });

    it('refreshes a component whose stories changed again after its refresh failed', async () => {
      let entries = [
        makeStoryEntry('button--primary', 'Button'),
        { ...makeStoryEntry('button--secondary', 'Button'), importPath: './more.stories.tsx' },
      ];
      const getIndex = () => makeGetIndex(entries)();
      const provider = vi.fn<DocgenProvider>(async ({ entry }) =>
        makeDocgenPayload({ path: entry.importPath })
      );
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.commands.extractDocgen({ id: 'button' });
      expect(service.queries.docgen.get({ id: 'button' })?.path).toBe('./more.stories.tsx');
      provider.mockRejectedValueOnce(new Error('The docgen worker exited'));

      entries = [
        makeStoryEntry('button--primary', 'Button'),
        { ...makeStoryEntry('buttons--secondary', 'Buttons'), importPath: './more.stories.tsx' },
      ];
      channel.emitExternal(STORY_INDEX_INVALIDATED);
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(service.queries.docgen.get({ id: 'button' })?.path).toBe('./more.stories.tsx');
      channel.emitExternal(STORY_INDEX_INVALIDATED);

      await vi.waitFor(() =>
        expect(service.queries.docgen.get({ id: 'button' })?.path).toBe('./button.stories.tsx')
      );
    });

    it('restores and keeps a component that only an attached MDX file names', async () => {
      const attachedDocs = {
        id: 'button--docs',
        name: 'Docs',
        title: 'Button',
        type: 'docs',
        importPath: './button.mdx',
        storiesImports: ['./button.stories.tsx'],
        tags: [Tag.ATTACHED_MDX, 'docs'],
      } satisfies DocsIndexEntry;
      const original = [makeStoryEntry('custom--primary', 'Custom'), attachedDocs];
      let entries: IndexEntry[] = original;
      const getIndex = () => makeGetIndex(entries)();
      const provider = vi.fn<DocgenProvider>(async () => makeDocgenPayload());
      const service = registerDocgenService({ getIndex, docgenProvider: provider });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      await service.commands.extractDocgen({ id: 'button' });

      channel.emitExternal(STORY_INDEX_INVALIDATED);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(provider).toHaveBeenCalledTimes(1);

      await changeButtonStoryFile(() => {
        entries = [makeStoryEntry('custom--primary', 'Custom')];
      });
      await vi.waitFor(() => expect(service.queries.docgen.get({ id: 'button' })).toBeUndefined());
      await changeButtonStoryFile(() => {
        entries = original;
      });

      await vi.waitFor(() =>
        expect(service.queries.docgen.get({ id: 'button' })).toEqual(makeDocgenPayload())
      );
    });

    it.each([
      {
        change: 'its title was renamed',
        nextEntries: [
          { ...makeStoryEntry('buttons--primary', 'Buttons'), importPath: './button.stories.tsx' },
          makeStoryEntry('card--primary', 'Card'),
        ],
      },
      {
        change: 'its story file was deleted',
        nextEntries: [makeStoryEntry('card--primary', 'Card')],
      },
      {
        change: 'only an unattached MDX file keeps its title',
        nextEntries: [
          {
            id: 'button--docs',
            name: 'Docs',
            title: 'Button',
            type: 'docs',
            importPath: './button.mdx',
            storiesImports: [],
            tags: [Tag.UNATTACHED_MDX, 'docs'],
          } satisfies DocsIndexEntry,
          makeStoryEntry('card--primary', 'Card'),
        ],
      },
    ])('drops the payload of an extracted component when $change', async ({ nextEntries }) => {
      let entries = [
        makeStoryEntry('button--primary', 'Button'),
        makeStoryEntry('card--primary', 'Card'),
      ];
      const getIndex = () => makeGetIndex(entries)();
      const service = registerDocgenService({
        getIndex,
        docgenProvider: async ({ entry }) => makeDocgenPayload({ id: entry.id.split('--')[0] }),
      });
      subscribeDocgenToModuleGraphChanges({ channel, getIndex, workingDir: process.cwd() });
      const emitted: Array<DocgenPayload | undefined> = [];
      const unsubscribe = service.queries.docgen.subscribe({ id: 'button' }, (state) =>
        emitted.push(state.data)
      );
      await vi.waitFor(() => expect(emitted.at(-1)).toEqual(makeDocgenPayload({ id: 'button' })));

      await changeButtonStoryFile(() => {
        entries = nextEntries;
      });

      await vi.waitFor(() => expect(emitted.at(-1)).toBeUndefined());
      expect(service.queries.docgenForAllComponents.get()).not.toHaveProperty('button');
      unsubscribe();
    });

    it('invokes onInvalidate with affected ids on targeted module-graph changes and undefined on whole-project changes', async () => {
      const buttonEntry = makeStoryEntry('button--primary', 'Button');
      const cardEntry = makeStoryEntry('card--primary', 'Card');
      const getIndex = makeGetIndex([buttonEntry, cardEntry]);
      registerDocgenService({
        getIndex,
        docgenProvider: async ({ entry }) => makeDocgenPayload({ id: entry.id.split('--')[0] }),
      });
      const invalidated: Array<string[] | undefined> = [];
      const unsubscribe = subscribeDocgenToModuleGraphChanges({
        channel,
        getIndex,
        workingDir: process.cwd(),
        onInvalidate: (ids) => invalidated.push(ids ? [...ids] : undefined),
      });
      onTestFinished(unsubscribe);

      const moduleGraph = getService('core/module-graph', { internal: true });
      await moduleGraph.commands._applyGraphUpdate({
        bumpedStoryFiles: ['./button.stories.tsx'],
      });
      await vi.waitFor(() => expect(invalidated).toEqual([['button']]));

      await moduleGraph.commands._applyGraphSnapshot({
        storyFiles: ['./button.stories.tsx', './card.stories.tsx'],
      });
      await vi.waitFor(() => expect(invalidated).toEqual([['button'], undefined]));
    });

    it('invalidates the store and resets the worker when a local .d.ts file is added or removed', async () => {
      resetChangeDetectionAdapterForTests();
      const handlers = new Set<(event: FileChangeEvent) => void>();
      resolveChangeDetectionAdapter({
        getResolveConfig: async () => ({ projectRoot: process.cwd(), alias: [], conditions: [] }),
        onFileChange(handler) {
          handlers.add(handler);
          return () => handlers.delete(handler);
        },
      });
      onTestFinished(() => resetChangeDetectionAdapterForTests());

      const buttonEntry = makeStoryEntry('button--primary', 'Button');
      const getIndex = makeGetIndex([buttonEntry]);
      registerDocgenService({
        getIndex,
        docgenProvider: async () => makeDocgenPayload(),
      });
      const invalidated: Array<{ ids: string[] | undefined; resetWorker?: boolean }> = [];
      const unsubscribe = subscribeDocgenToModuleGraphChanges({
        channel,
        getIndex,
        workingDir: process.cwd(),
        onInvalidate: (ids, opts) =>
          invalidated.push({ ids: ids ? [...ids] : undefined, resetWorker: opts?.resetWorker }),
      });
      onTestFinished(unsubscribe);

      await vi.waitFor(() => expect(handlers.size).toBe(1));
      const emit = (event: FileChangeEvent) => handlers.forEach((handler) => handler(event));

      // Non-declaration files, node_modules declarations, and plain edits do not trigger reset.
      emit({ kind: 'add', path: '/repo/src/Button.tsx' });
      emit({ kind: 'add', path: '/repo/node_modules/pkg/index.d.ts' });
      emit({ kind: 'change', path: '/repo/src/global.d.ts' });
      expect(invalidated).toEqual([]);

      emit({ kind: 'add', path: '/repo/src/global.d.ts' });
      emit({ kind: 'unlink', path: '/repo/src/extra.d.mts' });
      expect(invalidated).toEqual([
        { ids: undefined, resetWorker: true },
        { ids: undefined, resetWorker: true },
      ]);
    });
  });

  describe('static build', () => {
    it('writes the static snapshot when the dev runtime extracts the same component meanwhile', async () => {
      const staticExtraction = Promise.withResolvers<DocgenPayload>();
      const provider = vi
        .fn<DocgenProvider>(async () => makeDocgenPayload())
        .mockReturnValueOnce(staticExtraction.promise);
      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: provider,
      });

      const building = buildStaticFiles();
      await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
      await service.commands.extractDocgen({ id: 'button' });
      staticExtraction.resolve(makeDocgenPayload());
      const store = await building;

      expect(store['core/docgen/button.json']).toEqual({
        components: { button: makeDocgenPayload() },
      });
    });

    it('writes the payload of a component titled Constructor where its manifest ref points', async () => {
      const payload = makeDocgenPayload({ id: 'constructor', name: 'Constructor' });
      registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('constructor--primary', 'Constructor')]),
        docgenProvider: async () => payload,
      });

      const store = await buildStaticFiles();

      const { path, pointer } = parseManifestRef(docgenManifestRef('constructor'));
      expect(path).toBe('./services/core/docgen/constructor.json');
      expect(
        pointer.reduce<unknown>(
          (node, segment) => (node as Record<string, unknown>)[segment],
          store['core/docgen/constructor.json']
        )
      ).toEqual(payload);
    });

    it('does not request docgen for component ids that only exist on unattached docs entries', async () => {
      const storyEntry = makeStoryEntry('button--primary', 'Button');
      const unattachedDocs = {
        id: 'orphan--docs',
        name: 'Docs',
        title: 'Orphan/Docs',
        type: 'docs',
        importPath: './orphan.mdx',
        storiesImports: [],
        tags: [Tag.UNATTACHED_MDX, 'docs'],
      } satisfies DocsIndexEntry;

      const provider = vi.fn<DocgenProvider>(async () => makeDocgenPayload());

      registerDocgenService({
        getIndex: makeGetIndex([storyEntry, unattachedDocs]),
        docgenProvider: provider,
      });

      const store = await buildStaticFiles();

      expect(provider).toHaveBeenCalledTimes(1);
      expect(provider.mock.calls[0][0].entry).toEqual(storyEntry);
      expect(Object.keys(store)).toEqual(['core/docgen/button.json']);
    });

    it('writes one docgen JSON per component id whose provider produced a payload', async () => {
      registerDocgenService({
        getIndex: makeGetIndex([
          makeStoryEntry('button--primary', 'Button'),
          makeStoryEntry('button--secondary', 'Button'),
          makeStoryEntry('card--default', 'Card'),
        ]),
        docgenProvider: async ({ entry }) => {
          const isButton = entry.importPath.includes('button');
          return makeDocgenPayload({
            id: isButton ? 'button' : 'card',
            name: isButton ? 'Button' : 'Card',
            path: entry.importPath,
            description: `from ${entry.importPath}`,
          });
        },
      });

      const store = await buildStaticFiles();

      expect(Object.keys(store).sort()).toEqual([
        'core/docgen/button.json',
        'core/docgen/card.json',
      ]);
      expect(store['core/docgen/button.json']).toMatchObject({
        components: {
          button: {
            id: 'button',
            name: 'Button',
            path: './button.stories.tsx',
            description: 'from ./button.stories.tsx',
            jsDocTags: {},
          },
        },
      });
    });
  });

  describe('provider middleware composition', () => {
    it('lets a wrapping provider delegate to nextDocgen and merge its output', async () => {
      const inner: DocgenProvider = async () => makeDocgenPayload({ name: 'inner-name' });

      const outer: DocgenProvider = async (input) => {
        const downstream = await inner(input);
        if (!downstream) {
          return undefined;
        }
        return { ...downstream, description: 'outer-description' };
      };

      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: outer,
      });

      await expect(service.queries.docgen.loaded({ id: 'button' })).resolves.toEqual(
        makeDocgenPayload({ name: 'inner-name', description: 'outer-description' })
      );
    });

    it('merges output from three stacked providers (identity → A → B)', async () => {
      const identity: DocgenProvider = async () => undefined;

      const providerA: DocgenProvider = async (input) => {
        await identity(input);
        return makeDocgenPayload({ name: 'A-name' });
      };

      const providerB: DocgenProvider = async (input) => {
        const downstream = await providerA(input);
        if (!downstream) {
          return undefined;
        }
        return {
          ...downstream,
          description: `${downstream.description ?? ''}B-description`,
        };
      };

      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: providerB,
      });

      await expect(service.queries.docgen.loaded({ id: 'button' })).resolves.toEqual(
        makeDocgenPayload({
          name: 'A-name',
          description: 'B-description',
        })
      );
    });

    it('propagates undefined from the bottom of the chain when no provider has docgen', async () => {
      const identity: DocgenProvider = async () => undefined;
      const passthrough: DocgenProvider = async (input) => identity(input);

      const service = registerDocgenService({
        getIndex: makeGetIndex([makeStoryEntry('button--primary', 'Button')]),
        docgenProvider: passthrough,
      });

      await service.commands.extractDocgen({ id: 'button' });
      expect(service.queries.docgen.get({ id: 'button' })).toBeUndefined();
    });
  });
});
