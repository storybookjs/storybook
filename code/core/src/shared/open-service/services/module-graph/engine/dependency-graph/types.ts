import type { ImportEdge } from '../parser-registry/types.ts';

export type { ImportEdge };

/**
 * Reverse index from dep file path → story file → shortest forward-walk depth from that story.
 * Inner number preserves the breadth-first-search hop-count semantics used by
 * `ChangeDetectionService.buildStatuses` to distinguish `modified` (closest stories) from
 * `affected` (farther stories).
 *
 * Keys are absolute paths normalised via `pathe.normalize`.
 */
export type ReverseIndex = Map<string, Map<string, number>>;

/**
 * How far a walk goes into a file it records as a dependency: `all` follows every edge of the
 * file, `own-imports` skips its `export … from` edges, `none` does not enter the file.
 */
export type WalkScope = 'none' | 'own-imports' | 'all';

/** The files one file depends on, each with the scope a walk enters it with. */
export interface FileDependencies {
  /** Reached through the file's `import`, `import()` and `require()`. */
  imports: Map<string, WalkScope>;
  /** Reached through the file's `export … from` alone. */
  reExports: Map<string, WalkScope>;
}

/** Per-file outgoing edges, used by IncrementalPatcher to compute diffs. */
export type DependencyGraph = Map<string, FileDependencies>;
