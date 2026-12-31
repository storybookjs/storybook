// Covers the IncrementalPatcher behaviour for add/change/unlink events.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readFile } from 'node:fs/promises';

import { logger } from 'storybook/internal/node-logger';

import { ParserRegistry } from '../parser-registry/parser-registry.ts';
import type { ImportEdge, ImportParser } from '../parser-registry/types.ts';
import { inMemoryProject } from './in-memory-project.test-helpers.ts';
import { IncrementalPatcher } from './incremental-patcher.ts';
import type { ChangeDetectionResolverFactory } from './resolver-factory.ts';
import { ReverseIndexImpl } from './reverse-index.ts';
import type { DependencyGraph, FileDependencies } from './types.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

const importing = (...files: string[]): FileDependencies => ({
  imports: new Map(files.map((file) => [file, 'all'])),
  reExports: new Map(),
});

interface PatcherWorld {
  edges: Map<string, ImportEdge[]>;
  resolutions: Map<string, string | null>;
}

interface TestRegistry {
  registry: ParserRegistry;
  parseSpy: ReturnType<typeof vi.fn>;
}

/**
 * Build a real ParserRegistry with a single test parser that reads precomputed edges out
 * of the PatcherWorld. Exposes the parse spy so tests can assert how many times a path
 * was dispatched to the parser.
 */
function makeRegistry(world: PatcherWorld): TestRegistry {
  const parseSpy = vi.fn(async ({ filePath }: { filePath: string }) => {
    return world.edges.get(filePath) ?? [];
  });
  const testParser: ImportParser = {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mdx'],
    parse: parseSpy,
  };
  const registry = new ParserRegistry({
    defaultParsers: [],
    pluginParsers: [testParser],
  });
  return { registry, parseSpy };
}

function makeResolver(world: PatcherWorld): ChangeDetectionResolverFactory {
  return {
    resolve: vi.fn(async (from: string, specifier: string) => {
      const key = `${from}::${specifier}`;
      return world.resolutions.has(key) ? world.resolutions.get(key)! : null;
    }),
  } as unknown as ChangeDetectionResolverFactory;
}

function setupReadFile() {
  vi.mocked(readFile).mockImplementation(async () => '');
}

function buildPatcher(opts: {
  reverseIndex?: ReverseIndexImpl;
  graph?: DependencyGraph;
  storyFiles?: Set<string>;
  world: PatcherWorld;
}): {
  patcher: IncrementalPatcher;
  reverseIndex: ReverseIndexImpl;
  graph: DependencyGraph;
  parseSpy: ReturnType<typeof vi.fn>;
} {
  const reverseIndex = opts.reverseIndex ?? new ReverseIndexImpl();
  const graph = opts.graph ?? new Map();
  const storyFiles = opts.storyFiles ?? new Set<string>();
  const { registry, parseSpy } = makeRegistry(opts.world);
  const resolver = makeResolver(opts.world);
  const patcher = new IncrementalPatcher({
    reverseIndex,
    graph,
    registry,
    resolver,
    workspaceRoots: new Set(),
    projectRoot: '/repo',
    isStoryFile: (path: string) => storyFiles.has(path),
  });
  return { patcher, reverseIndex, graph, parseSpy };
}

