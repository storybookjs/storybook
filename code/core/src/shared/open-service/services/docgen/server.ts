import type { ChannelLike } from 'storybook/internal/channels';
import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import {
  getStoryImportPathFromEntry,
  isManifestEntry,
  selectComponentEntriesByComponentId,
  selectManifestStoriesByComponentId,
} from '../../../../common/utils/select-component-entry.ts';
import type { StoryIndex } from '../../../../types/modules/indexer.ts';
import { Tag } from '../../../constants/tags.ts';
import { isInNodeModules } from '../../../utils/paths.ts';
import {
  registerExtractionService,
  subscribeExtractionServiceToModuleGraphChanges,
} from '../extraction-service.server.ts';
import { subscribeToBuilderFileChanges } from '../module-graph/server.ts';
import { detailOf, docgenServiceDef, type ManifestIndex } from './definition.ts';
import type { DocgenProvider } from './types.ts';

export type RegisterDocgenServiceOptions = {
  /**
   * Returns the current story index when a service needs it. Callers should bind this to a
   * pre-resolved generator so each call does not re-await generator initialization.
   */
  getIndex: () => Promise<StoryIndex>;
  /** Fully composed docgen provider chain from `presets.apply('experimental_docgenProvider', ...)`. */
  docgenProvider: DocgenProvider;
};

// The `manifest` tag filter and the component selection match core's manifest generator, so the
// docs toolset lists what a manifest would.
export function toManifestIndex(
  index: StoryIndex,
  { withStoryIds = false }: { withStoryIds?: boolean } = {}
): ManifestIndex {
  const published = Object.values(index.entries).filter(isManifestEntry);

  const attachedDocIds = Map.groupBy(
    published.filter(
      (entry) =>
        entry.type === 'docs' &&
        entry.tags?.includes(Tag.ATTACHED_MDX) &&
        !entry.tags.includes(Tag.UNATTACHED_MDX)
    ),
    getComponentIdFromEntry
  );

  const stories = withStoryIds ? selectManifestStoriesByComponentId(published) : undefined;
  return {
    components: Array.from(selectComponentEntriesByComponentId(published), ([id, entry]) => ({
      id,
      title: entry.title,
      storyBased: entry.type === 'story',
      attachedDocIds: attachedDocIds.get(id)?.map((doc) => doc.id) ?? [],
      ...(stories ? { stories: stories.get(id) ?? [] } : {}),
    })),
    docs: published
      .filter((entry) => entry.type === 'docs' && entry.tags?.includes(Tag.UNATTACHED_MDX))
      .map(({ id, name, title }) => ({ id, name, title })),
  };
}

/** Registers the `core/docgen` open service against the process-global registry. */
export function registerDocgenService(options: RegisterDocgenServiceOptions) {
  return registerExtractionService(docgenServiceDef, {
    getIndex: options.getIndex,
    provider: (inputs) =>
      options.docgenProvider(inputs.map(({ entry, detail }) => ({ entry, detail }))),
    buildErrorPayload: ({ id, entry, error }) => ({
      id,
      name: entry.title,
      path: getStoryImportPathFromEntry(entry) ?? entry.importPath,
      jsDocTags: {},
      error,
    }),
    queryName: 'docgen',
    toQueryInput: (id) => ({ id }),
    extractCommand: 'extractDocgen',
    extractManyCommand: 'extractManyDocgen',
    extractAllCommand: 'extractAllDocgen',
    detailOf,
    // A listing asks for basic docgen on every call, so it reuses what is stored, which a refresh
    // keeps current. It extracts a failed basic payload again: the failure may have passed.
    reuseStored: (stored, detail) =>
      detail === 'basic' && !(detailOf(stored) === 'basic' && stored.error),
    writeComponent: (state, key, extracted) => {
      if (!extracted) {
        delete state.components[key];
        return;
      }
      // The detail that was asked for is what counts: a provider that ignores it stays correct.
      const { detail: _detail, ...payload } = extracted.payload;
      const stored = state.components[key];
      if (extracted.input.detail !== 'basic') {
        state.components[key] = payload;
      } else if (!stored || detailOf(stored) === 'basic') {
        // A full payload has the basic fields too, from one extraction, so it is not replaced.
        state.components[key] = { ...payload, detail: 'basic' };
      }
    },
    commands: {
      manifestIndex: {
        handler: async (input) => toManifestIndex(await options.getIndex(), input),
      },
    },
  });
}

const LOCAL_AMBIENT_DECLARATION = /\.d\.[cm]?ts$/i;

export function subscribeDocgenToModuleGraphChanges(options: {
  channel: ChannelLike;
  getIndex: () => Promise<StoryIndex>;
  workingDir: string;
  onInvalidate?: (componentIds?: Iterable<string>, options?: { resetWorker?: boolean }) => void;
}): () => void {
  subscribeExtractionServiceToModuleGraphChanges(docgenServiceDef, {
    ...options,
    allQueryName: 'docgenForAllComponents',
    allQueryInput: { detail: 'basic' },
    extractManyCommand: 'extractManyDocgen',
  });
  // Newly added or removed local `.d.ts` files are outside the bundler's import graph, so they
  // bump no stories in `latestStoryChanges`. Piggyback on the builder's existing file watcher to
  // evict cached payloads and reset any warm worker so fresh tsconfig parsing picks them up.
  return subscribeToBuilderFileChanges((event) => {
    if (
      (event.kind === 'add' || event.kind === 'unlink') &&
      LOCAL_AMBIENT_DECLARATION.test(event.path) &&
      !isInNodeModules(event.path)
    ) {
      options.onInvalidate?.(undefined, { resetWorker: true });
    }
  });
}
