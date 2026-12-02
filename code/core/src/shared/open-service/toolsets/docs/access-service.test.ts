import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StoryIndex, StoryIndexEntry } from 'storybook/internal/types';

import {
  OpenServiceDocgenMissingComponentError,
  OpenServiceMissingServiceError,
} from '../../../../server-errors.ts';
import { Tag } from '../../../constants/tags.ts';
import { clearRegistry, getService as getRegisteredService } from '../../server.ts';
import { registerDocgenService, toManifestIndex } from '../../services/docgen/server.ts';
import type { DocgenDetail } from '../../services/docgen/types.ts';
import { registerStoryDocsService } from '../../services/story-docs/server.ts';
import type { ToolsetCtx, ToolsetGetService } from '../../toolset-definition.ts';
import { createLocalDocsAccess } from './access-local.ts';
import { createServiceDocsAccess } from './access-service.ts';
import { createDocsToolset } from './definition.ts';

const storyEntry = (id: string, name: string, tags: string[]): StoryIndexEntry => ({
  type: 'story',
  subtype: 'story',
  id,
  name,
  title: id.split('--')[0],
  importPath: `./${id.split('--')[0]}.stories.tsx`,
  tags,
});

const docsEntry = (id: string, name: string, tags: string[], storiesImports: string[]) => ({
  type: 'docs' as const,
  id,
  name,
  title: id.split('--')[0],
  importPath: `./${id.split('--')[0]}.mdx`,
  storiesImports,
  tags,
});

// Deliberately not alphabetical: `zebra` before `alpha` proves component ids keep index order.
const fullIndex: StoryIndex = {
  v: 5,
  entries: {
    'zebra--primary': storyEntry('zebra--primary', 'Primary', ['manifest', 'dev']),
    'alpha--primary': storyEntry('alpha--primary', 'Primary', ['manifest']),
    'alpha--secondary': storyEntry('alpha--secondary', 'Secondary', ['manifest']),
    'untagged--primary': storyEntry('untagged--primary', 'Primary', ['dev']),
    'alpha--docs': docsEntry(
      'alpha--docs',
      'Alpha docs',
      ['manifest', 'attached-mdx'],
      ['./alpha.stories.tsx']
    ),
    'only-docs--docs': docsEntry(
      'only-docs--docs',
      'Only docs',
      ['manifest', 'attached-mdx'],
      ['./only-docs.stories.tsx']
    ),
    'guide--docs': docsEntry('guide--docs', 'Guide', ['manifest', 'unattached-mdx'], []),
    'untagged--docs': docsEntry('untagged--docs', 'Untagged', ['unattached-mdx'], []),
  },
};

const zebraDocgen = {
  id: 'zebra',
  name: 'Zebra',
  path: './zebra.tsx',
  description: 'Striped',
  summary: 'A zebra',
  jsDocTags: {},
};
const alphaDocgen = { id: 'alpha', name: 'Alpha', path: './alpha.tsx', jsDocTags: {} };
const alphaStoryDocs = {
  id: 'alpha',
  name: 'Alpha',
  path: './alpha.stories.tsx',
  import: "import { Alpha } from './alpha'",
  stories: {
    'alpha--primary': { id: 'alpha--primary', name: 'Primary', snippet: '<Alpha />' },
    'alpha--secondary': { id: 'alpha--secondary', name: 'Secondary' },
  },
};
const zebraStoryDocs = {
  id: 'zebra',
  name: 'Zebra',
  path: './zebra.stories.tsx',
  stories: { 'zebra--primary': { id: 'zebra--primary', name: 'Primary' } },
};
const alphaMdx = {
  id: 'alpha',
  name: 'Alpha',
  docs: {
    'alpha--docs': { id: 'alpha--docs', name: 'Alpha docs', content: '# Alpha', summary: 'Alpha!' },
  },
};
const onlyDocsMdx = {
  id: 'only-docs',
  name: 'Only docs',
  docs: { 'only-docs--docs': { id: 'only-docs--docs', name: 'Only docs', content: '# Only' } },
};
const guideMdx = {
  id: 'guide--docs',
  name: 'Guide',
  docs: {
    'guide--docs': {
      id: 'guide--docs',
      name: 'Guide',
      title: 'Getting started',
      content: '# Guide',
      summary: 'Intro',
    },
  },
};

const docgenForAllComponents = vi.fn();
const docgen = vi.fn();
const storyDocs = vi.fn();
const mdxForAllComponents = vi.fn();
const mdxForComponent = vi.fn();

const services: Record<string, unknown> = {
  'core/docgen': {
    commands: {
      manifestIndex: async (input?: { withStoryIds: boolean }) => toManifestIndex(index, input),
    },
    queries: {
      docgenForAllComponents: { loaded: docgenForAllComponents },
      docgen: { loaded: docgen },
    },
  },
  'core/story-docs': { queries: { storyDocs: { loaded: storyDocs } } },
  'addon-docs/mdx': {
    queries: {
      mdxForAllComponents: { loaded: mdxForAllComponents },
      mdxForComponent: { loaded: mdxForComponent },
    },
  },
};

