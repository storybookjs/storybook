// Tests the eager forward-walk performed by DependencyGraphBuilder.
// We stub readFile + ChangeDetectionResolverFactory, and drive the walker via a real
// ParserRegistry that dispatches to an in-memory test parser — no oxc parsing needed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readFile } from 'node:fs/promises';

import { logger } from 'storybook/internal/node-logger';

import { mdxImportParser, oxcImportParser } from '../parser-registry/builtins.ts';
import { ParserRegistry } from '../parser-registry/parser-registry.ts';
import type { ImportEdge, ImportParser } from '../parser-registry/types.ts';
import { DependencyGraphBuilder } from './dependency-graph-builder.ts';
import { inMemoryProject } from './in-memory-project.test-helpers.ts';
import type { ChangeDetectionResolverFactory } from './resolver-factory.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

interface FakeWorld {
  /** Source files that exist (path -> content). Content is irrelevant — parser is stubbed. */
  files: Set<string>;
  /** Per-file outgoing edges, keyed by absolute path. */
  edges: Map<string, ImportEdge[]>;
  /** Per-(from, specifier) resolutions; absent → resolver returns null. */
  resolutions: Map<string, string | null>;
}

/**
 * Builds a real ParserRegistry with a single test parser that claims the extensions of the
 * built-in parsers. The parser returns per-file precomputed edges from the FakeWorld,
 * standing in for oxc/mdx parsing in these unit tests.
 */
function makeFakeRegistry(world: FakeWorld): ParserRegistry {
  const testParser: ImportParser = {
    extensions: [...oxcImportParser.extensions, ...mdxImportParser.extensions],
    parse: vi.fn(async ({ filePath }) => world.edges.get(filePath) ?? []),
  };
  return new ParserRegistry({
    defaultParsers: [],
    pluginParsers: [testParser],
  });
}

function makeFakeResolver(world: FakeWorld): ChangeDetectionResolverFactory {
  return {
    resolve: vi.fn(async (from: string, specifier: string) => {
      const key = `${from}::${specifier}`;
      return world.resolutions.has(key) ? world.resolutions.get(key)! : null;
    }),
  } as unknown as ChangeDetectionResolverFactory;
}

function setupFsReadOk(world: FakeWorld) {
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (!world.files.has(String(path))) {
      throw Object.assign(new Error(`ENOENT: ${String(path)}`), { code: 'ENOENT' });
    }
    return '';
  });
}

