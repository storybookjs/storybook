import { afterEach, expect, it, vi } from 'vitest';

import type { StoryIndex } from 'storybook/internal/types';

import { clearRegistry, getService } from '../../server.ts';
import { registerDocgenService } from '../../services/docgen/server.ts';
import { registerStoryDocsService } from '../../services/story-docs/server.ts';
import type { StoryDocsProvider } from '../../services/story-docs/types.ts';
import { createServiceDocsAccess } from './access-service.ts';
import { createDocsToolset } from './definition.ts';

vi.mock('storybook/internal/node-logger');

afterEach(() => clearRegistry());

const ctx = { transport: 'cli', getService: () => ({}) as never } as never;

const story = (id: string, name: string, importPath: string, tags: string[]) => ({
  type: 'story',
  subtype: 'story',
  id,
  name,
  title: 'Button',
  importPath,
  tags,
});

const index = {
  v: 5,
  entries: {
    'button--primary': story('button--primary', 'Primary', './Button.stories.tsx', [
      'dev',
      'test',
      'manifest',
    ]),
    'button--dark': story('button--dark', 'Dark', './Button.visual.stories.tsx', ['dev', 'test']),
  },
} as unknown as StoryIndex;

async function show(hiddenFile: 'ok' | 'throws' | 'returns nothing') {
  registerDocgenService({
    getIndex: async () => index,
    docgenProvider: async ({ entry }) =>
      entry.importPath === './Button.stories.tsx'
        ? {
            id: 'button',
            name: 'Button',
            path: './Button.tsx',
            description: 'The public Button.',
            jsDocTags: {},
          }
        : {
            id: 'button',
            name: 'VisualHarness',
            path: './VisualHarness.tsx',
            description: 'Test harness, not for consumers.',
            jsDocTags: {},
          },
  });
  const storyDocsProvider: StoryDocsProvider = async ({ entry }) => {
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
    if (hiddenFile === 'throws') {
      throw new Error('cannot parse Button.visual.stories.tsx');
    }
    return hiddenFile === 'ok'
      ? {
          id: 'button',
          name: 'Button',
          path: './Button.visual.stories.tsx',
          stories: {
            'button--dark': { id: 'button--dark', name: 'Dark', snippet: '<Harness dark />' },
          },
        }
      : undefined;
  };
  registerStoryDocsService({ getIndex: async () => index, storyDocsProvider });
  const toolset = createDocsToolset({
    docsAccess: createServiceDocsAccess({
      storyIndex: { getIndex: async () => index },
      getService: getService as never,
    }),
  });
  return (await toolset.methods.show.handler({ id: 'button' }, ctx)).markdown;
}

it('describes the component of the docs file', async () => {
  const markdown = await show('ok');
  expect(markdown).toContain('The public Button.');
  expect(markdown).not.toContain('VisualHarness');
});

it('still shows the docs file when the !manifest file fails to extract', async () => {
  expect(await show('throws')).toContain('Primary');
});

it('still shows the docs file when the !manifest file yields no story docs', async () => {
  expect(await show('returns nothing')).toContain('Primary');
});
