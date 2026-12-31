// Tests for ParseResolveCache focusing on the multi-hop barrel chain-following logic.
// Most tests stub the registry parser and parseBarrelInfo, and readFile returns empty strings so
// the stubs own all edge/barrel decisions. The last block parses with the built-in parser.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { readFile } from 'node:fs/promises';

import * as oxcParser from 'storybook/internal/oxc-parser';

import { builtinImportParsers } from '../parser-registry/builtins.ts';
import { ParserRegistry } from '../parser-registry/parser-registry.ts';
import type { ImportEdge, ImportParser } from '../parser-registry/types.ts';
import { ParseResolveCache } from './parse-resolve-cache.ts';
import type { ChangeDetectionResolverFactory } from './resolver-factory.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/oxc-parser', { spy: true });

type Resolutions = Map<string, string | null>;
type BarrelInfoMap = Map<string, Partial<oxcParser.BarrelInfo>>;
type EdgesMap = Map<string, ImportEdge[]>;

function makeRegistry(edges: EdgesMap): ParserRegistry {
  const parser: ImportParser = {
    extensions: ['.ts', '.tsx', '.js', '.jsx'],
    parse: vi.fn(async ({ filePath }) => edges.get(filePath) ?? []),
  };
  return new ParserRegistry({ defaultParsers: [], pluginParsers: [parser] });
}

function makeResolver(resolutions: Resolutions): ChangeDetectionResolverFactory {
  return {
    resolve: vi.fn(async (from: string, specifier: string, kind?: ImportEdge['kind']) => {
      const key = kind === 'require' ? `${from}::require(${specifier})` : `${from}::${specifier}`;
      return resolutions.has(key) ? resolutions.get(key)! : null;
    }),
  } as unknown as ChangeDetectionResolverFactory;
}

const logger = { debug: vi.fn(), warn: vi.fn() };

function makeCache(opts: {
  edges: EdgesMap;
  resolutions: Resolutions;
  barrelInfos: BarrelInfoMap;
  projectRoot?: string;
  workspaceRoots?: Set<string>;
  previewFile?: string;
}): ParseResolveCache {
  vi.mocked(readFile).mockImplementation(async () => '');
  vi.mocked(oxcParser.parseBarrelInfo).mockImplementation(async (filePath) => {
    return {
      named: new Map(),
      wildcards: [],
      declared: new Set(),
      ...opts.barrelInfos.get(filePath),
    };
  });
  return new ParseResolveCache({
    registry: makeRegistry(opts.edges),
    resolver: makeResolver(opts.resolutions),
    workspaceRoots: opts.workspaceRoots ?? new Set(),
    projectRoot: opts.projectRoot ?? '/repo',
    logger,
    previewFile: opts.previewFile,
  });
}

