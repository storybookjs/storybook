import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { ParserRegistry } from './parser-registry.ts';
import { builtinImportParsers } from './builtins.ts';
import type { ImportParser } from './types.ts';

vi.mock('storybook/internal/node-logger', { spy: true });

describe('ParserRegistry', () => {
  beforeEach(() => {
    vi.mocked(logger.debug).mockImplementation(() => undefined);
  });

  it('registers default parsers and looks them up by extension', () => {
    const registry = new ParserRegistry({
      defaultParsers: builtinImportParsers,
      pluginParsers: [],
    });

    expect(registry.parserFor('/tmp/a.ts')).toBeDefined();
    expect(registry.parserFor('/tmp/a.tsx')).toBeDefined();
    expect(registry.parserFor('/tmp/a.mdx')).toBeDefined();
  });

  it('lets a plugin parser override a default parser and logs a debug line', () => {
    const pluginParse = vi.fn(async () => []);
    const plugin: ImportParser = {
      extensions: ['.ts'],
      parse: pluginParse,
    };

    const registry = new ParserRegistry({
      defaultParsers: builtinImportParsers,
      pluginParsers: [plugin],
    });

    expect(registry.parserFor('/tmp/a.ts')).toBe(pluginParse);
    expect(vi.mocked(logger.debug)).toHaveBeenCalledWith(
      expect.stringContaining('.ts parser overridden')
    );
  });

  it('returns undefined from parserFor for an unknown extension', () => {
    const registry = new ParserRegistry({
      defaultParsers: builtinImportParsers,
      pluginParsers: [],
    });

    expect(registry.parserFor('/tmp/a.unknown')).toBeUndefined();
  });

  it('returns null from parse for an unknown extension (not empty array, not throw)', async () => {
    const registry = new ParserRegistry({
      defaultParsers: builtinImportParsers,
      pluginParsers: [],
    });

    await expect(registry.parse('/tmp/a.unknown', 'anything')).resolves.toBeNull();
  });

  it('matches extensions case-insensitively (.TSX matches a .tsx plugin)', () => {
    const plugin: ImportParser = {
      extensions: ['.tsx'],
      parse: vi.fn(async () => []),
    };
    const registry = new ParserRegistry({
      defaultParsers: [],
      pluginParsers: [plugin],
    });

    expect(registry.parserFor('/tmp/COMP.TSX')).toBe(plugin.parse);
  });

  it('lowercases the extensions a plugin registers so subsequent lookups match', () => {
    const plugin: ImportParser = {
      extensions: ['.FOO'],
      parse: vi.fn(async () => []),
    };
    const registry = new ParserRegistry({
      defaultParsers: [],
      pluginParsers: [plugin],
    });

    expect(registry.parserFor('/tmp/a.foo')).toBe(plugin.parse);
  });

  it('exposes parseScriptWithOxc to plugins via the context, returning import edges', async () => {
    let observedEdges: unknown;
    const sfcPlugin: ImportParser = {
      extensions: ['.sfc'],
      async parse(_args, ctx) {
        observedEdges = await ctx.parseScriptWithOxc(
          `import x from 'y'; export { a } from 'b';`,
          '/tmp/virtual.ts'
        );
        return observedEdges as {
          specifier: string;
          kind: 'static' | 'dynamic' | 'require';
          importedNames: Set<string> | null;
        }[];
      },
    };
    const registry = new ParserRegistry({
      defaultParsers: [],
      pluginParsers: [sfcPlugin],
    });

    const parsed = await registry.parse('/tmp/component.sfc', 'ignored-by-plugin');

    expect(parsed).toEqual({
      edges: [
        { specifier: 'y', kind: 'static', importedNames: new Set(['default']) },
        { specifier: 'b', kind: 'static', importedNames: null, reExport: true },
      ],
      barrel: null,
    });
    expect(observedEdges).toEqual(parsed?.edges);
  });

  it('dispatches a known extension to the registered parser and returns its edges', async () => {
    const pluginParse = vi.fn(async () => [
      { specifier: 'foo', kind: 'static' as const, importedNames: null },
    ]);
    const plugin: ImportParser = {
      extensions: ['.foo'],
      parse: pluginParse,
    };
    const registry = new ParserRegistry({
      defaultParsers: [],
      pluginParsers: [plugin],
    });

    const parsed = await registry.parse('/tmp/a.foo', 'some source');

    expect(parsed).toEqual({
      edges: [{ specifier: 'foo', kind: 'static', importedNames: null }],
      barrel: null,
    });
    expect(pluginParse).toHaveBeenCalledWith(
      { filePath: '/tmp/a.foo', source: 'some source' },
      expect.objectContaining({ parseScriptWithOxc: expect.any(Function) })
    );
  });

  it("calls a plugin's parse even when the plugin has its own parseModule method", async () => {
    const plugin = {
      extensions: ['.foo'],
      parse: vi.fn(async () => [{ specifier: 'x', kind: 'static' as const, importedNames: null }]),
      parseModule: vi.fn(),
    };
    const registry = new ParserRegistry({ defaultParsers: [], pluginParsers: [plugin] });

    await expect(registry.parse('/tmp/a.foo', 'source')).resolves.toEqual({
      edges: [{ specifier: 'x', kind: 'static', importedNames: null }],
      barrel: null,
    });
    expect(plugin.parseModule).not.toHaveBeenCalled();
  });

  it('reads a plugin parser that returns nothing as no edges', async () => {
    // A plugin written without types can break the contract and return nothing.
    const plugin = {
      extensions: ['.foo'],
      parse: vi.fn(async () => undefined),
    } as unknown as ImportParser;
    const registry = new ParserRegistry({ defaultParsers: [], pluginParsers: [plugin] });

    await expect(registry.parse('/tmp/a.foo', 'some source')).resolves.toEqual({
      edges: [],
      barrel: null,
    });
  });

  it('returns the re-exports from the built-in JS/TS parse, type re-exports included', async () => {
    const registry = new ParserRegistry({
      defaultParsers: builtinImportParsers,
      pluginParsers: [],
    });

    const parsed = await registry.parse(
      '/tmp/index.ts',
      [
        `export { Button } from './Button';`,
        `export { default as Card } from './Card';`,
        `export type { ButtonProps } from './types';`,
        `export * from './icons';`,
      ].join('\n')
    );

    expect(parsed?.barrel).toEqual({
      named: new Map([
        ['Button', { specifier: './Button', importedName: 'Button' }],
        ['Card', { specifier: './Card', importedName: 'default' }],
        ['ButtonProps', { specifier: './types', importedName: 'ButtonProps' }],
      ]),
      wildcards: ['./icons'],
      declared: new Set(),
    });
    expect(parsed?.edges.map((edge) => edge.specifier)).toEqual(['./Button', './Card', './icons']);
  });
});
