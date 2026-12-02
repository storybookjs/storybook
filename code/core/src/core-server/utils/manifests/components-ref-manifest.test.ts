import { afterEach, describe, expect, it } from 'vitest';

import { buildStaticFiles, clearRegistry } from '../../../shared/open-service/server.ts';
import { docgenManifestRef } from '../../../shared/open-service/services/docgen/paths.ts';
import { registerDocgenService } from '../../../shared/open-service/services/docgen/server.ts';
import { storyDocsManifestRef } from '../../../shared/open-service/services/story-docs/paths.ts';
import { registerStoryDocsService } from '../../../shared/open-service/services/story-docs/server.ts';
import type { DocgenPayload } from '../../../shared/open-service/services/docgen/types.ts';
import type { StoryDocsPayload } from '../../../shared/open-service/services/story-docs/types.ts';
import type { StoryIndex } from '../../../types/modules/indexer.ts';

import {
  COMPONENTS_REF_MANIFEST_VERSION,
  buildComponentsRefManifest,
  mergeManifestPayloads,
  readDocgenPayloads,
  readStoryDocsPayloads,
  toComponentManifestIndexEntries,
} from './components-ref-manifest.ts';

afterEach(() => {
  clearRegistry();
});

describe('components-ref-manifest', () => {
  it('builds ref-based component manifest entries with nested docgen refs', () => {
    expect(
      buildComponentsRefManifest({
        button: {
          id: 'button',
          name: 'Button',
          docgen: { $ref: docgenManifestRef('button') },
        },
        card: {
          id: 'card',
          name: 'Card',
          summary: 'A card',
        },
      })
    ).toEqual({
      v: COMPONENTS_REF_MANIFEST_VERSION,
      components: {
        button: {
          id: 'button',
          name: 'Button',
          docgen: { $ref: docgenManifestRef('button') },
        },
        card: {
          id: 'card',
          name: 'Card',
          summary: 'A card',
        },
      },
    });
  });

  it('carries meta when provided', () => {
    expect(
      buildComponentsRefManifest({}, { docgen: 'react-component-meta', durationMs: 42 })
    ).toEqual({
      v: COMPONENTS_REF_MANIFEST_VERSION,
      components: {},
      meta: { docgen: 'react-component-meta', durationMs: 42 },
    });
  });

  it('reads full docgen payloads from the built snapshots', () => {
    const payload = {
      id: 'button',
      name: 'Button',
      description: 'A button',
      summary: 'Click me',
      path: './button.stories.tsx',
      jsDocTags: {},
    };
    const store = { 'core/docgen/button.json': { components: { button: payload } } };

    expect(readDocgenPayloads(store, ['button'])).toEqual({ button: payload });
  });

  it('skips components without a snapshot', () => {
    expect(readDocgenPayloads({}, ['button'])).toEqual({});
  });

  it('builds index entries with nested docgen and story-docs refs when payloads exist', () => {
    const docgen: DocgenPayload = {
      id: 'button',
      name: 'Button',
      description: 'A button',
      summary: 'Click me',
      path: './button.stories.tsx',
      jsDocTags: {},
    };
    const storyDocs: StoryDocsPayload = {
      id: 'button',
      name: 'Button',
      path: './button.stories.tsx',
      stories: {
        'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
      },
    };

    expect(
      toComponentManifestIndexEntries(['button'], { button: docgen }, { button: storyDocs })
    ).toEqual({
      button: {
        id: 'button',
        name: 'Button',
        description: 'A button',
        summary: 'Click me',
        docgen: { $ref: docgenManifestRef('button') },
        stories: { $ref: storyDocsManifestRef('button') },
      },
    });
  });

  it('merges docgen and story-docs payloads with Record-shaped stories', () => {
    const docgen: DocgenPayload = {
      id: 'button',
      name: 'Button',
      path: './button.stories.tsx',
      jsDocTags: {},
      description: 'A button',
    };
    const storyDocs: StoryDocsPayload = {
      id: 'button',
      name: 'Button',
      path: './button.stories.tsx',
      import: 'import { Button } from "./Button";',
      stories: {
        'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
        'button--secondary': { id: 'button--secondary', name: 'Secondary', snippet: '<Button />' },
      },
    };

    const merged = mergeManifestPayloads(docgen, storyDocs);

    expect(merged).toEqual({
      ...docgen,
      import: 'import { Button } from "./Button";',
      stories: {
        'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
        'button--secondary': { id: 'button--secondary', name: 'Secondary', snippet: '<Button />' },
      },
    });
    expect(Object.keys(merged.stories)).toEqual(['button--primary', 'button--secondary']);
  });

  it('carries a story warning into the manifest alongside its snippet', () => {
    const docgen: DocgenPayload = {
      id: 'button',
      name: 'Button',
      path: './button.stories.tsx',
      jsDocTags: {},
    };
    const storyDocs: StoryDocsPayload = {
      id: 'button',
      name: 'Button',
      path: './button.stories.tsx',
      stories: {
        'button--primary': {
          id: 'button--primary',
          name: 'Primary',
          snippet: '<Button />',
          warning: 'Incomplete snippet: `...sharedArgs` could not be resolved statically.',
        },
      },
    };

    expect(mergeManifestPayloads(docgen, storyDocs).stories['button--primary']).toEqual({
      id: 'button--primary',
      name: 'Primary',
      snippet: '<Button />',
      warning: 'Incomplete snippet: `...sharedArgs` could not be resolved statically.',
    });
  });

  it('reads story-docs payloads from the built snapshots', () => {
    const payload: StoryDocsPayload = {
      id: 'button',
      name: 'Button',
      path: './button.stories.tsx',
      stories: {},
    };
    const store = {
      'core/story-docs/button.json': { nonManifestStories: {}, components: { button: payload } },
    };

    expect(readStoryDocsPayloads(store, ['button'], 'all')).toEqual({ button: payload });
  });

  it('reads the payloads of a component titled Constructor from the snapshots the services built', async () => {
    const getIndex = async (): Promise<StoryIndex> => ({
      v: 5,
      entries: {
        'constructor--primary': {
          id: 'constructor--primary',
          name: 'Primary',
          title: 'Constructor',
          type: 'story',
          subtype: 'story',
          importPath: './constructor.stories.tsx',
        },
      },
    });
    const docgen: DocgenPayload = {
      id: 'constructor',
      name: 'Constructor',
      path: './constructor.stories.tsx',
      jsDocTags: {},
    };
    const storyDocs: StoryDocsPayload = {
      id: 'constructor',
      name: 'Constructor',
      path: './constructor.stories.tsx',
      stories: {},
    };
    registerDocgenService({ getIndex, docgenProvider: async () => docgen });
    registerStoryDocsService({ getIndex, storyDocsProvider: async () => storyDocs });
    const store = await buildStaticFiles();

    expect(readDocgenPayloads(store, ['constructor'])).toEqual({ constructor: docgen });
    expect(readStoryDocsPayloads(store, ['constructor'], 'all')).toEqual({
      constructor: storyDocs,
    });
  });

  it('builds index entries with a nested docgen ref when a payload exists', () => {
    const payload: DocgenPayload = {
      id: 'button',
      name: 'Button',
      description: 'A button',
      summary: 'Click me',
      path: './button.stories.tsx',
      jsDocTags: {},
    };

    expect(toComponentManifestIndexEntries(['button'], { button: payload })).toEqual({
      button: {
        id: 'button',
        name: 'Button',
        description: 'A button',
        summary: 'Click me',
        docgen: { $ref: docgenManifestRef('button') },
      },
    });
  });

  it('builds a minimal index entry (no docgen ref) when a payload is missing', () => {
    expect(toComponentManifestIndexEntries(['button'], {})).toEqual({
      button: { id: 'button', name: 'button' },
    });
  });

  it('keeps the story-docs ref when no docgen payload was extracted', () => {
    const storyDocs: StoryDocsPayload = {
      id: 'abstractions-billboard',
      name: 'Billboard',
      path: './billboard.stories.ts',
      stories: {
        'abstractions-billboard--default': {
          id: 'abstractions-billboard--default',
          name: 'Default',
        },
      },
    };

    expect(
      toComponentManifestIndexEntries(
        ['abstractions-billboard'],
        {},
        { 'abstractions-billboard': storyDocs }
      )
    ).toEqual({
      'abstractions-billboard': {
        id: 'abstractions-billboard',
        name: 'abstractions-billboard',
        stories: { $ref: storyDocsManifestRef('abstractions-billboard') },
      },
    });
  });
});
