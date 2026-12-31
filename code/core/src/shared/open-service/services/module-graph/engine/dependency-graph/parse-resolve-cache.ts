import { readFile } from 'node:fs/promises';

import { normalize } from 'pathe';

import { parseBarrelInfo } from 'storybook/internal/oxc-parser';
import type { BarrelInfo, ParsedModule } from 'storybook/internal/oxc-parser';

import type { ParserRegistry } from '../parser-registry/parser-registry.ts';
import type { FileDependencies, ImportEdge, WalkScope } from './types.ts';
import type { ChangeDetectionResolverFactory } from './resolver-factory.ts';
import { isInScope } from './scope.ts';

/** Maximum barrel-chain hops followed when tracing a named export to its source file. */
const BARREL_FOLLOW_MAX_DEPTH = 10;

interface CacheLogger {
  debug: (message: string) => void;
  warn: (message: string) => void;
}

interface CacheOptions {
  registry: ParserRegistry;
  resolver: ChangeDetectionResolverFactory;
  workspaceRoots: Set<string>;
  projectRoot: string;
  logger: CacheLogger;
  /**
   * The project's preview config. It is a dependency of the files that import it, with the
   * `none` scope: what the preview imports is not attributed to them.
   */
  previewFile?: string;
  /** When true, accumulates barrel resolution events retrievable via {@link getBarrelTrace}. */
  debug?: boolean;
}

export interface BarrelResolutionEvent {
  /** File that contained the import statement. */
  from: string;
  /** Raw import specifier as written in source. */
  specifier: string;
  /** Resolved absolute path of the barrel file. */
  barrel: string;
  /** Named symbols that were requested. */
  names: string[];
  /** Source files the names resolved to (empty when needBarrel is true for all names). */
  resolved: string[];
  /**
   * True when at least one name could not be chain-followed — the walk then enters the barrel
   * and every file the follower read, as a conservative fallback.
   */
  needBarrel: boolean;
}

interface FollowedNames {
  /** For each name that resolved: the files from the imported one to the one that provides it. */
  chains: string[][];
  /** Every file whose exports were read, including those that did not lead to a name. */
  read: Set<string>;
  needBarrel: boolean;
}

interface FollowTrace {
  importer: string;
  read: Set<string>;
}

/**
 * Long-lived parse + resolve cache shared across cold-start build and incremental patch.
 *
 * Both layers were re-parsing and re-resolving every shared module on every walk before
 * this cache existed (`DependencyGraphBuilder` had per-build caches; the patcher had none
 * at all). Promoting the caches to instance scope and invalidating on file-change events
 * collapses the redundant work without sacrificing correctness — `change`/`unlink` events
 * call {@link invalidate} before the patcher reads, so a stale entry can never survive.
 */
export class ParseResolveCache {
  private readonly registry: ParserRegistry;
  private readonly resolver: ChangeDetectionResolverFactory;
  private readonly workspaceRoots: Set<string>;
  private readonly projectRoot: string;
  private readonly logger: CacheLogger;
  private readonly previewFile: string | undefined;

  private readonly parseCache = new Map<string, Promise<ParsedModule>>();
  private readonly resolveCache = new Map<string, Promise<FileDependencies>>();
  private readonly barrelInfoCache = new Map<string, Promise<BarrelInfo>>();
  // For each file whose exports were read while following a name: the importers that asked.
  private readonly exportReaders = new Map<string, Set<string>>();
  private readonly debugTrace: BarrelResolutionEvent[] | null;

  constructor(opts: CacheOptions) {
    this.registry = opts.registry;
    this.resolver = opts.resolver;
    this.workspaceRoots = new Set(Array.from(opts.workspaceRoots, (r) => normalize(r)));
    this.projectRoot = normalize(opts.projectRoot);
    this.logger = opts.logger;
    this.previewFile = opts.previewFile && normalize(opts.previewFile);
    this.debugTrace = opts.debug ? [] : null;
  }

  /** Returns accumulated barrel resolution events, or null when debug mode is off. */
  getBarrelTrace(): BarrelResolutionEvent[] | null {
    return this.debugTrace;
  }

  /**
   * Parses the file once and caches the resulting edge list. Returns `[]` for unreadable
   * files, parse failures, or files whose extension has no registered parser — callers
   * cannot distinguish between "no edges" and "we couldn't look", which is by design:
   * either way the file contributes nothing to the dependency graph.
   */
  async parseOnce(filePath: string): Promise<ImportEdge[]> {
    return (await this.parseModuleOnce(filePath)).edges;
  }

