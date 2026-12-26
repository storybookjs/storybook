import type { Mocked } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CONFIG_ERROR,
  CURRENT_STORY_WAS_SET,
  DOCS_PREPARED,
  PRELOAD_ENTRIES,
  RESET_STORY_ARGS,
  SELECT_STORY,
  SET_CONFIG,
  SET_FILTER,
  SET_INDEX,
  STORY_ARGS_UPDATED,
  STORY_FINISHED,
  STORY_INDEX_INVALIDATED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_SPECIFIED,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import { logger } from 'storybook/internal/client-logger';
import {
  type API_FilterFunction,
  type API_PreparedIndexEntry,
  type API_StoryEntry,
  type StoryIndex,
} from 'storybook/internal/types';

import { EventEmitter } from 'events';

import { getEventMetadata as getEventMetadataOriginal } from '../lib/events.ts';
import type { ModuleArgs } from '../lib/types.tsx';
import { init as initStories } from '../modules/stories.ts';
import { parseStatusesParam, serializeStatusesParam } from '../modules/statuses.ts';
import type { API, State } from '../root.tsx';
import type Store from '../store.ts';
import { createCommitLaggingStore } from '../test-utils/store.ts';
import { fullStatusStore } from '../stores/status.ts';
import {
  docsEntries,
  mockEntries,
  navigationEntries,
  preparedEntries,
} from './mockStoriesEntries.ts';

const mockGetEntries = vi.fn();
const fetch = vi.fn(() => ({
  json: () => ({ v: 5, entries: mockGetEntries() }),
})) as unknown as ReturnType<typeof vi.fn<typeof globalThis.fetch>>;
const requestIdleCallback = vi.fn() as unknown as ReturnType<
  typeof vi.fn<typeof globalThis.requestIdleCallback>
>;
const getEventMetadata = vi.mocked(getEventMetadataOriginal);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

vi.mock('../stores/status.ts');

vi.mock('../lib/events.ts', () => ({
  getEventMetadata: vi.fn(() => ({ sourceType: 'local' })),
}));

beforeEach(() => {
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('CONFIG_TYPE', 'DEVELOPMENT');
  vi.stubGlobal('requestIdleCallback', requestIdleCallback);
});

function createMockStore(initialState: Partial<State> = {}) {
  let state = initialState;
  return {
    getState: vi.fn(() => state),
    setState: vi.fn((s: Partial<State> | ((s: Partial<State>) => Partial<State>)) => {
      if (typeof s === 'function') {
        state = { ...state, ...s(state) };
      } else {
        state = { ...state, ...s };
      }
      return Promise.resolve(state);
    }),
  } as any as Store;
}
function createLaggingStoriesStore() {
  return createCommitLaggingStore({ filters: {}, status: {} } as Partial<State>);
}
function createMockProvider() {
  return {
    getConfig: vi.fn().mockReturnValue({}),
    channel: new EventEmitter(),
  };
}
function createMockModuleArgs({
  fullAPI = {},
  initialState = {},
}: {
  fullAPI?: Partial<Mocked<API>>;
  initialState?: Partial<State>;
}) {
  const navigate = vi.fn();
  const store = createMockStore({ filters: {}, status: {}, ...initialState });
  const provider = createMockProvider();

  return { navigate, store, provider, fullAPI: { ...fullAPI, getRefs: () => ({}) } };
}