let index: StoryIndex;
let mdxAvailable: boolean;
let getService: ToolsetGetService;

const createAccess = () => createServiceDocsAccess({ getService });

beforeEach(() => {
  vi.clearAllMocks();
  index = fullIndex;
  mdxAvailable = true;
  getService = vi.fn((id: string) => {
    if (id === 'addon-docs/mdx' && !mdxAvailable) {
      throw new OpenServiceMissingServiceError({ serviceId: 'addon-docs/mdx' });
    }
    return services[id];
  }) as ToolsetGetService;

  docgenForAllComponents.mockResolvedValue({ zebra: zebraDocgen, alpha: alphaDocgen });
  mdxForAllComponents.mockResolvedValue({ 'guide--docs': guideMdx });
  // The real per-id loads reject for ids with no component entry in the index.
  const componentPayloads: Record<string, Record<string, unknown>> = {
    alpha: alphaStoryDocs,
    zebra: zebraStoryDocs,
  };
  storyDocs.mockImplementation(async ({ id }: { id: string }) => {
    if (!componentPayloads[id]) {
      throw new OpenServiceDocgenMissingComponentError({ id });
    }
    return componentPayloads[id];
  });
  docgen.mockImplementation(async ({ id }: { id: string }) => {
    if (id === 'alpha') {
      return alphaDocgen;
    }
    if (id === 'zebra') {
      return zebraDocgen;
    }
    throw new OpenServiceDocgenMissingComponentError({ id });
  });
  mdxForComponent.mockImplementation(async ({ id }: { id: string }) => {
    const payloads: Record<string, unknown> = {
      alpha: alphaMdx,
      'only-docs': onlyDocsMdx,
      'guide--docs': guideMdx,
    };
    return payloads[id];
  });
});

describe('createServiceDocsAccess listNames', () => {
  it('names components and standalone docs by their title, without docgen', async () => {
    const names = await createAccess().listNames!();

    expect(names).toEqual([
      { id: 'zebra', name: 'zebra' },
      { id: 'alpha', name: 'alpha' },
      { id: 'only-docs', name: 'only-docs' },
      { id: 'guide--docs', name: 'guide' },
    ]);
    expect(docgenForAllComponents).not.toHaveBeenCalled();
  });

  it('names a component by the last segment of its title, without spaces', async () => {
    index = {
      v: 5,
      entries: {
        'forms-text-field--primary': {
          ...storyEntry('forms-text-field--primary', 'Primary', ['manifest']),
          title: 'Forms/Text Field',
        },
      },
    };

    expect(await createAccess().listNames!()).toEqual([
      { id: 'forms-text-field', name: 'TextField' },
    ]);
  });
});

describe('createServiceDocsAccess list', () => {
  it('lists manifest-tagged components in story-index order', async () => {
    const manifests = await createAccess().list({ withStoryIds: false });

    expect(Object.keys(manifests.componentManifest.components)).toEqual([
      'zebra',
      'alpha',
      'only-docs',
    ]);
    expect(manifests.componentManifest.components.zebra).toEqual({
      id: 'zebra',
      name: 'Zebra',
      description: 'Striped',
      summary: 'A zebra',
    });
    // No docgen payload yet: the id stands in for the name.
    expect(manifests.componentManifest.components['only-docs']).toEqual({
      id: 'only-docs',
      name: 'only-docs',
    });
  });

  it('omits untagged entries from both manifests', async () => {
    const manifests = await createAccess().list({ withStoryIds: false });

    expect(manifests.componentManifest.components).not.toHaveProperty('untagged');
    expect(manifests.docsManifest?.docs).not.toHaveProperty('untagged--docs');
  });

  it('asks for docgen at the detail that needs no type checker', async () => {
    await createAccess().list({ withStoryIds: false });

    expect(docgenForAllComponents).toHaveBeenCalledWith({ detail: 'basic' });
  });

  it('skips story-docs entirely when story ids are not requested', async () => {
    const manifests = await createAccess().list({ withStoryIds: false });

    expect(storyDocs).not.toHaveBeenCalled();
    expect(manifests.componentManifest.components.alpha).not.toHaveProperty('stories');
  });

  it('lists the name and id of each manifest story in index order when story ids are requested', async () => {
    const { 'alpha--secondary': secondary, ...entries } = fullIndex.entries;
    index = {
      v: 5,
      entries: {
        'alpha--secondary': secondary,
        ...entries,
        'alpha--hidden': storyEntry('alpha--hidden', 'Hidden', ['dev']),
        'alpha--test': { ...storyEntry('alpha--test', 'Test', ['manifest']), subtype: 'test' },
      },
    };

    const manifests = await createAccess().list({ withStoryIds: true });

    expect(manifests.componentManifest.components.alpha?.stories).toEqual([
      { id: 'alpha--secondary', name: 'Secondary' },
      { id: 'alpha--primary', name: 'Primary' },
    ]);
    expect(manifests.componentManifest.components.zebra?.stories).toEqual([
      { id: 'zebra--primary', name: 'Primary' },
    ]);
    expect(manifests.componentManifest.components['only-docs']).not.toHaveProperty('stories');
    expect(storyDocs).not.toHaveBeenCalled();
  });

  it('names standalone docs from the index and summarizes them from MDX', async () => {
    const manifests = await createAccess().list({ withStoryIds: false });

    expect(manifests.docsManifest).toEqual({
      v: 1,
      docs: {
        'guide--docs': { id: 'guide--docs', name: 'Guide', title: 'guide', summary: 'Intro' },
      },
    });
  });

  it('still lists standalone docs when the MDX service is not registered', async () => {
    mdxAvailable = false;

    const manifests = await createAccess().list({ withStoryIds: false });

    expect(manifests.docsManifest).toEqual({
      v: 1,
      docs: { 'guide--docs': { id: 'guide--docs', name: 'Guide', title: 'guide' } },
    });
  });

  it('omits the docs manifest, and the MDX load, when there are no standalone docs', async () => {
    index = {
      v: 5,
      entries: { 'alpha--primary': fullIndex.entries['alpha--primary'] },
    };

    const manifests = await createAccess().list({ withStoryIds: false });

    expect(manifests.docsManifest).toBeUndefined();
    expect(mdxForAllComponents).not.toHaveBeenCalled();
  });
});

