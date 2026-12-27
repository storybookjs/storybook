import { join } from 'pathe';

import { describe, expect, it, vi } from 'vitest';

import { normalizeStoriesEntry } from 'storybook/internal/common';
import type { API_Provider, IndexEntry, StoryIndex } from 'storybook/internal/types';

import { transformStoryIndexToStoriesHash } from '../../manager-api/lib/stories.ts';
import { computeStaticFilterFn } from '../../manager-api/modules/tags.ts';
import type { API } from '../../manager-api/root.tsx';
import { csfIndexer } from '../presets/common-preset.ts';
import { StoryIndexGenerator } from './StoryIndexGenerator.ts';

vi.mock('storybook/internal/node-logger', { spy: true });

const projectDir = join(__dirname, '__mockdata__', 'unattached-dev');
const dirs = { configDir: projectDir, workingDir: projectDir };

async function indexProject(): Promise<StoryIndex> {
  const generator = new StoryIndexGenerator(
    [normalizeStoriesEntry('./src/*.stories.ts', dirs), normalizeStoriesEntry('./src/*.mdx', dirs)],
    { ...dirs, indexers: [csfIndexer], docs: { defaultName: 'Docs' } }
  );
  await generator.initialize();
  return generator.getIndex();
}

function sidebarIds(index: StoryIndex) {
  return Object.values(
    transformStoryIndexToStoriesHash(index, {
      provider: { getConfig: () => ({}) } as API_Provider<API>,
      docsOptions: {},
      filters: { static: computeStaticFilterFn({}) },
      allStatuses: {},
    })
  )
    .filter((entry) => entry.type === 'docs' || entry.type === 'story')
    .map((entry) => entry.id);
}

const tagsOf = (entry: IndexEntry | undefined) => entry?.tags ?? [];

describe('project-level !dev and MDX docs', () => {
  it('keeps an unattached MDX page in the sidebar and still hides stories, attached docs, and a page that removes dev', async () => {
    const index = await indexProject();
    const sidebar = sidebarIds(index);

    expect(index.entries['intro--docs']).toBeDefined();
    expect(tagsOf(index.entries['intro--docs'])).toContain('dev');
    expect(tagsOf(index.entries['intro--docs'])).not.toContain('test');
    expect(sidebar).toContain('intro--docs');

    expect(index.entries['button--primary']).toBeDefined();
    expect(tagsOf(index.entries['button--primary'])).not.toContain('dev');
    expect(sidebar).not.toContain('button--primary');

    expect(index.entries['button--docs']).toBeDefined();
    expect(tagsOf(index.entries['button--docs'])).not.toContain('dev');
    expect(sidebar).not.toContain('button--docs');

    expect(index.entries['hidden--docs']).toBeDefined();
    expect(tagsOf(index.entries['hidden--docs'])).not.toContain('dev');
    expect(sidebar).not.toContain('hidden--docs');
  });
});
