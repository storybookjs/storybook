import type { ParserRegistry } from '../parser-registry/parser-registry.ts';
import type { ParseResolveCache } from './parse-resolve-cache.ts';
import type { ReverseIndexImpl } from './reverse-index.ts';
import type { FileDependencies, WalkScope } from './types.ts';

const MAX_BREADTH_FIRST_SEARCH_DEPTH = 50;

const SCOPE_WIDTH: Record<WalkScope, number> = { none: 0, 'own-imports': 1, all: 2 };

export interface WalkFromStoryArgs {
  storyRoot: string;
  registry: ParserRegistry;
  cache: ParseResolveCache;
  reverseIndex: ReverseIndexImpl;
  /** Called once per visited file with its resolved outgoing dependencies. */
  recordEdges: (file: string, deps: FileDependencies) => void;
}

/**
 * Breadth-first-search forward walk from `storyRoot`, parsing + resolving each file once via the
 * shared cache and recording (dep, story, depth) tuples on `reverseIndex`. Stops at non-walkable
 * files (no parser registered). A file entered with the `own-imports` scope contributes its
 * imports but not the modules it re-exports, and a file with the `none` scope is recorded
 * without being entered.
 */
export async function walkFromStory({
  storyRoot,
  registry,
  cache,
  reverseIndex,
  recordEdges,
}: WalkFromStoryArgs): Promise<void> {
  reverseIndex.record(storyRoot, storyRoot, 0);

  // The widest scope each file was queued with. A file is recorded when it is first seen, which
  // in a breadth-first walk is at its shortest depth.
  const queued = new Map<string, WalkScope>([[storyRoot, 'all']]);
  const queue: Array<{ file: string; depth: number; scope: WalkScope }> = [
    { file: storyRoot, depth: 0, scope: 'all' },
  ];
  let head = 0;

  while (head < queue.length) {
    const { file, depth, scope } = queue[head++];

    if (registry.parserFor(file) === undefined) {
      continue;
    }

    const resolvedDeps = await cache.resolveOnce(file);
    recordEdges(file, resolvedDeps);

    const nextDepth = depth + 1;
    if (nextDepth > MAX_BREADTH_FIRST_SEARCH_DEPTH) {
      // Skip — prevents unbounded walks in pathological dep trees
      continue;
    }
    const reached =
      scope === 'all' ? [...resolvedDeps.imports, ...resolvedDeps.reExports] : resolvedDeps.imports;
    for (const [normalised, depScope] of reached) {
      const queuedScope = queued.get(normalised);
      if (queuedScope === undefined) {
        reverseIndex.record(normalised, storyRoot, nextDepth);
      } else if (SCOPE_WIDTH[depScope] <= SCOPE_WIDTH[queuedScope]) {
        continue;
      }
      queued.set(normalised, depScope);
      if (depScope !== 'none') {
        queue.push({ file: normalised, depth: nextDepth, scope: depScope });
      }
    }
  }
}