describe('createServiceDocsAccess resolve', () => {
  it('assembles a component from docgen, story docs, and attached MDX', async () => {
    const entry = await createAccess().resolve('alpha');

    expect(entry).toMatchObject({
      kind: 'component',
      component: {
        id: 'alpha',
        name: 'Alpha',
        import: "import { Alpha } from './alpha'",
        stories: [
          { id: 'alpha--primary', name: 'Primary', snippet: '<Alpha />' },
          { id: 'alpha--secondary', name: 'Secondary' },
        ],
        docs: { 'alpha--docs': { id: 'alpha--docs', content: '# Alpha' } },
      },
    });
    expect(docgen).toHaveBeenCalledWith({ id: 'alpha' });
    expect(storyDocs).toHaveBeenCalledWith({ id: 'alpha', scope: 'manifest' });
    expect(mdxForAllComponents).not.toHaveBeenCalled();
  });

  it('resolves a component at basic detail without its attached MDX', async () => {
    const entry = await createAccess().resolve('alpha', { detail: 'basic' });

    expect(entry).toMatchObject({ kind: 'component', component: { id: 'alpha', name: 'Alpha' } });
    expect(entry?.kind === 'component' && entry.component.docs).toBeUndefined();
    expect(docgen).toHaveBeenCalledWith({ id: 'alpha', detail: 'basic' });
    expect(mdxForComponent).not.toHaveBeenCalled();
  });

  it('resolves a component whose payloads are absent, falling back to the id', async () => {
    const entry = await createAccess().resolve('only-docs');

    expect(entry).toMatchObject({
      kind: 'component',
      component: {
        id: 'only-docs',
        name: 'only-docs',
        docs: { 'only-docs--docs': { id: 'only-docs--docs', content: '# Only' } },
      },
    });
  });

  it('resolves a standalone docs entry', async () => {
    const entry = await createAccess().resolve('guide--docs');

    expect(entry).toEqual({
      kind: 'doc',
      doc: {
        id: 'guide--docs',
        name: 'Guide',
        title: 'Getting started',
        content: '# Guide',
        summary: 'Intro',
      },
    });
  });

  it('returns undefined for ids the index does not know, without loading a payload', async () => {
    await expect(createAccess().resolve('nope')).resolves.toBeUndefined();
    expect(docgen).not.toHaveBeenCalled();
    expect(storyDocs).not.toHaveBeenCalled();
    expect(mdxForComponent).not.toHaveBeenCalled();
  });

  it('returns undefined for a standalone doc whose MDX service is not registered', async () => {
    mdxAvailable = false;

    await expect(createAccess().resolve('guide--docs')).resolves.toBeUndefined();
  });
});

