import type { ChannelLike } from 'storybook/internal/channels';
import { getStoryImportPathFromEntry } from '../../../../common/utils/select-component-entry.ts';
import type { StoryIndex } from '../../../../types/modules/indexer.ts';
import {
  registerExtractionService,
  subscribeExtractionServiceToModuleGraphChanges,
} from '../extraction-service.server.ts';
import { detailOf, docgenServiceDef } from './definition.ts';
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

/** Registers the `core/docgen` open service against the process-global registry. */
export function registerDocgenService(options: RegisterDocgenServiceOptions) {
  return registerExtractionService(docgenServiceDef, {
    getIndex: options.getIndex,
    provider: ({ entry, detail }) => options.docgenProvider({ entry, detail }),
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
    extractCommand: 'extractDocgen',
  });
}
