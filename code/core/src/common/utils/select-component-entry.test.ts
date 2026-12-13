import { beforeEach, describe, expect, it, vi } from 'vitest';

import { once } from 'storybook/internal/node-logger';

import { Tag } from '../../shared/constants/tags.ts';
import type { DocsIndexEntry, IndexEntry } from '../../types/modules/indexer.ts';

import {
  getStoryImportPathFromEntry,
  isManifestEntry,
  selectComponentEntriesByComponentId,
} from './select-component-entry.ts';

vi.mock('storybook/internal/node-logger', { spy: true });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(once.warn).mockImplementation(() => undefined);
});

function makeStoryEntry(id: string, title = 'Comp'): IndexEntry {
  return {
    id,
    name: 'Default',
    title,
    type: 'story',
    subtype: 'story',
    importPath: `./${title.toLowerCase()}.stories.tsx`,
  };
}

describe('selectComponentEntriesByComponentId', () => {
  it('prefers stories over attached docs for the same componentId', () => {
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

    const map = selectComponentEntriesByComponentId([docsEntry, storyEntry]);
    expect(map.get('comp')).toEqual(storyEntry);
  });

  it('falls back to attached docs when no story entry exists', () => {
    const docsEntry = {
      id: 'comp--docs',
      name: 'Docs',
      title: 'Comp/Docs',
      type: 'docs',
      importPath: './comp.mdx',
      storiesImports: ['./comp.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, 'docs'],
    } satisfies DocsIndexEntry;

    const map = selectComponentEntriesByComponentId([docsEntry]);
    expect(map.get('comp')).toEqual(docsEntry);
    expect(getStoryImportPathFromEntry(docsEntry)).toBe('./comp.stories.tsx');
  });

  it('last story entry wins when multiple files share a componentId', () => {
    const first = { ...makeStoryEntry('comp--a', 'Comp'), importPath: './comp-a.stories.tsx' };
    const second = { ...makeStoryEntry('comp--b', 'Comp'), importPath: './comp-b.stories.tsx' };

    const map = selectComponentEntriesByComponentId([first, second]);
    expect(map.get('comp')).toEqual(second);
  });

  it('ranks preferred entries ahead of non-preferred ones (preferred story > preferred attached docs > other story > other attached docs)', () => {
    const manifestStory = {
      ...makeStoryEntry('comp--public', 'Comp'),
      importPath: './comp.stories.tsx',
      tags: [Tag.MANIFEST],
    };
    const hiddenStory = {
      ...makeStoryEntry('comp--visual', 'Comp'),
      importPath: './comp.visual.stories.tsx',
      tags: ['dev'],
    };
    const manifestDocs = {
      id: 'comp--docs',
      name: 'Docs',
      title: 'Comp',
      type: 'docs',
      importPath: './comp.mdx',
      storiesImports: ['./comp.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, Tag.MANIFEST],
    } satisfies DocsIndexEntry;
    const hiddenDocs = {
      id: 'comp--hidden-docs',
      name: 'HiddenDocs',
      title: 'Comp',
      type: 'docs',
      importPath: './comp-hidden.mdx',
      storiesImports: ['./comp.visual.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, 'dev'],
    } satisfies DocsIndexEntry;

    expect(
      selectComponentEntriesByComponentId([manifestDocs, manifestStory, hiddenStory], {
        prefer: isManifestEntry,
      }).get('comp')
    ).toEqual(manifestStory);

    expect(
      selectComponentEntriesByComponentId([hiddenStory, manifestDocs, hiddenDocs], {
        prefer: isManifestEntry,
      }).get('comp')
    ).toEqual(manifestDocs);

    expect(
      selectComponentEntriesByComponentId([hiddenDocs, hiddenStory], {
        prefer: isManifestEntry,
      }).get('comp')
    ).toEqual(hiddenStory);

    expect(
      selectComponentEntriesByComponentId([hiddenDocs], { prefer: isManifestEntry }).get('comp')
    ).toEqual(hiddenDocs);
  });

  it('preserves stories-before-docs insertion order when docs entries precede stories', () => {
    const docsOnly = {
      id: 'alpha--docs',
      name: 'Docs',
      title: 'Alpha',
      type: 'docs',
      importPath: './alpha.mdx',
      storiesImports: ['./alpha.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, 'docs'],
    } satisfies DocsIndexEntry;
    const docsWithStory = {
      id: 'gamma--docs',
      name: 'Docs',
      title: 'Gamma',
      type: 'docs',
      importPath: './gamma.mdx',
      storiesImports: ['./gamma.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, 'docs'],
    } satisfies DocsIndexEntry;
    const betaStory = makeStoryEntry('beta--default', 'Beta');
    const gammaStory = makeStoryEntry('gamma--default', 'Gamma');

    const map = selectComponentEntriesByComponentId([
      docsOnly,
      docsWithStory,
      betaStory,
      gammaStory,
    ]);
    expect(Array.from(map.keys())).toEqual(['beta', 'gamma', 'alpha']);
  });
});

describe('componentId collision warning', () => {
  it('warns with the colliding files and the winner when several story files share a componentId', () => {
    const first = {
      ...makeStoryEntry('collide--a'),
      importPath: './first.stories.tsx',
    };
    const second = {
      ...makeStoryEntry('collide--b'),
      importPath: './second.stories.tsx',
    };

    selectComponentEntriesByComponentId([first, second]);

    expect(once.warn).toHaveBeenCalledTimes(1);
    const message = vi.mocked(once.warn).mock.calls[0][0];
    expect(message).toContain('collide');
    expect(message).toContain('./first.stories.tsx');
    expect(message).toContain('./second.stories.tsx');
    expect(message).toMatch(/'\.\/second\.stories\.tsx' only/);
  });

  it('does not warn when all stories of a componentId come from one file', () => {
    const first = {
      ...makeStoryEntry('collide--a'),
      importPath: './same.stories.tsx',
    };
    const second = {
      ...makeStoryEntry('collide--b'),
      importPath: './same.stories.tsx',
    };

    selectComponentEntriesByComponentId([first, second]);

    expect(once.warn).not.toHaveBeenCalled();
  });

  it('does not count attached docs import paths toward the story-file collision', () => {
    const storyEntry = {
      ...makeStoryEntry('collide--default'),
      importPath: './collide.stories.tsx',
    };
    const docsEntry = {
      id: 'collide--docs',
      name: 'Docs',
      title: 'Comp/Docs',
      type: 'docs',
      importPath: './collide.mdx',
      storiesImports: ['./collide.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, 'docs'],
    } satisfies DocsIndexEntry;

    selectComponentEntriesByComponentId([storyEntry, docsEntry]);

    expect(once.warn).not.toHaveBeenCalled();
  });

  it('emits a byte-identical, sorted message for the same collision regardless of entry order', () => {
    const zebra = { ...makeStoryEntry('collide--a'), importPath: './zebra.stories.tsx' };
    const xylo = { ...makeStoryEntry('collide--b'), importPath: './xylo.stories.tsx' };
    const winner = { ...makeStoryEntry('collide--c'), importPath: './main.stories.tsx' };

    selectComponentEntriesByComponentId([zebra, xylo, winner]);
    selectComponentEntriesByComponentId([xylo, zebra, winner]);

    expect(once.warn).toHaveBeenCalledTimes(2);
    const [firstMessage] = vi.mocked(once.warn).mock.calls[0];
    const [secondMessage] = vi.mocked(once.warn).mock.calls[1];
    expect(secondMessage).toBe(firstMessage);
    expect(firstMessage.indexOf('./main.stories.tsx')).toBeLessThan(
      firstMessage.indexOf('./xylo.stories.tsx')
    );
    expect(firstMessage.indexOf('./xylo.stories.tsx')).toBeLessThan(
      firstMessage.indexOf('./zebra.stories.tsx')
    );
  });

  it('produces a new message when another story file joins the collision', () => {
    const first = { ...makeStoryEntry('collide--a'), importPath: './one.stories.tsx' };
    const second = { ...makeStoryEntry('collide--b'), importPath: './two.stories.tsx' };
    const third = { ...makeStoryEntry('collide--c'), importPath: './three.stories.tsx' };

    selectComponentEntriesByComponentId([first, second]);
    selectComponentEntriesByComponentId([first, second, third]);

    expect(once.warn).toHaveBeenCalledTimes(2);
    const [firstMessage] = vi.mocked(once.warn).mock.calls[0];
    const [secondMessage] = vi.mocked(once.warn).mock.calls[1];
    expect(secondMessage).not.toBe(firstMessage);
    expect(secondMessage).toContain('./three.stories.tsx');
  });

  it('produces a new message naming the new winner when the winning file changes', () => {
    const first = { ...makeStoryEntry('collide--a'), importPath: './one.stories.tsx' };
    const second = { ...makeStoryEntry('collide--b'), importPath: './two.stories.tsx' };

    selectComponentEntriesByComponentId([first, second]);
    selectComponentEntriesByComponentId([second, first]);

    expect(once.warn).toHaveBeenCalledTimes(2);
    const [firstMessage] = vi.mocked(once.warn).mock.calls[0];
    const [secondMessage] = vi.mocked(once.warn).mock.calls[1];
    expect(firstMessage).toMatch(/'\.\/two\.stories\.tsx' only/);
    expect(secondMessage).toMatch(/'\.\/one\.stories\.tsx' only/);
  });

  it('warns for a mixed manifest/!manifest collision and names the manifest winner', () => {
    const manifestStory = {
      ...makeStoryEntry('button--primary', 'Button'),
      importPath: './Button.stories.tsx',
      tags: ['dev', 'test', Tag.MANIFEST],
    };
    const hiddenStory = {
      ...makeStoryEntry('button--dark', 'Button'),
      importPath: './Button.visual.stories.tsx',
      tags: ['dev', 'test'],
    };

    const selected = selectComponentEntriesByComponentId([manifestStory, hiddenStory], {
      prefer: isManifestEntry,
    });

    expect(selected.get('button')).toEqual(manifestStory);
    expect(once.warn).toHaveBeenCalledTimes(1);
    const [message] = vi.mocked(once.warn).mock.calls[0];
    expect(message).toContain('button');
    expect(message).toContain('./Button.stories.tsx');
    expect(message).toContain('./Button.visual.stories.tsx');
    expect(message).toMatch(/'\.\/Button\.stories\.tsx' only/);
  });

  it('names the attached docs story file when a manifest attached-docs entry wins over colliding !manifest stories', () => {
    const docsEntry = {
      id: 'button--docs',
      name: 'Docs',
      title: 'Button',
      type: 'docs',
      importPath: './Button.mdx',
      storiesImports: ['./Button.stories.tsx'],
      tags: [Tag.ATTACHED_MDX, Tag.MANIFEST],
    } satisfies DocsIndexEntry;
    const buttonStory = {
      ...makeStoryEntry('button--primary', 'Button'),
      importPath: './Button.stories.tsx',
      tags: ['dev'],
    };
    const visualStory = {
      ...makeStoryEntry('button--dark', 'Button'),
      importPath: './Button.visual.stories.tsx',
      tags: ['dev'],
    };

    const selected = selectComponentEntriesByComponentId([visualStory, docsEntry, buttonStory], {
      prefer: isManifestEntry,
    });

    expect(selected.get('button')).toEqual(docsEntry);
    expect(once.warn).toHaveBeenCalledTimes(1);
    const [message] = vi.mocked(once.warn).mock.calls[0];
    expect(message).toContain('./Button.stories.tsx');
    expect(message).toContain('./Button.visual.stories.tsx');
    expect(message).toMatch(/'\.\/Button\.stories\.tsx' only/);
  });
});