describe('a story without the manifest tag, read from the registered services', () => {
  const primary = { id: 'button--primary', name: 'Primary', snippet: '<Button />' };
  const dark = { id: 'button--dark', name: 'Dark', snippet: '<Button dark />' };
  const storyIndex: StoryIndex = {
    v: 5,
    entries: {
      [primary.id]: { ...storyEntry(primary.id, 'Primary', [Tag.MANIFEST]), title: 'Button' },
      [dark.id]: { ...storyEntry(dark.id, 'Dark', ['dev', 'test']), title: 'Button' },
    },
  };

  afterEach(() => clearRegistry());

  const toolset = () => {
    const getIndex = async () => storyIndex;
    registerDocgenService({
      getIndex,
      docgenProvider: async () => ({
        id: 'button',
        name: 'Button',
        path: './button.tsx',
        jsDocTags: {},
      }),
    });
    registerStoryDocsService({
      getIndex,
      storyDocsProvider: async () => ({
        id: 'button',
        name: 'Button',
        path: './button.stories.tsx',
        stories: { [primary.id]: primary, [dark.id]: dark },
      }),
    });
    return createDocsToolset({
      docsAccess: createServiceDocsAccess({
        getService: getRegisteredService as ToolsetGetService,
      }),
    });
  };

  it.each(['cli', 'mcp'] as const)('is not shown through %s', async (transport) => {
    const docs = toolset();
    const ctx: ToolsetCtx = { transport, getService: () => ({}) as never };

    const shown = await docs.methods.show.handler({ id: 'button' }, ctx);
    expect(shown.markdown).toContain('Primary');
    expect(shown.markdown).not.toContain('Dark');
    const listed = await docs.methods.list.handler({ withStoryIds: true });
    expect(listed.markdown).not.toContain(dark.id);
    const story = await docs.methods.showStory.handler({ storyId: dark.id }, ctx);
    expect(story.markdown).not.toContain('<Button dark />');
  });

  it('is still read by the Storybook UI', async () => {
    toolset();
    const storyDocs = getRegisteredService('core/story-docs', { internal: true });

    expect(
      (await storyDocs.queries.storyDocs.loaded({ id: 'button', scope: 'all' }))?.stories
    ).toEqual({ [primary.id]: primary, [dark.id]: dark });
  });
});

describe('a story, read from the registered services', () => {
  const primary = { id: 'button--primary', name: 'Primary', snippet: '<Button />' };
  const index: StoryIndex = {
    v: 5,
    entries: {
      [primary.id]: { ...storyEntry(primary.id, 'Primary', [Tag.MANIFEST]), title: 'Button' },
    },
  };
  const ctx: ToolsetCtx = { transport: 'cli', getService: () => ({}) as never };

  afterEach(() => clearRegistry());

  const setup = () => {
    const getIndex = async () => index;
    const docgenProvider = vi.fn(async ({ detail }: { detail?: DocgenDetail }) => ({
      id: 'button',
      name: 'Button',
      path: './button.tsx',
      description: 'A button',
      jsDocTags: {},
      ...(detail === 'basic' ? {} : { reactComponentMeta: { props: { label: {} } } }),
    }));
    registerDocgenService({ getIndex, docgenProvider });
    registerStoryDocsService({
      getIndex,
      storyDocsProvider: async () => ({
        id: 'button',
        name: 'Button',
        path: './button.stories.tsx',
        import: "import { Button } from './button'",
        stories: { [primary.id]: primary },
      }),
    });
    const docs = createDocsToolset({
      docsAccess: createLocalDocsAccess({ getManifests: async () => ({}) }),
    });
    return { docs, docgenProvider };
  };

  const markdown =
    "# Button - Primary\n\n```\nimport { Button } from './button'\n\n<Button />\n```";
  const markdownOnly: ToolsetCtx = { ...ctx, markdownOnly: true };

  it('extracts basic docgen for a caller that reads only the Markdown', async () => {
    const { docs, docgenProvider } = setup();

    const story = await docs.methods.showStory.handler({ storyId: primary.id }, markdownOnly);

    expect(story.markdown).toBe(markdown);
    expect(docgenProvider.mock.calls.map(([input]) => input.detail)).toEqual(['basic']);
  });

  it('extracts full docgen for a caller that reads the data, such as `--json`', async () => {
    const { docs, docgenProvider } = setup();

    const story = await docs.methods.showStory.handler({ storyId: primary.id }, ctx);

    expect(story.markdown).toBe(markdown);
    expect(story.data.entry).toMatchObject({
      component: { reactComponentMeta: { props: { label: {} } } },
    });
    expect(docgenProvider.mock.calls.map(([input]) => input.detail)).toEqual(['full']);
  });

  it('gives the data the same whether or not basic docgen was extracted first', async () => {
    const { docs } = setup();
    await docs.methods.showStory.handler({ storyId: primary.id }, markdownOnly);

    const after = await docs.methods.showStory.handler({ storyId: primary.id }, ctx);
    clearRegistry();
    const fresh = await setup().docs.methods.showStory.handler({ storyId: primary.id }, ctx);

    expect(after.data).toEqual(fresh.data);
  });
});
