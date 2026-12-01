import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { basename } from 'pathe';

import * as TsconfigPaths from 'tsconfig-paths';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizeStoriesEntry } from 'storybook/internal/common';
import { toId } from 'storybook/internal/csf/csf-utils';
import { loadCsf } from 'storybook/internal/csf-tools';
import { logger, once } from 'storybook/internal/node-logger';
import type {
  DocsIndexEntry,
  Indexer,
  NormalizedStoriesSpecifier,
  StoryIndexEntry,
} from 'storybook/internal/types';

import { Tag } from '../../shared/constants/tags.ts';
import { StorybookError } from '../../storybook-error.ts';
import { csfIndexer } from '../presets/common-preset.ts';
import type { StoryIndexGeneratorOptions } from './StoryIndexGenerator.ts';
import { StoryIndexGenerator } from './StoryIndexGenerator.ts';

vi.mock('../utils/constants', () => {
  return {
    defaultStaticDirs: [{ from: './from', to: './to' }],
    defaultFavicon: './favicon.svg',
  };
});

vi.mock('storybook/internal/csf/csf-utils', { spy: true });

vi.mock('node:fs/promises', { spy: true });

vi.mock('tsconfig-paths', { spy: true });

vi.mock('storybook/internal/node-logger');

vi.mock('storybook/internal/csf-tools', async (importOriginal) => {
  const csfTools = await importOriginal<typeof import('storybook/internal/csf-tools')>();
  return {
    ...csfTools,
    loadCsf: vi.fn(csfTools.loadCsf),
  };
});

const toIdMock = vi.mocked(toId);
const loadCsfMock = vi.mocked(loadCsf);

const docsFilesRead = () =>
  vi
    .mocked(readFile)
    .mock.calls.map(([file]) => basename(String(file)))
    .filter((file) => file.endsWith('.mdx'));

const options: StoryIndexGeneratorOptions = {
  configDir: join(__dirname, '__mockdata__'),
  workingDir: join(__dirname, '__mockdata__'),
  indexers: [csfIndexer],
  docs: { defaultName: 'docs' },
};