describe('stories API', () => {
  it('sets a sensible initialState', () => {
    const moduleArgs = createMockModuleArgs({});
    const { state } = initStories({
      ...(moduleArgs as unknown as ModuleArgs),
      storyId: 'id',
      viewMode: 'story',
    });

    expect(state).toEqual(
      expect.objectContaining({
        previewInitialized: false,
        storyId: 'id',
        viewMode: 'story',
        hasCalledSetOptions: false,
      })
    );
  });

  describe('setIndex', () => {
    it('sets the initial set of stories in the stories hash', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({ v: 5, entries: mockEntries });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual([
        'component-a',
        'component-a--docs',
        'component-a--story-1',
        'component-a--story-2',
        'component-b',
        'component-b--story-3',
      ]);
      expect(index!['component-a']).toMatchObject({
        type: 'component',
        id: 'component-a',
        children: ['component-a--docs', 'component-a--story-1', 'component-a--story-2'],
      });
      expect(index!['component-a--docs']).toMatchObject({
        type: 'docs',
        id: 'component-a--docs',
        parent: 'component-a',
        title: 'Component A',
        name: 'Docs',
        storiesImports: [],
        prepared: false,
      });
      expect(index!['component-a--story-1']).toMatchObject({
        type: 'story',
        subtype: 'story',
        id: 'component-a--story-1',
        parent: 'component-a',
        title: 'Component A',
        name: 'Story 1',
        prepared: false,
      });
      expect(
        (index!['component-a--story-1'] as API_StoryEntry as API_StoryEntry).args
      ).toBeUndefined();
    });
    it('trims whitespace of group/component names (which originate from the kind)', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({
        v: 5,
        entries: {
          'design-system-some-component--my-story': {
            type: 'story',
            subtype: 'story',
            id: 'design-system-some-component--my-story',
            title: '  Design System  /  Some Component  ', // note the leading/trailing whitespace around each part of the path
            name: '  My Story  ', // we only trim the path, so this will be kept as-is (it may intentionally have whitespace)
            importPath: './path/to/some-component.ts',
          },
        },
      });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual([
        'design-system',
        'design-system-some-component',
        'design-system-some-component--my-story',
      ]);
      expect(index!['design-system']).toMatchObject({
        type: 'root',
        name: 'Design System', // root name originates from `kind`, so it gets trimmed
        tags: [],
      });
      expect(index!['design-system-some-component']).toMatchObject({
        type: 'component',
        name: 'Some Component', // component name originates from `kind`, so it gets trimmed
      });
      expect(index!['design-system-some-component--my-story']).toMatchObject({
        type: 'story',
        subtype: 'story',
        title: '  Design System  /  Some Component  ', // title is kept as-is, because it may be used as identifier
        name: '  My Story  ', // story name is kept as-is, because it's set directly on the story
      });
    });
    it('moves rootless stories to the front of the list', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({
        v: 5,
        entries: {
          'root-first--story-1': {
            type: 'story',
            subtype: 'story',
            id: 'root-first--story-1',
            title: 'Root/First',
            name: 'Story 1',
            importPath: './path/to/root/first.ts',
            tags: [],
          },
          ...mockEntries,
        },
      });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual([
        'component-a',
        'component-a--docs',
        'component-a--story-1',
        'component-a--story-2',
        'component-b',
        'component-b--story-3',
        'root',
        'root-first',
        'root-first--story-1',
      ]);
      expect(index!.root).toMatchObject({
        type: 'root',
        id: 'root',
        children: ['root-first'],
        tags: [],
      });
    });
    it('sets roots when showRoots = true', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      api.setIndex({
        v: 5,
        entries: {
          'a-b--1': {
            type: 'story',
            subtype: 'story',
            id: 'a-b--1',
            title: 'a/b',
            name: '1',
            tags: [],
            importPath: './a/b.ts',
          },
        },
      });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual(['a', 'a-b', 'a-b--1']);
      expect(index!.a).toMatchObject({
        type: 'root',
        id: 'a',
        children: ['a-b'],
        tags: [],
      });
      expect(index!['a-b']).toMatchObject({
        type: 'component',
        id: 'a-b',
        parent: 'a',
        children: ['a-b--1'],
      });
      expect(index!['a-b--1']).toMatchObject({
        type: 'story',
        subtype: 'story',
        id: 'a-b--1',
        parent: 'a-b',
        name: '1',
        title: 'a/b',
      });
    });
    it('does not put bare stories into a root when showRoots = true', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      api.setIndex({
        v: 5,
        entries: {
          'a--1': {
            type: 'story',
            subtype: 'story',
            id: 'a--1',
            title: 'a',
            name: '1',
            importPath: './a.ts',
          },
        },
      });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual(['a', 'a--1']);
      expect(index!.a).toMatchObject({
        type: 'component',
        id: 'a',
        children: ['a--1'],
      });
      expect(index!['a--1']).toMatchObject({
        type: 'story',
        subtype: 'story',
        id: 'a--1',
        parent: 'a',
        title: 'a',
        name: '1',
      });
    });
    it('gives a root made only of punctuation a non-empty id', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      await api.setIndex({
        v: 5,
        entries: {
          'b--1': {
            type: 'story',
            subtype: 'story',
            id: 'b--1',
            title: '_/b',
            name: '1',
            tags: [],
            importPath: './_/b.ts',
          },
        },
      });
      const { index } = store.getState();
      expect(Object.keys(index!)).toEqual(['--5f', '--5f-b', 'b--1']);
      expect(index!['--5f']).toMatchObject({
        type: 'root',
        id: '--5f',
        name: '_',
        children: ['--5f-b'],
      });
      expect(index!['--5f-b']).toMatchObject({
        type: 'component',
        id: '--5f-b',
        name: 'b',
        parent: '--5f',
        children: ['b--1'],
      });
    });
    it('keeps a nested punctuation-only group and its component in the sidebar', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      await api.setIndex({
        v: 5,
        entries: {
          'a-b--1': {
            type: 'story',
            subtype: 'story',
            id: 'a-b--1',
            title: 'a/_/b',
            name: '1',
            tags: [],
            importPath: './a/_/b.ts',
          },
        },
      });
      const { index } = store.getState();
      expect(Object.keys(index!)).toEqual(['a', 'a---5f', 'a---5f-b', 'a-b--1']);
      expect(index!['a---5f']).toMatchObject({
        type: 'group',
        id: 'a---5f',
        name: '_',
        parent: 'a',
        children: ['a---5f-b'],
      });
      expect(index!['a---5f-b']).toMatchObject({
        type: 'component',
        id: 'a---5f-b',
        name: 'b',
        parent: 'a---5f',
        children: ['a-b--1'],
      });
    });
    it('keeps a punctuation-only group distinct from a group literally named after its code point', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      await api.setIndex({
        v: 5,
        entries: {
          'x--1': {
            type: 'story',
            subtype: 'story',
            id: 'x--1',
            title: 'p/_/b',
            name: '1',
            tags: [],
            importPath: './p/_/b.ts',
          },
          'y--1': {
            type: 'story',
            subtype: 'story',
            id: 'y--1',
            title: 'p/5f/b',
            name: '1',
            tags: [],
            importPath: './p/5f/b.ts',
          },
        },
      });
      const { index } = store.getState();
      expect(index!['p---5f']).toMatchObject({ type: 'group', name: '_', parent: 'p' });
      expect(index!['p-5f']).toMatchObject({ type: 'group', name: '5f', parent: 'p' });
      expect(index!['p---5f-b']).toMatchObject({ type: 'component', children: ['x--1'] });
      expect(index!['p-5f-b']).toMatchObject({ type: 'component', children: ['y--1'] });
      expect(index!.p).toMatchObject({ type: 'root', children: ['p---5f', 'p-5f'] });
    });
    it('keeps a second title level distinct from a second encoded code point', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      await api.setIndex({
        v: 5,
        entries: {
          '5f--1': {
            type: 'story',
            subtype: 'story',
            id: '5f--1',
            title: '_/5f',
            name: '1',
            tags: [],
            importPath: './_/5f.ts',
          },
          'double-underscore--1': {
            type: 'story',
            subtype: 'story',
            id: 'double-underscore--1',
            title: '__',
            name: '1',
            tags: [],
            importPath: './double-underscore.ts',
          },
        },
      });

      const { index } = store.getState();
      expect(index!['--5f-5f']).toMatchObject({
        type: 'component',
        name: '5f',
        parent: '--5f',
        children: ['5f--1'],
      });
      expect(index!['--5f_5f']).toMatchObject({
        type: 'component',
        name: '__',
        children: ['double-underscore--1'],
      });
    });

    it.each([
      ['...', '--2e_2e_2e'],
      ['-', '--2d'],
    ])('gives a group named %j the fallback id %j', async (part, fallback) => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      await api.setIndex({
        v: 5,
        entries: {
          'a-b--1': {
            type: 'story',
            subtype: 'story',
            id: 'a-b--1',
            title: `a/${part}/b`,
            name: '1',
            tags: [],
            importPath: './a/b.ts',
          },
        },
      });
      const { index } = store.getState();
      expect(index![`a-${fallback}`]).toMatchObject({ type: 'group', name: part, parent: 'a' });
      expect(index![`a-${fallback}-b`]).toMatchObject({ type: 'component', name: 'b' });
    });
    it('gives a punctuation-only first part a fallback id when roots are hidden', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: false } });
      await api.setIndex({
        v: 5,
        entries: {
          'b--1': {
            type: 'story',
            subtype: 'story',
            id: 'b--1',
            title: '_/b',
            name: '1',
            tags: [],
            importPath: './_/b.ts',
          },
        },
      });
      const { index } = store.getState();
      expect(index!['--5f']).toMatchObject({ type: 'group', name: '_', children: ['--5f-b'] });
      expect(index!['--5f-b']).toMatchObject({ type: 'component', parent: '--5f' });
    });

    it('intersects story/docs tags to compute tags for component entries', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({
        v: 5,
        entries: {
          'a--1': {
            type: 'story',
            subtype: 'story',
            id: 'a--1',
            title: 'a',
            name: '1',
            tags: ['shared', 'one-specific'],
            importPath: './a.ts',
          },
          'a--2': {
            type: 'story',
            subtype: 'story',
            id: 'a--2',
            title: 'a',
            name: '2',
            tags: ['shared', 'two-specific'],
            importPath: './a.ts',
          },
        },
      });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual(['a', 'a--1', 'a--2']);
      expect(index!.a).toMatchObject({
        type: 'component',
        id: 'a',
        tags: ['shared'],
        children: ['a--1', 'a--2'],
      });
      expect(index!['a--1']).toMatchObject({
        type: 'story',
        subtype: 'story',
        id: 'a--1',
        parent: 'a',
        title: 'a',
        name: '1',
        tags: ['shared', 'one-specific'],
      });
      expect(index!['a--2']).toMatchObject({
        type: 'story',
        subtype: 'story',
        id: 'a--2',
        parent: 'a',
        title: 'a',
        name: '2',
        tags: ['shared', 'two-specific'],
      });
    });

    it('leaves docs entries out of the tags of component entries', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({
        v: 5,
        entries: {
          'a--docs': {
            type: 'docs',
            id: 'a--docs',
            title: 'a',
            name: 'Docs',
            tags: ['autodocs'],
            storiesImports: [],
            importPath: './a.ts',
          },
          'a--1': {
            type: 'story',
            subtype: 'story',
            id: 'a--1',
            title: 'a',
            name: '1',
            tags: ['autodocs', 'draft'],
            importPath: './a.ts',
          },
          'a--2': {
            type: 'story',
            subtype: 'story',
            id: 'a--2',
            title: 'a',
            name: '2',
            tags: ['draft'],
            importPath: './a.ts',
          },
        },
      });
      const { index } = store.getState();
      expect(index!.a).toMatchObject({ type: 'component', tags: ['draft'] });
    });

    it('uses the docs entries for the tags of a component entry when no story is shown', () => {
      const onlyDocs: API_FilterFunction = (entry) => entry.type === 'docs';
      const moduleArgs = createMockModuleArgs({ initialState: { filters: { onlyDocs } } });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({
        v: 5,
        entries: {
          'a--docs': {
            type: 'docs',
            id: 'a--docs',
            title: 'a',
            name: 'Docs',
            tags: ['autodocs', 'draft'],
            storiesImports: [],
            importPath: './a.ts',
          },
          'a--1': {
            type: 'story',
            subtype: 'story',
            id: 'a--1',
            title: 'a',
            name: '1',
            tags: ['autodocs'],
            importPath: './a.ts',
          },
        },
      });
      const { filteredIndex } = store.getState();
      expect(filteredIndex!.a).toMatchObject({
        type: 'component',
        children: ['a--docs'],
        tags: ['autodocs', 'draft'],
      });
    });

    it('leaves docs pages of nested titles out of the tags of component entries', () => {
      const docsPage = (id: string, title: string): API_PreparedIndexEntry => ({
        type: 'docs',
        id,
        title,
        name: id,
        tags: ['dev', 'unattached-mdx'],
        storiesImports: [],
        importPath: `./${id}.mdx`,
      });
      const indexWithGuides = (guides: API_PreparedIndexEntry[]) => {
        const moduleArgs = createMockModuleArgs({});
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        api.setIndex({
          v: 5,
          entries: Object.fromEntries(
            [
              {
                type: 'story',
                subtype: 'story',
                id: 'c-button--primary',
                title: 'C/Button',
                name: 'Primary',
                tags: ['dev', 'beta'],
                importPath: './button.ts',
              } as API_PreparedIndexEntry,
              ...guides,
            ].map((entry) => [entry.id, entry])
          ),
        });
        return moduleArgs.store.getState().index!['c-button'];
      };

      const oneGuide = [docsPage('c-button-guides--usage', 'C/Button/Guides')];
      const twoGuides = [...oneGuide, docsPage('c-button-guides--theming', 'C/Button/Guides')];
      expect(indexWithGuides(oneGuide)).toMatchObject({ type: 'component', tags: ['dev', 'beta'] });
      expect(indexWithGuides(twoGuides)).toMatchObject({
        type: 'component',
        tags: ['dev', 'beta'],
      });
    });

    it('intersects story/docs tags to compute tags for root and group entries', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({
        v: 5,
        entries: {
          'a-sampleone--1': {
            type: 'story',
            subtype: 'story',
            id: 'a-sampleone--1',
            title: 'A/SampleOne',
            name: '1',
            tags: ['shared', 'one-specific'],
            importPath: './a.ts',
          },
          'a-sampletwo--2': {
            type: 'story',
            subtype: 'story',
            id: 'a-sampletwo--2',
            title: 'A/SampleTwo',
            name: '2',
            tags: ['shared', 'two-specific'],
            importPath: './a.ts',
          },
          'a-embedded-othertopic--docs': {
            type: 'docs',
            id: 'a-embedded-othertopic--docs',
            title: 'A/Embedded/OtherTopic',
            name: '3',
            tags: ['shared', 'embedded-docs-specific', 'other'],
            storiesImports: [],
            importPath: './embedded/other.mdx',
          },
          'a-embedded-extras--docs': {
            type: 'docs',
            id: 'a-embedded-extras--docs',
            title: 'A/Embedded/Extras',
            name: '3',
            tags: ['shared', 'embedded-docs-specific', 'extras'],
            storiesImports: [],
            importPath: './embedded/extras.mdx',
          },
        },
      });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual([
        'a',
        'a-sampleone',
        'a-sampleone--1',
        'a-sampletwo',
        'a-sampletwo--2',
        'a-embedded',
        'a-embedded-othertopic--docs',
        'a-embedded-extras--docs',
      ]);
      // Acts as the root, so that the next level is a group we're testing.
      expect(index!.a).toMatchObject({
        type: 'root',
        id: 'a',
        children: ['a-sampleone', 'a-sampletwo', 'a-embedded'],
        tags: ['shared'],
      });
      // The object of this test.
      expect(index!['a-embedded']).toMatchObject({
        type: 'group',
        id: 'a-embedded',
        parent: 'a',
        name: 'Embedded',
        tags: ['shared', 'embedded-docs-specific'],
      });
    });
    // Stories can get out of order for a few reasons -- see reproductions on
    //   https://github.com/storybookjs/storybook/issues/5518
    it('does the right thing for out of order stories', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.getConfig.mockReturnValue({ sidebar: { showRoots: true } });
      api.setIndex({
        v: 5,
        entries: {
          'a--1': {
            type: 'story',
            subtype: 'story',
            title: 'a',
            name: '1',
            id: 'a--1',
            importPath: './a.ts',
          },
          'b--1': {
            type: 'story',
            subtype: 'story',
            title: 'b',
            name: '1',
            id: 'b--1',
            importPath: './b.ts',
          },
          'a--2': {
            type: 'story',
            subtype: 'story',
            title: 'a',
            name: '2',
            id: 'a--2',
            importPath: './a.ts',
          },
        },
      });
      const { index } = store.getState();
      // We need exact key ordering, even if in theory JS doesn't guarantee it
      expect(Object.keys(index!)).toEqual(['a', 'a--1', 'a--2', 'b', 'b--1']);
      expect(index!.a).toMatchObject({
        type: 'component',
        id: 'a',
        children: ['a--1', 'a--2'],
      });
      expect(index!.b).toMatchObject({
        type: 'component',
        id: 'b',
        children: ['b--1'],
      });
    });
    // Entries on the SET_STORIES event will be prepared
    it('handles properly prepared stories', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      api.setIndex({
        v: 5,
        entries: {
          'prepared--story': {
            type: 'story',
            subtype: 'story',
            id: 'prepared--story',
            title: 'Prepared',
            name: 'Story',
            importPath: './path/to/prepared.ts',
            parameters: { parameter: 'exists' },
            args: { arg: 'exists' },
          },
        },
      });
      const { index } = store.getState();
      expect(index!['prepared--story']).toMatchObject({
        type: 'story',
        subtype: 'story',
        id: 'prepared--story',
        parent: 'prepared',
        title: 'Prepared',
        name: 'Story',
        prepared: true,
        parameters: { parameter: 'exists' },
        args: { arg: 'exists' },
      });
    });
    it('retains prepared-ness of stories', async () => {
      const fullAPI = { setOptions: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      api.setIndex({ v: 5, entries: mockEntries });
      provider.channel.emit(STORY_PREPARED, {
        id: 'component-a--story-1',
        parameters: { a: 'b' },
        args: { c: 'd' },
      });
      // Let the promise/await chain resolve
      await new Promise((r) => setTimeout(r, 0));
      expect(store.getState().index!['component-a--story-1'] as API_StoryEntry).toMatchObject({
        prepared: true,
        parameters: { a: 'b' },
        args: { c: 'd' },
      });
      api.setIndex({ v: 5, entries: mockEntries });
      // Let the promise/await chain resolve
      await new Promise((r) => setTimeout(r, 0));
      expect(store.getState().index!['component-a--story-1'] as API_StoryEntry).toMatchObject({
        prepared: true,
        parameters: { a: 'b' },
        args: { c: 'd' },
      });
    });

    describe('docs entries', () => {
      it('handles docs entries', async () => {
        const moduleArgs = createMockModuleArgs({});
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { store } = moduleArgs;

        api.setIndex({ v: 5, entries: docsEntries });
        const { index } = store.getState();
        // We need exact key ordering, even if in theory JS doesn't guarantee it
        expect(Object.keys(index!)).toEqual([
          'component-a',
          'component-a--page',
          'component-a--story-2',
          'component-b--docs',
          'component-c',
          'component-c--story-4',
        ]);
        expect(index!['component-a--page'].type).toBe('story');
        expect(index!['component-a--story-2'].type).toBe('story');
        expect(index!['component-b--docs'].type).toBe('docs');
        expect(index!['component-c--story-4'].type).toBe('story');
      });
      describe('when DOCS_MODE = true', () => {
        it('strips out story entries', async () => {
          const moduleArgs = createMockModuleArgs({});
          const { api } = initStories({
            ...(moduleArgs as unknown as ModuleArgs),
            docsOptions: { docsMode: true },
          });
          const { store } = moduleArgs;
          api.setIndex({ v: 5, entries: docsEntries });
          const { index } = store.getState();
          expect(Object.keys(index!)).toEqual(['component-b--docs']);
        });
      });
    });
  });

  describe('SET_INDEX event', () => {
    it('calls setIndex w/ the data', () => {
      const fullAPI = { setOptions: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;

      provider.channel.emit(SET_INDEX, { v: 5, entries: mockEntries });
      expect(store.getState().index).toEqual(
        expect.objectContaining({
          'component-a': expect.any(Object),
          'component-a--docs': expect.any(Object),
          'component-a--story-1': expect.any(Object),
        })
      );
    });
    it('calls setOptions w/ first story parameter', () => {
      const fullAPI = { setOptions: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      // HACK api to effectively mock getCurrentParameter
      Object.assign(api, {
        getCurrentParameter: vi.fn().mockReturnValue('options'),
      });

      provider.channel.emit(SET_INDEX, { v: 5, entries: mockEntries });
      expect(fullAPI.setOptions).toHaveBeenCalledWith('options');
    });
  });

  describe('fetchIndex', () => {
    it('deals with 500 errors', async () => {
      fetch.mockReturnValue(
        Promise.resolve({
          status: 500,
          text: async () => new Error('sorting error'),
        } as any as Response)
      );
      const moduleArgs = createMockModuleArgs({});
      const { init } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await init!();

      const { indexError } = store.getState();
      expect(indexError).toBeDefined();
    });
    it('still reports a throwing filter as an index error with a commit-lagging store', async () => {
      fetch.mockReturnValue(
        Promise.resolve({ status: 200, json: () => ({ v: 5, entries: mockEntries }) } as any)
      );
      const moduleArgs = { ...createMockModuleArgs({}), store: createLaggingStoriesStore() };
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      await api.fetchIndex();
      const previousIndex = store.getState().index;

      await store.setState({
        filters: {
          broken: () => {
            throw new Error('filter failed');
          },
        },
      });
      await api.fetchIndex();

      expect(store.getState().indexError).toEqual(new Error('filter failed'));
      expect(store.getState().index).toBe(previousIndex);

      // Status updates in later tests would otherwise re-run the throwing filter
      await store.setState({ filters: {} });
    });
    it('watches for the INVALIDATE event and re-fetches -- and resets the hash', async () => {
      fetch.mockReturnValue(
        Promise.resolve({
          status: 200,
          ok: true,
          json: () => ({
            v: 5,
            entries: {
              'component-a--story-1': {
                type: 'story',
                subtype: 'story',
                id: 'component-a--story-1',
                title: 'Component A',
                name: 'Story 1',
                importPath: './path/to/component-a.ts',
              },
            },
          }),
        } as any as Response)
      );

      const moduleArgs = createMockModuleArgs({});
      const { init } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;

      await init!();

      expect(fetch).toHaveBeenCalledTimes(1);
      provider.channel.emit(STORY_INDEX_INVALIDATED);
      expect(globalThis.fetch).toHaveBeenCalledTimes(2);

      // this side-effect is in an un-awaited promise.
      await wait(16);

      const { index } = store.getState();
      expect(Object.keys(index!)).toEqual(['component-a', 'component-a--story-1']);
    });
    it('clears 500 errors when invalidated', async () => {
      fetch.mockReturnValueOnce(
        Promise.resolve({
          status: 500,
          text: async () => new Error('sorting error'),
        } as any as Response)
      );
      const moduleArgs = createMockModuleArgs({});
      const { init } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;

      await init!();

      const { indexError } = store.getState();
      expect(indexError).toBeDefined();

      fetch.mockReturnValueOnce(
        Promise.resolve({
          status: 200,
          ok: true,
          json: () => ({
            v: 5,
            entries: {
              'component-a--story-1': {
                type: 'story',
                subtype: 'story',
                id: 'component-a--story-1',
                title: 'Component A',
                name: 'Story 1',
                importPath: './path/to/component-a.ts',
              },
            },
          }),
        } as any as Response)
      );

      provider.channel.emit(STORY_INDEX_INVALIDATED);
      expect(globalThis.fetch).toHaveBeenCalledTimes(2);

      // this side-effect is in an un-awaited promise.
      await wait(16);

      const { index, indexError: newIndexError } = store.getState();
      expect(newIndexError).not.toBeDefined();
      expect(Object.keys(index!)).toEqual(['component-a', 'component-a--story-1']);
    });
  });

  describe('STORY_SPECIFIED event', () => {
    it('navigates to the story', async () => {
      const moduleArgs = createMockModuleArgs({ initialState: { path: '/', index: {} } });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, provider } = moduleArgs;

      provider.channel.emit(STORY_SPECIFIED, { storyId: 'a--1', viewMode: 'story' });
      expect(navigate).toHaveBeenCalledWith('/story/a--1', undefined);
    });
    it('DOES not navigate if the story was already selected', async () => {
      const moduleArgs = createMockModuleArgs({ initialState: { path: '/story/a--1', index: {} } });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, provider } = moduleArgs;

      provider.channel.emit(STORY_SPECIFIED, { storyId: 'a--1', viewMode: 'story' });
      expect(navigate).not.toHaveBeenCalled();
    });
    it('navigates to the entry the preview resolved from a partial id', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          path: '/docs/intro',
          storyId: 'intro',
          viewMode: 'docs',
          index: { 'intro--docs': { type: 'docs', id: 'intro--docs' } as any },
        },
      });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, provider } = moduleArgs;

      provider.channel.emit(STORY_SPECIFIED, { storyId: 'intro--docs', viewMode: 'docs' });
      expect(navigate).toHaveBeenCalledWith('/docs/intro--docs', undefined);
    });
    it('DOES not navigate if a settings page was selected', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: { path: '/settings/about', index: {} },
      });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, provider } = moduleArgs;

      provider.channel.emit(STORY_SPECIFIED, { storyId: 'a--1', viewMode: 'story' });
      expect(navigate).not.toHaveBeenCalled();
    });
    it('DOES not navigate if a custom page was selected', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: { path: '/custom/page', index: {} },
      });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, provider } = moduleArgs;

      provider.channel.emit(STORY_SPECIFIED, { storyId: 'a--1', viewMode: 'story' });
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('CURRENT_STORY_WAS_SET event', () => {
    it('sets previewInitialized', async () => {
      const moduleArgs = createMockModuleArgs({});
      initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;
      provider.channel.emit(CURRENT_STORY_WAS_SET, { id: 'a--1' });

      expect(store.getState().previewInitialized).toBe(true);
    });
    it('sets a ref to previewInitialized', async () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;
      provider.channel.emit(CURRENT_STORY_WAS_SET, { id: 'a--1' });

      getEventMetadata.mockReturnValueOnce({
        sourceType: 'external',
        refId: 'refId',
        source: '',
        sourceLocation: '',
        type: '',
        ref: { id: 'refId', index: { 'a--1': { args: { a: 'b' } } } } as any,
      });
      provider.channel.emit(CURRENT_STORY_WAS_SET, { id: 'a--1' });
      expect(fullAPI.updateRef.mock.calls.length).toBe(1);
      expect(fullAPI.updateRef.mock.calls[0][1]).toEqual({
        previewInitialized: true,
      });
    });
  });

  describe('args handling', () => {
    it('changes args properly, per story when receiving STORY_ARGS_UPDATED', () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;

      api.setIndex({ v: 5, entries: preparedEntries });
      const { index } = store.getState();
      expect((index!['a--1'] as API_StoryEntry).args).toEqual({ a: 'b' });
      expect((index!['b--1'] as API_StoryEntry).args).toEqual({ x: 'y' });
      provider.channel.emit(STORY_ARGS_UPDATED, { storyId: 'a--1', args: { foo: 'bar' } });
      const { index: changedIndex } = store.getState();
      expect((changedIndex!['a--1'] as API_StoryEntry).args).toEqual({ foo: 'bar' });
      expect((changedIndex!['b--1'] as API_StoryEntry).args).toEqual({ x: 'y' });
    });
    it('changes reffed args properly, per story when receiving STORY_ARGS_UPDATED', () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      getEventMetadata.mockReturnValueOnce({
        sourceType: 'external',
        refId: 'refId',
        source: '',
        sourceLocation: '',
        type: '',
        ref: {
          id: 'refId',
          index: { 'a--1': { args: { a: 'b' } } },
          filteredIndex: { 'a--1': { args: { a: 'b' } } },
        } as any,
      });
      provider.channel.emit(STORY_ARGS_UPDATED, { storyId: 'a--1', args: { foo: 'bar' } });
      expect(fullAPI.updateRef).toHaveBeenCalledWith('refId', {
        filteredIndex: { 'a--1': { args: { foo: 'bar' } } },
        index: { 'a--1': { args: { foo: 'bar' } } },
        // Runtime enrichment is also cached on the ref so it survives index rebuilds (#34553).
        storyUpdates: { 'a--1': { args: { foo: 'bar' } } },
      });
    });
    it('updateStoryArgs emits UPDATE_STORY_ARGS to the local frame and does not change anything', () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;

      const listener = vi.fn();
      provider.channel.on(UPDATE_STORY_ARGS, listener);

      api.setIndex({ v: 5, entries: preparedEntries });
      api.updateStoryArgs({ id: 'a--1' } as API_StoryEntry, { foo: 'bar' });

      expect(listener).toHaveBeenCalledWith({
        storyId: 'a--1',
        updatedArgs: { foo: 'bar' },
        options: {
          target: undefined,
        },
      });

      const { index } = store.getState();
      expect((index!['a--1'] as API_StoryEntry).args).toEqual({ a: 'b' });
      expect((index!['b--1'] as API_StoryEntry).args).toEqual({ x: 'y' });
    });
    it('updateStoryArgs emits UPDATE_STORY_ARGS to the right frame', () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      const listener = vi.fn();
      provider.channel.on(UPDATE_STORY_ARGS, listener);

      api.setIndex({ v: 5, entries: preparedEntries });
      api.updateStoryArgs({ id: 'a--1', refId: 'refId' } as API_StoryEntry, { foo: 'bar' });
      expect(listener).toHaveBeenCalledWith({
        storyId: 'a--1',
        updatedArgs: { foo: 'bar' },
        options: {
          target: 'refId',
        },
      });
    });
    it('refId to the local frame and does not change anything', () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;
      const listener = vi.fn();
      provider.channel.on(RESET_STORY_ARGS, listener);

      api.setIndex({ v: 5, entries: preparedEntries });
      api.resetStoryArgs({ id: 'a--1' } as API_StoryEntry, ['foo']);

      expect(listener).toHaveBeenCalledWith({
        storyId: 'a--1',
        argNames: ['foo'],
        options: {
          target: undefined,
        },
      });

      const { index } = store.getState();
      expect((index!['a--1'] as API_StoryEntry).args).toEqual({ a: 'b' });
      expect((index!['b--1'] as API_StoryEntry).args).toEqual({ x: 'y' });
    });
    it('resetStoryArgs emits RESET_STORY_ARGS to the right frame', () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      const listener = vi.fn();
      provider.channel.on(RESET_STORY_ARGS, listener);

      api.setIndex({ v: 5, entries: preparedEntries });
      api.resetStoryArgs({ id: 'a--1', refId: 'refId' } as API_StoryEntry, ['foo']);
      expect(listener).toHaveBeenCalledWith({
        storyId: 'a--1',
        argNames: ['foo'],
        options: {
          target: 'refId',
        },
      });
    });
  });

  describe('jumpToStory', () => {
    it('works forward', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToStory(1);

      expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
    });
    it('works backwards', () => {
      const initialState = { path: '/story/a--2', storyId: 'a--2', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToStory(-1);

      expect(navigate).toHaveBeenCalledWith('/story/a--1', undefined);
    });
    it('does nothing if you are at the last story and go forward', () => {
      const initialState = {
        path: '/story/custom-id--1',
        storyId: 'custom-id--1',
        viewMode: 'story',
      };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToStory(1);
      expect(navigate).not.toHaveBeenCalled();
    });
    it('does nothing if you are at the first story and go backward', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToStory(-1);
      expect(navigate).not.toHaveBeenCalled();
    });
    it('does nothing if you have not selected a story', () => {
      const initialState = { path: '/story', storyId: undefined, viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToStory(1);
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('findSiblingStoryId', () => {
    it('works forward', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      const result = api.findSiblingStoryId('a--1', store.getState().index!, 1, false);
      expect(result).toBe('a--2');
    });
    it('works forward toSiblingGroup', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      const result = api.findSiblingStoryId('a--1', store.getState().index!, 1, true);
      expect(result).toBe('b-c--1');
    });
    describe('toSiblingGroup with subcomponents', () => {
      const story = (id: string, title: string) => ({
        ...navigationEntries['a--1'],
        id,
        title,
      });
      const entries: StoryIndex['entries'] = {
        'components-button-icon--primary': story(
          'components-button-icon--primary',
          'Components/Button/Icon'
        ),
        'components-button--primary': story('components-button--primary', 'Components/Button'),
        'components-button--secondary': story('components-button--secondary', 'Components/Button'),
        'components-button-guide--docs': {
          type: 'docs',
          id: 'components-button-guide--docs',
          title: 'Components/Button/Guide',
          name: 'Docs',
          importPath: './guide.mdx',
          storiesImports: [],
        },
        'components-card--primary': story('components-card--primary', 'Components/Card'),
      };

      it.each<[string, -1 | 1, string]>([
        ['components-button-icon--primary', 1, 'components-button--primary'],
        ['components-button--secondary', 1, 'components-button-guide--docs'],
        ['components-button-guide--docs', 1, 'components-card--primary'],
        ['components-card--primary', -1, 'components-button-guide--docs'],
        ['components-button--primary', -1, 'components-button-icon--primary'],
      ])('jumps from %s in direction %i to %s, in sidebar order', (from, direction, to) => {
        const moduleArgs = createMockModuleArgs({});
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        api.setIndex({ v: 5, entries });

        expect(
          api.findSiblingStoryId(from, moduleArgs.store.getState().index!, direction, true)
        ).toBe(to);
      });
    });
  });
  describe('findAllLeafStoryIds', () => {
    it('work for a leaf story', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);

      api.setIndex({ v: 5, entries: navigationEntries });
      const result = api.findAllLeafStoryIds('a--1');
      expect(result).toEqual(['a--1']);
    });
    it('work for an entry with children', () => {
      const initialState = {
        path: '/story/group-a/component-a',
        storyId: 'component-a--story-1',
        viewMode: 'story',
      };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);

      api.setIndex({
        v: 5,
        entries: mockEntries,
      });
      const result = api.findAllLeafStoryIds('component-a');
      expect(result).toEqual(['component-a--story-1', 'component-a--story-2']);
    });
  });
  describe('jumpToSubtree', () => {
    it('works forward', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToSubtree(1);
      expect(navigate).toHaveBeenCalledWith('/story/b-c--1', undefined);
    });
    it('works backwards', () => {
      const initialState = {
        path: '/story/b-c--1',
        storyId: 'b-c--1',
        viewMode: 'story',
      };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToSubtree(-1);
      expect(navigate).toHaveBeenCalledWith('/story/a--1', undefined);
    });
    it('does nothing if you are in the last component and go forward', () => {
      const initialState = {
        path: '/story/custom-id--1',
        storyId: 'custom-id--1',
        viewMode: 'story',
      };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToSubtree(1);
      expect(navigate).not.toHaveBeenCalled();
    });
    it('lands on an unattached docs page', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({
        v: 5,
        entries: {
          ...navigationEntries,
          'intro--docs': {
            type: 'docs',
            id: 'intro--docs',
            title: 'Intro',
            name: 'Page',
            importPath: './intro.mdx',
            storiesImports: [],
          },
        },
      });
      api.jumpToSubtree(1);
      expect(navigate).toHaveBeenCalledWith('/docs/intro--docs', undefined);
    });
    it('does nothing if you are at the first component and go backward', () => {
      const initialState = { path: '/story/a--2', storyId: 'a--2', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.jumpToSubtree(-1);
      expect(navigate).not.toHaveBeenCalled();
    });
  });
  const nestedEntries: StoryIndex['entries'] = {
    'components-button-icon--primary': {
      ...navigationEntries['a--1'],
      id: 'components-button-icon--primary',
      title: 'Components/Button/Icon',
    },
    'components-button--docs': {
      type: 'docs',
      id: 'components-button--docs',
      title: 'Components/Button',
      name: 'Docs',
      importPath: './button.stories.ts',
      storiesImports: [],
    },
    'components-button--primary': {
      ...navigationEntries['a--1'],
      id: 'components-button--primary',
      title: 'Components/Button',
    },
  };

  describe('resolveLeafEntry', () => {
    const hideDocs = (entry: API_PreparedIndexEntry) => entry.type !== 'docs';

    it.each([
      {
        name: 'a story to itself',
        id: 'components-button--primary',
        filter: () => true,
        expected: 'components-button--primary',
      },
      {
        name: 'a filtered-out docs page to itself',
        id: 'components-button--docs',
        filter: hideDocs,
        expected: 'components-button--docs',
      },
      {
        name: 'a component to its own docs before a subcomponent',
        id: 'components-button',
        filter: () => true,
        expected: 'components-button--docs',
      },
      {
        name: 'a component to its own story when its docs are filtered out',
        id: 'components-button',
        filter: hideDocs,
        expected: 'components-button--primary',
      },
    ])('resolves $name', ({ id, filter, expected }) => {
      const moduleArgs = createMockModuleArgs({ initialState: { filters: { visible: filter } } });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      api.setIndex({ v: 5, entries: nestedEntries });

      expect(api.resolveLeafEntry(id)?.id).toBe(expected);
    });

    it('resolves in the index of a ref', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      api.setIndex({ v: 5, entries: nestedEntries });
      const { index, filteredIndex } = moduleArgs.store.getState();
      api.setIndex({ v: 5, entries: navigationEntries });
      moduleArgs.store.setState({ refs: { ref: { id: 'ref', index, filteredIndex } } } as any);

      expect(api.resolveLeafEntry('components-button')).toBeUndefined();
      expect(api.resolveLeafEntry('components-button', 'ref')?.id).toBe('components-button--docs');
    });
  });

  describe('selectStory', () => {
    it.each([
      {
        name: 'its docs before a nested component',
        filter: () => true,
        path: '/docs/components-button--docs',
      },
      {
        name: 'its story when its docs are filtered out',
        filter: (entry: API_PreparedIndexEntry) => entry.type !== 'docs',
        path: '/story/components-button--primary',
      },
      {
        name: 'a nested component when its own pages are filtered out',
        filter: (entry: API_PreparedIndexEntry) => entry.title === 'Components/Button/Icon',
        path: '/story/components-button-icon--primary',
      },
    ])('selects $name', ({ filter, path }) => {
      const moduleArgs = createMockModuleArgs({
        initialState: { filters: { visible: filter } },
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);

      api.setIndex({ v: 5, entries: nestedEntries });
      api.selectStory('components-button');

      expect(moduleArgs.navigate).toHaveBeenCalledWith(path, undefined);
    });

    it('keeps group selection in child order when the group has direct docs', () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const entries = Object.fromEntries(
        Object.entries(nestedEntries).filter(([id]) => id !== 'components-button--primary')
      );

      api.setIndex({ v: 5, entries });
      api.selectStory('components-button');

      expect(moduleArgs.navigate).toHaveBeenCalledWith(
        '/story/components-button-icon--primary',
        undefined
      );
    });

    it('prefers its own page over hoisted nested docs with custom IDs', () => {
      const title = 'Components/Button';
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);

      api.setIndex({
        v: 5,
        entries: {
          'custom-guide--docs': {
            type: 'docs',
            id: 'custom-guide--docs',
            title: `${title}/Guide`,
            name: 'Docs',
            importPath: './guide.mdx',
            storiesImports: [],
          },
          ...Object.fromEntries(
            Object.values(nestedEntries).map((entry) => {
              const id = entry.id.replace('components-button--', 'custom-button--');
              return [id, { ...entry, id, title: entry.title.replace('Components/Button', title) }];
            })
          ),
        },
      });
      api.selectStory('components-button');

      expect(moduleArgs.navigate).toHaveBeenCalledWith('/docs/custom-button--docs', undefined);
    });

    it('navigates', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.selectStory('a--2');
      expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
    });
    it('sets view mode to docs if doc-level component is selected', () => {
      const initialState = { path: '/docs/a--1', storyId: 'a--1', viewMode: 'docs' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({
        v: 5,
        entries: {
          ...navigationEntries,
          'intro--docs': {
            type: 'docs',
            id: 'intro--docs',
            title: 'Intro',
            name: 'Page',
            importPath: './intro.mdx',
            storiesImports: [],
          },
        },
      });
      api.selectStory('intro');
      expect(navigate).toHaveBeenCalledWith('/docs/intro--docs', undefined);
    });
    it('updates lastTrackedStoryId', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.selectStory('a--1');
      expect(store.getState().settings.lastTrackedStoryId).toBe('a--1');
    });
    it('selects the docs page of a component whose stories are all filtered out', () => {
      const initialState = {
        path: '/story/a--1',
        storyId: 'a--1',
        viewMode: 'story',
        filters: { hideStories: (entry: API_PreparedIndexEntry) => entry.type !== 'story' },
      };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({
        v: 5,
        entries: {
          'a--docs': {
            type: 'docs',
            id: 'a--docs',
            title: 'a',
            name: 'Docs',
            importPath: './a.ts',
            storiesImports: [],
          },
          'a--1': navigationEntries['a--1'],
        },
      });
      api.selectStory('a');
      expect(navigate).toHaveBeenCalledWith('/docs/a--docs', undefined);
    });
    it('selects first visible child when component is clicked with filtered index', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, store } = moduleArgs;

      // Set index with stories
      api.setIndex({ v: 5, entries: navigationEntries });

      // Set up filtered index where first child (a--1) is hidden
      const filteredIndex = {
        a: {
          id: 'a',
          type: 'component' as const,
          name: 'a',
          depth: 0,
          tags: [],
          children: ['a--1', 'a--2'],
          importPath: './a.ts',
        },
        'a--2': {
          ...navigationEntries['a--2'],
          type: 'story' as const,
          subtype: 'story' as const,
          parent: 'a',
          depth: 1,
          tags: [],
          prepared: false,
          exportName: '2',
        },
        // Note: 'a--1' is missing from filtered index (hidden)
      };

      store.setState({ filteredIndex });

      // When selecting the component, it should select the first visible child (a--2)
      api.selectStory('a');
      expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
    });
    it.each<[string, [string?, string?]]>([
      ['title', ['a/_/b']],
      ['legacy title and name', ['a/_/b', '1']],
      ['current component', []],
    ])('selects a story in a punctuation-only path by %s', async (_label, args) => {
      const moduleArgs = createMockModuleArgs({ initialState: { storyId: 'custom-id--2' } });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      await api.setIndex({
        v: 5,
        entries: {
          'custom-id--1': {
            type: 'story',
            subtype: 'story',
            id: 'custom-id--1',
            title: 'a/_/b',
            name: '1',
            tags: [],
            importPath: './a/_/b.ts',
          },
          'custom-id--2': {
            type: 'story',
            subtype: 'story',
            id: 'custom-id--2',
            title: 'a/_/b',
            name: '2',
            tags: [],
            importPath: './a/_/b.ts',
          },
        },
      });
      api.selectStory(...args);
      expect(navigate).toHaveBeenCalledWith('/story/custom-id--1', undefined);
    });

    it('selects a story by legacy title and name when the whole title is punctuation', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);

      await api.setIndex({
        v: 5,
        entries: {
          'custom-id--1': {
            type: 'story',
            subtype: 'story',
            id: 'custom-id--1',
            title: '__',
            name: '1',
            tags: [],
            importPath: './component.ts',
          },
        },
      });

      api.selectStory('__', '1');
      expect(moduleArgs.navigate).toHaveBeenCalledWith('/story/custom-id--1', undefined);
    });
    it('selects an unattached docs page by its punctuation-only title segment', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      await api.setIndex({
        v: 5,
        entries: {
          'a-guide--docs': {
            type: 'docs',
            id: 'a-guide--docs',
            title: 'a/Guide',
            name: 'Docs',
            tags: [],
            storiesImports: [],
            importPath: './guide.mdx',
          },
          'special-guide--docs': {
            type: 'docs',
            id: 'special-guide--docs',
            title: 'a/_/Guide',
            name: 'Docs',
            tags: [],
            storiesImports: [],
            importPath: './_/guide.mdx',
          },
        },
      });

      api.selectStory('A/_/Guide');
      expect(navigate).toHaveBeenCalledWith('/docs/special-guide--docs', undefined);
    });

    describe('deprecated api', () => {
      it('allows navigating to a combination of title + name', () => {
        const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
        const moduleArgs = createMockModuleArgs({ initialState });
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { navigate } = moduleArgs;

        api.setIndex({ v: 5, entries: navigationEntries });
        api.selectStory('a', '2');
        expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
      });
      it('allows navigating to a given name (in the current component)', () => {
        const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
        const moduleArgs = createMockModuleArgs({ initialState });
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { navigate } = moduleArgs;

        api.setIndex({ v: 5, entries: navigationEntries });
        api.selectStory(undefined, '2');
        expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
      });
    });
    it('allows navigating away from the settings pages', () => {
      const initialState = { path: '/settings/a--1', storyId: 'a--1', viewMode: 'settings' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.selectStory('a--2');
      expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
    });
    it('allows navigating to first story in component on call by component id', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.selectStory('a');
      expect(navigate).toHaveBeenCalledWith('/story/a--1', undefined);
    });
    it('allows navigating to first story in group on call by group id', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.selectStory('b');
      expect(navigate).toHaveBeenCalledWith('/story/b-c--1', undefined);
    });
    it('allows navigating to first story in component on call by title', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.selectStory('A');
      expect(navigate).toHaveBeenCalledWith('/story/a--1', undefined);
    });
    it('allows navigating to the first story of the current component if passed nothing', () => {
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.setIndex({ v: 5, entries: navigationEntries });
      api.selectStory();
      expect(navigate).toHaveBeenCalledWith('/story/a--1', undefined);
    });
    describe('component permalinks', () => {
      it('allows navigating to kind/storyname (legacy api)', () => {
        const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
        const moduleArgs = createMockModuleArgs({ initialState });
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { navigate } = moduleArgs;

        api.setIndex({ v: 5, entries: navigationEntries });
        api.selectStory('b/e', '1');
        expect(navigate).toHaveBeenCalledWith('/story/custom-id--1', undefined);
      });
      it('allows navigating to component permalink/storyname (legacy api)', () => {
        const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
        const moduleArgs = createMockModuleArgs({ initialState });
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { navigate } = moduleArgs;

        api.setIndex({ v: 5, entries: navigationEntries });
        api.selectStory('custom-id', '1');
        expect(navigate).toHaveBeenCalledWith('/story/custom-id--1', undefined);
      });
      it('allows navigating to first story in kind on call by kind', () => {
        const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
        const moduleArgs = createMockModuleArgs({ initialState });
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { navigate } = moduleArgs;

        api.setIndex({ v: 5, entries: navigationEntries });
        api.selectStory('b/e');
        expect(navigate).toHaveBeenCalledWith('/story/custom-id--1', undefined);
      });
    });
  });
  describe('STORY_FINISHED', () => {
    it('preloads the first story of the neighbouring components once the browser is idle', async () => {
      const initialState = { storyId: 'component-a--story-1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState, fullAPI: { setOptions: vi.fn() } });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;
      await api.setIndex({ v: 5, entries: mockEntries });
      const preloads: unknown[] = [];
      provider.channel.on(PRELOAD_ENTRIES, (payload) => preloads.push(payload));
      requestIdleCallback.mockClear();

      provider.channel.emit(STORY_FINISHED, {
        storyId: 'component-a--story-1',
        status: 'success',
        reporters: [],
      });
      expect(preloads).toEqual([]);

      requestIdleCallback.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 50 });
      expect(preloads).toEqual([
        { ids: ['component-b--story-3'], source: 'sibling', options: { target: undefined } },
      ]);
    });

    it('preloads the component that a jump lands on when a filter hides the neighbour', async () => {
      const initialState: Partial<State> = {
        storyId: 'component-a--story-1',
        viewMode: 'story',
        filters: { visible: (entry) => entry.title !== 'Component B' },
      };
      const moduleArgs = createMockModuleArgs({ initialState, fullAPI: { setOptions: vi.fn() } });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, navigate } = moduleArgs;
      await api.setIndex({
        v: 5,
        entries: {
          ...mockEntries,
          'component-c--story-4': {
            ...mockEntries['component-b--story-3'],
            id: 'component-c--story-4',
            title: 'Component C',
          },
        },
      });
      const preloads: unknown[] = [];
      provider.channel.on(PRELOAD_ENTRIES, (payload) => preloads.push(payload));
      requestIdleCallback.mockClear();

      provider.channel.emit(STORY_FINISHED, {
        storyId: 'component-a--story-1',
        status: 'success',
        reporters: [],
      });
      requestIdleCallback.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 50 });
      api.jumpToSubtree(1);

      expect(navigate).toHaveBeenCalledWith('/story/component-c--story-4', undefined);
      expect(preloads).toEqual([
        { ids: ['component-c--story-4'], source: 'sibling', options: { target: undefined } },
      ]);
    });

    it('skips the preload when another story was selected before the browser went idle', async () => {
      const initialState = { storyId: 'component-b--story-3', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState, fullAPI: { setOptions: vi.fn() } });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;
      await api.setIndex({ v: 5, entries: mockEntries });
      const preloads: unknown[] = [];
      provider.channel.on(PRELOAD_ENTRIES, (payload) => preloads.push(payload));
      requestIdleCallback.mockClear();

      provider.channel.emit(STORY_FINISHED, {
        storyId: 'component-a--story-1',
        status: 'success',
        reporters: [],
      });
      requestIdleCallback.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 50 });

      expect(preloads).toEqual([]);
    });

    it('falls back to setTimeout to preload siblings when requestIdleCallback is unavailable', async () => {
      vi.stubGlobal('requestIdleCallback', undefined);
      try {
        const initialState = { storyId: 'component-a--story-1', viewMode: 'story' };
        const moduleArgs = createMockModuleArgs({
          initialState,
          fullAPI: { setOptions: vi.fn() },
        });
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { provider } = moduleArgs;
        await api.setIndex({ v: 5, entries: mockEntries });
        const preloads: unknown[] = [];
        provider.channel.on(PRELOAD_ENTRIES, (payload) => preloads.push(payload));

        vi.useFakeTimers();
        provider.channel.emit(STORY_FINISHED, {
          storyId: 'component-a--story-1',
          status: 'success',
          reporters: [],
        });
        expect(preloads).toEqual([]);

        await vi.advanceTimersByTimeAsync(1);
        expect(preloads).toEqual([
          { ids: ['component-b--story-3'], source: 'sibling', options: { target: undefined } },
        ]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('STORY_PREPARED', () => {
    it('leaves preloading the neighbouring components to the story finishing', async () => {
      const initialState = { storyId: 'component-a--story-1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState, fullAPI: { setOptions: vi.fn() } });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;
      await api.setIndex({ v: 5, entries: mockEntries });
      const preloads: unknown[] = [];
      provider.channel.on(PRELOAD_ENTRIES, (payload) => preloads.push(payload));

      provider.channel.emit(STORY_PREPARED, { id: 'component-a--story-1', parameters: {} });
      await wait(0);

      expect(preloads).toEqual([]);
    });
    it('prepares the story', async () => {
      const fullAPI = { setOptions: vi.fn() };
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState, fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;

      api.setIndex({ v: 5, entries: mockEntries });

      provider.channel.emit(STORY_PREPARED, {
        id: 'component-a--story-1',
        parameters: { a: 'b' },
        args: { c: 'd' },
      });
      const { index } = store.getState();
      expect(index!['component-a--story-1']).toMatchObject({
        type: 'story',
        subtype: 'story',
        id: 'component-a--story-1',
        parent: 'component-a',
        title: 'Component A',
        name: 'Story 1',
        prepared: true,
        parameters: { a: 'b' },
        args: { c: 'd' },
      });
    });
    it('still makes the update readable synchronously, as `useParameter` needs', async () => {
      // `useParameter` reads the current story's parameters synchronously on STORY_PREPARED
      const moduleArgs = {
        ...createMockModuleArgs({ fullAPI: { setOptions: vi.fn() } }),
        store: createLaggingStoriesStore(),
      };
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;
      await api.setIndex({ v: 5, entries: mockEntries });

      provider.channel.emit(STORY_PREPARED, {
        id: 'component-a--story-1',
        parameters: { backgrounds: { disable: false } },
      });

      expect(store.getState().index!['component-a--story-1']).toMatchObject({
        prepared: true,
        parameters: { backgrounds: { disable: false } },
      });
    });
    it('still keeps the index and entry references stable on an update', async () => {
      // The sidebar memoizes on `index`; `useParameter` holds the entry it read synchronously
      const moduleArgs = {
        ...createMockModuleArgs({ fullAPI: { setOptions: vi.fn() } }),
        store: createLaggingStoriesStore(),
      };
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;
      await api.setIndex({ v: 5, entries: mockEntries });
      const index = store.getState().index;

      provider.channel.emit(STORY_PREPARED, { id: 'component-a--story-1', parameters: {} });
      const entry = store.getState().index!['component-a--story-1'];
      await wait(0);

      expect(store.getState().index).toBe(index);
      expect(store.getState().index!['component-a--story-1']).toBe(entry);
    });
    it('keeps preparing a story that only a not-yet-committed index has', async () => {
      const moduleArgs = {
        ...createMockModuleArgs({ fullAPI: { setOptions: vi.fn() } }),
        store: createLaggingStoriesStore(),
      };
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;
      const { 'component-b--story-3': newStory, ...oldEntries } = mockEntries;
      await api.setIndex({ v: 5, entries: oldEntries });

      const firstSet = api.setIndex({ v: 5, entries: mockEntries });
      provider.channel.emit(STORY_PREPARED, { id: 'component-b--story-3', parameters: {} });
      const secondSet = api.setIndex({ v: 5, entries: mockEntries });
      await Promise.all([firstSet, secondSet]);

      expect(store.getState().index!['component-b--story-3']).toMatchObject({ prepared: true });
    });
    it('keeps stories added by a not-yet-committed setIndex', async () => {
      const moduleArgs = {
        ...createMockModuleArgs({ fullAPI: { setOptions: vi.fn() } }),
        store: createLaggingStoriesStore(),
      };
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;

      const { 'component-b--story-3': newStory, ...oldEntries } = mockEntries;
      await api.setIndex({ v: 5, entries: oldEntries });

      // A file write invalidates the index (adding story-3) and HMR re-prepares story-1
      // before React has committed the new index.
      const indexSet = api.setIndex({ v: 5, entries: mockEntries });
      provider.channel.emit(STORY_PREPARED, { id: 'component-a--story-1', parameters: {} });
      await indexSet;
      await wait(0);

      expect(store.getState().index).toHaveProperty('component-b--story-3');
      expect(store.getState().filteredIndex).toHaveProperty('component-b--story-3');
      expect(store.getState().index!['component-a--story-1']).toMatchObject({ prepared: true });
    });
    it('sets options the first time it is called', async () => {
      const fullAPI = { setOptions: vi.fn() };
      const initialState = { path: '/story/a--1', storyId: 'a--1', viewMode: 'story' };
      const moduleArgs = createMockModuleArgs({ initialState, fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      api.setIndex({ v: 5, entries: mockEntries });

      provider.channel.emit(STORY_PREPARED, {
        id: 'component-a--story-1',
        parameters: { options: 'options' },
      });
      expect(fullAPI.setOptions).toHaveBeenCalledWith('options');

      fullAPI.setOptions.mockClear();

      provider.channel.emit(STORY_PREPARED, {
        id: 'component-a--story-1',
        parameters: { options: 'options2' },
      });
      expect(fullAPI.setOptions).not.toHaveBeenCalled();
    });
  });
  describe('DOCS_PREPARED', () => {
    it('prepares the docs entry', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;

      api.setIndex({ v: 5, entries: mockEntries });

      provider.channel.emit(DOCS_PREPARED, {
        id: 'component-a--docs',
        parameters: { a: 'b' },
      });
      const { index } = store.getState();
      expect(index!['component-a--docs']).toMatchObject({
        type: 'docs',
        id: 'component-a--docs',
        parent: 'component-a',
        title: 'Component A',
        name: 'Docs',
        prepared: true,
        parameters: { a: 'b' },
      });
    });
  });
  describe('CONFIG_ERROR', () => {
    it('sets previewInitialized to true, local', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;

      api.setIndex({ v: 5, entries: mockEntries });

      provider.channel.emit(CONFIG_ERROR, { message: 'Failed to run configure' });
      const { previewInitialized } = store.getState();
      expect(previewInitialized).toBe(true);
    });
    it('sets previewInitialized to true, ref', async () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      api.setIndex({ v: 5, entries: mockEntries });

      getEventMetadata.mockReturnValueOnce({
        sourceType: 'external',
        ref: { id: 'refId', stories: { 'a--1': { args: { a: 'b' } } } },
      } as any);
      provider.channel.emit(CONFIG_ERROR, { message: 'Failed to run configure' });
      expect(fullAPI.updateRef.mock.calls.length).toBe(1);
      expect(fullAPI.updateRef.mock.calls[0][1]).toEqual({
        previewInitialized: true,
      });
    });
  });
  describe('STORY_MISSING', () => {
    it('sets previewInitialized to true, local', async () => {
      const moduleArgs = createMockModuleArgs({});
      initStories(moduleArgs as unknown as ModuleArgs);
      const { provider, store } = moduleArgs;

      provider.channel.emit(STORY_MISSING, { message: 'Failed to run configure' });
      const { previewInitialized } = store.getState();
      expect(previewInitialized).toBe(true);
    });
    it('sets previewInitialized to true, ref', async () => {
      const fullAPI = { updateRef: vi.fn() };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      getEventMetadata.mockReturnValueOnce({
        sourceType: 'external',
        ref: { id: 'refId', stories: { 'a--1': { args: { a: 'b' } } } },
      } as any);
      provider.channel.emit(STORY_MISSING, { message: 'Failed to run configure' });
      expect(fullAPI.updateRef.mock.calls.length).toBe(1);
      expect(fullAPI.updateRef.mock.calls[0][1]).toEqual({
        previewInitialized: true,
      });
    });
  });
  describe('SELECT_STORY event', () => {
    const setup = () => {
      const fullAPI = {
        findRef: vi.fn(),
        setRef: vi.fn(),
        selectStory: vi.fn(),
      };
      const moduleArgs = createMockModuleArgs({ fullAPI });
      initStories(moduleArgs as unknown as ModuleArgs);
      return { provider: moduleArgs.provider, fullAPI };
    };

    it('resolves the story from title and name', () => {
      const { provider, fullAPI } = setup();

      getEventMetadata.mockReturnValueOnce({ sourceType: 'local' } as any);
      provider.channel.emit(SELECT_STORY, {
        title: 'a',
        name: '1',
        viewMode: 'story',
      });

      expect(fullAPI.selectStory).toHaveBeenCalledWith('a', '1', { viewMode: 'story' });
    });

    it('resolves the story from storyId when provided', () => {
      const { provider, fullAPI } = setup();

      getEventMetadata.mockReturnValueOnce({ sourceType: 'local' } as any);
      provider.channel.emit(SELECT_STORY, {
        storyId: 'a--1',
        viewMode: 'story',
      });

      expect(fullAPI.selectStory).toHaveBeenCalledWith('a--1', undefined, { viewMode: 'story' });
    });

    it('resolves the story from the legacy kind/story payload sent by older composed Storybooks', () => {
      const { provider, fullAPI } = setup();

      getEventMetadata.mockReturnValueOnce({
        sourceType: 'external',
        ref: { id: 'ref' },
      } as any);
      provider.channel.emit(SELECT_STORY, {
        kind: 'a',
        story: '1',
        viewMode: 'story',
      });

      expect(fullAPI.selectStory).toHaveBeenCalledWith('a', '1', {
        viewMode: 'story',
        ref: 'ref',
      });
    });

    it('warns and does not navigate on a payload without storyId, title or name', () => {
      const { provider, fullAPI } = setup();
      const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});

      getEventMetadata.mockReturnValueOnce({ sourceType: 'local' } as any);
      provider.channel.emit(SELECT_STORY, {});

      expect(fullAPI.selectStory).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('without storyId, title or name')
      );

      warnSpy.mockRestore();
    });
  });

  describe('SET_CONFIG', () => {
    it('ignores sidebar.filters when config arrives after the index', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          tagPresets: {},
          includedTagFilters: [],
          excludedTagFilters: [],
          includedStatusFilters: [],
          excludedStatusFilters: [],
        } as Partial<State>,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store, provider } = moduleArgs;

      const entries: StoryIndex['entries'] = {
        'a--1': {
          type: 'story',
          subtype: 'story',
          id: 'a--1',
          title: 'a',
          name: '1',
          tags: ['dev'],
          importPath: './a.ts',
        },
        'b--1': {
          type: 'story',
          subtype: 'story',
          id: 'b--1',
          title: 'b',
          name: '1',
          tags: ['dev'],
          importPath: './b.ts',
        },
      };

      // The index arrives before the addon config (e.g. slow-loading manager entry)
      await api.setIndex({ v: 5, entries });

      expect(Object.keys(store.getState().filteredIndex!)).toContain('b--1');

      provider.getConfig.mockReturnValue({
        sidebar: { filters: { pattern: (item: any) => item.id.startsWith('a') } },
      });
      provider.channel.emit(SET_CONFIG);
      await new Promise((resolve) => setTimeout(resolve, 0));

      const { filteredIndex } = store.getState();
      expect(Object.keys(filteredIndex!)).toContain('a--1');
      expect(Object.keys(filteredIndex!)).toContain('b--1');
    });
  });
  describe('setFilters', () => {
    it('applies multiple filters in a single call', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.setFilters({
        one: (item: any) => !item.id.startsWith('b'),
        two: (item: any) => !item.id.startsWith('custom'),
      });

      expect(store.getState().filters).toEqual(
        expect.objectContaining({
          one: expect.any(Function),
          two: expect.any(Function),
        })
      );
      expect(Object.keys(store.getState().filteredIndex!)).toEqual(['a', 'a--1', 'a--2']);
    });

    it('emits SET_FILTER for each filter once the index is set', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { provider } = moduleArgs;

      const listener = vi.fn();
      provider.channel.on(SET_FILTER, listener);

      // Without an index, nothing is emitted (the filters only take effect later)
      await api.setFilters({ one: () => true });
      expect(listener).not.toHaveBeenCalled();

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.setFilters({ one: () => true, two: () => true });
      expect(listener).toHaveBeenCalledTimes(2);
      expect(listener).toHaveBeenCalledWith({ id: 'one' });
      expect(listener).toHaveBeenCalledWith({ id: 'two' });
    });
  });
  describe('setFilter', () => {
    it('is included in the initial state', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { state, api } = initStories(moduleArgs as unknown as ModuleArgs);

      await api.setIndex({ v: 5, entries: mockEntries });

      expect(state).toEqual(
        expect.objectContaining({
          defaultExcludedTagFilters: expect.arrayContaining([]),
          defaultIncludedTagFilters: expect.arrayContaining([]),
          excludedTagFilters: expect.arrayContaining([]),
          includedTagFilters: expect.arrayContaining([]),
          filters: expect.objectContaining({
            'static-filter': expect.any(Function),
            'tags-filter': expect.any(Function),
          }),
          tagPresets: expect.objectContaining({}),
        })
      );
    });

    it('updates state', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: mockEntries });

      await api.setFilter('myCustomFilter', () => true);

      expect(store.getState()).toEqual(
        expect.objectContaining({
          filters: {
            myCustomFilter: expect.any(Function),
          },
        })
      );
    });

    it('can filter', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.setFilter('myCustomFilter', (item: any) => item.id.startsWith('a'));

      const { filteredIndex } = store.getState();

      expect(filteredIndex).toMatchInlineSnapshot(`
        {
          "a": {
            "children": [
              "a--1",
              "a--2",
            ],
            "depth": 0,
            "id": "a",
            "importPath": "./a.ts",
            "name": "a",
            "parent": undefined,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "tags": [],
            "type": "component",
          },
          "a--1": {
            "depth": 1,
            "id": "a--1",
            "importPath": "./a.ts",
            "name": "1",
            "parent": "a",
            "prepared": false,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "subtype": "story",
            "tags": [],
            "title": "a",
            "type": "story",
          },
          "a--2": {
            "depth": 1,
            "id": "a--2",
            "importPath": "./a.ts",
            "name": "2",
            "parent": "a",
            "prepared": false,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "subtype": "story",
            "tags": [],
            "title": "a",
            "type": "story",
          },
        }
      `);
    });

    it('can filter on status', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.setFilter(
        'myCustomFilter',
        (item) =>
          item.statuses !== undefined &&
          Object.values(item.statuses).some((status) => status.value === 'status-value:pending')
      );

      // empty, because there are no stories with status
      expect(store.getState().filteredIndex).toMatchInlineSnapshot('{}');

      // setting status should update the index
      fullStatusStore.set([
        {
          typeId: 'a-addon-id',
          storyId: 'a--1',
          value: 'status-value:pending',
          title: 'an addon title',
          description: 'an addon description',
        },
        {
          typeId: 'a-addon-id',
          storyId: 'a--2',
          value: 'status-value:success',
          title: 'an addon title',
          description: 'an addon description',
        },
      ]);

      await vi.waitFor(() => {
        expect(Object.keys(store.getState().filteredIndex ?? {})).toHaveLength(2);
      });
      expect(store.getState().filteredIndex).toMatchInlineSnapshot(`
        {
          "a": {
            "children": [
              "a--1",
            ],
            "depth": 0,
            "id": "a",
            "importPath": "./a.ts",
            "name": "a",
            "parent": undefined,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "tags": [],
            "type": "component",
          },
          "a--1": {
            "depth": 1,
            "id": "a--1",
            "importPath": "./a.ts",
            "name": "1",
            "parent": "a",
            "prepared": false,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "subtype": "story",
            "tags": [],
            "title": "a",
            "type": "story",
          },
        }
      `);
    });

    it('persists filter when index is updated', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.setFilter('myCustomFilter', (item: any) => item.id.startsWith('a'));

      await api.setIndex({ v: 5, entries: navigationEntries });

      const { filteredIndex } = store.getState();

      expect(filteredIndex).toMatchInlineSnapshot(`
        {
          "a": {
            "children": [
              "a--1",
              "a--2",
            ],
            "depth": 0,
            "id": "a",
            "importPath": "./a.ts",
            "name": "a",
            "parent": undefined,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "tags": [],
            "type": "component",
          },
          "a--1": {
            "depth": 1,
            "id": "a--1",
            "importPath": "./a.ts",
            "name": "1",
            "parent": "a",
            "prepared": false,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "subtype": "story",
            "tags": [],
            "title": "a",
            "type": "story",
          },
          "a--2": {
            "depth": 1,
            "id": "a--2",
            "importPath": "./a.ts",
            "name": "2",
            "parent": "a",
            "prepared": false,
            "renderAriaLabel": undefined,
            "renderLabel": undefined,
            "subtype": "story",
            "tags": [],
            "title": "a",
            "type": "story",
          },
        }
      `);
    });
  });

  describe('parseStatusesParam', () => {
    it('returns empty arrays for undefined input', () => {
      expect(parseStatusesParam(undefined)).toEqual({ included: [], excluded: [] });
    });

    it('returns empty arrays for empty string', () => {
      expect(parseStatusesParam('')).toEqual({ included: [], excluded: [] });
    });

    it('parses included status short names', () => {
      const result = parseStatusesParam('new;modified;related');
      expect(result.included).toEqual([
        'status-value:new',
        'status-value:modified',
        'status-value:affected',
      ]);
      expect(result.excluded).toEqual([]);
    });

    it('parses excluded status short names with ! prefix', () => {
      const result = parseStatusesParam('!error;!warning');
      expect(result.included).toEqual([]);
      expect(result.excluded).toEqual(['status-value:error', 'status-value:warning']);
    });

    it('parses mixed included and excluded', () => {
      const result = parseStatusesParam('new;!error;pending');
      expect(result.included).toEqual(['status-value:new', 'status-value:pending']);
      expect(result.excluded).toEqual(['status-value:error']);
    });

    it('silently ignores unknown short names', () => {
      const result = parseStatusesParam('new;unknownstatus;modified');
      expect(result.included).toEqual(['status-value:new', 'status-value:modified']);
      expect(result.excluded).toEqual([]);
    });

    it('parses all known status values', () => {
      const result = parseStatusesParam(
        'new;modified;related;error;warning;success;pending;unknown'
      );
      expect(result.included).toEqual([
        'status-value:new',
        'status-value:modified',
        'status-value:affected',
        'status-value:error',
        'status-value:warning',
        'status-value:success',
        'status-value:pending',
        'status-value:unknown',
      ]);
    });

    it('keeps backward compatibility for affected in URL params', () => {
      const result = parseStatusesParam('affected');
      expect(result.included).toEqual(['status-value:affected']);
      expect(result.excluded).toEqual([]);
    });
  });

  describe('serializeStatusesParam', () => {
    it('returns undefined for empty arrays', () => {
      expect(serializeStatusesParam([], [])).toBeUndefined();
    });

    it('serializes included status values', () => {
      expect(serializeStatusesParam(['status-value:new', 'status-value:modified'], [])).toBe(
        'modified;new'
      );
    });

    it('serializes excluded status values with ! prefix', () => {
      expect(serializeStatusesParam([], ['status-value:error', 'status-value:warning'])).toBe(
        '!error;!warning'
      );
    });

    it('serializes mixed included and excluded', () => {
      expect(serializeStatusesParam(['status-value:new'], ['status-value:error'])).toBe(
        'new;!error'
      );
    });

    it('serializes affected as related for URL params', () => {
      expect(serializeStatusesParam(['status-value:affected'], [])).toBe('related');
      expect(serializeStatusesParam([], ['status-value:affected'])).toBe('!related');
    });

    it('round-trips with parseStatusesParam', () => {
      const included = ['status-value:new', 'status-value:pending'] as const;
      const excluded = ['status-value:error'] as const;
      const serialized = serializeStatusesParam([...included], [...excluded]);
      const parsed = parseStatusesParam(serialized);
      expect(parsed.included).toEqual(included);
      expect(parsed.excluded).toEqual(excluded);
    });
  });

  describe('status filter state', () => {
    it('initializes with empty status filters', () => {
      const moduleArgs = createMockModuleArgs({});
      const { state } = initStories(moduleArgs as unknown as ModuleArgs);
      expect(state.includedStatusFilters).toEqual([]);
      expect(state.excludedStatusFilters).toEqual([]);
    });

    it('initializes status filters from URL statuses param', () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          location: { search: '?path=/story/a--1&statuses=new%3Bmodified' } as any,
        } as any,
      });
      const { state } = initStories({
        ...(moduleArgs as unknown as ModuleArgs),
        state: {
          location: { search: '?statuses=new;modified' } as any,
        } as any,
      });
      // 'new' and 'modified' are both included statuses from the URL param
      expect(state.includedStatusFilters).toEqual(['status-value:new', 'status-value:modified']);
      expect(state.excludedStatusFilters).toEqual([]);
    });

    it('addStatusFilters adds to included list', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.addStatusFilters(['status-value:new'], false);

      const { includedStatusFilters, excludedStatusFilters } = store.getState();
      expect(includedStatusFilters).toEqual(['status-value:new']);
      expect(excludedStatusFilters).toEqual([]);
    });

    it('addStatusFilters adds to excluded list when excluded=true', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.addStatusFilters(['status-value:error'], true);

      const { includedStatusFilters, excludedStatusFilters } = store.getState();
      expect(includedStatusFilters).toEqual([]);
      expect(excludedStatusFilters).toEqual(['status-value:error']);
    });

    it('addStatusFilters moves a status from included to excluded', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          includedStatusFilters: ['status-value:new'],
          excludedStatusFilters: [],
        } as any,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.addStatusFilters(['status-value:new'], true);

      const { includedStatusFilters, excludedStatusFilters } = store.getState();
      expect(includedStatusFilters).toEqual([]);
      expect(excludedStatusFilters).toEqual(['status-value:new']);
    });

    it('removeStatusFilters removes from both included and excluded', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          includedStatusFilters: ['status-value:new', 'status-value:modified'],
          excludedStatusFilters: ['status-value:error'],
        } as any,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.removeStatusFilters(['status-value:new', 'status-value:error']);

      const { includedStatusFilters, excludedStatusFilters } = store.getState();
      expect(includedStatusFilters).toEqual(['status-value:modified']);
      expect(excludedStatusFilters).toEqual([]);
    });

    it('resetStatusFilters clears both included and excluded', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          includedStatusFilters: ['status-value:new'],
          excludedStatusFilters: ['status-value:error'],
        } as any,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.resetStatusFilters();

      const { includedStatusFilters, excludedStatusFilters } = store.getState();
      expect(includedStatusFilters).toEqual([]);
      expect(excludedStatusFilters).toEqual([]);
    });

    it('setAllStatusFilters replaces both included and excluded lists', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          includedStatusFilters: ['status-value:new'],
          excludedStatusFilters: ['status-value:error'],
        } as any,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.setAllStatusFilters(
        ['status-value:modified', 'status-value:affected'],
        ['status-value:warning']
      );

      const { includedStatusFilters, excludedStatusFilters } = store.getState();
      expect(includedStatusFilters).toEqual(['status-value:modified', 'status-value:affected']);
      expect(excludedStatusFilters).toEqual(['status-value:warning']);
    });
  });

  describe('computeStatusFilterFn (via setFilter)', () => {
    it('passes through all stories when both included and excluded are empty', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      // no status filters set - all stories should pass
      const { filteredIndex } = store.getState();
      expect(Object.keys(filteredIndex!)).toContain('a--1');
      expect(Object.keys(filteredIndex!)).toContain('a--2');
    });

    it('applies OR logic within included status filters', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });

      fullStatusStore.set([
        {
          typeId: 'addon-id',
          storyId: 'a--1',
          value: 'status-value:new',
          title: 'title',
          description: 'desc',
        },
        {
          typeId: 'addon-id',
          storyId: 'a--2',
          value: 'status-value:error',
          title: 'title',
          description: 'desc',
        },
      ]);

      // Include only 'new' - only a--1 should appear (has 'new'), a--2 has 'error' only
      await api.addStatusFilters(['status-value:new'], false);

      await vi.waitFor(() => {
        const { filteredIndex } = store.getState();
        expect(Object.keys(filteredIndex!)).toContain('a--1');
        expect(Object.keys(filteredIndex!)).not.toContain('a--2');
      });
    });

    it('re-applies active filters on status changes without re-registering the status filter', async () => {
      fullStatusStore.unset();
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });
      await api.addStatusFilters(['status-value:error'], false);

      await vi.waitFor(() => {
        const { filteredIndex } = store.getState();
        expect(Object.keys(filteredIndex!)).toHaveLength(0);
      });

      const setFilterSpy = vi.spyOn(api, 'setFilter');
      fullStatusStore.set([
        {
          typeId: 'addon-id',
          storyId: 'a--1',
          value: 'status-value:error',
          title: 'title',
          description: 'desc',
        },
      ]);

      await vi.waitFor(() => {
        const { filteredIndex } = store.getState();
        expect(Object.keys(filteredIndex!)).toContain('a--1');
        expect(Object.keys(filteredIndex!)).not.toContain('a--2');
      });
      expect(setFilterSpy).not.toHaveBeenCalled();
    });

    it('a stream of status updates triggers a bounded number of index rebuilds', async () => {
      vi.useFakeTimers();
      try {
        fullStatusStore.unset();
        const moduleArgs = createMockModuleArgs({});
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);

        await api.setIndex({ v: 5, entries: navigationEntries });

        const setIndexSpy = vi.spyOn(api, 'setIndex');
        const setFilterSpy = vi.spyOn(api, 'setFilter');

        const BURST = 50;
        for (let i = 0; i < BURST; i += 1) {
          fullStatusStore.set([
            {
              typeId: 'addon-id',
              storyId: i % 2 === 0 ? 'a--1' : 'a--2',
              value: i === BURST - 1 ? 'status-value:error' : 'status-value:pending',
              title: 'title',
              description: `update ${i}`,
            },
          ]);
        }

        await vi.advanceTimersByTimeAsync(500);

        const rebuilds = setIndexSpy.mock.calls.length;
        expect(rebuilds).toBeGreaterThanOrEqual(1);
        expect(rebuilds).toBeLessThanOrEqual(4);
        expect(setFilterSpy).not.toHaveBeenCalled();
        expect(fullStatusStore.getAll()['a--2']?.['addon-id']?.value).toBe('status-value:error');
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps a not-yet-committed index when a status change rebuilds it', async () => {
      fullStatusStore.unset();
      const moduleArgs = { ...createMockModuleArgs({}), store: createLaggingStoriesStore() };
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;
      const { 'component-b--story-3': newStory, ...oldEntries } = mockEntries;
      await api.setIndex({ v: 5, entries: oldEntries });

      const indexSet = api.setIndex({ v: 5, entries: mockEntries });
      fullStatusStore.set([
        {
          typeId: 'addon-id',
          storyId: 'component-a--story-1',
          value: 'status-value:error',
          title: 'title',
          description: 'desc',
        },
      ]);
      await indexSet;
      await wait(600);

      expect(store.getState().index).toHaveProperty('component-b--story-3');
      expect(store.getState().internal_index!.entries).toHaveProperty('component-b--story-3');
    });

    it('applies the last status update after a burst (trailing edge of the throttle)', async () => {
      vi.useFakeTimers();
      try {
        fullStatusStore.unset();
        const moduleArgs = createMockModuleArgs({});
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);
        const { store } = moduleArgs;

        await api.setIndex({ v: 5, entries: navigationEntries });
        await api.addStatusFilters(['status-value:error'], false);

        fullStatusStore.set([
          {
            typeId: 'addon-id',
            storyId: 'a--1',
            value: 'status-value:error',
            title: 'title',
            description: 'desc',
          },
        ]);
        await vi.advanceTimersByTimeAsync(0);
        expect(Object.keys(store.getState().filteredIndex!)).toContain('a--1');

        fullStatusStore.set([
          {
            typeId: 'addon-id',
            storyId: 'a--2',
            value: 'status-value:error',
            title: 'title',
            description: 'desc',
          },
        ]);
        await vi.advanceTimersByTimeAsync(500);
        expect(Object.keys(store.getState().filteredIndex!)).toContain('a--2');
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not overlap status-driven index rebuilds when a rebuild outlasts the throttle', async () => {
      vi.useFakeTimers();
      try {
        fullStatusStore.unset();
        const moduleArgs = createMockModuleArgs({});
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);

        await api.setIndex({ v: 5, entries: navigationEntries });

        let releaseFirst: () => void = () => {};
        let concurrent = 0;
        let maxConcurrent = 0;
        let setIndexCalls = 0;
        vi.spyOn(api, 'setIndex').mockImplementation(async () => {
          setIndexCalls += 1;
          concurrent += 1;
          maxConcurrent = Math.max(maxConcurrent, concurrent);
          if (setIndexCalls === 1) {
            await new Promise<void>((resolve) => {
              releaseFirst = resolve;
            });
          }
          concurrent -= 1;
        });

        fullStatusStore.set([
          {
            typeId: 'addon-id',
            storyId: 'a--1',
            value: 'status-value:pending',
            title: 'title',
            description: 'first',
          },
        ]);
        await vi.advanceTimersByTimeAsync(0);
        expect(setIndexCalls).toBe(1);

        fullStatusStore.set([
          {
            typeId: 'addon-id',
            storyId: 'a--2',
            value: 'status-value:error',
            title: 'title',
            description: 'queued',
          },
        ]);
        await vi.advanceTimersByTimeAsync(500);
        expect(setIndexCalls).toBe(1);
        expect(maxConcurrent).toBe(1);

        releaseFirst();
        await vi.advanceTimersByTimeAsync(0);
        expect(setIndexCalls).toBe(2);
        expect(maxConcurrent).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps rebuilding the status-filtered index after a rebuild rejection', async () => {
      vi.useFakeTimers();
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      try {
        fullStatusStore.unset();
        const moduleArgs = createMockModuleArgs({});
        const { api } = initStories(moduleArgs as unknown as ModuleArgs);

        await api.setIndex({ v: 5, entries: navigationEntries });

        let setIndexCalls = 0;
        vi.spyOn(api, 'setIndex').mockImplementation(async () => {
          setIndexCalls += 1;
          if (setIndexCalls === 1) {
            throw new Error('rebuild failed');
          }
        });

        fullStatusStore.set([
          {
            typeId: 'addon-id',
            storyId: 'a--1',
            value: 'status-value:pending',
            title: 'title',
            description: 'first',
          },
        ]);
        await vi.advanceTimersByTimeAsync(0);
        expect(setIndexCalls).toBe(1);
        expect(warn).toHaveBeenCalledWith(
          'Failed to rebuild story index after status change:',
          expect.any(Error)
        );

        fullStatusStore.set([
          {
            typeId: 'addon-id',
            storyId: 'a--2',
            value: 'status-value:error',
            title: 'title',
            description: 'retry',
          },
        ]);
        await vi.advanceTimersByTimeAsync(500);
        expect(setIndexCalls).toBe(2);
      } finally {
        warn.mockRestore();
        vi.useRealTimers();
      }
    });

    it('applies exclude logic: story with excluded status is hidden', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });

      fullStatusStore.set([
        {
          typeId: 'addon-id',
          storyId: 'a--1',
          value: 'status-value:error',
          title: 'title',
          description: 'desc',
        },
        {
          typeId: 'addon-id',
          storyId: 'a--2',
          value: 'status-value:success',
          title: 'title',
          description: 'desc',
        },
      ]);

      // Exclude 'error' - a--1 should be hidden, a--2 with 'success' should pass
      await api.addStatusFilters(['status-value:error'], true);

      await vi.waitFor(() => {
        const { filteredIndex } = store.getState();
        expect(Object.keys(filteredIndex!)).not.toContain('a--1');
        expect(Object.keys(filteredIndex!)).toContain('a--2');
      });
    });

    it('story with no statuses is hidden when included filters are active', async () => {
      const moduleArgs = createMockModuleArgs({});
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { store } = moduleArgs;

      await api.setIndex({ v: 5, entries: navigationEntries });

      // Set status only for a--1, leave a--2 with no status
      fullStatusStore.set([
        {
          typeId: 'addon-id',
          storyId: 'a--1',
          value: 'status-value:new',
          title: 'title',
          description: 'desc',
        },
      ]);

      // Include 'new' - only a--1 passes (a--2 has no status so fails include check)
      await api.addStatusFilters(['status-value:new'], false);

      await vi.waitFor(() => {
        const { filteredIndex } = store.getState();
        expect(Object.keys(filteredIndex!)).toContain('a--1');
        expect(Object.keys(filteredIndex!)).not.toContain('a--2');
      });
    });
  });

  describe('selectFirstStory with status filters', () => {
    it('uses filteredIndex when status filters are active', () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          path: '/',
          index: {
            'a--1': { type: 'story', id: 'a--1', depth: 0 } as any,
            'a--2': { type: 'story', id: 'a--2', depth: 0 } as any,
          },
          filteredIndex: {
            'a--2': { type: 'story', id: 'a--2', depth: 0 } as any,
          },
          includedStatusFilters: ['status-value:new'],
          excludedStatusFilters: [],
          includedTagFilters: [],
          excludedTagFilters: [],
        } as any,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.selectFirstStory();
      expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
    });

    /**
     * Whilst the two of the built-in filters (status and tag) have easy ways to determine
     * whether or not they are active, no other filters do - in particular, user-provided filters
     * from setFilter.
     *
     * As such, the filtered index is now used if it is present, regardless of the heuristics that
     * could be used to determine if the status/tag filters are active.
     */
    it('uses filteredIndex when status filters are not active', () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          path: '/',
          index: {
            'a--1': { type: 'story', id: 'a--1', depth: 0 } as any,
            'a--2': { type: 'story', id: 'a--2', depth: 0 } as any,
          },
          filteredIndex: {
            'a--2': { type: 'story', id: 'a--2', depth: 0 } as any,
          },
          includedStatusFilters: [],
          excludedStatusFilters: [],
          includedTagFilters: [],
          excludedTagFilters: [],
        } as any,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.selectFirstStory();
      expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
    });

    it('suppresses navigation when status filters active but filteredIndex is empty', () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          path: '/',
          index: {
            'a--1': { type: 'story', id: 'a--1', depth: 0 } as any,
          },
          filteredIndex: {},
          includedStatusFilters: ['status-value:new'],
          excludedStatusFilters: [],
          includedTagFilters: [],
          excludedTagFilters: [],
        } as any,
      });
      const { api } = initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate } = moduleArgs;

      api.selectFirstStory();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('STORY_SPECIFIED handler with status filters', () => {
    it('navigates to first filtered story when active status filters exclude the emitted story', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          path: '/',
          index: {
            'a--1': { type: 'story', id: 'a--1' } as any,
            'a--2': { type: 'story', id: 'a--2' } as any,
          },
          filteredIndex: {
            'a--2': { type: 'story', id: 'a--2' } as any,
          },
          includedStatusFilters: ['status-value:new'],
          excludedStatusFilters: [],
          includedTagFilters: [],
          excludedTagFilters: [],
        } as any,
      });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, provider } = moduleArgs;

      // a--1 is NOT in filteredIndex, so it should navigate to a--2 instead
      provider.channel.emit(STORY_SPECIFIED, { storyId: 'a--1', viewMode: 'story' });
      expect(navigate).toHaveBeenCalledWith('/story/a--2', undefined);
    });

    it('suppresses navigation when active status filters exclude the emitted story and filteredIndex is empty', async () => {
      const moduleArgs = createMockModuleArgs({
        initialState: {
          path: '/',
          index: {
            'a--1': { type: 'story', id: 'a--1' } as any,
          },
          filteredIndex: {},
          includedStatusFilters: ['status-value:new'],
          excludedStatusFilters: [],
          includedTagFilters: [],
          excludedTagFilters: [],
        } as any,
      });
      initStories(moduleArgs as unknown as ModuleArgs);
      const { navigate, provider } = moduleArgs;

      provider.channel.emit(STORY_SPECIFIED, { storyId: 'a--1', viewMode: 'story' });
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