  private parseModuleOnce(filePath: string): Promise<ParsedModule> {
    const existing = this.parseCache.get(filePath);
    if (existing) {
      return existing;
    }
    const promise = (async (): Promise<ParsedModule> => {
      // No parser claims the file, so reading it here would be wasted.
      if (!this.registry.parserFor(filePath)) {
        return { edges: [], barrel: null };
      }
      let source: string;
      try {
        source = await readFile(filePath, 'utf8');
      } catch (error) {
        this.logger.debug(
          `Change detection: could not read ${filePath}: ${error instanceof Error ? error.message : String(error)}`
        );
        return { edges: [], barrel: null };
      }
      try {
        return (await this.registry.parse(filePath, source)) ?? { edges: [], barrel: null };
      } catch (error) {
        this.logger.debug(
          `Change detection: failed to parse ${filePath}: ${error instanceof Error ? error.message : String(error)}`
        );
        return { edges: [], barrel: null };
      }
    })();
    this.parseCache.set(filePath, promise);
    return promise;
  }

  /**
   * Resolves every in-scope edge declared by `filePath`.
   *
   * Each name of a named import is followed through re-exports to the file that provides it.
   * When every name of an import resolves, only those files get the `all` scope: the barrels on
   * the way are still recorded, so a change to their re-exports reaches the importer, but with
   * the `own-imports` scope, which keeps the walk out of the other modules they re-export.
   * Otherwise the imported file and every file the follower read get the `all` scope.
   * The preview file always gets the `none` scope.
   */
  resolveOnce(filePath: string): Promise<FileDependencies> {
    const existing = this.resolveCache.get(filePath);
    if (existing) {
      return existing;
    }
    const promise = (async (): Promise<FileDependencies> => {
      const edges = await this.parseOnce(filePath);
      const deps: FileDependencies = { imports: new Map(), reExports: new Map() };
      for (const edge of edges) {
        const resolved = await this.resolver.resolve(filePath, edge.specifier, edge.kind);
        if (resolved === null) {
          this.logger.debug(`Could not resolve ${edge.specifier} from ${filePath}`);
          continue;
        }
        const normalised = normalize(resolved);
        if (!isInScope(normalised, this.projectRoot, this.workspaceRoots)) {
          continue;
        }

        if (edge.importedNames === null || edge.importedNames.size === 0) {
          this.widen(edge.reExport ? deps.reExports : deps.imports, normalised, 'all');
          continue;
        }

        const { chains, read, needBarrel } = await this.followBarrel(
          filePath,
          normalised,
          edge.importedNames
        );
        this.debugTrace?.push({
          from: filePath,
          specifier: edge.specifier,
          barrel: normalised,
          names: Array.from(edge.importedNames),
          resolved: chains.map((chain) => chain[chain.length - 1]),
          needBarrel,
        });
        if (needBarrel) {
          for (const file of [normalised, ...read, ...chains.flat()]) {
            this.widen(deps.imports, file, 'all');
          }
          continue;
        }
        for (const chain of chains) {
          const source = chain.length - 1;
          chain.forEach((file, hop) => {
            this.widen(deps.imports, file, hop === source ? 'all' : 'own-imports');
          });
        }
      }
      return deps;
    })();
    this.resolveCache.set(filePath, promise);
    return promise;
  }

  private widen(deps: Map<string, WalkScope>, file: string, scope: WalkScope): void {
    if (file === this.previewFile) {
      deps.set(file, 'none');
    } else if (deps.get(file) !== 'all') {
      deps.set(file, scope);
    }
  }

  /**
   * Follows each name in `requestedNames` from `barrelPath` to the file that provides it.
   *
   * Returns `needBarrel = true` when any name could not be followed, so the caller falls back
   * to entering the barrel itself.
   */
  private async followBarrel(
    importer: string,
    barrelPath: string,
    requestedNames: Set<string>
  ): Promise<FollowedNames> {
    const read = new Set<string>();
    const results = await Promise.all(
      Array.from(requestedNames, (name) =>
        this.followName(barrelPath, name, new Set(), 0, { importer, read })
      )
    );
    const chains = results.filter((chain) => chain !== null);
    return { chains, read, needBarrel: chains.length < results.length };
  }

