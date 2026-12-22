import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Tag } from 'storybook/internal/core-server';
import type { DocsIndexEntry, IndexEntry } from 'storybook/internal/types';

import { vol } from 'memfs';

import type { DocsManifestEntry } from './manifest';
import { createDocsManifestEntry, manifests } from './manifest.ts';

vi.mock('node:fs/promises', async () => {
  const memfs = await vi.importActual<typeof import('memfs')>('memfs');
  return memfs.fs.promises;
});

beforeEach(() => {
  vi.spyOn(process, 'cwd').mockReturnValue('/app');
  vol.fromJSON(
    {
      './Example.mdx': `import { Meta } from '@storybook/addon-docs/blocks';

<Meta summary="An example documentation page" />

# Example

This is example documentation.`,
      './Standalone.mdx': `import { Meta } from '@storybook/addon-docs/blocks';

<Meta summary="A standalone documentation page" />

# Standalone

This is standalone documentation.`,
    },
    '/app'
  );
});

interface DocsManifest {
  v: number;
  docs: Record<string, DocsManifestEntry>;
}

interface ComponentManifestWithDocs {
  id: string;
  path: string;
  name: string;
  stories: unknown[];
  jsDocTags: Record<string, unknown>;
  docs?: Record<string, DocsManifestEntry>;
}

interface ComponentsManifestWithDocs {
  v: number;
  components: Record<string, ComponentManifestWithDocs>;
}

interface ManifestResult {
  docs?: DocsManifest;
  components?: ComponentsManifestWithDocs;
}

