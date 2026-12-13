import { afterEach, describe, expect, it, vi } from 'vitest';

import type { StoryIndex, StoryIndexEntry } from 'storybook/internal/types';

import { Tag } from '../../../constants/tags.ts';
import { clearRegistry, getService } from '../../server.ts';
import { registerDocgenService } from '../../services/docgen/server.ts';
import { registerStoryDocsService } from '../../services/story-docs/server.ts';
import type { StoryDocsPayload, StoryDocsProvider } from '../../services/story-docs/types.ts';
import type { ToolsetCtx, ToolsetGetService } from '../../toolset-definition.ts';
import { createServiceDocsAccess } from './access-service.ts';
import { createDocsToolset } from './definition.ts';

vi.mock('storybook/internal/node-logger');

afterEach(() => clearRegistry());

const ctx: ToolsetCtx = { transport: 'cli', getService: () => ({}) as never };

const story = (
  id: string,
  name: string,
  title: string,
  importPath: string,
  tags: string[]
): StoryIndexEntry => ({
  type: 'story',
  subtype: 'story',
  id,
  name,
  title,
  importPath,
  tags,
});

const index: StoryIndex = {
  v: 5,
  entries: {
    'button--primary': story('button--primary', 'Primary', 'Button', './Button.stories.tsx', [
      'dev',
      'test',
      Tag.MANIFEST,
    ]),
    'button--dark': story('button--dark', 'Dark', 'Button', './Button.visual.stories.tsx', [
      'dev',
      'test',
    ]),
    'internal--only': story('internal--only', 'Only', 'Internal', './Internal.stories.tsx', [
      'dev',
      'test',
    ]),
  },
};

function setup(hiddenFile: 'ok' | 'throws' | 'returns nothing') {
  registerDocgenService({
    getIndex: async () => index,
    docgenProvider: async ({ entry }) => {
      if (entry.importPath === './Button.stories.tsx') {
        return {
          id: 'button',
          name: 'Button',
          path: './Button.tsx',
          description: 'The public Button.',
          jsDocTags: {},
        };
      }
      if (entry.importPath === './Internal.stories.tsx') {
        return {
          id: 'internal',
          name: 'Internal',
          path: './Internal.tsx',
          jsDocTags: {},
        };
      }
      return {
        id: 'button',
        name: 'VisualHarness',
        path: './VisualHarness.tsx',
        description: 'Test harness, not for consumers.',
        jsDocTags: {},
      };
    },
  });
  const storyDocsProvider: StoryDocsProvider['extract'] = async ({
    entry,
  }): Promise<StoryDocsPayload | undefined> => {
    if (entry.importPath === './Button.stories.tsx') {
      return {
        id: 'button',
        name: 'Button',
        path: './Button.stories.tsx',
        stories: {
          'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
        },
      };
    }
    if (entry.importPath === './Internal.stories.tsx') {
      return {
        id: 'internal',
        name: 'Internal',
        path: './Internal.stories.tsx',
        stories: {
          'internal--only': { id: 'internal--only', name: 'Only', snippet: '<Internal />' },
        },
      };
    }
    if (hiddenFile === 'throws') {
      throw new Error('cannot parse Button.visual.stories.tsx');
    }
    return hiddenFile === 'ok'
      ? {
          id: 'button',
          name: 'VisualHarness',
          path: './Button.visual.stories.tsx',
          stories: {
            'button--dark': { id: 'button--dark', name: 'Dark', snippet: '<Harness dark />' },
          },
        }
      : undefined;
  };
  registerStoryDocsService({ getIndex: async () => index, storyDocsProvider });
  return createDocsToolset({
    docsAccess: createServiceDocsAccess({
      getService: getService as ToolsetGetService,
    }),
  });
}

describe('multi-CSF component with a !manifest sibling file', () => {
  it('describes the component of the manifest file in show, list, and showStory and omits !manifest-only components', async () => {
    const toolset = setup('ok');

    const shown = (await toolset.methods.show.handler({ id: 'button' }, ctx)).markdown;
    expect(shown).toContain('The public Button.');
    expect(shown).toContain('Primary');
    expect(shown).not.toContain('VisualHarness');
    expect(shown).not.toContain('Dark');

    const listed = (await toolset.methods.list.handler({ withStoryIds: true })).markdown;
    expect(listed).toContain('Button');
    expect(listed).toContain('The public Button.');
    expect(listed).not.toContain('VisualHarness');
    expect(listed).not.toContain('button--dark');
    expect(listed).not.toContain('Internal');

    const singleStory = (
      await toolset.methods.showStory.handler({ storyId: 'button--primary' }, ctx)
    ).markdown;
    expect(singleStory).toContain('# Button - Primary');
    expect(singleStory).toContain('<Button />');
    expect(singleStory).not.toContain('VisualHarness');
  });

  it('still shows the docs file when the !manifest file fails to extract', async () => {
    const toolset = setup('throws');

    const markdown = (await toolset.methods.show.handler({ id: 'button' }, ctx)).markdown;
    expect(markdown).toContain('The public Button.');
    expect(markdown).toContain('Primary');
  });

  it('still shows the docs file when the !manifest file yields no story docs', async () => {
    const toolset = setup('returns nothing');

    const markdown = (await toolset.methods.show.handler({ id: 'button' }, ctx)).markdown;
    expect(markdown).toContain('The public Button.');
    expect(markdown).toContain('Primary');
  });

  it('keeps every story of every file for full-index consumers', async () => {
    setup('ok');
    const storyDocs = getService('core/story-docs', { internal: true });

    const all = await storyDocs.queries.storyDocs.loaded({ id: 'button', scope: 'all' });
    expect(all?.stories).toEqual({
      'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
      'button--dark': { id: 'button--dark', name: 'Dark', snippet: '<Harness dark />' },
    });
  });
});
