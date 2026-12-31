import { describe, expect, it } from 'vitest';

import {
  type API_PreparedIndexEntry,
  type API_PreparedStoryIndex,
  type API_StoryEntry,
  type StatusValue,
  type StatusesByStoryIdAndTypeId,
  type StoryIndexV3,
} from 'storybook/internal/types';

import type { State } from '../root.tsx';
import { mockEntries } from '../tests/mockStoriesEntries.ts';
import {
  addPreparedStories,
  transformStoryIndexToStoriesHash,
  transformStoryIndexV3toV4,
  transformStoryIndexV4toV5,
  getComponentLookupList,
} from './stories.ts';

const baseV3: StoryIndexV3['stories'][0] = {
  id: '1',
  title: '',
  name: '',
  story: '',
  kind: '',
  parameters: {},
  importPath: '',
};

describe('transformStoryIndexV3toV4', () => {
  it('transforms a StoryIndexV3 to an API_PreparedStoryIndex correctly', () => {
    const indexV3: StoryIndexV3 = {
      v: 3,
      stories: {
        '1': {
          ...baseV3,
          id: '1',
          kind: 'story',
          title: 'Story 1',
          parameters: {
            docsOnly: true,
          },
        },
        '2': {
          ...baseV3,
          id: '2',
          kind: 'page',
          name: 'Page 1',
          title: 'Page 1',
        },
        '3': {
          ...baseV3,
          id: '3',
          kind: 'story',
          title: 'Story 2',
        },
        '4': {
          ...baseV3,
          id: '4',
          kind: 'page',
          name: 'Page 2',
          title: 'Page 1',
        },
      },
    };

    expect(transformStoryIndexV3toV4(indexV3)).toMatchInlineSnapshot(`
      {
        "entries": {
          "1": {
            "id": "1",
            "importPath": "",
            "name": "",
            "parameters": {
              "docsOnly": true,
            },
            "storiesImports": [],
            "tags": [
              "stories-mdx",
            ],
            "title": "Story 1",
            "type": "docs",
          },
          "2": {
            "id": "2",
            "importPath": "",
            "name": "Page 1",
            "parameters": {},
            "title": "Page 1",
            "type": "story",
          },
          "3": {
            "id": "3",
            "importPath": "",
            "name": "",
            "parameters": {},
            "title": "Story 2",
            "type": "story",
          },
          "4": {
            "id": "4",
            "importPath": "",
            "name": "Page 2",
            "parameters": {},
            "title": "Page 1",
            "type": "story",
          },
        },
        "v": 4,
      }
    `);
  });
});

describe('transformStoryIndexV4toV5', () => {
  it('transforms a StoryIndexV4 to an API_PreparedStoryIndex correctly', () => {
    const indexV4: API_PreparedStoryIndex = {
      v: 4,
      entries: mockEntries,
    };

    expect(transformStoryIndexV4toV5(indexV4)).toMatchInlineSnapshot(`
      {
        "entries": {
          "component-a--docs": {
            "id": "component-a--docs",
            "importPath": "./path/to/component-a.ts",
            "name": "Docs",
            "storiesImports": [],
            "tags": [
              "dev",
            ],
            "title": "Component A",
            "type": "docs",
          },
          "component-a--story-1": {
            "id": "component-a--story-1",
            "importPath": "./path/to/component-a.ts",
            "name": "Story 1",
            "subtype": "story",
            "tags": [
              "dev",
            ],
            "title": "Component A",
            "type": "story",
          },
          "component-a--story-2": {
            "id": "component-a--story-2",
            "importPath": "./path/to/component-a.ts",
            "name": "Story 2",
            "subtype": "story",
            "tags": [
              "dev",
            ],
            "title": "Component A",
            "type": "story",
          },
          "component-b--story-3": {
            "id": "component-b--story-3",
            "importPath": "./path/to/component-b.ts",
            "name": "Story 3",
            "subtype": "story",
            "tags": [
              "dev",
            ],
            "title": "Component B",
            "type": "story",
          },
        },
        "v": 5,
      }
    `);
  });
});

