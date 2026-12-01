import type { FindByComponentOutput } from './definition.ts';
import {
  resolveComponentStories,
  type ComponentStoryDepth,
  type LookupStories,
  type ModuleGraphAccess,
} from './resolve-component-stories.ts';

/** Default import-graph distance ceiling. */
export const DEFAULT_MAX_DISTANCE = 3;

export type ClippedByMaxDistance = {
  count: number;
  distances: number[];
};

export type FindStoriesByComponentParams = {
  componentPaths: string[];
  /** Maximum import-graph distance to include. Defaults to {@link DEFAULT_MAX_DISTANCE}. */
  maxDistance?: number;
  lookupStories: LookupStories;
  moduleGraph: ModuleGraphAccess | undefined;
};

/**
 * Either the per-path matches, or why the module graph could not answer.
 *
 * The unavailable case is distinct on purpose: reporting "no stories" when the graph is still
 * building or the builder has no change detection would tell an agent that every component is
 * unused.
 */
export type FindStoriesByComponentResult =
  | { available: false; reason: string }
  | { available: true; results: FindByComponentOutput['results'] };

function applyMaxDistance(
  depths: ComponentStoryDepth[],
  maxDistance: number
): { kept: ComponentStoryDepth[]; clipped?: ClippedByMaxDistance } {
  const kept: ComponentStoryDepth[] = [];
  const clippedDistances = new Set<number>();
  let clippedCount = 0;

  for (const depth of depths) {
    if (depth.depth <= maxDistance) {
      kept.push(depth);
    } else {
      clippedCount++;
      clippedDistances.add(depth.depth);
    }
  }

  const clipped =
    clippedCount > 0
      ? {
          count: clippedCount,
          distances: [...clippedDistances].sort((a, b) => a - b),
        }
      : undefined;

  return { kept, clipped };
}

/**
 * Resolves reverse-graph matches into the `stories.findByComponent` output, applying
 * `maxDistance` clipping.
 */
export async function findStoriesByComponent({
  componentPaths,
  maxDistance = DEFAULT_MAX_DISTANCE,
  lookupStories,
  moduleGraph,
}: FindStoriesByComponentParams): Promise<FindStoriesByComponentResult> {
  const lookup = await resolveComponentStories({ componentPaths }, { lookupStories, moduleGraph });

  if (!lookup.available) {
    return {
      available: false,
      reason: lookup.reason ?? "Storybook's story module graph is unavailable.",
    };
  }

  const results = (lookup.results ?? []).map((entry) => {
    if (entry.pathNotFound) {
      return { componentPath: entry.componentPath, matches: [], pathNotFound: true };
    }

    const { kept, clipped } = applyMaxDistance(entry.matches, maxDistance);
    const matches = kept.map(({ story, depth }) => ({
      storyId: story.id,
      title: story.title,
      name: story.name,
      importPath: story.importPath,
      distance: depth,
    }));

    return clipped
      ? { componentPath: entry.componentPath, matches, clipped }
      : { componentPath: entry.componentPath, matches };
  });

  return { available: true, results };
}