describe('ParseResolveCache — multi-hop barrel following', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('gives the source of a name the `all` scope and the barrels on its chain the `own-imports` scope', async () => {
    // Barrel A:  export { Link, LinkBase } from './Link'         ← named
    // Barrel B:  export * from './components/Link'              ← wildcard
    // Barrel C:  export { Link } from './Link.tsx'              ← named
    // Link.tsx:  defines Link (no re-exports)
    const barrelA = '/repo/lib/ui/index.ts';
    const barrelB = '/repo/lib/ui/Link/index.ts';
    const barrelC = '/repo/lib/ui/Link/components/Link/index.ts';
    const linkTsx = '/repo/lib/ui/Link/components/Link/Link.tsx';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['Link']), kind: 'static' }]],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrelA],
        [`${barrelA}::./Link`, barrelB],
        [`${barrelB}::./components/Link`, barrelC],
        [`${barrelC}::./Link.tsx`, linkTsx],
      ]),
      barrelInfos: new Map([
        [
          barrelA,
          {
            named: new Map([
              ['Link', { specifier: './Link', importedName: 'Link' }],
              ['LinkBase', { specifier: './Link', importedName: 'LinkBase' }],
            ]),
            wildcards: [],
          },
        ],
        [barrelB, { named: new Map(), wildcards: ['./components/Link'] }],
        [
          barrelC,
          {
            named: new Map([['Link', { specifier: './Link.tsx', importedName: 'Link' }]]),
            wildcards: [],
          },
        ],
        [linkTsx, { named: new Map(), wildcards: [] }],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(
      new Map([
        [barrelA, 'own-imports'],
        [barrelB, 'own-imports'],
        [barrelC, 'own-imports'],
        [linkTsx, 'all'],
      ])
    );
  });

  it('does not include LinkBase.tsx when story only imports Link', async () => {
    // Both symbols live in the same intermediate barrel B. Only Link is requested.
    const barrelA = '/repo/lib/ui/index.ts';
    const barrelB = '/repo/lib/ui/Link/index.ts';
    const linkTsx = '/repo/lib/ui/Link/Link.tsx';
    const linkBaseTsx = '/repo/lib/ui/Link/LinkBase.tsx';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['Link']), kind: 'static' }]],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrelA],
        [`${barrelA}::./Link`, barrelB],
        [`${barrelB}::./Link.tsx`, linkTsx],
        [`${barrelB}::./LinkBase.tsx`, linkBaseTsx],
      ]),
      barrelInfos: new Map([
        [
          barrelA,
          {
            named: new Map([
              ['Link', { specifier: './Link', importedName: 'Link' }],
              ['LinkBase', { specifier: './Link', importedName: 'LinkBase' }],
            ]),
            wildcards: [],
          },
        ],
        [
          barrelB,
          {
            named: new Map([
              ['Link', { specifier: './Link.tsx', importedName: 'Link' }],
              ['LinkBase', { specifier: './LinkBase.tsx', importedName: 'LinkBase' }],
            ]),
            wildcards: [],
          },
        ],
        [linkTsx, { named: new Map(), wildcards: [] }],
        [linkBaseTsx, { named: new Map(), wildcards: [] }],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports.has(linkTsx)).toBe(true);
    expect(deps.imports.has(linkBaseTsx)).toBe(false);
  });

  it('gives the barrel the `all` scope when a name is not found anywhere in the chain', async () => {
    const barrelA = '/repo/lib/ui/index.ts';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['NonExistent']), kind: 'static' }]],
      ]),
      resolutions: new Map([[`${story}::@ui`, barrelA]]),
      barrelInfos: new Map([
        [
          barrelA,
          {
            named: new Map([['Button', { specifier: './Button.tsx', importedName: 'Button' }]]),
            wildcards: [],
          },
        ],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(new Map([[barrelA, 'all']]));
  });

  it('handles cyclic barrel re-exports without infinite looping', async () => {
    const barrelA = '/repo/lib/a/index.ts';
    const barrelB = '/repo/lib/b/index.ts';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['Foo']), kind: 'static' }]],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrelA],
        [`${barrelA}::../b`, barrelB],
        [`${barrelB}::../a`, barrelA],
      ]),
      barrelInfos: new Map([
        [barrelA, { named: new Map(), wildcards: ['../b'] }],
        [barrelB, { named: new Map(), wildcards: ['../a'] }],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports.get(barrelA)).toBe('all');
  });

  it('resolves a name that the barrel re-exports as export type { ... }', async () => {
    // Barrel: export { Link } from './Link'; export type { ButtonType } from './types'
    // Story imports { Link, ButtonType } without the `type` keyword.
    // ButtonType must be followed to types.ts even though it's a type re-export.
    const barrel = '/repo/lib/ui/index.ts';
    const linkTsx = '/repo/lib/ui/Link.tsx';
    const typesTsx = '/repo/lib/ui/types.ts';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [
          story,
          [{ specifier: '@ui', importedNames: new Set(['Link', 'ButtonType']), kind: 'static' }],
        ],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrel],
        [`${barrel}::./Link.tsx`, linkTsx],
        [`${barrel}::./types.ts`, typesTsx],
      ]),
      barrelInfos: new Map([
        [
          barrel,
          {
            named: new Map([
              ['Link', { specifier: './Link.tsx', importedName: 'Link' }],
              // type re-export — parseBarrelInfo must include it
              ['ButtonType', { specifier: './types.ts', importedName: 'ButtonType' }],
            ]),
            wildcards: [],
          },
        ],
        [linkTsx, { named: new Map(), wildcards: [] }],
        [typesTsx, { named: new Map(), wildcards: [] }],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(
      new Map([
        [barrel, 'own-imports'],
        [linkTsx, 'all'],
        [typesTsx, 'all'],
      ])
    );
  });

  it('gives every file on the chain the `all` scope when one name of the import is not found', async () => {
    const barrel = '/repo/lib/ui/index.ts';
    const linkTsx = '/repo/lib/ui/Link.tsx';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [
          story,
          [{ specifier: '@ui', importedNames: new Set(['Link', 'Missing']), kind: 'static' }],
        ],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrel],
        [`${barrel}::./Link.tsx`, linkTsx],
      ]),
      barrelInfos: new Map([
        [
          barrel,
          {
            named: new Map([['Link', { specifier: './Link.tsx', importedName: 'Link' }]]),
            wildcards: [],
          },
        ],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(
      new Map([
        [barrel, 'all'],
        [linkTsx, 'all'],
      ])
    );
  });

  it('leaves out a wildcard target that does not lead to the name', async () => {
    // Barrel:  export * from './other'; export * from './link'
    // link/index.ts:  export { Link } from './Link.tsx'
    const barrel = '/repo/lib/ui/index.ts';
    const other = '/repo/lib/ui/other.ts';
    const linkBarrel = '/repo/lib/ui/link/index.ts';
    const linkTsx = '/repo/lib/ui/link/Link.tsx';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['Link']), kind: 'static' }]],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrel],
        [`${barrel}::./other`, other],
        [`${barrel}::./link`, linkBarrel],
        [`${linkBarrel}::./Link.tsx`, linkTsx],
      ]),
      barrelInfos: new Map([
        [barrel, { named: new Map(), wildcards: ['./other', './link'] }],
        [
          linkBarrel,
          {
            named: new Map([['Link', { specifier: './Link.tsx', importedName: 'Link' }]]),
            wildcards: [],
          },
        ],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(
      new Map([
        [barrel, 'own-imports'],
        [linkBarrel, 'own-imports'],
        [linkTsx, 'all'],
      ])
    );
    expect(cache.invalidate(other)).toEqual(new Set([story]));
  });

  it('follows a name through `export *` to the file that declares it', async () => {
    // Barrel:  export * from './Other.tsx'; export * from './ResetWrapper.tsx'
    const barrel = '/repo/lib/ui/index.ts';
    const other = '/repo/lib/ui/Other.tsx';
    const resetWrapper = '/repo/lib/ui/ResetWrapper.tsx';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['ResetWrapper']), kind: 'static' }]],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrel],
        [`${barrel}::./Other.tsx`, other],
        [`${barrel}::./ResetWrapper.tsx`, resetWrapper],
      ]),
      barrelInfos: new Map([
        [barrel, { wildcards: ['./Other.tsx', './ResetWrapper.tsx'] }],
        [other, { declared: new Set(['Other']) }],
        [resetWrapper, { declared: new Set(['ResetWrapper']) }],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(
      new Map([
        [barrel, 'own-imports'],
        [resetWrapper, 'all'],
      ])
    );
  });

  it('gives a directly imported file that declares the name the `all` scope', async () => {
    const button = '/repo/lib/ui/Button.tsx';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [
          story,
          [
            {
              specifier: './Button.tsx',
              importedNames: new Set(['Button', 'default']),
              kind: 'static',
            },
          ],
        ],
      ]),
      resolutions: new Map([[`${story}::./Button.tsx`, button]]),
      barrelInfos: new Map([[button, { declared: new Set(['Button', 'default']) }]]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(new Map([[button, 'all']]));
  });

  it('does not follow `default` through `export *`', async () => {
    const barrel = '/repo/lib/ui/index.ts';
    const button = '/repo/lib/ui/Button.tsx';
    const story = '/repo/story.tsx';

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['default']), kind: 'static' }]],
      ]),
      resolutions: new Map([
        [`${story}::@ui`, barrel],
        [`${barrel}::./Button.tsx`, button],
      ]),
      barrelInfos: new Map([
        [barrel, { wildcards: ['./Button.tsx'] }],
        [button, { declared: new Set(['default']) }],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(new Map([[barrel, 'all']]));
  });

  it('stops at MAX_DEPTH and falls back to needBarrel when chain exceeds 10 hops', async () => {
    // 12 barrels chained via wildcards; Foo lives at the end (hop 11), past the limit.
    const story = '/repo/story.tsx';
    const barrels = Array.from({ length: 12 }, (_, i) => `/repo/lib/barrel${i}/index.ts`);

    const resolutions: Resolutions = new Map([[`${story}::@ui`, barrels[0]]]);
    const barrelInfos: BarrelInfoMap = new Map();

    for (let i = 0; i < barrels.length - 1; i++) {
      resolutions.set(`${barrels[i]}::./next`, barrels[i + 1]);
      barrelInfos.set(barrels[i], { named: new Map(), wildcards: ['./next'] });
    }
    barrelInfos.set(barrels[barrels.length - 1], {
      named: new Map([['Foo', { specifier: './Foo.tsx', importedName: 'Foo' }]]),
      wildcards: [],
    });
    resolutions.set(`${barrels[barrels.length - 1]}::./Foo.tsx`, '/repo/lib/Foo.tsx');

    const cache = makeCache({
      edges: new Map([
        [story, [{ specifier: '@ui', importedNames: new Set(['Foo']), kind: 'static' }]],
      ]),
      resolutions,
      barrelInfos,
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports.get(barrels[0])).toBe('all');
    expect(deps.imports.has('/repo/lib/Foo.tsx')).toBe(false);
  });
});

