import { readFile } from 'node:fs/promises';

import { vi } from 'vitest';

import { fs as memfs, vol } from 'memfs';
import { dirname, resolve } from 'pathe';

import { builtinImportParsers } from '../parser-registry/builtins.ts';
import { ParserRegistry } from '../parser-registry/parser-registry.ts';
import { DependencyGraphBuilder } from './dependency-graph-builder.ts';
import { IncrementalPatcher } from './incremental-patcher.ts';
import { ParseResolveCache } from './parse-resolve-cache.ts';
import type { ChangeDetectionResolverFactory } from './resolver-factory.ts';

const logger = { debug: () => undefined, warn: () => undefined };

// Sources live in memfs and are parsed by the built-in parsers. The test file must mock
// `node:fs/promises` with `{ spy: true }`. Specifiers resolve as written, relative to the importer.
export function inMemoryProject(files: Record<string, string>, previewFile?: string) {
  vol.reset();
  vol.fromJSON(files);
  vi.mocked(readFile).mockImplementation(memfs.promises.readFile as unknown as typeof readFile);

  const resolver = {
    resolve: async (from: string, specifier: string) => {
      const file = resolve(dirname(from), specifier);
      return vol.existsSync(file) ? file : null;
    },
  } as unknown as ChangeDetectionResolverFactory;
  const registry = new ParserRegistry({ defaultParsers: builtinImportParsers, pluginParsers: [] });
  const storyFiles = Object.keys(files).filter((file) => file.includes('.stories.'));

  const coldBuild = async () => {
    const options = { registry, resolver, workspaceRoots: new Set<string>(), projectRoot: '/repo' };
    const cache = new ParseResolveCache({ ...options, logger, previewFile });
    const built = await new DependencyGraphBuilder({ ...options, logger, cache }).build(storyFiles);
    const patcher = new IncrementalPatcher({
      ...options,
      ...built,
      logger,
      cache,
      isStoryFile: (path) => storyFiles.includes(path),
    });
    return { ...built, patcher };
  };

  return { coldBuild, write: (file: string, source: string) => vol.writeFileSync(file, source) };
}
