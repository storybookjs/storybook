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
import {
  type ExtractionInput,
  registerExtractionService,
  subscribeExtractionServiceToModuleGraphChanges,
} from '../extraction-service.server.ts';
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

const hasSplit = (input: ExtractionInput): boolean =>
  input.manifestEntry !== undefined &&
  (getStoryImportPathFromEntry(input.manifestEntry) !== getStoryImportPathFromEntry(input.entry) ||
    input.manifestEntry.title !== input.entry.title);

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
    hasSplit,
    readSlot: (state, key, slot) =>
      slot === 'nonManifestComponents' ? state.nonManifestComponents?.[key] : state.components[key],
    storySignature: (entry) => `${entry.id} manifest=${isManifestEntry(entry)}`,
    // A listing asks for basic docgen on every call, so it reuses what is stored, which a refresh
    // keeps current. It extracts a failed basic payload again: the failure may have passed.
    reuseStored: (stored, detail) =>
      detail === 'basic' && !(detailOf(stored) === 'basic' && stored.error),
    writeComponent: (state, key, extracted, target) => {
      const slot = target?.slot ?? 'components';
      const split = target?.split ?? false;

      if (split) {
        if (!state.split) {
          state.split = { [key]: true };
        } else {
          state.split[key] = true;
        }
      } else if (state.split) {
        delete state.split[key];
        if (Object.keys(state.split).length === 0) {
          delete state.split;
        }
        if (state.nonManifestComponents) {
          delete state.nonManifestComponents[key];
          if (Object.keys(state.nonManifestComponents).length === 0) {
            delete state.nonManifestComponents;
          }
        }
      }

      if (!extracted) {
        if (slot === 'nonManifestComponents') {
          if (state.nonManifestComponents) {
            delete state.nonManifestComponents[key];
            if (Object.keys(state.nonManifestComponents).length === 0) {
              delete state.nonManifestComponents;
            }
          }
        } else {
          delete state.components[key];
        }
        return;
      }

      // The detail that was asked for is what counts: a provider that ignores it stays correct.
      const { detail: _detail, ...payload } = extracted.payload;
      const store =
        slot === 'nonManifestComponents' ? state.nonManifestComponents : state.components;
      const stored = store?.[key];
      const next =
        extracted.input.detail !== 'basic'
          ? payload
          : !stored || detailOf(stored) === 'basic'
            ? // A full payload has the basic fields too, from one extraction, so it is not replaced.
              { ...payload, detail: 'basic' as const }
            : undefined;
      if (!next) {
        return;
      }
      if (slot === 'nonManifestComponents') {
        if (!state.nonManifestComponents) {
          state.nonManifestComponents = { [key]: next };
        } else {
          state.nonManifestComponents[key] = next;
        }
      } else {
        state.components[key] = next;
      }
    },
    commands: {
      manifestIndex: {
        handler: async (input) => toManifestIndex(await options.getIndex(), input),
      },
    },
  });
}

export function subscribeDocgenToModuleGraphChanges(options: {
  channel: ChannelLike;
  getIndex: () => Promise<StoryIndex>;
  workingDir: string;
}) {
  subscribeExtractionServiceToModuleGraphChanges(docgenServiceDef, {
    ...options,
    allQueryName: 'docgenForAllComponents',
    allQueryInput: { detail: 'basic' },
    extractManyCommand: 'extractManyDocgen',
  });
}