  /**
   * Recursively follows a single exported name through barrel re-exports.
   *
   * 1. Checks named re-exports in `barrelPath`; if found, resolves the specifier and
   *    recurses with the inner name in case the target is itself a barrel.
   * 2. Stops at `barrelPath` when it declares the name itself.
   * 3. Falls through to wildcard re-exports (`export * from '...'`) and searches each
   *    transitively until the name is found or all paths are exhausted.
   *
   * Returns the normalised absolute paths from `barrelPath` to the file that provides the
   * name, or `null` when the chain is unresolvable (triggering the conservative `needBarrel`
   * fallback). Cycle detection via `visited`; depth limit of 10 hops prevents infinite recursion.
   */
  private async followName(
    barrelPath: string,
    name: string,
    visited: Set<string>,
    depth: number,
    trace: FollowTrace
  ): Promise<string[] | null> {
    if (depth > BARREL_FOLLOW_MAX_DEPTH) {
      this.logger.debug(
        `Change detection: barrel chain depth limit reached at ${barrelPath} (looking for "${name}")`
      );
      return null;
    }
    if (visited.has(barrelPath)) {
      return null;
    }
    visited.add(barrelPath);
    trace.read.add(barrelPath);
    // Registered before the exports are read, so that an invalidation of `barrelPath` while
    // this lookup is in flight still reaches the importer.
    let readers = this.exportReaders.get(barrelPath);
    if (!readers) {
      readers = new Set();
      this.exportReaders.set(barrelPath, readers);
    }
    readers.add(trace.importer);

    const info = await this.barrelInfoOnce(barrelPath);

    // NOTE: parseBarrelInfo also tracks two-step re-exports (import { x } from './y'; export { x }),
    // and maps a re-exported default import to `default`. A re-exported namespace import
    // (import * as ns from './y'; export { ns }) has no single source name and falls back to the barrel.
    const entry = info.named.get(name);
    if (entry) {
      const sourceResolved = await this.resolver.resolve(barrelPath, entry.specifier);
      if (sourceResolved !== null) {
        const sourceNorm = normalize(sourceResolved);
        if (isInScope(sourceNorm, this.projectRoot, this.workspaceRoots)) {
          const deeper = await this.followName(
            sourceNorm,
            entry.importedName,
            new Set(visited),
            depth + 1,
            trace
          );
          return [barrelPath, ...(deeper ?? [sourceNorm])];
        }
      }
      return null;
    }

    if (info.declared.has(name)) {
      return [barrelPath];
    }
    // `export *` passes every name on except `default`.
    if (name === 'default') {
      return null;
    }

    // NOTE: namespace re-exports (export * as ns from './foo') are not tracked.
    // Imports using the namespace form (ns.Button) fall back to barrel tracking.
    for (const wildcardSpec of info.wildcards) {
      const wildcardResolved = await this.resolver.resolve(barrelPath, wildcardSpec);
      if (wildcardResolved === null) {
        continue;
      }
      const wildcardNorm = normalize(wildcardResolved);
      if (!isInScope(wildcardNorm, this.projectRoot, this.workspaceRoots)) {
        continue;
      }
      const deeper = await this.followName(wildcardNorm, name, new Set(visited), depth + 1, trace);
      if (deeper !== null) {
        return [barrelPath, ...deeper];
      }
    }

    return null;
  }

  /**
   * Barrel info (named re-exports, wildcard specifiers and own exports) for `filePath`. Comes
   * from the file's cached parse when the built-in oxc parser handled it; other files are read
   * and parsed for their exports separately. Empty for files that cannot be read or
   * have no exports.
   */
  private barrelInfoOnce(filePath: string): Promise<BarrelInfo> {
    const existing = this.barrelInfoCache.get(filePath);
    if (existing) {
      return existing;
    }
    const promise = (async (): Promise<BarrelInfo> => {
      const { barrel } = await this.parseModuleOnce(filePath);
      if (barrel) {
        return barrel;
      }
      let source: string;
      try {
        source = await readFile(filePath, 'utf8');
      } catch {
        return { named: new Map(), wildcards: [], declared: new Set() };
      }
      try {
        return await parseBarrelInfo(filePath, source);
      } catch {
        return { named: new Map(), wildcards: [], declared: new Set() };
      }
    })();
    this.barrelInfoCache.set(filePath, promise);
    return promise;
  }

  /**
   * Drops all cached entries for `filePath`, and the resolved dependencies of the files that
   * followed a name through its exports. Returns those files. Call on every `change`/`unlink`
   * event.
   */
  invalidate(filePath: string): Set<string> {
    this.parseCache.delete(filePath);
    this.resolveCache.delete(filePath);
    this.barrelInfoCache.delete(filePath);
    const readers = this.exportReaders.get(filePath) ?? new Set<string>();
    this.exportReaders.delete(filePath);
    for (const reader of readers) {
      this.resolveCache.delete(reader);
    }
    return readers;
  }

  /** Test-only: full reset. */
  clear(): void {
    this.parseCache.clear();
    this.resolveCache.clear();
    this.barrelInfoCache.clear();
    this.exportReaders.clear();
  }
}
