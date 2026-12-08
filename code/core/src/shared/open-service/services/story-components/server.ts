import type { ChannelLike } from 'storybook/internal/channels';
import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import { getStoryImportPathFromEntry } from '../../../../common/utils/select-component-entry.ts';
import type { StoryIndex } from '../../../../types/modules/indexer.ts';
import type { DocgenProvider } from '../docgen/types.ts';
import {
  type ExtractionInput,
  registerExtractionService,
  subscribeExtractionServiceToModuleGraphChanges,
} from '../extraction-service.server.ts';
import { type StoryComponentsPayload, storyComponentsServiceDef } from './definition.ts';

export type RegisterStoryComponentsServiceOptions = {
  getIndex: () => Promise<StoryIndex>;
  // Called only with inputs that ask for `storyComponents`.
  docgenProvider: DocgenProvider;
};

// CSF files that share a title share a component id, so the components of each are asked for. A name
// that two of them give to different components keeps the one of the file `entry` stands for, the
// file `core/docgen` documents. Only a failure for that file fails the extraction.
const fromEveryStoryFile =
  (docgenProvider: DocgenProvider) =>
  async ({ entry, storyEntries }: ExtractionInput): Promise<StoryComponentsPayload | undefined> => {
    const fileEntries = new Map(
      [entry, ...storyEntries].map((fileEntry) => [
        getStoryImportPathFromEntry(fileEntry),
        fileEntry,
      ])
    );
    const [ofEntry, ...ofOtherFiles] = await Promise.allSettled(
      Array.from(fileEntries.values(), (fileEntry) =>
        docgenProvider({ entry: fileEntry, storyComponents: true })
      )
    );
    if (ofEntry.status === 'rejected') {
      throw ofEntry.reason;
    }
    const named = [ofEntry, ...ofOtherFiles].flatMap((result) =>
      result.status === 'fulfilled' && result.value?.storyComponents
        ? [result.value.storyComponents]
        : []
    );
    return named.length > 0
      ? { id: getComponentIdFromEntry(entry), components: Object.assign({}, ...named.reverse()) }
      : undefined;
  };

export function registerStoryComponentsService(options: RegisterStoryComponentsServiceOptions) {
  return registerExtractionService(storyComponentsServiceDef, {
    getIndex: options.getIndex,
    provider: fromEveryStoryFile(options.docgenProvider),
    queryName: 'storyComponents',
    toQueryInput: (id) => ({ id }),
    extractCommand: 'extractStoryComponents',
  });
}

export function subscribeStoryComponentsToModuleGraphChanges(options: {
  channel: ChannelLike;
  getIndex: () => Promise<StoryIndex>;
  workingDir: string;
}) {
  subscribeExtractionServiceToModuleGraphChanges(storyComponentsServiceDef, {
    ...options,
    allQueryName: 'loadedStoryComponents',
    extractCommand: 'extractStoryComponents',
  });
}