describe('IncrementalPatcher', () => {
  beforeEach(() => {
    setupReadFile();
    vi.mocked(logger.debug).mockImplementation(() => undefined);
    vi.mocked(logger.warn).mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('treats a `change` event for an unknown non-story file as a no-op', async () => {
    const { patcher, reverseIndex, graph, parseSpy } = buildPatcher({
      world: { edges: new Map(), resolutions: new Map() },
    });

    await patcher.patch({ kind: 'change', path: '/repo/src/unknown.ts' });

    // No dependents in reverseIndex, not a story file — nothing to re-walk.
    expect(reverseIndex.asMap().size).toBe(0);
    expect(parseSpy).not.toHaveBeenCalled();
    expect(graph.has('/repo/src/unknown.ts')).toBe(false);
  });

  it('re-walks a story root on `change`, updating depths', async () => {
    const story = '/repo/src/A.stories.tsx';
    const dep = '/repo/src/dep.ts';
    const world: PatcherWorld = {
      edges: new Map([
        [story, [{ specifier: './dep.ts', kind: 'static', importedNames: null }]],
        [dep, []],
      ]),
      resolutions: new Map([[`${story}::./dep.ts`, dep]]),
    };
    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    const { patcher, reverseIndex } = buildPatcher({
      world,
      reverseIndex: initialIndex,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'change', path: story });

    expect(reverseIndex.lookup(dep).get(story)).toBe(1);
  });

  it('removes (oldDep, story) edges when an import disappears on `change`', async () => {
    const story = '/repo/src/A.stories.tsx';
    const oldDep = '/repo/src/old.ts';
    const newDep = '/repo/src/new.ts';
    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    initialIndex.record(oldDep, story, 1);
    const initialGraph: DependencyGraph = new Map([[story, importing(oldDep)]]);
    const world: PatcherWorld = {
      edges: new Map([
        [story, [{ specifier: './new.ts', kind: 'static', importedNames: null }]],
        [newDep, []],
      ]),
      resolutions: new Map([[`${story}::./new.ts`, newDep]]),
    };
    const { patcher, reverseIndex } = buildPatcher({
      world,
      reverseIndex: initialIndex,
      graph: initialGraph,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'change', path: story });

    expect(reverseIndex.asMap().has(oldDep)).toBe(false);
    expect(reverseIndex.lookup(newDep).get(story)).toBe(1);
  });

  it('adds NEW edges with the correct depth on `change`', async () => {
    const story = '/repo/src/A.stories.tsx';
    const newDep = '/repo/src/added.ts';
    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    const initialGraph: DependencyGraph = new Map([[story, importing()]]);
    const world: PatcherWorld = {
      edges: new Map([
        [story, [{ specifier: './added.ts', kind: 'static', importedNames: null }]],
        [newDep, []],
      ]),
      resolutions: new Map([[`${story}::./added.ts`, newDep]]),
    };
    const { patcher, reverseIndex } = buildPatcher({
      world,
      reverseIndex: initialIndex,
      graph: initialGraph,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'change', path: story });

    expect(reverseIndex.lookup(newDep).get(story)).toBe(1);
  });

  it('removes a story root on `unlink` and clears its reverse-index contribution', async () => {
    const story = '/repo/src/A.stories.tsx';
    const dep = '/repo/src/dep.ts';
    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    initialIndex.record(dep, story, 1);
    const initialGraph: DependencyGraph = new Map([[story, importing(dep)]]);
    const { patcher, reverseIndex, graph } = buildPatcher({
      world: { edges: new Map(), resolutions: new Map() },
      reverseIndex: initialIndex,
      graph: initialGraph,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'unlink', path: story });

    expect(reverseIndex.asMap().has(dep)).toBe(false);
    expect(reverseIndex.asMap().has(story)).toBe(false);
    expect(graph.has(story)).toBe(false);
  });

  it('on `unlink` of a non-story dep, re-walks every story that previously reached it', async () => {
    const story = '/repo/src/A.stories.tsx';
    const dep = '/repo/src/dep.ts';
    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    initialIndex.record(dep, story, 1);
    const initialGraph: DependencyGraph = new Map([
      [story, importing(dep)],
      [dep, importing()],
    ]);
    const world: PatcherWorld = {
      edges: new Map([[story, []]]),
      resolutions: new Map(),
    };
    const { patcher, reverseIndex } = buildPatcher({
      world,
      reverseIndex: initialIndex,
      graph: initialGraph,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'unlink', path: dep });

    // dep removed from index; story re-walked with no deps so only story@0 remains.
    expect(reverseIndex.asMap().has(dep)).toBe(false);
    expect(reverseIndex.lookup(story).get(story)).toBe(0);
  });

  it('runs a full breadth-first-search walk for an `add` event for a new story root', async () => {
    const story = '/repo/src/New.stories.tsx';
    const dep = '/repo/src/dep.ts';
    const world: PatcherWorld = {
      edges: new Map([
        [story, [{ specifier: './dep.ts', kind: 'static', importedNames: null }]],
        [dep, []],
      ]),
      resolutions: new Map([[`${story}::./dep.ts`, dep]]),
    };
    const { patcher, reverseIndex } = buildPatcher({
      world,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'add', path: story });

    expect(reverseIndex.lookup(story).get(story)).toBe(0);
    expect(reverseIndex.lookup(dep).get(story)).toBe(1);
  });

  it('skips re-walk on `change` when dep set is unchanged (comment-only edit)', async () => {
    const story = '/repo/src/A.stories.tsx';
    const dep = '/repo/src/shared.ts';

    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    initialIndex.record(dep, story, 1);
    const initialGraph: DependencyGraph = new Map([
      [story, importing(dep)],
      [dep, importing()],
    ]);

    // dep changes but its import list stays empty (comment-only edit)
    const world: PatcherWorld = {
      edges: new Map([[dep, []]]),
      resolutions: new Map(),
    };
    const { patcher, reverseIndex, parseSpy } = buildPatcher({
      world,
      reverseIndex: initialIndex,
      graph: initialGraph,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'change', path: dep });

    // story must NOT be re-walked — graph and index are still accurate
    const storyCalls = parseSpy.mock.calls.filter((c) => c[0].filePath === story);
    expect(storyCalls.length).toBe(0);
    expect(reverseIndex.asMap()).toEqual(
      new Map([
        [story, new Map([[story, 0]])],
        [dep, new Map([[story, 1]])],
      ])
    );
  });

  it('treats `add` for a non-story file as a no-op', async () => {
    const file = '/repo/src/loose.ts';
    const world: PatcherWorld = { edges: new Map(), resolutions: new Map() };
    const { patcher, reverseIndex, parseSpy } = buildPatcher({
      world,
      storyFiles: new Set(),
    });

    await patcher.patch({ kind: 'add', path: file });

    expect(reverseIndex.asMap().size).toBe(0);
    expect(parseSpy).not.toHaveBeenCalled();
  });

  it('reports an unlink of a file the graph never saw as leaving the index unchanged', async () => {
    const { patcher, reverseIndex } = buildPatcher({
      world: { edges: new Map(), resolutions: new Map() },
    });

    await patcher.patch({ kind: 'unlink', path: '/repo/notes.md' });

    expect(reverseIndex.asMap().size).toBe(0);
  });

  it('unlink prunes reverseIndex for a story path even when not in current storyFiles', async () => {
    // refreshStoryFiles removes the story from the story set before the unlink event fires, so
    // `isStoryFile(path)` is already false when the unlink is handled.
    const story = '/repo/src/A.stories.tsx';
    const dep = '/repo/src/dep.ts';

    const reverseIndex = new ReverseIndexImpl();
    reverseIndex.record(story, story, 0);
    reverseIndex.record(dep, story, 1);
    const graph: DependencyGraph = new Map([[story, importing(dep)]]);

    // storyFiles is EMPTY — simulates refreshStoryFiles already removed the story
    const { patcher } = buildPatcher({
      world: { edges: new Map(), resolutions: new Map() },
      reverseIndex,
      graph,
      storyFiles: new Set(),
    });

    await patcher.patch({ kind: 'unlink', path: story });

    expect(reverseIndex.asMap().has(story)).toBe(false);
    expect(reverseIndex.asMap().has(dep)).toBe(false);
    expect(graph.has(story)).toBe(false);
  });

  it('walkStory invalidates story cache so stale deps are not re-added after re-walk', async () => {
    // Regression: when a dep file changes and its story is re-walked, the cache held a
    // stale entry for the story (from the cold-start build). Without cache.invalidate(storyRoot)
    // in walkStory, walkFromStory would read the stale cached result and silently re-add the
    // removed dep back into the graph / reverseIndex.
    const story = '/repo/src/A.stories.tsx';
    const dep = '/repo/src/dep.ts';
    const extra = '/repo/src/extra.ts';
    const dep2 = '/repo/src/dep2.ts';

    const world: PatcherWorld = {
      edges: new Map([
        [story, [{ specifier: './dep.ts', kind: 'static', importedNames: null }]],
        [dep, [{ specifier: './extra.ts', kind: 'static', importedNames: null }]],
        [extra, []],
      ]),
      resolutions: new Map([
        [`${story}::./dep.ts`, dep],
        [`${dep}::./extra.ts`, extra],
      ]),
    };

    const { patcher, reverseIndex } = buildPatcher({
      world,
      storyFiles: new Set([story]),
    });

    // Seed the cache: walk the story once to populate cache entries for story and dep.
    await patcher.patch({ kind: 'add', path: story });
    expect(reverseIndex.lookup(dep).get(story)).toBe(1);

    // Mutate world: story no longer imports dep.
    world.edges.set(story, []);

    // Mutate world: dep gains a new import so the setsEqual check does not short-circuit.
    world.edges.set(dep, [
      { specifier: './extra.ts', kind: 'static', importedNames: null },
      { specifier: './dep2.ts', kind: 'static', importedNames: null },
    ]);
    world.resolutions.set(`${dep}::./dep2.ts`, dep2);

    // A change on dep triggers re-walk of every story that depends on it (= our story).
    await patcher.patch({ kind: 'change', path: dep });

    // story cache was invalidated before re-walk → story resolves to [] → dep pruned.
    expect(reverseIndex.lookup(dep).size).toBe(0);
    expect(reverseIndex.lookup(story).get(story)).toBe(0);
  });

  it('parses the story root exactly once when the graph entry is absent (no diff-check path)', async () => {
    // graph is empty so graph.get(path) === undefined → skip the resolveOnce diff-check
    // → walkStory calls resolveOnce once → parseOnce called exactly once.
    const story = '/repo/src/A.stories.tsx';
    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    const world: PatcherWorld = {
      edges: new Map([[story, []]]),
      resolutions: new Map(),
    };
    const { patcher, parseSpy } = buildPatcher({
      world,
      reverseIndex: initialIndex,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'change', path: story });

    const calls = parseSpy.mock.calls.filter((c) => c[0].filePath === story);
    expect(calls.length).toBe(1);
  });

  it('unlink of a dep clears the dep from the graph and from the story reverse-index, not just from the index edges', async () => {
    // Models the stale-cache regression: story → dep is seeded into graph + reverseIndex at
    // cold-start. Without importer invalidation on unlink, walkFromStory re-uses the cached
    // resolveCache entry for `story` (which still lists `dep`), silently re-adding dep to
    // the graph and leaving reverseIndex.lookup(dep) non-empty.
    const story = '/repo/src/A.stories.tsx';
    const dep = '/repo/src/dep.ts';

    const initialIndex = new ReverseIndexImpl();
    initialIndex.record(story, story, 0);
    initialIndex.record(dep, story, 1);
    const initialGraph: DependencyGraph = new Map([
      [story, importing(dep)],
      [dep, importing()],
    ]);

    // After unlink, the story no longer imports dep.
    const world: PatcherWorld = {
      edges: new Map([[story, []]]),
      resolutions: new Map(),
    };
    const { patcher, reverseIndex, graph } = buildPatcher({
      world,
      reverseIndex: initialIndex,
      graph: initialGraph,
      storyFiles: new Set([story]),
    });

    await patcher.patch({ kind: 'unlink', path: dep });

    expect(reverseIndex.lookup(dep).size).toBe(0);
    expect(graph.has(dep)).toBe(false);
    // The story itself still exists at depth 0; dep is no longer reachable from it.
    expect(reverseIndex.lookup(story).get(story)).toBe(0);
  });
});

describe('IncrementalPatcher — agreement with a cold build', () => {
  const buttonStory = '/repo/src/Button.stories.tsx';
  const cardStory = '/repo/src/Card.stories.tsx';
  const panel = '/repo/src/Panel.tsx';
  const barrel = '/repo/src/ui/index.ts';
  const button = '/repo/src/ui/Button.tsx';
  const card = '/repo/src/ui/Card.tsx';
  const icon = '/repo/src/ui/Icon.tsx';
  const extras = '/repo/src/ui/extras.ts';
  const cards = '/repo/src/ui/cards.ts';
  const files = {
    [buttonStory]: `import './Panel.tsx';`,
    [panel]: `import { Button } from './ui/index.ts';`,
    [cardStory]: `import { Card } from './ui/index.ts';`,
    [barrel]: [
      `export * from './extras.ts';`,
      `export * from './cards.ts';`,
      `export { Button } from './Button.tsx';`,
    ].join('\n'),
    [cards]: `export { Card } from './Card.tsx';`,
    [button]: `export const Button = () => null;`,
    [card]: `export const Card = () => null;`,
    [icon]: `export const Icon = () => null;`,
    [extras]: ``,
  };

  beforeEach(() => {
    vi.mocked(logger.debug).mockImplementation(() => undefined);
  });

  async function patchedAndCold(changed: string, source: string) {
    const project = inMemoryProject(files);
    const { patcher, reverseIndex } = await project.coldBuild();
    project.write(changed, source);
    await patcher.patch({ kind: 'change', path: changed });
    return {
      patched: reverseIndex.asMap(),
      cold: (await project.coldBuild()).reverseIndex.asMap(),
    };
  }

  it('moves a story to the new source of a name when the barrel re-exports it from elsewhere', async () => {
    const { patched, cold } = await patchedAndCold(
      barrel,
      `export { Icon as Button } from './Icon.tsx';\nexport * from './cards.ts';`
    );

    expect(patched.get(icon)).toEqual(new Map([[buttonStory, 2]]));
    expect(patched.has(button)).toBe(false);
    expect(patched).toEqual(cold);
  });

  it('adds what a source file starts to import to the stories that render it', async () => {
    const { patched, cold } = await patchedAndCold(
      button,
      `import { Icon } from './Icon.tsx';\nexport const Button = () => Icon;`
    );

    expect(patched.get(icon)).toEqual(new Map([[buttonStory, 3]]));
    expect(patched).toEqual(cold);
  });

  it('follows a name through a source file that turns into a barrel', async () => {
    const { patched, cold } = await patchedAndCold(
      button,
      `export { Icon as Button } from './Icon.tsx';`
    );

    expect(patched.get(icon)).toEqual(new Map([[buttonStory, 2]]));
    expect(patched.get(button)).toEqual(new Map([[buttonStory, 2]]));
    expect(patched).toEqual(cold);
  });

  it('follows a name to a wildcard target that starts to re-export it', async () => {
    const { patched, cold } = await patchedAndCold(
      extras,
      `export { Icon as Card } from './Icon.tsx';`
    );

    expect(patched.get(icon)).toEqual(new Map([[cardStory, 1]]));
    expect(patched.has(card)).toBe(false);
    expect(patched).toEqual(cold);
  });

  it('follows a name to a wildcard target that starts to declare it', async () => {
    const { patched, cold } = await patchedAndCold(extras, `export const Card = () => null;`);

    expect(patched.get(extras)).toEqual(new Map([[cardStory, 1]]));
    expect(patched.has(card)).toBe(false);
    expect(patched).toEqual(cold);
  });

  it('keeps the index as it is when an edit leaves every dependency unchanged', async () => {
    const project = inMemoryProject(files);
    const { patcher, reverseIndex } = await project.coldBuild();
    const before = structuredClone(reverseIndex.asMap());
    vi.mocked(readFile).mockClear();
    project.write(barrel, `// a comment\n${files[barrel]}`);

    await patcher.patch({ kind: 'change', path: barrel });

    expect(reverseIndex.asMap()).toEqual(before);
    expect(vi.mocked(readFile).mock.calls.map(([path]) => path)).toEqual([barrel]);
  });

  it('keeps every story that imports the preview file related to it after the preview changes', async () => {
    const preview = '/repo/.storybook/preview.tsx';
    const project = inMemoryProject(
      {
        ...files,
        [preview]: `export default {};`,
        [cardStory]: `import preview from '../.storybook/preview.tsx';\nimport { Card } from './ui/index.ts';`,
      },
      preview
    );
    const { patcher, reverseIndex } = await project.coldBuild();
    project.write(preview, `import { Icon } from '../src/ui/Icon.tsx';\nexport default { Icon };`);

    await patcher.patch({ kind: 'change', path: preview });

    expect(reverseIndex.lookup(preview)).toEqual(new Map([[cardStory, 1]]));
    expect(reverseIndex.asMap().has(icon)).toBe(false);
    expect(reverseIndex.asMap()).toEqual((await project.coldBuild()).reverseIndex.asMap());
  });
});