describe('transformStoryIndexToStoriesHash', () => {
  it('does not apply filters to failing stories', () => {
    // Arrange - set up an index with two stories, one of which has a failing status
    const indexV5: API_PreparedStoryIndex = {
      v: 5,
      entries: {
        '1': {
          id: '1',
          type: 'story',
          subtype: 'story',
          title: 'Story 1',
          name: 'Story 1',
          importPath: './path/to/story-1.ts',
          parameters: {},
          tags: [],
        },
        '2': {
          id: '2',
          type: 'story',
          subtype: 'story',
          title: 'Story 2',
          name: 'Story 2',
          importPath: './path/to/story-2.ts',
          parameters: {},
          tags: [],
        },
      },
    };

    const filters: State['filters'] = {
      someFilter: () => false,
    };

    const allStatuses: StatusesByStoryIdAndTypeId = {
      '1': {
        someStatus: {
          typeId: 'someStatus',
          storyId: '1',
          value: 'status-value:error',
          title: 'broken',
          description: 'very bad',
        },
      },
      '2': {
        someStatus: {
          typeId: 'someStatus',
          storyId: '2',
          value: 'status-value:success',
          title: 'perfect',
          description: 'nice',
        },
      },
    };

    const options = {
      provider: {
        getConfig: () => ({ sidebar: {} }),
      } as any,
      docsOptions: { docsMode: false },
      filters,
      allStatuses,
    };

    // Act - transform the index to hashes
    const result = transformStoryIndexToStoriesHash(indexV5, options);

    // Assert - the failing story is still present in the result, even though the filters remove all stories
    expect(Object.keys(result)).toHaveLength(2);
    expect(result['story-1']).toBeTruthy();
    expect(result['1']).toBeTruthy();
    expect(result['story-2']).toBeUndefined();
    expect(result['2']).toBeUndefined();
  });

  it.each(['status-value:error', 'status-value:warning'] as const)(
    'keeps a test with a %s status when its story does not have it',
    (value) => {
      const entry = (id: string, extra: Partial<API_PreparedIndexEntry> = {}) =>
        ({
          id,
          type: 'story',
          subtype: 'story',
          title: 'Button',
          name: id,
          importPath: './button.stories.ts',
          parameters: {},
          tags: [],
          ...extra,
        }) as API_PreparedIndexEntry;
      const status = (storyId: string, statusValue: StatusValue) => ({
        test: { typeId: 'test', storyId, value: statusValue, title: '', description: '' },
      });

      const indexV5: API_PreparedStoryIndex = {
        v: 5,
        entries: {
          'button--primary': entry('button--primary'),
          'button--primary:fails': entry('button--primary:fails', {
            subtype: 'test',
            parent: 'button--primary',
          }),
          'button--primary:passes': entry('button--primary:passes', {
            subtype: 'test',
            parent: 'button--primary',
          }),
        },
      };

      // Like the testing widget's error and warning buttons: show only entries with that status
      const filters: State['filters'] = {
        'sidebar-bottom-filter': (item) =>
          Object.values(item.statuses).some((s) => s.value === value),
      };

      // The story itself passes; one of its tests has the filtered status
      const allStatuses: StatusesByStoryIdAndTypeId = {
        'button--primary': status('button--primary', 'status-value:success'),
        'button--primary:fails': status('button--primary:fails', value),
        'button--primary:passes': status('button--primary:passes', 'status-value:success'),
      };

      const result = transformStoryIndexToStoriesHash(indexV5, {
        provider: { getConfig: () => ({ sidebar: {} }) } as any,
        docsOptions: { docsMode: false },
        filters,
        allStatuses,
      });

      expect(result['button--primary']).toMatchObject({ children: ['button--primary:fails'] });
      expect(result['button--primary:fails']).toMatchObject({ parent: 'button--primary' });
      expect(result['button--primary:passes']).toBeUndefined();
    }
  );

  describe('title types', () => {
    const options = {
      provider: { getConfig: () => ({ sidebar: {} }) } as any,
      docsOptions: { docsMode: false },
      filters: {},
      allStatuses: {},
    };
    const docs = (id: string, title: string, name = 'Docs') => ({
      id,
      type: 'docs' as const,
      title,
      name,
      importPath: `./${id}.mdx`,
      storiesImports: [],
      tags: [],
    });
    const index: API_PreparedStoryIndex = {
      v: 5,
      entries: {
        'welcome--docs': docs('welcome--docs', 'Welcome'),
        'guides-intro--docs': docs('guides-intro--docs', 'Guides/Intro'),
        'guides-faq--setup': docs('guides-faq--setup', 'Guides/FAQ', 'Setup'),
        'guides-faq--usage': docs('guides-faq--usage', 'Guides/FAQ', 'Usage'),
        'guides-button--docs': docs('guides-button--docs', 'Guides/Button'),
        'guides-button--primary': {
          id: 'guides-button--primary',
          type: 'story',
          subtype: 'story',
          title: 'Guides/Button',
          name: 'Primary',
          importPath: './button.stories.ts',
          tags: [],
        },
      },
    };
    const result = transformStoryIndexToStoriesHash(index, options);

    it('puts a single unattached docs page in place of its title', () => {
      expect(result['guides-intro']).toBeUndefined();
      expect(result['guides-intro--docs']).toMatchObject({
        name: 'Intro',
        parent: 'guides',
        depth: 1,
      });
      expect(result['guides']).toMatchObject({
        children: ['guides-intro--docs', 'guides-faq', 'guides-button'],
      });
    });

    it('puts a root-level unattached docs page at the root', () => {
      expect(result['welcome']).toBeUndefined();
      expect(result['welcome--docs']).toMatchObject({
        name: 'Welcome',
        parent: undefined,
        depth: 0,
      });
    });

    it('makes a title with several docs pages and no stories a group', () => {
      expect(result['guides-faq']).toMatchObject({
        type: 'group',
        children: ['guides-faq--setup', 'guides-faq--usage'],
      });
      expect(result['guides-faq--setup']).toMatchObject({ name: 'Setup', parent: 'guides-faq' });
    });

    it('keeps the component of a docs page that has stories', () => {
      expect(result['guides-button']).toMatchObject({
        type: 'component',
        children: ['guides-button--docs', 'guides-button--primary'],
      });
      expect(result['guides-button--docs']).toMatchObject({
        name: 'Docs',
        parent: 'guides-button',
      });
    });

    it('keeps the component when filters hide all of its stories', () => {
      const filtered = transformStoryIndexToStoriesHash(index, {
        ...options,
        filters: { hideStories: (entry) => entry.type !== 'story' },
      });
      expect(filtered['guides-button']).toMatchObject({
        type: 'component',
        children: ['guides-button--docs'],
      });
      expect(filtered['guides-button--primary']).toBeUndefined();
    });

    const nestedIndex: API_PreparedStoryIndex = {
      v: 5,
      entries: {
        'guides-button-icon--primary': {
          id: 'guides-button-icon--primary',
          type: 'story',
          subtype: 'story',
          title: 'Guides/Button/Icon',
          name: 'Primary',
          importPath: './icon.stories.ts',
          tags: [],
        },
        ...index.entries,
      },
    };

    it.each([false, true])(
      'keeps a title with only nested stories a group (own docs: %s)',
      (ownDocs) => {
        const nested = transformStoryIndexToStoriesHash(
          {
            v: 5,
            entries: {
              'guides-button-icon--primary': nestedIndex.entries['guides-button-icon--primary'],
              ...(ownDocs ? { 'guides-button--docs': index.entries['guides-button--docs'] } : {}),
            },
          },
          options
        );

        expect(nested['guides-button']).toMatchObject({
          type: 'group',
          children: ownDocs
            ? ['guides-button-icon', 'guides-button--docs']
            : ['guides-button-icon'],
        });
      }
    );

    it('keeps a component with subcomponents and its own import path', () => {
      const nested = transformStoryIndexToStoriesHash(nestedIndex, options);

      expect(nested['guides-button']).toMatchObject({
        type: 'component',
        importPath: './guides-button--docs.mdx',
        children: ['guides-button-icon', 'guides-button--docs', 'guides-button--primary'],
      });
      expect(nested['guides-button-icon']).toMatchObject({
        type: 'component',
        parent: 'guides-button',
        importPath: './icon.stories.ts',
      });
      expect(nested['guides']).toMatchObject({ type: 'root' });
      expect(nested['guides-faq']).toMatchObject({ type: 'group' });
    });

    it('keeps the component type when a filter hides its subcomponents', () => {
      const filtered = transformStoryIndexToStoriesHash(nestedIndex, {
        ...options,
        filters: { hideIcon: (entry) => entry.title !== 'Guides/Button/Icon' },
      });

      expect(filtered['guides-button']).toMatchObject({
        type: 'component',
        children: ['guides-button--docs', 'guides-button--primary'],
      });
      expect(filtered['guides-button-icon']).toBeUndefined();
    });

    it.each([
      ['no filter', undefined, './guides-button--docs.mdx'],
      [
        'docs hidden',
        (entry: API_PreparedIndexEntry) => entry.type !== 'docs',
        './button.stories.ts',
      ],
      [
        'subcomponent and docs hidden',
        (entry: API_PreparedIndexEntry) =>
          entry.type !== 'docs' && entry.title !== 'Guides/Button/Icon',
        './button.stories.ts',
      ],
    ])(
      'takes the component import path from its first visible own entry (%s)',
      (_, filter, path) => {
        const filtered = transformStoryIndexToStoriesHash(nestedIndex, {
          ...options,
          ...(filter ? { filters: { filter } } : {}),
        });
        expect(filtered['guides-button']).toMatchObject({ type: 'component', importPath: path });
      }
    );

    it('takes the import path from the first visible entry of a component without subcomponents', () => {
      const filtered = transformStoryIndexToStoriesHash(index, {
        ...options,
        filters: { hideDocs: (entry) => entry.type !== 'docs' },
      });
      expect(filtered['guides-button']).toMatchObject({
        type: 'component',
        importPath: './button.stories.ts',
      });
    });

    it('keeps the component source when only a subcomponent passes the filter', () => {
      const filtered = transformStoryIndexToStoriesHash(nestedIndex, {
        ...options,
        filters: { onlyIcon: (entry) => entry.title === 'Guides/Button/Icon' },
      });

      expect(filtered['guides-button']).toMatchObject({
        type: 'component',
        importPath: './guides-button--docs.mdx',
        children: ['guides-button-icon'],
      });
      expect(filtered['guides-button--primary']).toBeUndefined();
      expect(getComponentLookupList(filtered)).toEqual([['guides-button-icon--primary']]);
    });

    it('keeps hoisted nested docs out of the component jump group', () => {
      const nested = transformStoryIndexToStoriesHash(
        {
          v: 5,
          entries: {
            ...index.entries,
            'guides-button-guide--docs': docs('guides-button-guide--docs', 'Guides/Button/Guide'),
          },
        },
        options
      );

      expect(nested['guides-button']).toMatchObject({
        type: 'component',
        children: ['guides-button--docs', 'guides-button--primary', 'guides-button-guide--docs'],
      });
      expect(getComponentLookupList(nested)).toContainEqual([
        'guides-button--docs',
        'guides-button--primary',
      ]);
      expect(getComponentLookupList(nested)).toContainEqual(['guides-button-guide--docs']);
    });

    it('keeps component navigation on leaf entries when a component has subcomponents', () => {
      const nested = transformStoryIndexToStoriesHash(nestedIndex, options);

      expect(getComponentLookupList(nested)).toEqual([
        ['welcome--docs'],
        ['guides-button-icon--primary'],
        ['guides-button--docs', 'guides-button--primary'],
        ['guides-intro--docs'],
        ['guides-faq--setup'],
        ['guides-faq--usage'],
      ]);
    });
  });

  it('gives a component the altNames of its stories', () => {
    const story = (id: string, name: string) => ({
      id,
      type: 'story' as const,
      subtype: 'story' as const,
      title: 'Overlay/Modal',
      name,
      importPath: './modal.stories.ts',
      tags: [],
      altNames: ['Dialog', 'Popup'],
    });
    const result = transformStoryIndexToStoriesHash(
      {
        v: 5,
        entries: {
          'overlay-modal--basic': story('overlay-modal--basic', 'Basic'),
          'overlay-modal--large': story('overlay-modal--large', 'Large'),
        },
      },
      {
        provider: { getConfig: () => ({ sidebar: {} }) } as any,
        docsOptions: { docsMode: false },
        filters: {},
        allStatuses: {},
      }
    );

    expect(result['overlay-modal']).toMatchObject({
      type: 'component',
      altNames: ['Dialog', 'Popup'],
    });
    expect(result['overlay-modal--basic']).toMatchObject({ altNames: ['Dialog', 'Popup'] });
  });

  it('keeps the altNames of a subcomponent off its parent component', () => {
    const result = transformStoryIndexToStoriesHash(
      {
        v: 5,
        entries: {
          'overlay-modal--basic': {
            id: 'overlay-modal--basic',
            type: 'story',
            subtype: 'story',
            title: 'Overlay/Modal',
            name: 'Basic',
            importPath: './modal.stories.ts',
            tags: [],
            altNames: ['Dialog'],
          },
          'overlay-modal-footer--basic': {
            id: 'overlay-modal-footer--basic',
            type: 'story',
            subtype: 'story',
            title: 'Overlay/Modal/Footer',
            name: 'Basic',
            importPath: './footer.stories.ts',
            tags: [],
            altNames: ['Toolbar'],
          },
        },
      },
      {
        provider: { getConfig: () => ({ sidebar: {} }) } as any,
        docsOptions: { docsMode: false },
        filters: {},
        allStatuses: {},
      }
    );

    expect(result['overlay-modal']).toMatchObject({ type: 'component', altNames: ['Dialog'] });
    expect(result['overlay-modal-footer']).toMatchObject({
      type: 'component',
      altNames: ['Toolbar'],
    });
  });
});

describe('addPreparedStories', () => {
  it('drops altNames that were removed from a prepared story', () => {
    const story: API_StoryEntry = {
      type: 'story',
      subtype: 'story',
      id: 'overlay-modal--basic',
      name: 'Basic',
      title: 'Overlay/Modal',
      importPath: './modal.stories.ts',
      exportName: 'Basic',
      parent: 'overlay-modal',
      depth: 2,
      tags: [],
      prepared: false,
    };

    const result = addPreparedStories(
      { [story.id]: story },
      { [story.id]: { ...story, prepared: true, altNames: ['Dialog'] } }
    );

    expect(result[story.id]).toMatchObject({ prepared: true });
    expect(result[story.id]).not.toHaveProperty('altNames');
  });
});