describe('DependencyGraphBuilder', () => {
  beforeEach(() => {
    vi.mocked(logger.debug).mockImplementation(() => undefined);
    vi.mocked(logger.warn).mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns empty results for an empty story list', async () => {
    const world: FakeWorld = { files: new Set(), edges: new Map(), resolutions: new Map() };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex, graph } = await builder.build([]);

    expect(reverseIndex.asMap().size).toBe(0);
    expect(graph.size).toBe(0);
  });

  it('records a story with no imports at depth 0 and adds nothing else', async () => {
    const story = '/repo/src/A.stories.tsx';
    const world: FakeWorld = {
      files: new Set([story]),
      edges: new Map([[story, []]]),
      resolutions: new Map(),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([story]);

    expect(reverseIndex.lookup(story).get(story)).toBe(0);
    expect(reverseIndex.asMap().size).toBe(1);
  });

  it('skips CSS imports (they are not walkable)', async () => {
    const story = '/repo/src/A.stories.tsx';
    const css = '/repo/src/styles.css';
    const world: FakeWorld = {
      files: new Set([story, css]),
      edges: new Map([
        [story, [{ specifier: './styles.css', kind: 'static', importedNames: null }]],
      ]),
      resolutions: new Map([[`${story}::./styles.css`, css]]),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([story]);

    // CSS resolved into scope so the reverse index DOES record it at depth 1, but the walk
    // does not recurse into it (no further calls to extractor on it). Verify only story root
    // and the css leaf appear.
    expect(reverseIndex.lookup(story).get(story)).toBe(0);
    // CSS may be present at depth 1 (resolved into scope). Either is fine for this test —
    // what matters is no transitive walk happened.
    expect(reverseIndex.asMap().size).toBeLessThanOrEqual(2);
  });

  it('records sibling JS dep at depth 1 when imported by story', async () => {
    const story = '/repo/src/A.stories.tsx';
    const sibling = '/repo/src/sibling.ts';
    const world: FakeWorld = {
      files: new Set([story, sibling]),
      edges: new Map([
        [story, [{ specifier: './sibling.ts', kind: 'static', importedNames: null }]],
        [sibling, []],
      ]),
      resolutions: new Map([[`${story}::./sibling.ts`, sibling]]),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([story]);

    expect(reverseIndex.lookup(sibling).get(story)).toBe(1);
  });

  it.each([
    { specifier: './Button.mjs', component: '/repo/src/Button.mts' },
    { specifier: './Button.cjs', component: '/repo/src/Button.cts' },
  ])('walks into $component reached through $specifier', async ({ specifier, component }) => {
    const story = '/repo/src/Button.stories.tsx';
    const helper = '/repo/src/helper.ts';
    const world: FakeWorld = {
      files: new Set([story, component, helper]),
      edges: new Map([
        [story, [{ specifier, kind: 'static', importedNames: null }]],
        [component, [{ specifier: './helper.ts', kind: 'static', importedNames: null }]],
        [helper, []],
      ]),
      resolutions: new Map([
        [`${story}::${specifier}`, component],
        [`${component}::./helper.ts`, helper],
      ]),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([story]);

    expect(reverseIndex.lookup(component).get(story)).toBe(1);
    expect(reverseIndex.lookup(helper).get(story)).toBe(2);
  });

  it('walks into a workspace package (resolved into a workspaceRoot)', async () => {
    const story = '/repo/src/A.stories.tsx';
    const wsMain = '/repo/packages/lib/src/index.ts';
    const world: FakeWorld = {
      files: new Set([story, wsMain]),
      edges: new Map([
        [story, [{ specifier: '@scope/lib', kind: 'static', importedNames: null }]],
        [wsMain, []],
      ]),
      resolutions: new Map([[`${story}::@scope/lib`, wsMain]]),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(['/repo/packages/lib']),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([story]);

    expect(reverseIndex.lookup(wsMain).get(story)).toBe(1);
  });

  it('does NOT walk into a regular node_modules package (resolved outside scope)', async () => {
    const story = '/repo/src/A.stories.tsx';
    const npmMain = '/repo/node_modules/lodash/index.js';
    const npmTransitive = '/repo/node_modules/lodash/util.js';
    const registry = makeFakeRegistry({
      files: new Set(),
      edges: new Map([
        [story, [{ specifier: 'lodash', kind: 'static', importedNames: null }]],
        [npmMain, [{ specifier: './util', kind: 'static', importedNames: null }]],
      ]),
      resolutions: new Map(),
    });
    const resolver = {
      resolve: vi.fn(async (from: string, spec: string) => {
        if (from === story && spec === 'lodash') {
          return npmMain;
        }
        if (from === npmMain && spec === './util') {
          return npmTransitive;
        }
        return null;
      }),
    } as unknown as ChangeDetectionResolverFactory;
    setupFsReadOk({
      files: new Set([story, npmMain, npmTransitive]),
      edges: new Map(),
      resolutions: new Map(),
    });
    const builder = new DependencyGraphBuilder({
      registry,
      resolver,
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([story]);

    // npmMain resolved out of scope — neither it nor its transitive dep should appear.
    expect(reverseIndex.asMap().has(npmMain)).toBe(false);
    expect(reverseIndex.asMap().has(npmTransitive)).toBe(false);
  });

  it('records two stories importing the same shared dep with their independent depths', async () => {
    const a = '/repo/src/A.stories.tsx';
    const b = '/repo/src/B.stories.tsx';
    const intermediate = '/repo/src/intermediate.ts';
    const shared = '/repo/src/shared.ts';
    const world: FakeWorld = {
      files: new Set([a, b, intermediate, shared]),
      edges: new Map([
        [a, [{ specifier: './shared.ts', kind: 'static', importedNames: null }]],
        [b, [{ specifier: './intermediate.ts', kind: 'static', importedNames: null }]],
        [intermediate, [{ specifier: './shared.ts', kind: 'static', importedNames: null }]],
        [shared, []],
      ]),
      resolutions: new Map([
        [`${a}::./shared.ts`, shared],
        [`${b}::./intermediate.ts`, intermediate],
        [`${intermediate}::./shared.ts`, shared],
      ]),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([a, b]);

    const inner = reverseIndex.lookup(shared);
    expect(inner.get(a)).toBe(1);
    expect(inner.get(b)).toBe(2);
  });

  it('skips one specifier that fails to resolve but records the other edges from the same file', async () => {
    const story = '/repo/src/A.stories.tsx';
    const ok = '/repo/src/ok.ts';
    const world: FakeWorld = {
      files: new Set([story, ok]),
      edges: new Map([
        [
          story,
          [
            { specifier: './missing', kind: 'static', importedNames: null },
            { specifier: './ok.ts', kind: 'static', importedNames: null },
          ],
        ],
        [ok, []],
      ]),
      // Only the ./ok.ts specifier resolves; ./missing has no entry => null.
      resolutions: new Map([[`${story}::./ok.ts`, ok]]),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    const { reverseIndex } = await builder.build([story]);

    expect(reverseIndex.lookup(ok).get(story)).toBe(1);
  });

  it('resolves each shared module exactly once regardless of how many stories reach it', async () => {
    const storyA = '/repo/src/A.stories.tsx';
    const storyB = '/repo/src/B.stories.tsx';
    const shared = '/repo/src/shared.ts';
    const world: FakeWorld = {
      files: new Set([storyA, storyB, shared]),
      edges: new Map([
        [storyA, [{ specifier: './shared.ts', kind: 'static', importedNames: null }]],
        [storyB, [{ specifier: './shared.ts', kind: 'static', importedNames: null }]],
        [shared, [{ specifier: './nothing.ts', kind: 'static', importedNames: null }]],
      ]),
      resolutions: new Map([
        [`${storyA}::./shared.ts`, shared],
        [`${storyB}::./shared.ts`, shared],
        // shared's outgoing edge fails to resolve — we only care that resolver is called once
        // for shared, not once per story walk that reaches it.
      ]),
    };
    setupFsReadOk(world);
    const resolver = makeFakeResolver(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver,
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    await builder.build([storyA, storyB]);

    // Without the resolve cache, `shared.ts`'s single outgoing edge would be resolved twice
    // (once per story walk that visits it). With the cache, it is resolved exactly once.
    const sharedEdgeResolves = vi
      .mocked(resolver.resolve)
      .mock.calls.filter(([from]) => from === shared);
    expect(sharedEdgeResolves).toHaveLength(1);
  });

  it('emits a debug log line on completion', async () => {
    const story = '/repo/src/A.stories.tsx';
    const world: FakeWorld = {
      files: new Set([story]),
      edges: new Map([[story, []]]),
      resolutions: new Map(),
    };
    setupFsReadOk(world);
    const builder = new DependencyGraphBuilder({
      registry: makeFakeRegistry(world),
      resolver: makeFakeResolver(world),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
    });

    await builder.build([story]);

    expect(vi.mocked(logger.debug)).toHaveBeenCalledWith(
      expect.stringContaining('Change detection graph built:')
    );
  });
});

describe('DependencyGraphBuilder — imports through a barrel', () => {
  const story = '/repo/src/A.stories.tsx';
  const barrel = '/repo/src/ui/index.ts';
  const button = '/repo/src/ui/Button.tsx';
  const card = '/repo/src/ui/Card.tsx';
  const ui = {
    [barrel]: `export { Button } from './Button.tsx';\nexport { Card } from './Card.tsx';`,
    [button]: `export const Button = () => null;`,
    [card]: `export const Card = () => null;`,
  };

  async function storiesByFile(files: Record<string, string>, previewFile?: string) {
    const { reverseIndex } = await inMemoryProject(files, previewFile).coldBuild();
    return Object.fromEntries(
      Array.from(reverseIndex.asMap(), ([file, stories]) => [file, Object.fromEntries(stories)])
    );
  }

  it('reaches the source of the imported name and the barrel, not the other re-exports', async () => {
    expect(
      await storiesByFile({ ...ui, [story]: `import { Button } from './ui/index.ts';` })
    ).toEqual({
      [story]: { [story]: 0 },
      [barrel]: { [story]: 1 },
      [button]: { [story]: 1 },
    });
  });

  it.each([
    ['a name that cannot be followed', `import { Missing } from './ui/index.ts';`],
    ['a namespace import', `import * as ui from './ui/index.ts';`],
    ['a side-effect import', `import './ui/index.ts';`],
    ['a dynamic import', `const ui = import('./ui/index.ts');`],
    ['`require()`', `const ui = require('./ui/index.ts');`],
  ])('reaches everything the barrel re-exports with %s', async (_, source) => {
    expect(await storiesByFile({ ...ui, [story]: source })).toEqual({
      [story]: { [story]: 0 },
      [barrel]: { [story]: 1 },
      [button]: { [story]: 2 },
      [card]: { [story]: 2 },
    });
  });

  it('reaches the file that declares a name behind `export *`, not its siblings', async () => {
    expect(
      await storiesByFile({
        ...ui,
        [barrel]: `export * from './Button.tsx';\nexport * from './Card.tsx';`,
        [story]: `import { Card } from './ui/index.ts';`,
      })
    ).toEqual({
      [story]: { [story]: 0 },
      [barrel]: { [story]: 1 },
      [card]: { [story]: 1 },
    });
  });

  it('enters a file that is imported for a name it declares', async () => {
    const icon = '/repo/src/ui/Icon.tsx';

    expect(
      await storiesByFile({
        [story]: `import { Button } from './ui/Button.tsx';`,
        [button]: `import { Icon } from './Icon.tsx';\nexport const Button = () => Icon;`,
        [icon]: `export const Icon = () => null;`,
      })
    ).toEqual({
      [story]: { [story]: 0 },
      [button]: { [story]: 1 },
      [icon]: { [story]: 2 },
    });
  });

  it('reaches what the barrel imports for itself', async () => {
    const reset = '/repo/src/ui/reset.ts';
    const theme = '/repo/src/ui/theme.ts';

    expect(
      await storiesByFile({
        ...ui,
        [barrel]: `import './reset.ts';\nimport { theme } from './theme.ts';\nexport { Button } from './Button.tsx';\nexport { Card } from './Card.tsx';\nexport const themed = theme;`,
        [reset]: ``,
        [theme]: `export const theme = {};`,
        [story]: `import { Button } from './ui/index.ts';`,
      })
    ).toEqual({
      [story]: { [story]: 0 },
      [barrel]: { [story]: 1 },
      [button]: { [story]: 1 },
      [reset]: { [story]: 2 },
      [theme]: { [story]: 2 },
    });
  });

  it('reaches every re-export once another file imports the whole barrel', async () => {
    const helper = '/repo/src/helper.ts';

    expect(
      await storiesByFile({
        ...ui,
        [story]: `import { Button } from './ui/index.ts';\nimport './helper.ts';`,
        [helper]: `import * as ui from './ui/index.ts';`,
      })
    ).toEqual({
      [story]: { [story]: 0 },
      [barrel]: { [story]: 1 },
      [button]: { [story]: 1 },
      [helper]: { [story]: 1 },
      [card]: { [story]: 3 },
    });
  });

  it('records the preview file without reaching what it imports', async () => {
    const preview = '/repo/.storybook/preview.tsx';
    const addon = '/repo/src/addon.ts';
    const otherStory = '/repo/src/B.stories.tsx';

    expect(
      await storiesByFile(
        {
          ...ui,
          [preview]: `import './../src/addon.ts';\nimport { Card } from '../src/ui/Card.tsx';\nexport default { decorators: [Card] };`,
          [addon]: ``,
          [story]: `import preview from '../.storybook/preview.tsx';\nimport { Button } from './ui/Button.tsx';`,
          [otherStory]: `import preview from '../.storybook/preview.tsx';\nimport './addon.ts';`,
        },
        preview
      )
    ).toEqual({
      [story]: { [story]: 0 },
      [otherStory]: { [otherStory]: 0 },
      [preview]: { [story]: 1, [otherStory]: 1 },
      [button]: { [story]: 1 },
      [addon]: { [otherStory]: 1 },
    });
  });
});
