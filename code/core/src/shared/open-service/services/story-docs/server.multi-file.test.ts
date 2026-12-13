import { afterEach, describe, expect, it, vi } from 'vitest';

import { getStoryImportPathFromEntry } from '../../../../common/utils/select-component-entry.ts';
import type { SnippetTemplate } from '../../../../docs-tools/snippetTemplate.ts';
import type { DocsIndexEntry } from '../../../../types/modules/indexer.ts';
import { Tag } from '../../../constants/tags.ts';
import { clearRegistry } from '../../server.ts';
import { registerStoryDocsService } from './server.ts';
import { makeGetIndex, makeStoryDocsPayload, makeStoryEntry } from './story-docs.test-helpers.ts';
import type { StoryDocsProvider } from './types.ts';

const vegaTemplate: SnippetTemplate = ['<Vega', { kind: 'attrs', spread: true, text: '' }, ' />'];

afterEach(() => {
  clearRegistry();
});

describe('story-docs open service: a component with several story files', () => {
  const chart = './chart.stories.tsx';
  const ranges = './ranges.stories.tsx';
  const entries = [
    { ...makeStoryEntry('vega--line', 'Vega'), importPath: chart },
    { ...makeStoryEntry('vega--heatmap', 'Vega'), importPath: ranges },
    { ...makeStoryEntry('vega--bar', 'Vega'), importPath: chart },
  ];

  const extractFile: StoryDocsProvider['extract'] = async ({ entry }) => ({
    id: 'vega',
    name: 'Vega',
    path: entry.importPath,
    import: `import { Vega } from '${entry.importPath}';`,
    stories: Object.fromEntries(
      entries
        .filter((story) => story.importPath === entry.importPath)
        .map((story) => [
          story.id,
          { id: story.id, name: story.name, snippet: '<Vega />', template: vegaTemplate },
        ])
    ),
  });

  it('extracts each file once and returns their stories in index order', async () => {
    const provider = vi.fn(extractFile);
    const service = registerStoryDocsService({
      getIndex: makeGetIndex(entries),
      storyDocsProvider: provider,
    });

    const payload = await service.commands.extractStoryDocs({ id: 'vega' });

    expect(provider.mock.calls.map(([input]) => input.entry.importPath).sort()).toEqual([
      chart,
      ranges,
    ]);
    expect(Object.keys(payload!.stories)).toEqual(['vega--line', 'vega--heatmap', 'vega--bar']);
    expect(payload).toMatchObject({ id: 'vega', name: 'Vega', path: chart });
  });

  it('gives every snippet and template the import block of its own file', async () => {
    const service = registerStoryDocsService({
      getIndex: makeGetIndex(entries),
      storyDocsProvider: extractFile,
      liveSnippets: true,
    });

    const payload = await service.commands.extractStoryDocs({ id: 'vega' });

    expect(payload).not.toHaveProperty('import');
    expect(payload!.stories['vega--bar']!.snippet).toBe(
      `import { Vega } from '${chart}';\n\n<Vega />`
    );
    expect(payload!.stories['vega--heatmap']!.snippet).toBe(
      `import { Vega } from '${ranges}';\n\n<Vega />`
    );
    expect(payload!.stories['vega--heatmap']!.template).toEqual([
      `import { Vega } from '${ranges}';\n\n<Vega`,
      ...vegaTemplate.slice(1),
    ]);
  });

  it('reports the error of a file that fails on the stories of that file', async () => {
    const service = registerStoryDocsService({
      getIndex: makeGetIndex(entries),
      storyDocsProvider: async (input) => {
        if (input.entry.importPath === ranges) {
          throw new SyntaxError('Unexpected token');
        }
        return extractFile(input);
      },
    });

    const payload = await service.commands.extractStoryDocs({ id: 'vega' });

    expect(payload!.stories['vega--heatmap']).toEqual({
      id: 'vega--heatmap',
      name: 'heatmap',
      error: { name: 'SyntaxError', message: 'Unexpected token' },
    });
    expect(payload!.stories['vega--bar']!.snippet).toBeDefined();
    expect(payload!.stories['vega--line']!.snippet).toBeDefined();
  });

  it('leaves out the stories of a file the provider returns nothing for', async () => {
    const service = registerStoryDocsService({
      getIndex: makeGetIndex(entries),
      storyDocsProvider: async (input) =>
        input.entry.importPath === ranges ? undefined : extractFile(input),
    });

    const payload = await service.commands.extractStoryDocs({ id: 'vega' });

    expect(Object.keys(payload!.stories)).toEqual(['vega--line', 'vega--bar']);
  });

  it('fails the component when the file that identifies it fails', async () => {
    const service = registerStoryDocsService({
      getIndex: makeGetIndex(entries),
      storyDocsProvider: async (input) => {
        if (input.entry.importPath === chart) {
          throw new SyntaxError('Unexpected token');
        }
        return extractFile(input);
      },
    });

    await expect(service.commands.extractStoryDocs({ id: 'vega' })).rejects.toThrow(
      'Unexpected token'
    );
  });

  it('keeps a manifest file intact when a later !manifest file throws, recording the error only on non-manifest stories', async () => {
    const publicFile = './button.stories.tsx';
    const hiddenFile = './button.visual.stories.tsx';
    const mixedEntries = [
      { ...makeStoryEntry('button--primary', 'Button'), importPath: publicFile },
      {
        ...makeStoryEntry('button--dark', 'Button'),
        importPath: hiddenFile,
        tags: ['dev', 'test'],
      },
    ];

    const service = registerStoryDocsService({
      getIndex: makeGetIndex(mixedEntries),
      storyDocsProvider: async ({ entry }) => {
        if (entry.importPath === hiddenFile) {
          throw new Error('cannot parse visual file');
        }
        return makeStoryDocsPayload({
          path: publicFile,
          stories: {
            'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
          },
        });
      },
    });
    await service.commands.extractStoryDocs({ id: 'button' });

    expect(service.queries.storyDocs.get({ id: 'button', scope: 'manifest' })).toMatchObject({
      path: publicFile,
      stories: {
        'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
      },
    });
    expect(service.queries.storyDocs.get({ id: 'button', scope: 'all' })?.stories).toEqual({
      'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
      'button--dark': {
        id: 'button--dark',
        name: 'dark',
        error: { name: 'Error', message: 'cannot parse visual file' },
      },
    });
  });

  it('keeps a manifest file intact when a later !manifest file yields nothing', async () => {
    const publicFile = './button.stories.tsx';
    const hiddenFile = './button.visual.stories.tsx';
    const service = registerStoryDocsService({
      getIndex: makeGetIndex([
        { ...makeStoryEntry('button--primary', 'Button'), importPath: publicFile },
        {
          ...makeStoryEntry('button--dark', 'Button'),
          importPath: hiddenFile,
          tags: ['dev', 'test'],
        },
      ]),
      storyDocsProvider: async ({ entry }) =>
        entry.importPath === hiddenFile
          ? undefined
          : makeStoryDocsPayload({
              path: publicFile,
              stories: {
                'button--primary': {
                  id: 'button--primary',
                  name: 'Primary',
                  snippet: '<Button />',
                },
              },
            }),
    });
    await service.commands.extractStoryDocs({ id: 'button' });

    expect(service.queries.storyDocs.get({ id: 'button', scope: 'manifest' })?.stories).toEqual({
      'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
    });
  });

  it('uses the attached MDX storiesImports file for component fields when a component enters the manifest only via attached MDX', async () => {
    const docsEntry = {
      id: 'button--docs',
      name: 'Docs',
      title: 'Button',
      type: 'docs',
      importPath: './button.mdx',
      storiesImports: ['./button.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, Tag.MANIFEST],
    } satisfies DocsIndexEntry;
    const visualOk = {
      ...makeStoryEntry('button--ok', 'Button'),
      importPath: './button.visual-ok.stories.tsx',
      tags: ['dev'],
    };
    const visualBroken = {
      ...makeStoryEntry('button--broken', 'Button'),
      importPath: './button.visual-broken.stories.tsx',
      tags: ['dev'],
    };
    const buttonStory = {
      ...makeStoryEntry('button--primary', 'Button'),
      importPath: './button.stories.tsx',
      tags: ['dev'],
    };

    const service = registerStoryDocsService({
      getIndex: makeGetIndex([visualOk, visualBroken, docsEntry, buttonStory]),
      storyDocsProvider: async ({ entry }) => {
        if (entry.importPath === visualBroken.importPath) {
          throw new Error('cannot parse visual file');
        }
        return makeStoryDocsPayload({
          name: entry.importPath === buttonStory.importPath ? 'Button' : 'VisualHarness',
          path: entry.importPath,
          stories: {
            [entry.id]: { id: entry.id, name: entry.name, snippet: `<${entry.name} />` },
          },
        });
      },
    });
    await service.commands.extractStoryDocs({ id: 'button' });

    expect(service.queries.storyDocs.get({ id: 'button', scope: 'manifest' })).toBeUndefined();
    expect(service.queries.storyDocs.get({ id: 'button', scope: 'all' })).toEqual({
      id: 'button',
      name: 'Button',
      path: './button.stories.tsx',
      stories: {
        'button--ok': { id: 'button--ok', name: 'ok', snippet: '<ok />' },
        'button--broken': {
          id: 'button--broken',
          name: 'broken',
          error: { name: 'Error', message: 'cannot parse visual file' },
        },
        'button--primary': { id: 'button--primary', name: 'primary', snippet: '<primary />' },
      },
    });
  });

  it('fails the component when the attached MDX storiesImports file throws even if an earlier sibling file succeeds', async () => {
    const docsEntry = {
      id: 'button--docs',
      name: 'Docs',
      title: 'Button',
      type: 'docs',
      importPath: './button.mdx',
      storiesImports: ['./button.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, Tag.MANIFEST],
    } satisfies DocsIndexEntry;
    const visualOk = {
      ...makeStoryEntry('button--ok', 'Button'),
      importPath: './button.visual.stories.tsx',
      tags: ['dev'],
    };
    const buttonStory = {
      ...makeStoryEntry('button--primary', 'Button'),
      importPath: './button.stories.tsx',
      tags: ['dev'],
    };

    const service = registerStoryDocsService({
      getIndex: makeGetIndex([visualOk, docsEntry, buttonStory]),
      storyDocsProvider: async ({ entry }) => {
        if (entry.importPath === buttonStory.importPath) {
          throw new Error('cannot parse button stories');
        }
        return makeStoryDocsPayload({
          name: 'VisualHarness',
          path: entry.importPath,
          stories: {
            'button--ok': { id: 'button--ok', name: 'ok', snippet: '<Harness />' },
          },
        });
      },
    });

    await expect(service.commands.extractStoryDocs({ id: 'button' })).rejects.toThrow(
      'cannot parse button stories'
    );
  });

  it('returns undefined when the attached MDX storiesImports file yields nothing', async () => {
    const docsEntry = {
      id: 'button--docs',
      name: 'Docs',
      title: 'Button',
      type: 'docs',
      importPath: './button.mdx',
      storiesImports: ['./button.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, Tag.MANIFEST],
    } satisfies DocsIndexEntry;
    const visualOk = {
      ...makeStoryEntry('button--ok', 'Button'),
      importPath: './button.visual.stories.tsx',
      tags: ['dev'],
    };
    const buttonStory = {
      ...makeStoryEntry('button--primary', 'Button'),
      importPath: './button.stories.tsx',
      tags: ['dev'],
    };

    const service = registerStoryDocsService({
      getIndex: makeGetIndex([visualOk, docsEntry, buttonStory]),
      storyDocsProvider: async ({ entry }) =>
        entry.importPath === buttonStory.importPath
          ? undefined
          : makeStoryDocsPayload({
              name: 'VisualHarness',
              path: entry.importPath,
              stories: {
                'button--ok': { id: 'button--ok', name: 'ok', snippet: '<Harness />' },
              },
            }),
    });

    await expect(service.commands.extractStoryDocs({ id: 'button' })).resolves.toBeUndefined();
    expect(service.queries.storyDocs.get({ id: 'button', scope: 'all' })).toBeUndefined();
  });

  it.each([
    {
      label: 'one sibling story file',
      siblings: [
        {
          ...makeStoryEntry('button--first', 'Button'),
          importPath: './button.visual-a.stories.tsx',
          tags: ['dev'],
        },
      ],
    },
    {
      label: 'multiple sibling story files',
      siblings: [
        {
          ...makeStoryEntry('button--first', 'Button'),
          importPath: './button.visual-a.stories.tsx',
          tags: ['dev'],
        },
        {
          ...makeStoryEntry('button--second', 'Button'),
          importPath: './button.visual-b.stories.tsx',
          tags: ['dev'],
        },
      ],
    },
  ])(
    'extracts the representative attached MDX entry directly when its storiesImports file has no eligible story for this id ($label)',
    async ({ siblings }) => {
      const docsEntry = {
        id: 'button--docs',
        name: 'Docs',
        title: 'Button',
        type: 'docs',
        importPath: './button.mdx',
        storiesImports: ['./button.stories.tsx'],
        tags: [Tag.ATTACHED_MDX, Tag.MANIFEST],
      } satisfies DocsIndexEntry;

      const service = registerStoryDocsService({
        getIndex: makeGetIndex([...siblings, docsEntry]),
        storyDocsProvider: async ({ entry }) => {
          const path = getStoryImportPathFromEntry(entry) ?? entry.importPath;
          if (path === './button.stories.tsx') {
            return makeStoryDocsPayload({ name: 'Button', path, stories: {} });
          }
          return makeStoryDocsPayload({
            name: 'VisualHarness',
            path,
            stories: {
              [entry.id]: { id: entry.id, name: entry.name, snippet: `<${entry.name} />` },
            },
          });
        },
      });
      await service.commands.extractStoryDocs({ id: 'button' });

      expect(service.queries.storyDocs.get({ id: 'button', scope: 'all' })).toEqual({
        id: 'button',
        name: 'Button',
        path: './button.stories.tsx',
        stories: Object.fromEntries(
          siblings.map((story) => [
            story.id,
            { id: story.id, name: story.name, snippet: `<${story.name} />` },
          ])
        ),
      });
    }
  );
});
