import { dedent } from 'ts-dedent';

import { once } from 'storybook/internal/node-logger';

import { Tag } from '../../shared/constants/tags.ts';
import type { DocsIndexEntry, IndexEntry } from '../../types/modules/indexer.ts';

import { getComponentIdFromEntry } from './component-id.ts';

/**
 * Filename test for CSF story files (e.g. `Button.stories.tsx`, `stories.ts`). Single source of
 * truth shared by the CSF indexer and the React docgen provider so both agree on which files count
 * as story files. Has no `g` flag, so the shared instance is safe to reuse across `.test()` calls.
 */
export const STORY_FILE_TEST_REGEXP = /(stories|story)\.(m?js|ts)x?$/;

function isAttachedDocsEntry(
  entry: IndexEntry
): entry is DocsIndexEntry & { storiesImports: [string, ...string[]] } {
  return (
    entry.type === 'docs' &&
    entry.tags?.includes(Tag.ATTACHED_MDX) === true &&
    entry.storiesImports.length > 0
  );
}

/** Whether an index entry is a story of a component, as opposed to a test or a docs entry. */
export function isEligibleStoryEntry(entry: IndexEntry): boolean {
  return entry.type === 'story' && entry.subtype === 'story';
}

export function isManifestEntry(entry: IndexEntry): boolean {
  return entry.tags?.includes(Tag.MANIFEST) ?? false;
}

/**
 * CSF story file path used for component resolution — the story entry's `importPath`, or the first
 * `storiesImports` entry for attached MDX docs (same rule as the React component manifest generator).
 */
export function getStoryImportPathFromEntry(entry: IndexEntry): string | undefined {
  if (entry.type === 'story') {
    return entry.importPath;
  }
  if (isAttachedDocsEntry(entry)) {
    return entry.storiesImports[0];
  }
  return undefined;
}

// The paths are sorted so the same collision produces a byte-identical message regardless of index
// order, which is what `once` deduplicates on.
function buildCollisionWarning(
  componentId: string,
  importPaths: Set<string>,
  winner: IndexEntry
): string {
  const sortedPaths = Array.from(importPaths).sort();
  const winnerPath = getStoryImportPathFromEntry(winner) ?? winner.importPath;
  return dedent`
    Multiple story files share the component id '${componentId}':
    ${sortedPaths.map((path) => `  - ${path}`).join('\n')}
    The props table and description for this id are generated from '${winnerPath}' only. If these files document different components, give each file a unique title so every component keeps its docs.
  `;
}

/** The name and id of each story with the manifest tag, by component id, in index order. */
export function selectManifestStoriesByComponentId(
  indexEntries: IndexEntry[]
): Map<string, { id: string; name: string }[]> {
  const stories = indexEntries.filter(
    (entry) => isEligibleStoryEntry(entry) && isManifestEntry(entry)
  );
  return new Map(
    Array.from(Map.groupBy(stories, getComponentIdFromEntry), ([componentId, entries]) => [
      componentId,
      entries.map(({ id, name }) => ({ id, name })),
    ])
  );
}

export interface SelectComponentEntriesOptions {
  /**
   * Entries matching this predicate outrank entries that do not, while keeping story-over-attached-docs
   * precedence within each tier (preferred story > preferred attached docs > other story > other
   * attached docs).
   */
  prefer?: (entry: IndexEntry) => boolean;
}

function getSelectionRank(entry: IndexEntry, prefer?: (entry: IndexEntry) => boolean): number {
  const base = isEligibleStoryEntry(entry) ? 1 : isAttachedDocsEntry(entry) ? 0 : -1;
  if (base < 0) {
    return -1;
  }
  return prefer?.(entry) ? base + 2 : base;
}

/**
 * Picks one index entry per componentId: story entries win; attached docs fill gaps only where no
 * story exists for that componentId. When `options.prefer` is given, matching entries outrank
 * non-matching ones (preferred story > preferred attached docs > other story > other attached docs).
 *
 * Several story files can collapse onto one componentId by sharing a title. The selection cannot
 * represent that, so it warns (deduplicated per distinct collision) that the component's own docs
 * cover only the winning file.
 */
export function selectComponentEntriesByComponentId(
  indexEntries: IndexEntry[],
  options?: SelectComponentEntriesOptions
): Map<string, IndexEntry> {
  const entriesByComponentId = new Map<string, IndexEntry>();
  const rankByComponentId = new Map<string, number>();
  const storyImportPathsByComponentId = new Map<string, Set<string>>();

  // Story entries first, attached docs second, preserving stories-before-docs insertion order while
  // letting a preferred attached docs entry outrank a non-preferred story for the same id.
  for (const entry of indexEntries) {
    if (!isEligibleStoryEntry(entry)) {
      continue;
    }
    const componentId = getComponentIdFromEntry(entry);
    const importPaths = storyImportPathsByComponentId.get(componentId) ?? new Set();
    importPaths.add(entry.importPath);
    storyImportPathsByComponentId.set(componentId, importPaths);

    const rank = getSelectionRank(entry, options?.prefer);
    const currentRank = rankByComponentId.get(componentId);
    if (currentRank === undefined || rank >= currentRank) {
      entriesByComponentId.set(componentId, entry);
      rankByComponentId.set(componentId, rank);
    }
  }

  for (const entry of indexEntries) {
    if (!isAttachedDocsEntry(entry)) {
      continue;
    }
    const componentId = getComponentIdFromEntry(entry);
    const rank = getSelectionRank(entry, options?.prefer);
    const currentRank = rankByComponentId.get(componentId);
    if (currentRank === undefined || rank > currentRank) {
      entriesByComponentId.set(componentId, entry);
      rankByComponentId.set(componentId, rank);
    }
  }

  for (const [componentId, importPaths] of storyImportPathsByComponentId) {
    const winner = entriesByComponentId.get(componentId);
    if (importPaths.size > 1 && winner) {
      once.warn(buildCollisionWarning(componentId, importPaths, winner));
    }
  }

  return entriesByComponentId;
}