describe('StoryIndexGenerator', () => {
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
    vi.mocked(once.warn).mockClear();
    toIdMock.mockClear();
    loadCsfMock.mockClear();
    StoryIndexGenerator.clearFindMatchingFilesCache();
  });
  it.each([
    'export default { tags: ["autodocs"] };',
    'const tags = ["autodocs"]; export default { tags };',
    'const preview = { tags: ["autodocs"] }; export const argTypesEnhancers = []; export default preview;',
    'const base = ["autodocs"]; export default { tags: [...base] };',
    'const tags = ["autodocs"]; export default { tags, parameters: { tags } };',
    'export const parameters = {}; export const Preview = { parameters }; export const tags = ["autodocs"];',
  ])('reads project tags statically from %s', (source) => {
    const generator = new StoryIndexGenerator([], options);
    expect(generator.getProjectTags({ path: 'preview.ts', code: source })).toEqual([
      Tag.DEV,
      Tag.TEST,
      Tag.MANIFEST,
      'autodocs',
    ]);
    expect(once.warn).not.toHaveBeenCalled();
  });

  it.each([
    'export default { tags: getTags() };',
    'export default { tags: [1] };',
    'export default { tags: "autodocs" };',
  ])('warns and retains default tags for %s', (source) => {
    const generator = new StoryIndexGenerator([], options);
    expect(generator.getProjectTags({ path: 'preview.ts', code: source })).toEqual([
      Tag.DEV,
      Tag.TEST,
      Tag.MANIFEST,
    ]);
    expect(once.warn).toHaveBeenCalledWith(expect.stringContaining('Unable to parse tags'));
  });

  it.each([
    'export default { ...basePreview, parameters: {} };',
    'export default definePreview(importedConfig);',
  ])('retains default tags without warning for %s', (source) => {
    const generator = new StoryIndexGenerator([], options);
    expect(generator.getProjectTags({ path: 'preview.ts', code: source })).toEqual([
      Tag.DEV,
      Tag.TEST,
      Tag.MANIFEST,
    ]);
    expect(once.warn).not.toHaveBeenCalled();
  });

  describe('extraction', () => {
    const storiesSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
      './src/A.stories.(ts|js|mjs|jsx)',
      options
    );
    const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
      './src/docs2/*.mdx',
      options
    );

    describe('single file specifier', () => {
      it('extracts stories from the right files', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.js',
          options
        );

        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();

        const { storyIndex, stats } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);

        expect(stats).toMatchInlineSnapshot(`
          {
            "beforeEach": 0,
            "factory": 0,
            "globals": 0,
            "loaders": 0,
            "moduleMock": 0,
            "mount": 0,
            "play": 0,
            "render": 0,
            "storyFn": 0,
            "tags": 1,
          }
        `);
      });
    });
    describe('single file .story specifier', () => {
      it('extracts stories from the right files', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/F.story.ts',
          options
        );

        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "f--docs": {
                "id": "f--docs",
                "importPath": "./src/F.story.ts",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "F",
                "type": "docs",
              },
              "f--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "f--story-one",
                "importPath": "./src/F.story.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "F",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });
    });
    describe('no prefix stories specifier', () => {
      it('extracts stories from the right files', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/stories.ts',
          options
        );

        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "stories--docs": {
                "id": "stories--docs",
                "importPath": "./src/stories.ts",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "stories",
                "type": "docs",
              },
              "stories--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "stories--story-one",
                "importPath": "./src/stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "stories",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });
    });
    describe('empty or whitespace-only files', () => {
      it('ignores story files that only contain whitespace (e.g. just a newline)', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/Empty.stories.ts',
          options
        );

        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {},
            "v": 5,
          }
        `);
      });
    });
    describe('non-recursive specifier', () => {
      it('extracts stories from the right files', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/*/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "componentpath-extension--story-one": {
                "componentPath": "./src/componentPath/component.js",
                "exportName": "StoryOne",
                "id": "componentpath-extension--story-one",
                "importPath": "./src/componentPath/extension.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/extension",
                "type": "story",
              },
              "componentpath-noextension--story-one": {
                "componentPath": "./src/componentPath/component.js",
                "exportName": "StoryOne",
                "id": "componentpath-noextension--story-one",
                "importPath": "./src/componentPath/noExtension.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/noExtension",
                "type": "story",
              },
              "componentpath-package--story-one": {
                "componentPath": "component-package",
                "exportName": "StoryOne",
                "id": "componentpath-package--story-one",
                "importPath": "./src/componentPath/package.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/package",
                "type": "story",
              },
              "nested-button--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "nested-button--story-one",
                "importPath": "./src/nested/Button.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                ],
                "title": "nested/Button",
                "type": "story",
              },
              "second-nested-g--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "second-nested-g--story-one",
                "importPath": "./src/second-nested/G.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "second-nested/G",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });
    });
    describe('recursive specifier', () => {
      it('extracts stories from the right files', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();

        const { storyIndex, stats } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
              "b--docs": {
                "id": "b--docs",
                "importPath": "./src/B.stories.ts",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "docs",
              },
              "b--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "b--story-one",
                "importPath": "./src/B.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "story",
              },
              "componentpath-extension--story-one": {
                "componentPath": "./src/componentPath/component.js",
                "exportName": "StoryOne",
                "id": "componentpath-extension--story-one",
                "importPath": "./src/componentPath/extension.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/extension",
                "type": "story",
              },
              "componentpath-noextension--story-one": {
                "componentPath": "./src/componentPath/component.js",
                "exportName": "StoryOne",
                "id": "componentpath-noextension--story-one",
                "importPath": "./src/componentPath/noExtension.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/noExtension",
                "type": "story",
              },
              "componentpath-package--story-one": {
                "componentPath": "component-package",
                "exportName": "StoryOne",
                "id": "componentpath-package--story-one",
                "importPath": "./src/componentPath/package.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/package",
                "type": "story",
              },
              "d--docs": {
                "id": "d--docs",
                "importPath": "./src/D.stories.jsx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "D",
                "type": "docs",
              },
              "d--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "d--story-one",
                "importPath": "./src/D.stories.jsx",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "D",
                "type": "story",
              },
              "example-button--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "example-button--story-one",
                "importPath": "./src/Button.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "foobar",
                ],
                "title": "Example/Button",
                "type": "story",
              },
              "first-nested-deeply-f--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "first-nested-deeply-f--story-one",
                "importPath": "./src/first-nested/deeply/F.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/F",
                "type": "story",
              },
              "first-nested-deeply-features--with-csf-1": {
                "componentPath": undefined,
                "exportName": "WithCSF1",
                "id": "first-nested-deeply-features--with-csf-1",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With CSF 1",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-play": {
                "componentPath": undefined,
                "exportName": "WithPlay",
                "id": "first-nested-deeply-features--with-play",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Play",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "play-fn",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-render": {
                "componentPath": undefined,
                "exportName": "WithRender",
                "id": "first-nested-deeply-features--with-render",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Render",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-story-fn": {
                "componentPath": undefined,
                "exportName": "WithStoryFn",
                "id": "first-nested-deeply-features--with-story-fn",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Story Fn",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-test": {
                "componentPath": undefined,
                "exportName": "WithTest",
                "id": "first-nested-deeply-features--with-test",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Test",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "play-fn",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "h--docs": {
                "id": "h--docs",
                "importPath": "./src/H.stories.mjs",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "H",
                "type": "docs",
              },
              "h--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "h--story-one",
                "importPath": "./src/H.stories.mjs",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "H",
                "type": "story",
              },
              "nested-button--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "nested-button--story-one",
                "importPath": "./src/nested/Button.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                ],
                "title": "nested/Button",
                "type": "story",
              },
              "second-nested-g--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "second-nested-g--story-one",
                "importPath": "./src/second-nested/G.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "second-nested/G",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);

        expect(stats).toMatchInlineSnapshot(`
          {
            "beforeEach": 1,
            "factory": 0,
            "globals": 0,
            "loaders": 1,
            "moduleMock": 0,
            "mount": 1,
            "play": 2,
            "render": 1,
            "storyFn": 1,
            "tags": 5,
          }
        `);
      });
    });

    describe('autodocs', () => {
      const autodocsOptions = {
        ...options,
        docs: { ...options.docs, autodocs: 'tag' as const },
      };
      it('generates an entry per CSF file with the autodocs tag', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const generator = new StoryIndexGenerator([specifier], autodocsOptions);
        await generator.initialize();

        const { storyIndex, stats } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
              "b--docs": {
                "id": "b--docs",
                "importPath": "./src/B.stories.ts",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "docs",
              },
              "b--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "b--story-one",
                "importPath": "./src/B.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "story",
              },
              "componentpath-extension--story-one": {
                "componentPath": "./src/componentPath/component.js",
                "exportName": "StoryOne",
                "id": "componentpath-extension--story-one",
                "importPath": "./src/componentPath/extension.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/extension",
                "type": "story",
              },
              "componentpath-noextension--story-one": {
                "componentPath": "./src/componentPath/component.js",
                "exportName": "StoryOne",
                "id": "componentpath-noextension--story-one",
                "importPath": "./src/componentPath/noExtension.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/noExtension",
                "type": "story",
              },
              "componentpath-package--story-one": {
                "componentPath": "component-package",
                "exportName": "StoryOne",
                "id": "componentpath-package--story-one",
                "importPath": "./src/componentPath/package.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "componentPath/package",
                "type": "story",
              },
              "d--docs": {
                "id": "d--docs",
                "importPath": "./src/D.stories.jsx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "D",
                "type": "docs",
              },
              "d--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "d--story-one",
                "importPath": "./src/D.stories.jsx",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "D",
                "type": "story",
              },
              "example-button--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "example-button--story-one",
                "importPath": "./src/Button.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "foobar",
                ],
                "title": "Example/Button",
                "type": "story",
              },
              "first-nested-deeply-f--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "first-nested-deeply-f--story-one",
                "importPath": "./src/first-nested/deeply/F.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/F",
                "type": "story",
              },
              "first-nested-deeply-features--with-csf-1": {
                "componentPath": undefined,
                "exportName": "WithCSF1",
                "id": "first-nested-deeply-features--with-csf-1",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With CSF 1",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-play": {
                "componentPath": undefined,
                "exportName": "WithPlay",
                "id": "first-nested-deeply-features--with-play",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Play",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "play-fn",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-render": {
                "componentPath": undefined,
                "exportName": "WithRender",
                "id": "first-nested-deeply-features--with-render",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Render",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-story-fn": {
                "componentPath": undefined,
                "exportName": "WithStoryFn",
                "id": "first-nested-deeply-features--with-story-fn",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Story Fn",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "first-nested-deeply-features--with-test": {
                "componentPath": undefined,
                "exportName": "WithTest",
                "id": "first-nested-deeply-features--with-test",
                "importPath": "./src/first-nested/deeply/Features.stories.jsx",
                "name": "With Test",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "play-fn",
                ],
                "title": "first-nested/deeply/Features",
                "type": "story",
              },
              "h--docs": {
                "id": "h--docs",
                "importPath": "./src/H.stories.mjs",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "H",
                "type": "docs",
              },
              "h--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "h--story-one",
                "importPath": "./src/H.stories.mjs",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "H",
                "type": "story",
              },
              "nested-button--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "nested-button--story-one",
                "importPath": "./src/nested/Button.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                ],
                "title": "nested/Button",
                "type": "story",
              },
              "second-nested-g--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "second-nested-g--story-one",
                "importPath": "./src/second-nested/G.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "second-nested/G",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);

        expect(stats).toMatchInlineSnapshot(`
          {
            "beforeEach": 1,
            "factory": 0,
            "globals": 0,
            "loaders": 1,
            "moduleMock": 0,
            "mount": 1,
            "play": 2,
            "render": 1,
            "storyFn": 1,
            "tags": 5,
          }
        `);
      });

      const autodocsTrueOptions = {
        ...autodocsOptions,
        docs: {
          ...autodocsOptions.docs,
          autodocs: true,
        },
      };
      it('generates an entry for every CSF file when docsOptions.autodocs = true', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const generator = new StoryIndexGenerator([specifier], autodocsTrueOptions);
        await generator.initialize();

        expect(Object.keys((await generator.getIndex()).entries)).toMatchInlineSnapshot(`
  [
    "a--story-one",
    "b--docs",
    "b--story-one",
    "example-button--story-one",
    "d--docs",
    "d--story-one",
    "h--docs",
    "h--story-one",
    "componentpath-extension--story-one",
    "componentpath-noextension--story-one",
    "componentpath-package--story-one",
    "first-nested-deeply-f--story-one",
    "first-nested-deeply-features--with-play",
    "first-nested-deeply-features--with-story-fn",
    "first-nested-deeply-features--with-render",
    "first-nested-deeply-features--with-test",
    "first-nested-deeply-features--with-csf-1",
    "nested-button--story-one",
    "second-nested-g--story-one",
  ]
`);
      });

      it('generates an entry for every CSF file when projectTags contains autodocs', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const generator = new StoryIndexGenerator([specifier], autodocsOptions);
        generator.getProjectTags = () => [Tag.DEV, Tag.TEST, Tag.AUTODOCS];
        await generator.initialize();

        expect(Object.keys((await generator.getIndex()).entries)).toMatchInlineSnapshot(`
          [
            "a--docs",
            "a--story-one",
            "b--docs",
            "b--story-one",
            "example-button--docs",
            "example-button--story-one",
            "d--docs",
            "d--story-one",
            "h--docs",
            "h--story-one",
            "componentpath-extension--docs",
            "componentpath-extension--story-one",
            "componentpath-noextension--docs",
            "componentpath-noextension--story-one",
            "componentpath-package--docs",
            "componentpath-package--story-one",
            "first-nested-deeply-f--docs",
            "first-nested-deeply-f--story-one",
            "first-nested-deeply-features--docs",
            "first-nested-deeply-features--with-play",
            "first-nested-deeply-features--with-story-fn",
            "first-nested-deeply-features--with-render",
            "first-nested-deeply-features--with-test",
            "first-nested-deeply-features--with-csf-1",
            "nested-button--docs",
            "nested-button--story-one",
            "second-nested-g--docs",
            "second-nested-g--story-one",
          ]
        `);
      });

      it('adds the autodocs tag to the autogenerated docs entries when projectTags contains autodocs', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const generator = new StoryIndexGenerator([specifier], autodocsOptions);
        generator.getProjectTags = () => [Tag.DEV, Tag.TEST, Tag.AUTODOCS];
        await generator.initialize();

        const index = await generator.getIndex();
        expect(index.entries['first-nested-deeply-f--docs'].tags).toEqual(
          expect.arrayContaining([Tag.AUTODOCS])
        );
      });

      it('throws an error if you attach a named MetaOf entry which clashes with a tagged autodocs entry', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/B.stories.ts',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/MetaOfClashingDefaultName.mdx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier, docsSpecifier], autodocsOptions);
        await generator.initialize();

        await expect(generator.getIndex()).rejects.toThrowErrorMatchingInlineSnapshot(
          `[Error: Unable to index ./errors/MetaOfClashingDefaultName.mdx,./src/B.stories.ts]`
        );
      });

      it('throws an error if you attach a unnamed MetaOf entry with the same name as the CSF file that clashes with a tagged autodocs entry', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/B.stories.ts',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/B.mdx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier, docsSpecifier], autodocsOptions);
        await generator.initialize();

        await expect(generator.getIndex()).rejects.toThrowErrorMatchingInlineSnapshot(
          `[Error: Unable to index ./errors/B.mdx,./src/B.stories.ts]`
        );
      });

      it('allows you to create a second unnamed MetaOf entry that does not clash with autodocs', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/B.stories.ts',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/MetaOfNoName.mdx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier, docsSpecifier], autodocsOptions);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "b--docs": {
                "id": "b--docs",
                "importPath": "./src/B.stories.ts",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "docs",
              },
              "b--metaofnoname": {
                "id": "b--metaofnoname",
                "importPath": "./errors/MetaOfNoName.mdx",
                "name": "MetaOfNoName",
                "storiesImports": [
                  "./src/B.stories.ts",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                  "attached-mdx",
                ],
                "title": "B",
                "type": "docs",
              },
              "b--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "b--story-one",
                "importPath": "./src/B.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });
      it('allows you to create a second MetaOf entry with a different name to autodocs', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/B.stories.ts',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/MetaOfName.mdx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier, docsSpecifier], autodocsOptions);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "b--docs": {
                "id": "b--docs",
                "importPath": "./src/B.stories.ts",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "docs",
              },
              "b--name": {
                "id": "b--name",
                "importPath": "./errors/MetaOfName.mdx",
                "name": "name",
                "storiesImports": [
                  "./src/B.stories.ts",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                  "attached-mdx",
                ],
                "title": "B",
                "type": "docs",
              },
              "b--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "b--story-one",
                "importPath": "./src/B.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });

      it('allows you to override autodocs with MetaOf when docsOptions.autodocs = true', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.js',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/A.mdx',
          options
        );

        const generator = new StoryIndexGenerator(
          [csfSpecifier, docsSpecifier],
          autodocsTrueOptions
        );
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--docs": {
                "id": "a--docs",
                "importPath": "./errors/A.mdx",
                "name": "docs",
                "storiesImports": [
                  "./src/A.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "attached-mdx",
                ],
                "title": "A",
                "type": "docs",
              },
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });

      it('allows you to override autodocs with MetaOf when projectTags contains autodocs', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.js',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/A.mdx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier, docsSpecifier], autodocsOptions);
        generator.getProjectTags = () => [Tag.DEV, Tag.TEST, Tag.AUTODOCS];
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--docs": {
                "id": "a--docs",
                "importPath": "./errors/A.mdx",
                "name": "docs",
                "storiesImports": [
                  "./src/A.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "autodocs",
                  "component-tag",
                  "attached-mdx",
                ],
                "title": "A",
                "type": "docs",
              },
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "autodocs",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });

      it('generates a combined entry if there are two stories files for the same title', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './duplicate/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const generator = new StoryIndexGenerator([specifier], autodocsOptions);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "duplicate-a--docs": {
                "id": "duplicate-a--docs",
                "importPath": "./duplicate/A.stories.js",
                "name": "docs",
                "storiesImports": [
                  "./duplicate/SecondA.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "duplicate/A",
                "type": "docs",
              },
              "duplicate-a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "duplicate-a--story-one",
                "importPath": "./duplicate/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "duplicate/A",
                "type": "story",
              },
              "duplicate-a--story-two": {
                "componentPath": undefined,
                "exportName": "StoryTwo",
                "id": "duplicate-a--story-two",
                "importPath": "./duplicate/SecondA.stories.js",
                "name": "Story Two",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "duplicate/A",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });

      // https://github.com/storybookjs/storybook/issues/19142
      it('does not generate a docs page entry if there are no stories in the CSF file', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/NoStories.stories.ts',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier], autodocsOptions);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {},
            "v": 5,
          }
        `);
      });

      it('prioritizes using the component id over meta.title for generating its id, if provided. (autodocs)', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './docs-id-generation/A.stories.jsx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier], autodocsOptions);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "my-component-a--docs": {
                "id": "my-component-a--docs",
                "importPath": "./docs-id-generation/A.stories.jsx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "A",
                "type": "docs",
              },
              "my-component-a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "my-component-a--story-one",
                "importPath": "./docs-id-generation/A.stories.jsx",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "A",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });
    });

    describe('anchors (experimentalSearchDocsHeadings)', () => {
      const anchorsOptions = {
        ...options,
        docs: { ...options.docs, autodocs: 'tag' as const },
        features: { experimentalSearchDocsHeadings: true },
      };

      it('adds story anchors to autodocs entries when the feature is enabled', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/B.stories.ts',
          options
        );

        const generator = new StoryIndexGenerator([specifier], anchorsOptions);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect((storyIndex.entries['b--docs'] as DocsIndexEntry).anchors).toEqual([
          { id: 'anchor--b--story-one', title: 'Story One' },
        ]);
      });

      it('adds slugged heading anchors to MDX docs entries when the feature is enabled', async () => {
        const generator = new StoryIndexGenerator(
          [storiesSpecifier, docsSpecifier],
          anchorsOptions
        );
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(
          (storyIndex.entries['docs2-yabbadabbadooo--docs'] as DocsIndexEntry).anchors
        ).toEqual([{ id: 'docs-with-title', title: 'Docs with title' }]);
      });

      it('omits anchors entirely when the feature is disabled', async () => {
        const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        const docsEntries = Object.values(storyIndex.entries).filter(
          (entry) => entry.type === 'docs'
        );
        expect(docsEntries.length).toBeGreaterThan(0);
        docsEntries.forEach((entry) => {
          expect(entry).not.toHaveProperty('anchors');
        });
      });
    });

    describe('docs specifier', () => {
      it('creates correct docs entries', async () => {
        const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--metaof": {
                "id": "a--metaof",
                "importPath": "./src/docs2/MetaOf.mdx",
                "name": "MetaOf",
                "storiesImports": [
                  "./src/A.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "attached-mdx",
                ],
                "title": "A",
                "type": "docs",
              },
              "a--second-docs": {
                "id": "a--second-docs",
                "importPath": "./src/docs2/SecondMetaOf.mdx",
                "name": "Second Docs",
                "storiesImports": [
                  "./src/A.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "attached-mdx",
                ],
                "title": "A",
                "type": "docs",
              },
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
              "componentreference--docs": {
                "id": "componentreference--docs",
                "importPath": "./src/docs2/ComponentReference.mdx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "unattached-mdx",
                ],
                "title": "ComponentReference",
                "type": "docs",
              },
              "docs2-yabbadabbadooo--docs": {
                "id": "docs2-yabbadabbadooo--docs",
                "importPath": "./src/docs2/Title.mdx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "unattached-mdx",
                ],
                "title": "docs2/Yabbadabbadooo",
                "type": "docs",
              },
              "notitle--docs": {
                "id": "notitle--docs",
                "importPath": "./src/docs2/NoTitle.mdx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "unattached-mdx",
                ],
                "title": "NoTitle",
                "type": "docs",
              },
              "tags--docs": {
                "id": "tags--docs",
                "importPath": "./src/docs2/Tags.mdx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "foo",
                  "bar",
                  "unattached-mdx",
                ],
                "title": "Tags",
                "type": "docs",
              },
            },
            "v": 5,
          }
        `);
      });

      it('does not append title prefix if meta references a CSF file', async () => {
        const generator = new StoryIndexGenerator(
          [
            storiesSpecifier,
            normalizeStoriesEntry(
              { directory: './src/docs2', files: '**/*.mdx', titlePrefix: 'titlePrefix' },
              options
            ),
          ],
          options
        );
        await generator.initialize();

        // NOTE: `toMatchInlineSnapshot` on objects sorts the keys, but in actuality, they are
        // not sorted by default.
        expect(Object.values((await generator.getIndex()).entries).map((e) => e.title))
          .toMatchInlineSnapshot(`
            [
              "A",
              "titlePrefix/ComponentReference",
              "A",
              "titlePrefix/NoTitle",
              "A",
              "titlePrefix/Tags",
              "titlePrefix/docs2/Yabbadabbadooo",
            ]
          `);
      });

      it('Allows you to override default name for docs files', async () => {
        const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], {
          ...options,
          docs: {
            ...options.docs,
            defaultName: 'Info',
          },
        });
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--metaof": {
                "id": "a--metaof",
                "importPath": "./src/docs2/MetaOf.mdx",
                "name": "MetaOf",
                "storiesImports": [
                  "./src/A.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "attached-mdx",
                ],
                "title": "A",
                "type": "docs",
              },
              "a--second-docs": {
                "id": "a--second-docs",
                "importPath": "./src/docs2/SecondMetaOf.mdx",
                "name": "Second Docs",
                "storiesImports": [
                  "./src/A.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "attached-mdx",
                ],
                "title": "A",
                "type": "docs",
              },
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
              "componentreference--info": {
                "id": "componentreference--info",
                "importPath": "./src/docs2/ComponentReference.mdx",
                "name": "Info",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "unattached-mdx",
                ],
                "title": "ComponentReference",
                "type": "docs",
              },
              "docs2-yabbadabbadooo--info": {
                "id": "docs2-yabbadabbadooo--info",
                "importPath": "./src/docs2/Title.mdx",
                "name": "Info",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "unattached-mdx",
                ],
                "title": "docs2/Yabbadabbadooo",
                "type": "docs",
              },
              "notitle--info": {
                "id": "notitle--info",
                "importPath": "./src/docs2/NoTitle.mdx",
                "name": "Info",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "unattached-mdx",
                ],
                "title": "NoTitle",
                "type": "docs",
              },
              "tags--info": {
                "id": "tags--info",
                "importPath": "./src/docs2/Tags.mdx",
                "name": "Info",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "foo",
                  "bar",
                  "unattached-mdx",
                ],
                "title": "Tags",
                "type": "docs",
              },
            },
            "v": 5,
          }
        `);
      });

      it('pulls the attached story file to the front of the list', async () => {
        const generator = new StoryIndexGenerator(
          [
            normalizeStoriesEntry('./src/A.stories.js', options),
            normalizeStoriesEntry('./src/B.stories.ts', options),
            normalizeStoriesEntry('./complex/TwoStoryReferences.mdx', options),
          ],
          options
        );
        await generator.initialize();
        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "a--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "a--story-one",
                "importPath": "./src/A.stories.js",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "component-tag",
                  "story-tag",
                ],
                "title": "A",
                "type": "story",
              },
              "b--docs": {
                "id": "b--docs",
                "importPath": "./src/B.stories.ts",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "docs",
              },
              "b--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "b--story-one",
                "importPath": "./src/B.stories.ts",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                ],
                "title": "B",
                "type": "story",
              },
              "b--twostoryreferences": {
                "id": "b--twostoryreferences",
                "importPath": "./complex/TwoStoryReferences.mdx",
                "name": "TwoStoryReferences",
                "storiesImports": [
                  "./src/B.stories.ts",
                  "./src/A.stories.js",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "autodocs",
                  "attached-mdx",
                ],
                "title": "B",
                "type": "docs",
              },
            },
            "v": 5,
          }
        `);
      });

      it('prioritizes using the component id over meta.title for generating its id, if provided. (mdx docs)', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './docs-id-generation/B.stories.jsx',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './docs-id-generation/B.docs.mdx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier, docsSpecifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "my-component-b--docs": {
                "id": "my-component-b--docs",
                "importPath": "./docs-id-generation/B.docs.mdx",
                "name": "docs",
                "storiesImports": [
                  "./docs-id-generation/B.stories.jsx",
                ],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "attached-mdx",
                ],
                "title": "B",
                "type": "docs",
              },
              "my-component-b--story-one": {
                "componentPath": undefined,
                "exportName": "StoryOne",
                "id": "my-component-b--story-one",
                "importPath": "./docs-id-generation/B.stories.jsx",
                "name": "Story One",
                "subtype": "story",
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                ],
                "title": "B",
                "type": "story",
              },
            },
            "v": 5,
          }
        `);
      });

      it('uses the explicit id prop on <Meta> for standalone mdx docs', async () => {
        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './docs-id-generation/Standalone.docs.mdx',
          options
        );

        const generator = new StoryIndexGenerator([docsSpecifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        expect(storyIndex).toMatchInlineSnapshot(`
          {
            "entries": {
              "custom-standalone-id--docs": {
                "id": "custom-standalone-id--docs",
                "importPath": "./docs-id-generation/Standalone.docs.mdx",
                "name": "docs",
                "storiesImports": [],
                "tags": [
                  "dev",
                  "test",
                  "manifest",
                  "unattached-mdx",
                ],
                "title": "Standalone Page Title",
                "type": "docs",
              },
            },
            "v": 5,
          }
        `);
      });

      it('puts the Meta of stories file first in storiesImports even when it is not the last import', async () => {
        const csfSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/*.stories.(js|ts)',
          options
        );

        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './complex/MetaOfImportOrder.mdx',
          options
        );

        const generator = new StoryIndexGenerator([csfSpecifier, docsSpecifier], options);
        await generator.initialize();

        const { storyIndex } = await generator.getIndexAndStats();
        const docsEntry = storyIndex.entries['a--metaofimportorder'];

        expect(docsEntry).toMatchObject({
          type: 'docs',
          title: 'A',
          importPath: './complex/MetaOfImportOrder.mdx',
          storiesImports: ['./src/A.stories.js', './src/B.stories.ts'],
        });
      });
    });

    describe('errors', () => {
      it('when docs dependencies are missing', async () => {
        const generator = new StoryIndexGenerator(
          [normalizeStoriesEntry('./src/docs2/MetaOf.mdx', options)],
          options
        );
        await generator.initialize();
        await expect(() => generator.getIndex()).rejects.toThrowErrorMatchingInlineSnapshot(
          `[Error: Unable to index ./src/docs2/MetaOf.mdx]`
        );
      });

      it('logs the errors once when getIndex is called again before it finishes', async () => {
        const generator = new StoryIndexGenerator(
          [normalizeStoriesEntry('./src/docs2/MetaOf.mdx', options)],
          options
        );
        await generator.initialize();

        const results = await Promise.allSettled([generator.getIndex(), generator.getIndex()]);

        expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
        expect(logger.warn).toHaveBeenCalledTimes(1);
      });

      it('lists the other files that fail with the same Storybook error and message by path', async () => {
        class ExampleError extends StorybookError {
          constructor(message: string) {
            super({ name: 'ExampleError', category: 'EXAMPLE', code: 1, message });
          }
        }
        const generator = new StoryIndexGenerator(
          [normalizeStoriesEntry('./src/*.stories.(js|ts)', options)],
          {
            ...options,
            indexers: [
              {
                test: /\.stories\.(js|ts)$/,
                createIndex: async (fileName) => {
                  throw new ExampleError(
                    basename(fileName) === 'Button.stories.ts'
                      ? `The file '${pathToFileURL(fileName)}' has a syntax error at 3:1`
                      : `The file '${pathToFileURL(fileName)}' is not a stories file`
                  );
                },
              },
            ],
          }
        );
        await generator.initialize();

        const error = await generator.getIndex().then(
          () => expect.unreachable('getIndex should reject'),
          (err: Error) => err
        );

        expect(error.message.replaceAll(pathToFileURL(options.workingDir).href, '<cwd>'))
          .toMatchInlineSnapshot(`
            "Unable to index files:
            - ./src/A.stories.js: The file '<cwd>/src/A.stories.js' is not a stories file
            - ./src/B.stories.ts: the same error as above (SB_EXAMPLE_0001)
            - ./src/Empty.stories.ts: the same error as above (SB_EXAMPLE_0001)
            - ./src/Button.stories.ts: The file '<cwd>/src/Button.stories.ts' has a syntax error at 3:1"
          `);
      });
    });

    describe('warnings', () => {
      it('does not match directories that have story-like names', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.tsx',
          options
        );

        const files = await StoryIndexGenerator.findMatchingFiles(
          specifier,
          options.workingDir,
          true
        );
        const storyLikeDirectory = join(
          options.workingDir,
          './src/__screenshots__/Button.stories.tsx'
        );
        const storyLikeDirectoryFile = join(storyLikeDirectory, 'Primary.png');

        expect(existsSync(storyLikeDirectoryFile)).toBe(true);
        expect(Object.keys(files)).not.toContain(storyLikeDirectory);
        expect(Object.keys(files)).not.toContain(storyLikeDirectoryFile);
      });

      it('when entries do not match any files', async () => {
        const generator = new StoryIndexGenerator(
          [normalizeStoriesEntry('./src/docs2/wrong.js', options)],
          options
        );
        await generator.initialize();
        await generator.getIndex();

        expect(once.warn).toHaveBeenCalledTimes(1);
        const logMessage = vi.mocked(once.warn).mock.calls[0][0];
        expect(logMessage).toContain(`No story files found for the specified pattern`);
      });
    });

    describe('duplicates', () => {
      it('errors when two MDX entries reference the same CSF file without a name', async () => {
        const docsErrorSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/**/A.mdx',
          options
        );

        const generator = new StoryIndexGenerator(
          [storiesSpecifier, docsSpecifier, docsErrorSpecifier],
          options
        );
        await generator.initialize();

        await expect(generator.getIndex()).rejects.toThrowErrorMatchingInlineSnapshot(
          `[Error: Unable to index ./errors/A.mdx,./errors/duplicate/A.mdx]`
        );
      });

      it('errors when a MDX entry has the same name as a story', async () => {
        const docsErrorSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/MetaOfClashingName.mdx',
          options
        );

        const generator = new StoryIndexGenerator(
          [storiesSpecifier, docsSpecifier, docsErrorSpecifier],
          options
        );
        await generator.initialize();

        await expect(generator.getIndex()).rejects.toThrowErrorMatchingInlineSnapshot(
          `[Error: Unable to index ./src/A.stories.js,./errors/MetaOfClashingName.mdx]`
        );
      });

      it('errors when a story has the default docs name', async () => {
        const docsErrorSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './errors/A.mdx',
          options
        );

        const generator = new StoryIndexGenerator(
          [storiesSpecifier, docsSpecifier, docsErrorSpecifier],
          {
            ...options,
            docs: { ...options.docs, defaultName: 'Story One' },
          }
        );
        await generator.initialize();

        await expect(generator.getIndex()).rejects.toThrowErrorMatchingInlineSnapshot(
          `[Error: Unable to index ./src/A.stories.js,./errors/A.mdx]`
        );
      });
      it('errors when two duplicate stories exists, with duplicated entries details', async () => {
        const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], {
          ...options,
        });
        await generator.initialize();
        const mockEntry: StoryIndexEntry = {
          id: 'StoryId',
          name: 'StoryName',
          title: 'ComponentTitle',
          importPath: 'Path',
          type: 'story',
          subtype: 'story',
        };
        expect(() => {
          generator.chooseDuplicate(mockEntry, { ...mockEntry, importPath: 'DifferentPath' }, []);
        }).toThrowErrorMatchingInlineSnapshot(`[Error: Duplicate stories with id: StoryId]`);
      });

      it('DOES NOT error when the same MDX file matches two specifiers', async () => {
        const generator = new StoryIndexGenerator(
          [storiesSpecifier, docsSpecifier, docsSpecifier],
          options
        );
        await generator.initialize();

        expect(Object.keys((await generator.getIndex()).entries)).toMatchInlineSnapshot(`
          [
            "a--story-one",
            "componentreference--docs",
            "a--metaof",
            "notitle--docs",
            "a--second-docs",
            "tags--docs",
            "docs2-yabbadabbadooo--docs",
          ]
        `);

        expect(logger.warn).not.toHaveBeenCalled();
      });

      it('DOES NOT throw when the same CSF file matches two specifiers', async () => {
        const generator = new StoryIndexGenerator([storiesSpecifier, storiesSpecifier], {
          ...options,
        });
        await generator.initialize();
        expect(Object.keys((await generator.getIndex()).entries)).toMatchInlineSnapshot(`
          [
            "a--story-one",
          ]
        `);

        expect(logger.warn).not.toHaveBeenCalled();
      });
    });
  });

  describe('sorting', () => {
    it('runs a user-defined sort function', async () => {
      const storiesSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
        './src/**/*.stories.(ts|js|mjs|jsx)',
        options
      );
      const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
        './src/docs2/*.mdx',
        options
      );

      const storySort = {
        order: ['docs2', 'D', 'B', 'nested', 'A', 'second-nested', 'first-nested/deeply'],
      };
      const generator = new StoryIndexGenerator([docsSpecifier, storiesSpecifier], {
        ...options,
        storySorts: [storySort],
      });
      await generator.initialize();

      expect(Object.keys((await generator.getIndex()).entries)).toMatchInlineSnapshot(`
        [
          "docs2-yabbadabbadooo--docs",
          "d--docs",
          "d--story-one",
          "b--docs",
          "b--story-one",
          "nested-button--story-one",
          "a--metaof",
          "a--second-docs",
          "a--story-one",
          "second-nested-g--story-one",
          "componentreference--docs",
          "notitle--docs",
          "tags--docs",
          "example-button--story-one",
          "h--docs",
          "h--story-one",
          "componentpath-extension--story-one",
          "componentpath-noextension--story-one",
          "componentpath-package--story-one",
          "first-nested-deeply-f--story-one",
          "first-nested-deeply-features--with-play",
          "first-nested-deeply-features--with-story-fn",
          "first-nested-deeply-features--with-render",
          "first-nested-deeply-features--with-test",
          "first-nested-deeply-features--with-csf-1",
        ]
      `);
    });
  });

  describe('caching', () => {
    describe('no invalidation', () => {
      it('does not extract csf files a second time', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        loadCsfMock.mockClear();
        expect(loadCsfMock).toHaveBeenCalledTimes(0);
        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();
        await generator.getIndex();
        expect(loadCsfMock).toHaveBeenCalledTimes(12);

        loadCsfMock.mockClear();
        await generator.getIndex();
        expect(loadCsfMock).not.toHaveBeenCalled();
      });

      it('does not extract docs files a second time', async () => {
        const storiesSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.(ts|js|mjs|jsx)',
          options
        );
        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/docs2/*.mdx',
          options
        );
        loadCsfMock.mockClear();
        expect(loadCsfMock).toHaveBeenCalledTimes(0);
        const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], options);
        await generator.initialize();
        await generator.getIndex();
        expect(toId).toHaveBeenCalledTimes(7);

        toIdMock.mockClear();
        await generator.getIndex();
        expect(toId).not.toHaveBeenCalled();
      });

      it('does not call the sort function a second time', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const sortFn = vi.fn();
        const generator = new StoryIndexGenerator([specifier], {
          ...options,
          storySorts: [sortFn],
        });
        await generator.initialize();
        await generator.getIndex();
        expect(sortFn).toHaveBeenCalled();

        sortFn.mockClear();
        await generator.getIndex();
        expect(sortFn).not.toHaveBeenCalled();
      });
    });

    describe('file changed', () => {
      it('calls extract csf file for just the one file', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        loadCsfMock.mockClear();
        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();
        await generator.getIndex();
        expect(loadCsfMock).toHaveBeenCalledTimes(12);

        generator.invalidate('./src/B.stories.ts', false);

        loadCsfMock.mockClear();
        await generator.getIndex();
        expect(loadCsfMock).toHaveBeenCalledTimes(1);
      });

      it('reads just the one docs file', async () => {
        const storiesSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.(ts|js|mjs|jsx)',
          options
        );
        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/docs2/*.mdx',
          options
        );

        const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], options);
        await generator.initialize();
        await generator.getIndex();

        generator.invalidate('./src/docs2/Title.mdx', false);

        vi.mocked(readFile).mockClear();
        await generator.getIndex();
        expect(docsFilesRead()).toEqual(['Title.mdx']);
      });

      it('gives attached docs the new title of a changed csf file without reading them again', async () => {
        const storiesSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.(ts|js|mjs|jsx)',
          options
        );
        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/docs2/*.mdx',
          options
        );
        let title = 'A';
        const indexer: Indexer = {
          test: csfIndexer.test,
          createIndex: async (fileName, indexerOptions) =>
            (await csfIndexer.createIndex(fileName, indexerOptions)).map((input) => ({
              ...input,
              title,
            })),
        };

        const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], {
          ...options,
          indexers: [indexer],
        });
        await generator.initialize();
        expect((await generator.getIndex()).entries['a--metaof']).toMatchObject({ title: 'A' });

        title = 'Renamed';
        generator.invalidate('./src/A.stories.js', false);

        vi.mocked(readFile).mockClear();
        expect((await generator.getIndex()).entries['renamed--metaof']).toMatchObject({
          title: 'Renamed',
          importPath: './src/docs2/MetaOf.mdx',
        });
        expect(docsFilesRead()).toEqual([]);
      });

      it('does call the sort function a second time', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const sortFn = vi.fn();
        const generator = new StoryIndexGenerator([specifier], {
          ...options,
          storySorts: [sortFn],
        });
        await generator.initialize();
        await generator.getIndex();
        expect(sortFn).toHaveBeenCalled();

        generator.invalidate('./src/B.stories.ts', false);

        sortFn.mockClear();
        await generator.getIndex();
        expect(sortFn).toHaveBeenCalled();
      });
    });

    describe('file removed', () => {
      it('does not extract csf files a second time', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        loadCsfMock.mockClear();
        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();
        await generator.getIndex();
        expect(loadCsfMock).toHaveBeenCalledTimes(12);

        generator.invalidate('./src/B.stories.ts', true);

        loadCsfMock.mockClear();
        await generator.getIndex();
        expect(loadCsfMock).not.toHaveBeenCalled();
      });

      it('does call the sort function a second time', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        const sortFn = vi.fn();
        const generator = new StoryIndexGenerator([specifier], {
          ...options,
          storySorts: [sortFn],
        });
        await generator.initialize();
        await generator.getIndex();
        expect(sortFn).toHaveBeenCalled();

        generator.invalidate('./src/B.stories.ts', true);

        sortFn.mockClear();
        await generator.getIndex();
        expect(sortFn).toHaveBeenCalled();
      });

      it('does not include the deleted stories in results', async () => {
        const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/**/*.stories.(ts|js|mjs|jsx)',
          options
        );

        loadCsfMock.mockClear();
        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();
        await generator.getIndex();
        expect(loadCsfMock).toHaveBeenCalledTimes(12);

        generator.invalidate('./src/B.stories.ts', true);

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('b--story-one');
      });

      it('does not include the deleted docs in results', async () => {
        const storiesSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.(ts|js|mjs|jsx)',
          options
        );
        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/docs2/*.mdx',
          options
        );

        const generator = new StoryIndexGenerator([docsSpecifier, storiesSpecifier], options);
        await generator.initialize();
        await generator.getIndex();
        expect(toId).toHaveBeenCalledTimes(7);

        expect(Object.keys((await generator.getIndex()).entries)).toContain('notitle--docs');

        generator.invalidate('./src/docs2/NoTitle.mdx', true);

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('notitle--docs');
      });

      it('does not include a deleted file that matches two specifiers', async () => {
        const specifiers = ['./src/**/*.stories.(ts|js|mjs|jsx)', './src/B.stories.ts'].map(
          (entry) => normalizeStoriesEntry(entry, options)
        );
        const generator = new StoryIndexGenerator(specifiers, options);
        await generator.initialize();
        expect(Object.keys((await generator.getIndex()).entries)).toContain('b--story-one');

        generator.invalidate('./src/B.stories.ts', true);

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('b--story-one');
      });

      it('does not include deleted docs that match two specifiers', async () => {
        const specifiers = [
          './src/docs2/*.mdx',
          './src/docs2/MetaOf.mdx',
          './src/A.stories.js',
        ].map((entry) => normalizeStoriesEntry(entry, options));
        const generator = new StoryIndexGenerator(specifiers, options);
        await generator.initialize();
        expect(Object.keys((await generator.getIndex()).entries)).toContain('a--metaof');

        generator.invalidate('./src/docs2/MetaOf.mdx', true);

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('a--metaof');
        generator.invalidate('./src/A.stories.js', false);
        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('a--metaof');
      });

      it('does not bring deleted docs back when their story file changes', async () => {
        const storiesSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/A.stories.(ts|js|mjs|jsx)',
          options
        );
        const docsSpecifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
          './src/docs2/*.mdx',
          options
        );

        const generator = new StoryIndexGenerator([docsSpecifier, storiesSpecifier], options);
        await generator.initialize();
        await generator.getIndex();
        expect(toId).toHaveBeenCalledTimes(7);

        expect(Object.keys((await generator.getIndex()).entries)).toContain('a--metaof');

        generator.invalidate('./src/docs2/MetaOf.mdx', true);

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('a--metaof');

        generator.invalidate('./src/A.stories.js', false);

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('a--metaof');
      });
    });

    describe('file changes while it is being indexed', () => {
      const specifier: NormalizedStoriesSpecifier = normalizeStoriesEntry(
        './src/**/*.stories.(ts|js|mjs|jsx)',
        options
      );

      const createIndexerPausingOnB = ({ fail = false } = {}) => {
        let armed: { reached: () => void; gate: Promise<void> } | undefined;
        const indexer: Indexer = {
          test: csfIndexer.test,
          createIndex: async (fileName, indexerOptions) => {
            if (armed && fileName.endsWith('B.stories.ts')) {
              const { reached, gate } = armed;
              reached();
              await gate;
              if (fail) {
                throw Object.assign(
                  new Error(`ENOENT: no such file or directory, open '${fileName}'`),
                  {
                    code: 'ENOENT',
                  }
                );
              }
            }
            return csfIndexer.createIndex(fileName, indexerOptions);
          },
        };
        const arm = () => {
          const reached = Promise.withResolvers<void>();
          const gate = Promise.withResolvers<void>();
          armed = { reached: reached.resolve, gate: gate.promise };
          return { reached: reached.promise, release: gate.resolve };
        };
        return { indexer, arm };
      };

      it.each([
        {
          case: 'does not bring back a file removed while its extraction ran',
          fail: false,
        },
        {
          case: 'discards the error of an extraction that ran while its file was removed',
          fail: true,
        },
      ])('$case', async ({ fail }) => {
        const { indexer, arm } = createIndexerPausingOnB({ fail });
        const generator = new StoryIndexGenerator([specifier], { ...options, indexers: [indexer] });
        await generator.initialize();
        await generator.getIndex();

        const { reached, release } = arm();
        generator.invalidate('./src/B.stories.ts', false);
        const pending = generator.getIndex();
        await reached;
        generator.invalidate('./src/B.stories.ts', true);
        release();

        expect(Object.keys((await pending).entries)).not.toContain('b--story-one');
        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('b--story-one');
      });

      it('does not bring back a file removed during its first extraction', async () => {
        const { indexer, arm } = createIndexerPausingOnB();
        const generator = new StoryIndexGenerator([specifier], { ...options, indexers: [indexer] });

        const { reached, release } = arm();
        const initializing = generator.initialize();
        await reached;
        generator.invalidate('./src/B.stories.ts', true);
        release();
        await initializing;

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('b--story-one');
      });

      it('extracts a file again when it changes while its extraction is in flight', async () => {
        const { indexer, arm } = createIndexerPausingOnB();
        const createIndexSpy = vi.spyOn(indexer, 'createIndex');
        const generator = new StoryIndexGenerator([specifier], { ...options, indexers: [indexer] });
        await generator.initialize();
        await generator.getIndex();

        const { reached, release } = arm();
        generator.invalidate('./src/B.stories.ts', false);
        createIndexSpy.mockClear();
        const pending = generator.getIndex();
        await reached;
        generator.invalidate('./src/B.stories.ts', false);
        release();

        expect(Object.keys((await pending).entries)).toContain('b--story-one');
        expect(createIndexSpy).toHaveBeenCalledTimes(2);
      });

      it('does not bring back a file matching two specifiers removed while both extractions ran', async () => {
        const { indexer, arm } = createIndexerPausingOnB();
        const overlapping = normalizeStoriesEntry('./src/B.stories.ts', options);
        const generator = new StoryIndexGenerator([specifier, overlapping], {
          ...options,
          indexers: [indexer],
        });
        await generator.initialize();
        await generator.getIndex();

        const { reached, release } = arm();
        generator.invalidateAll();
        const pending = generator.getIndex();
        await reached;
        generator.invalidate('./src/B.stories.ts', true);
        release();

        expect(Object.keys((await pending).entries)).not.toContain('b--story-one');
        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('b--story-one');
      });

      it('extracts a changed file again for every specifier it matches', async () => {
        const { indexer } = createIndexerPausingOnB();
        const createIndexSpy = vi.spyOn(indexer, 'createIndex');
        const overlapping = normalizeStoriesEntry('./src/B.stories.ts', options);
        const generator = new StoryIndexGenerator([specifier, overlapping], {
          ...options,
          indexers: [indexer],
        });
        await generator.initialize();
        await generator.getIndex();
        createIndexSpy.mockClear();
        generator.invalidate('./src/B.stories.ts', false);
        await generator.getIndex();

        expect(createIndexSpy).toHaveBeenCalledTimes(2);
      });

      it('does not hand a story file that changed during the stories pass to the docs pass', async () => {
        const { indexer, arm } = createIndexerPausingOnB();
        const generator = new StoryIndexGenerator([specifier], { ...options, indexers: [indexer] });
        await generator.initialize();
        await generator.getIndex();

        const { reached, release } = arm();
        generator.invalidate('./src/B.stories.ts', false);
        const pending = generator.getIndex();
        await reached;
        generator.invalidate('./src/A.stories.js', false);
        release();

        expect(Object.keys((await pending).entries)).toContain('a--story-one');
        expect(Object.keys((await generator.getIndex()).entries)).toContain('a--story-one');
      });

      it('does not cache an index computed before another file changed', async () => {
        let removeDuringSort = false;
        const generator = new StoryIndexGenerator([specifier], {
          ...options,
          storySorts: [
            () => {
              if (removeDuringSort) {
                removeDuringSort = false;
                generator.invalidate('./src/A.stories.js', true);
              }
              return 0;
            },
          ],
        });
        await generator.initialize();
        await generator.getIndex();

        generator.invalidate('./src/B.stories.ts', false);
        removeDuringSort = true;
        await generator.getIndex();

        expect(Object.keys((await generator.getIndex()).entries)).not.toContain('a--story-one');
      });

      it('does not answer with the index it just stored when a file is removed right after', async () => {
        for (let microtasks = 0; microtasks < 8; microtasks += 1) {
          let armed = false;
          const late: Promise<{ entries: Record<string, unknown> }>[] = [];
          const generator = new StoryIndexGenerator([specifier], {
            ...options,
            storySorts: [
              () => {
                if (armed) {
                  armed = false;
                  let turn = Promise.resolve();
                  for (let i = 0; i < microtasks; i += 1) {
                    turn = turn.then(() => {});
                  }
                  void turn.then(() => {
                    generator.invalidate('./src/A.stories.js', true);
                    late.push(generator.getIndex());
                  });
                }
                return 0;
              },
            ],
          });
          await generator.initialize();
          await generator.getIndex();

          generator.invalidate('./src/B.stories.ts', true);
          armed = true;
          await generator.getIndex();
          await vi.waitFor(() => expect(late).toHaveLength(1));

          expect(Object.keys((await late[0]).entries), `${microtasks} microtasks`).not.toContain(
            'a--story-one'
          );
        }
      });

      it('does not wait for an extraction that never settles once its file changed again', async () => {
        let hang = false;
        const indexer: Indexer = {
          test: csfIndexer.test,
          createIndex: async (fileName, indexerOptions) => {
            if (hang && fileName.endsWith('B.stories.ts')) {
              hang = false;
              await new Promise(() => {});
            }
            return csfIndexer.createIndex(fileName, indexerOptions);
          },
        };
        const generator = new StoryIndexGenerator([specifier], { ...options, indexers: [indexer] });
        await generator.initialize();
        await generator.getIndex();

        hang = true;
        generator.invalidate('./src/B.stories.ts', false);
        const pending = generator.getIndex();
        await vi.waitFor(() => expect(hang).toBe(false));
        generator.invalidate('./src/B.stories.ts', false);

        expect(Object.keys((await pending).entries)).toContain('b--story-one');
      }, 2000);

      describe('preview file that changes while it is read', () => {
        afterEach(() => {
          vi.mocked(readFile).mockReset();
        });

        it('does not give stories the project tags read before the change', async () => {
          const generator = new StoryIndexGenerator([specifier], options);
          await generator.initialize();
          await generator.getIndex();

          const reached = Promise.withResolvers<void>();
          const gate = Promise.withResolvers<void>();
          const { readFile: actualReadFile } =
            await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
          let preview = 'export default {};';
          let pause = true;
          vi.mocked(readFile).mockImplementation(async (file, encoding) => {
            if (!String(file).endsWith('preview.js')) {
              return actualReadFile(file, encoding);
            }
            const code = preview;
            if (pause) {
              pause = false;
              reached.resolve();
              await gate.promise;
            }
            return code;
          });

          generator.invalidateAll();
          const pending = generator.getIndex();
          await reached.promise;
          preview = `export default { tags: ['from-preview'] };`;
          generator.invalidateAll();
          gate.resolve();

          expect((await pending).entries['b--story-one'].tags).toContain('from-preview');
        });
      });

      describe('docs file referencing a story file that changes', () => {
        const storiesSpecifier = normalizeStoriesEntry('./src/A.stories.js', options);
        const docsSpecifier = normalizeStoriesEntry('./src/docs2/MetaOf.mdx', options);

        afterEach(() => {
          vi.mocked(readFile).mockReset();
        });

        it('stays attached when the story file changes while the docs file is read', async () => {
          const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], options);
          await generator.initialize();
          await generator.getIndex();

          const reached = Promise.withResolvers<void>();
          const gate = Promise.withResolvers<void>();
          const { readFile: actualReadFile } =
            await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
          vi.mocked(readFile).mockImplementation(async (file, encoding) => {
            if (String(file).endsWith('MetaOf.mdx')) {
              reached.resolve();
              await gate.promise;
            }
            return actualReadFile(file, encoding);
          });

          generator.invalidate('./src/docs2/MetaOf.mdx', false);
          const pending = generator.getIndex();
          await reached.promise;
          generator.invalidate('./src/A.stories.js', false);
          gate.resolve();

          expect(Object.keys((await pending).entries)).toContain('a--metaof');
        });

        it('stays attached when the story file changes during its own extraction', async () => {
          const reached = Promise.withResolvers<void>();
          const gate = Promise.withResolvers<void>();
          let pauseA = false;
          const indexer: Indexer = {
            test: csfIndexer.test,
            createIndex: async (fileName, indexerOptions) => {
              if (pauseA && fileName.endsWith('A.stories.js')) {
                pauseA = false;
                reached.resolve();
                await gate.promise;
              }
              return csfIndexer.createIndex(fileName, indexerOptions);
            },
          };
          const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], {
            ...options,
            indexers: [indexer],
          });
          await generator.initialize();
          await generator.getIndex();

          generator.invalidate('./src/A.stories.js', false);
          pauseA = true;
          const pending = generator.getIndex();
          await reached.promise;
          generator.invalidate('./src/A.stories.js', false);
          gate.resolve();

          expect(Object.keys((await pending).entries)).toContain('a--metaof');
          expect(Object.keys((await generator.getIndex()).entries)).toContain('a--metaof');
        });

        it('is indexed again once a story file that failed to index is fixed', async () => {
          let broken = false;
          const indexer: Indexer = {
            test: csfIndexer.test,
            createIndex: async (fileName, indexerOptions) => {
              if (broken) {
                throw new Error('Unexpected token');
              }
              return csfIndexer.createIndex(fileName, indexerOptions);
            },
          };
          const generator = new StoryIndexGenerator([storiesSpecifier, docsSpecifier], {
            ...options,
            indexers: [indexer],
          });
          await generator.initialize();
          await generator.getIndex();

          broken = true;
          generator.invalidate('./src/A.stories.js', false);
          await expect(generator.getIndex()).rejects.toThrow('Unable to index');

          broken = false;
          generator.invalidate('./src/A.stories.js', false);

          expect(Object.keys((await generator.getIndex()).entries)).toContain('a--metaof');
        });
      });

      describe('a story file that fails to index', () => {
        const failingIndexer: Indexer = {
          test: csfIndexer.test,
          createIndex: async (fileName, indexerOptions) => {
            if (fileName.endsWith('B.stories.ts')) {
              throw new Error('Unreadable');
            }
            return csfIndexer.createIndex(fileName, indexerOptions);
          },
        };

        it.each(['ENOENT', 'ENOTDIR'])('is dropped when the file is gone (%s)', async (code) => {
          vi.mocked(access).mockRejectedValueOnce(Object.assign(new Error(code), { code }));
          const generator = new StoryIndexGenerator([specifier], {
            ...options,
            indexers: [failingIndexer],
          });
          await generator.initialize();

          expect(Object.keys((await generator.getIndex()).entries)).not.toContain('b--story-one');
        });

        it('keeps its indexing error when the file cannot be checked', async () => {
          vi.mocked(access).mockRejectedValueOnce(
            Object.assign(new Error('EACCES'), { code: 'EACCES' })
          );
          const generator = new StoryIndexGenerator([specifier], {
            ...options,
            indexers: [failingIndexer],
          });
          await generator.initialize();

          await expect(generator.getIndex()).rejects.toThrow('Unable to index ./src/B.stories.ts');
        });
      });

      it('drops a file that no longer exists instead of reporting an indexing error', async () => {
        const generator = new StoryIndexGenerator([specifier], options);
        await generator.initialize();
        const before = Object.keys((await generator.getIndex()).entries);

        generator.invalidate('./src/Deleted.stories.ts', false);

        expect(Object.keys((await generator.getIndex()).entries)).toEqual(before);
      });
    });
  });

  describe('tsconfig paths', () => {
    const dirs: string[] = [];
    afterEach(() => {
      dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
    });

    const aliasTo = (folder: string) =>
      JSON.stringify({ compilerOptions: { paths: { '#ui/*': [`./src/${folder}/*`] } } });

    // Real files: the tsconfig lookup and the module resolver read the disk synchronously
    const givenProject = (tsconfig: string) => {
      // Component paths come from a module resolver, which follows the symlink macOS puts its
      // temp directory behind.
      const dir = mkdtempSync(join(realpathSync(tmpdir()), 'story-index-'));
      dirs.push(dir);
      for (const folder of ['first', 'second']) {
        mkdirSync(join(dir, 'src', folder), { recursive: true });
        for (const component of ['Button', 'Link']) {
          writeFileSync(
            join(dir, 'src', folder, `${component}.js`),
            `export const ${component} = () => null;`
          );
        }
      }
      for (const component of ['Button', 'Link']) {
        writeFileSync(
          join(dir, 'src', `${component}.stories.js`),
          `import { ${component} } from '#ui/${component}';\nexport default { component: ${component} };\nexport const Primary = {};\nexport const Secondary = {};`
        );
      }
      const setTsconfig = (content: string) => writeFileSync(join(dir, 'tsconfig.json'), content);
      setTsconfig(tsconfig);

      const projectOptions = { ...options, configDir: dir, workingDir: dir };
      const generator = new StoryIndexGenerator(
        [normalizeStoriesEntry('./src/*.stories.js', projectOptions)],
        projectOptions
      );
      return { generator, setTsconfig };
    };

    const componentPaths = async (generator: StoryIndexGenerator) =>
      Object.fromEntries(
        Object.values((await generator.getIndex()).entries).map((entry) => [
          entry.id,
          entry.type === 'story' ? entry.componentPath : undefined,
        ])
      );

    it('resolves the component of every story through the paths', async () => {
      const { generator } = givenProject(aliasTo('first'));
      await generator.initialize();

      expect(await componentPaths(generator)).toEqual({
        'button--primary': './src/first/Button.js',
        'button--secondary': './src/first/Button.js',
        'link--primary': './src/first/Link.js',
        'link--secondary': './src/first/Link.js',
      });
    });

    it('applies a changed tsconfig to the stories files indexed after the change', async () => {
      const { generator, setTsconfig } = givenProject(aliasTo('first'));
      await generator.initialize();
      await generator.getIndex();

      setTsconfig(aliasTo('second'));
      generator.invalidate('./src/Button.stories.js', false);

      expect(await componentPaths(generator)).toEqual({
        'button--primary': './src/second/Button.js',
        'button--secondary': './src/second/Button.js',
        'link--primary': './src/first/Link.js',
        'link--secondary': './src/first/Link.js',
      });
    });

    it('reads the tsconfig once per build that indexes stories files', async () => {
      const { generator } = givenProject(aliasTo('first'));
      vi.mocked(TsconfigPaths.loadConfig).mockClear();

      await generator.initialize();
      await generator.getIndex();
      expect(TsconfigPaths.loadConfig).toHaveBeenCalledTimes(1);

      generator.invalidate('./src/Button.stories.js', false);
      await generator.getIndex();
      expect(TsconfigPaths.loadConfig).toHaveBeenCalledTimes(2);

      generator.invalidate('./src/Button.stories.js', true);
      await generator.getIndex();
      expect(TsconfigPaths.loadConfig).toHaveBeenCalledTimes(2);
    });

    it('resolves the component of a stories file once for all its stories', async () => {
      const { generator } = givenProject(aliasTo('first'));
      const resolveComponentPath = vi.spyOn(generator, 'resolveComponentPath');

      await generator.initialize();
      await generator.getIndex();

      // The stories files are indexed concurrently, in no fixed order
      const resolved = resolveComponentPath.mock.calls.map(
        ([rawComponentPath]) => rawComponentPath
      );
      expect(resolved.sort()).toEqual(['#ui/Button', '#ui/Link']);
    });

    it('fails to index each stories file when the tsconfig is malformed', async () => {
      const { generator } = givenProject('{ "compilerOptions": {');
      await generator.initialize();

      await expect(generator.getIndex()).rejects.toMatchObject({
        indexingErrors: ['Button', 'Link'].map((component) => ({
          importPaths: [expect.stringMatching(new RegExp(`${component}\\.stories\\.js$`))],
          message: expect.stringContaining('malformed JSON5'),
        })),
      });
    });
  });
});