describe('ParseResolveCache — edge kinds', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['namespace or side-effect import', 'static'],
    ['dynamic import', 'dynamic'],
    ['`require()`', 'require'],
  ] as const)('gives the target of a %s the `all` scope', async (_, kind) => {
    const story = '/repo/story.tsx';
    const barrel = '/repo/ui/index.ts';
    const cache = makeCache({
      edges: new Map([[story, [{ specifier: '@ui', importedNames: null, kind }]]]),
      resolutions: new Map([
        [`${story}::@ui`, barrel],
        [`${story}::require(@ui)`, barrel],
      ]),
      barrelInfos: new Map(),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps).toEqual({ imports: new Map([[barrel, 'all']]), reExports: new Map() });
  });

  it('keeps the targets of `export … from` apart from the imports', async () => {
    const barrel = '/repo/ui/index.ts';
    const cache = makeCache({
      edges: new Map([
        [
          barrel,
          [
            { specifier: './reset.css.ts', importedNames: null, kind: 'static' },
            { specifier: './Button', importedNames: null, kind: 'static', reExport: true },
          ],
        ],
      ]),
      resolutions: new Map([
        [`${barrel}::./reset.css.ts`, '/repo/ui/reset.css.ts'],
        [`${barrel}::./Button`, '/repo/ui/Button.tsx'],
      ]),
      barrelInfos: new Map(),
    });

    const deps = await cache.resolveOnce(barrel);

    expect(deps).toEqual({
      imports: new Map([['/repo/ui/reset.css.ts', 'all']]),
      reExports: new Map([['/repo/ui/Button.tsx', 'all']]),
    });
  });

  it('resolves a `require()` edge as a `require()`, not as an import', async () => {
    const story = '/repo/story.tsx';
    const cache = makeCache({
      edges: new Map([[story, [{ specifier: 'dual', importedNames: null, kind: 'require' }]]]),
      resolutions: new Map([
        [`${story}::dual`, '/repo/packages/dual/esm.mjs'],
        [`${story}::require(dual)`, '/repo/packages/dual/cjs.cjs'],
      ]),
      barrelInfos: new Map(),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(new Map([['/repo/packages/dual/cjs.cjs', 'all']]));
  });
});

describe('ParseResolveCache — the preview file', () => {
  const story = '/repo/src/A.stories.tsx';
  const preview = '/repo/.storybook/preview.tsx';

  afterEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['its default export', new Set(['default'])],
    ['a name it does not export', new Set(['Missing'])],
    ['its namespace', null],
  ])('gives the preview file the `none` scope when %s is imported', async (_, importedNames) => {
    const cache = makeCache({
      previewFile: preview,
      edges: new Map([
        [story, [{ specifier: '#.storybook/preview', importedNames, kind: 'static' }]],
      ]),
      resolutions: new Map([[`${story}::#.storybook/preview`, preview]]),
      barrelInfos: new Map([[preview, { declared: new Set(['default']) }]]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(new Map([[preview, 'none']]));
  });

  it('follows a name that the preview file re-exports to its source', async () => {
    const theme = '/repo/.storybook/theme.ts';
    const cache = makeCache({
      previewFile: preview,
      edges: new Map([
        [
          story,
          [{ specifier: '#.storybook/preview', importedNames: new Set(['theme']), kind: 'static' }],
        ],
      ]),
      resolutions: new Map([
        [`${story}::#.storybook/preview`, preview],
        [`${preview}::./theme.ts`, theme],
      ]),
      barrelInfos: new Map([
        [
          preview,
          { named: new Map([['theme', { specifier: './theme.ts', importedName: 'theme' }]]) },
        ],
        [theme, { declared: new Set(['theme']) }],
      ]),
    });

    const deps = await cache.resolveOnce(story);

    expect(deps.imports).toEqual(
      new Map([
        [preview, 'none'],
        [theme, 'all'],
      ])
    );
  });
});

describe('ParseResolveCache — barrels parsed by the built-in parser', () => {
  const story = '/repo/story.tsx';
  const barrel = '/repo/ui/index.ts';
  const button = '/repo/ui/Button.tsx';
  const card = '/repo/ui/Card.tsx';

  function makeBuiltinCache(sources: Map<string, string>): ParseResolveCache {
    vi.mocked(readFile).mockImplementation(async (path) => sources.get(String(path)) ?? '');
    return new ParseResolveCache({
      registry: new ParserRegistry({ defaultParsers: builtinImportParsers, pluginParsers: [] }),
      resolver: makeResolver(
        new Map([
          [`${story}::@ui`, barrel],
          [`${barrel}::./Button`, button],
          [`${barrel}::./Card`, card],
        ])
      ),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
      logger,
    });
  }

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('follows the barrel with the re-exports of its one parse, without reading it again', async () => {
    const cache = makeBuiltinCache(
      new Map([
        [story, `import { Button } from '@ui';`],
        [barrel, `export { Button } from './Button';\nexport { Card } from './Card';`],
      ])
    );

    const deps = await cache.resolveOnce(story);
    await cache.resolveOnce(barrel);

    expect([...deps.imports.keys()].sort()).toEqual([button, barrel].sort());
    expect(vi.mocked(readFile).mock.calls.filter(([path]) => path === barrel)).toHaveLength(1);
    expect(oxcParser.parseBarrelInfo).not.toHaveBeenCalled();
  });

  it('reads the re-exports separately when a plugin parser handles the barrel', async () => {
    const sources = new Map([
      [story, `import { Button } from '@ui';`],
      [barrel, `export { Button } from './Button';`],
    ]);
    vi.mocked(readFile).mockImplementation(async (path) => sources.get(String(path)) ?? '');
    vi.mocked(oxcParser.parseBarrelInfo).mockResolvedValue({
      named: new Map([['Button', { specifier: './Button', importedName: 'Button' }]]),
      wildcards: [],
      declared: new Set(),
    });
    const plugin: ImportParser = { extensions: ['.ts'], parse: vi.fn(async () => []) };
    const cache = new ParseResolveCache({
      registry: new ParserRegistry({
        defaultParsers: builtinImportParsers,
        pluginParsers: [plugin],
      }),
      resolver: makeResolver(
        new Map([
          [`${story}::@ui`, barrel],
          [`${barrel}::./Button`, button],
        ])
      ),
      workspaceRoots: new Set(),
      projectRoot: '/repo',
      logger,
    });

    const deps = await cache.resolveOnce(story);

    expect([...deps.imports.keys()].sort()).toEqual([button, barrel].sort());
    expect(oxcParser.parseBarrelInfo).toHaveBeenCalledWith(barrel, sources.get(barrel));
  });

  it('resolves the importers of a barrel again after the barrel is invalidated', async () => {
    const sources = new Map([
      [story, `import { Button } from '@ui';`],
      [barrel, `export { Card } from './Card';`],
    ]);
    const cache = makeBuiltinCache(sources);
    expect((await cache.resolveOnce(story)).imports).toEqual(new Map([[barrel, 'all']]));

    sources.set(barrel, `export { Button } from './Button';`);
    const readers = cache.invalidate(barrel);

    expect(readers).toEqual(new Set([story]));
    expect((await cache.resolveOnce(story)).imports).toEqual(
      new Map([
        [barrel, 'own-imports'],
        [button, 'all'],
      ])
    );
  });
});