describe('experimental_manifests', () => {
  it('should return existing manifests when no docs entries are found', async () => {
    const existingManifests = {
      components: {
        v: 0,
        components: {
          'example-component': {
            id: 'example-component',
            path: './Example.stories.tsx',
            name: 'Example',
            stories: [],
            jsDocTags: {},
          },
        },
      },
    };
    const manifestEntries: IndexEntry[] = [
      {
        id: 'example--story',
        name: 'Story',
        title: 'Example',
        type: 'story',
        subtype: 'story',
        importPath: './Example.stories.tsx',
        tags: [Tag.MANIFEST],
      },
    ];

    const result = (await manifests(existingManifests, {
      manifestEntries,
    } as any)) as ManifestResult;

    expect(result).toEqual(existingManifests);
  });

  it('should drop docs entries without attached-mdx or unattached-mdx tags', async () => {
    const existingManifests = {
      components: {
        v: 0,
        components: {
          example: {
            id: 'example',
            path: './Example.stories.tsx',
            name: 'Example',
            stories: [],
            jsDocTags: {},
          },
        },
      },
    };
    const manifestEntries: IndexEntry[] = [
      {
        id: 'example--docs',
        name: 'docs',
        title: 'Example',
        type: 'docs',
        importPath: './Example.mdx',
        tags: [Tag.MANIFEST, Tag.AUTODOCS], // No attached-mdx or unattached-mdx tag
        storiesImports: ['./Example.stories.tsx'],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(existingManifests, {
      manifestEntries,
    } as any)) as ManifestResult;

    // Should return existing manifests unchanged since docs entry was dropped
    expect(result).toEqual(existingManifests);
    expect(result.components?.components.example.docs).toBeUndefined();
  });

  it('should add attached docs entries to component manifests', async () => {
    const existingManifests = {
      components: {
        v: 0,
        components: {
          example: {
            id: 'example',
            path: './Example.stories.tsx',
            name: 'Example',
            stories: [],
            jsDocTags: {},
          },
        },
      },
    };
    const manifestEntries: IndexEntry[] = [
      {
        id: 'example--docs',
        name: 'docs',
        title: 'Example',
        type: 'docs',
        importPath: './Example.mdx',
        tags: [Tag.MANIFEST, Tag.ATTACHED_MDX],
        storiesImports: ['./Example.stories.tsx'],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(existingManifests, {
      manifestEntries,
    } as any)) as ManifestResult;

    expect(result).toHaveProperty('components');
    expect(result).not.toHaveProperty('docs');
    expect(result.components?.components.example.docs?.['example--docs']).toMatchObject({
      id: 'example--docs',
      name: 'docs',
      path: './Example.mdx',
      title: 'Example',
      summary: 'An example documentation page',
    });
    expect(result.components?.components.example.docs?.['example--docs'].content).toContain(
      'This is example documentation.'
    );
  });

  it('should generate docs manifest for unattached-mdx entries', async () => {
    const manifestEntries: IndexEntry[] = [
      {
        id: 'standalone--docs',
        name: 'docs',
        title: 'Standalone',
        type: 'docs',
        importPath: './Standalone.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(undefined, { manifestEntries } as any)) as ManifestResult;

    expect(result).toHaveProperty('docs');
    expect(result.docs?.docs['standalone--docs']).toMatchObject({
      id: 'standalone--docs',
      name: 'docs',
      path: './Standalone.mdx',
      title: 'Standalone',
      summary: 'A standalone documentation page',
    });
    expect(result.docs?.docs['standalone--docs'].content).toContain(
      'This is standalone documentation.'
    );
  });

  it('should emit shallow MDX refs when docgenServer is enabled', async () => {
    const manifestEntries: IndexEntry[] = [
      {
        id: 'example--docs',
        name: 'docs',
        title: 'Example',
        type: 'docs',
        importPath: './Example.mdx',
        tags: [Tag.MANIFEST, Tag.ATTACHED_MDX],
        storiesImports: ['./Example.stories.tsx'],
      } satisfies DocsIndexEntry,
      {
        id: 'standalone--docs',
        name: 'docs',
        title: 'Standalone',
        type: 'docs',
        importPath: './Standalone.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(
      {
        components: {
          v: 0,
          components: {},
          meta: { docgen: 'react-component-meta', durationMs: 0 },
        },
      },
      {
        manifestEntries,
        presets: {
          apply: vi.fn().mockResolvedValue({
            docgenServer: true,
            componentsManifest: true,
          }),
        },
      } as any
    )) as ManifestResult;

    // Shallow refs are structural only; summaries are layered into the static index by core from
    // the MDX service snapshots, so the preset never reads files in docgen-server mode.
    expect(result.docs?.docs['standalone--docs']).toEqual({
      id: 'standalone--docs',
      name: 'docs',
      title: 'Standalone',
      mdx: {
        $ref: '../services/addon-docs/mdx/standalone--docs.json#/components/standalone--docs/docs/standalone--docs',
      },
    });
    expect(result.docs?.v).toBe(1);
    expect(result.components?.components.example.docs?.['example--docs']).toEqual({
      id: 'example--docs',
      name: 'docs',
      mdx: {
        $ref: '../services/addon-docs/mdx/example.json#/components/example/docs/example--docs',
      },
    });
    expect(result.docs?.docs['standalone--docs'].content).toBeUndefined();
    expect(result.components?.components.example.docs?.['example--docs'].content).toBeUndefined();
  });

  it('builds shallow MDX refs without reading the source file', async () => {
    const manifestEntries: IndexEntry[] = [
      {
        id: 'missing--docs',
        name: 'docs',
        title: 'Missing',
        type: 'docs',
        importPath: './DoesNotExist.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(undefined, {
      manifestEntries,
      presets: {
        apply: vi.fn().mockResolvedValue({
          docgenServer: true,
          componentsManifest: true,
        }),
      },
    } as any)) as ManifestResult;

    // No `error` despite the missing file: ref mode is purely structural.
    expect(result.docs?.docs['missing--docs']).toEqual({
      id: 'missing--docs',
      name: 'docs',
      title: 'Missing',
      mdx: {
        $ref: '../services/addon-docs/mdx/missing--docs.json#/components/missing--docs/docs/missing--docs',
      },
    });
  });

  it('should handle both attached and unattached docs entries separately', async () => {
    const existingManifests = {
      components: {
        v: 0,
        components: {
          example: {
            id: 'example',
            path: './Example.stories.tsx',
            name: 'Example',
            stories: [],
            jsDocTags: {},
          },
        },
      },
    };
    const manifestEntries: IndexEntry[] = [
      {
        id: 'example--docs',
        name: 'docs',
        title: 'Example',
        type: 'docs',
        importPath: './Example.mdx',
        tags: [Tag.MANIFEST, Tag.ATTACHED_MDX],
        storiesImports: ['./Example.stories.tsx'],
      } satisfies DocsIndexEntry,
      {
        id: 'standalone--docs',
        name: 'docs',
        title: 'Standalone',
        type: 'docs',
        importPath: './Standalone.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(existingManifests, {
      manifestEntries,
    } as any)) as ManifestResult;

    // Unattached docs should be in the docs manifest
    expect(result).toHaveProperty('docs');
    expect(result.docs?.docs).toHaveProperty('standalone--docs');
    expect(Object.keys(result.docs?.docs ?? {})).toHaveLength(1);
    expect(result.docs?.docs['standalone--docs'].content).toContain(
      'This is standalone documentation.'
    );
    expect(result.docs?.docs['standalone--docs'].summary).toBe('A standalone documentation page');

    // Attached docs should be in the component manifest
    expect(result.components?.components.example.docs?.['example--docs']).toMatchObject({
      id: 'example--docs',
      name: 'docs',
      path: './Example.mdx',
      title: 'Example',
      summary: 'An example documentation page',
    });
    expect(result.components?.components.example.docs?.['example--docs'].content).toContain(
      'This is example documentation.'
    );
  });

  it('should preserve existing manifests and add unattached docs', async () => {
    const existingManifests = {
      components: {
        v: 0,
        components: {
          example: {
            id: 'example',
            path: './Example.stories.tsx',
            name: 'Example',
            stories: [],
            jsDocTags: {},
          },
        },
      },
    };
    const manifestEntries: IndexEntry[] = [
      {
        id: 'standalone--docs',
        name: 'docs',
        title: 'Standalone',
        type: 'docs',
        importPath: './Standalone.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(existingManifests, {
      manifestEntries,
    } as any)) as ManifestResult;

    expect(result).toHaveProperty('components');
    expect(result).toHaveProperty('docs');
    // Components should be preserved (no docs added since no attached docs entries)
    expect(result.components?.components.example.docs).toBeUndefined();
  });

  it('should include error when file cannot be read for unattached docs', async () => {
    const manifestEntries: IndexEntry[] = [
      {
        id: 'missing--docs',
        name: 'docs',
        title: 'Missing',
        type: 'docs',
        importPath: './NonExistent.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(undefined, { manifestEntries } as any)) as ManifestResult;

    expect(result).toHaveProperty('docs');
    expect(result.docs?.docs['missing--docs']).toEqual({
      id: 'missing--docs',
      name: 'docs',
      path: './NonExistent.mdx',
      title: 'Missing',
      error: {
        name: 'Error',
        message: expect.stringContaining('ENOENT'),
      },
    });
    expect(result.docs?.docs['missing--docs'].content).toBeUndefined();
  });

  it('should handle mixed success and error entries for unattached docs', async () => {
    const manifestEntries: IndexEntry[] = [
      {
        id: 'standalone--docs',
        name: 'docs',
        title: 'Standalone',
        type: 'docs',
        importPath: './Standalone.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
      {
        id: 'missing--docs',
        name: 'docs',
        title: 'Missing',
        type: 'docs',
        importPath: './NonExistent.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(undefined, { manifestEntries } as any)) as ManifestResult;

    expect(result).toHaveProperty('docs');
    expect(Object.keys(result.docs?.docs ?? {})).toHaveLength(2);

    // Successful entry
    expect(result.docs?.docs['standalone--docs'].content).toContain(
      'This is standalone documentation.'
    );
    expect(result.docs?.docs['standalone--docs'].summary).toBe('A standalone documentation page');
    expect(result.docs?.docs['standalone--docs'].error).toBeUndefined();

    // Failed entry
    expect(result.docs?.docs['missing--docs'].content).toBeUndefined();
    expect(result.docs?.docs['missing--docs'].error).toEqual({
      name: 'Error',
      message: expect.stringContaining('ENOENT'),
    });
  });

  it('should include summary in unattached docs entries when available', async () => {
    const manifestEntries: IndexEntry[] = [
      {
        id: 'standalone--docs',
        name: 'docs',
        title: 'Standalone',
        type: 'docs',
        importPath: './Standalone.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(undefined, { manifestEntries } as any)) as ManifestResult;

    expect(result).toHaveProperty('docs');
    expect(result.docs?.docs['standalone--docs'].summary).toBe('A standalone documentation page');
  });

  it('should include summary in attached docs entries when available', async () => {
    const existingManifests = {
      components: {
        v: 0,
        components: {
          example: {
            id: 'example',
            path: './Example.stories.tsx',
            name: 'Example',
            stories: [],
            jsDocTags: {},
          },
        },
      },
    };
    const manifestEntries: IndexEntry[] = [
      {
        id: 'example--docs',
        name: 'docs',
        title: 'Example',
        type: 'docs',
        importPath: './Example.mdx',
        tags: [Tag.MANIFEST, Tag.ATTACHED_MDX],
        storiesImports: ['./Example.stories.tsx'],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(existingManifests, {
      manifestEntries,
    } as any)) as ManifestResult;

    expect(result.components?.components.example.docs?.['example--docs'].summary).toBe(
      'An example documentation page'
    );
  });

  it('should derive a fallback summary from content when analyze returns no summary', async () => {
    vol.fromJSON(
      {
        './NoSummary.mdx': '# No Summary\n\nThis content has no summary.',
      },
      '/app'
    );

    const manifestEntries: IndexEntry[] = [
      {
        id: 'nosummary--docs',
        name: 'docs',
        title: 'NoSummary',
        type: 'docs',
        importPath: './NoSummary.mdx',
        tags: [Tag.MANIFEST, Tag.UNATTACHED_MDX],
        storiesImports: [],
      } satisfies DocsIndexEntry,
    ];

    const result = (await manifests(undefined, { manifestEntries } as any)) as ManifestResult;

    expect(result).toHaveProperty('docs');
    expect(result.docs?.docs['nosummary--docs'].content).toBe(
      '# No Summary\n\nThis content has no summary.'
    );
    expect(result.docs?.docs['nosummary--docs'].summary).toBe(
      '# No Summary This content has no summary.'
    );
  });
});

it('returns the original Markdown content with a literal-text summary', async () => {
  const content =
    '# Guidelines\n\nUse {tokens}.\n\n<br>\n\nimport Example from "./Example.stories";';
  vol.writeFileSync('/app/README.md', content);
  await expect(
    createDocsManifestEntry({
      id: 'guidelines--docs',
      name: 'Docs',
      title: 'Guidelines',
      type: 'docs',
      importPath: './README.md',
      storiesImports: [],
      tags: [Tag.UNATTACHED_MDX],
    })
  ).resolves.toMatchObject({
    id: 'guidelines--docs',
    content,
    summary: '# Guidelines Use {tokens}. import Example from "./Example.stories";',
  });
});
