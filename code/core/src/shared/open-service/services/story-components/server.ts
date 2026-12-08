import { createHash } from 'node:crypto';

import type { ChannelLike } from 'storybook/internal/channels';
import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import { getStoryImportPathFromEntry } from '../../../../common/utils/select-component-entry.ts';
import type { StoryIndex } from '../../../../types/modules/indexer.ts';
import type { DocgenProvider, StoryComponent } from '../docgen/types.ts';
import {
  type ExtractionInput,
  registerExtractionService,
  subscribeExtractionServiceToModuleGraphChanges,
} from '../extraction-service.server.ts';
import {
  type StoryComponentsPayload,
  componentStaticPath,
  namesStaticPath,
  storyComponentsServiceDef,
} from './definition.ts';

export type RegisterStoryComponentsServiceOptions = {
  getIndex: () => Promise<StoryIndex>;
  // Called only with inputs that ask for `storyComponents`.
  docgenProvider: DocgenProvider;
};

// What the providers answer for a component id: the names, and the docgen behind each key.
type Extracted = StoryComponentsPayload & { docs: Record<string, StoryComponent> };

// A hash of the docgen, so every story file that names a component gets the same key for it.
const keyOf = (component: StoryComponent) =>
  createHash('sha256').update(JSON.stringify(component)).digest('hex').slice(0, 16);

// CSF files that share a title share a component id, so the components of each are asked for. A name
// that two of them give to different components keeps the one of the file `entry` stands for, the
// file `core/docgen` documents. Only a failure for that file fails the extraction.
const fromEveryStoryFile =
  (docgenProvider: DocgenProvider) =>
  async ({ entry, storyEntries }: ExtractionInput): Promise<Extracted | undefined> => {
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
    if (named.length === 0) {
      return undefined;
    }
    const docs: Record<string, StoryComponent> = {};
    const components: Record<string, string> = {};
    for (const [name, component] of Object.entries<StoryComponent>(
      Object.assign({}, ...named.reverse())
    )) {
      components[name] = keyOf(component);
      docs[components[name]] = component;
    }
    return { id: getComponentIdFromEntry(entry), components, docs };
  };

export function registerStoryComponentsService(options: RegisterStoryComponentsServiceOptions) {
  return registerExtractionService(storyComponentsServiceDef, {
    getIndex: options.getIndex,
    provider: fromEveryStoryFile(options.docgenProvider),
    queryName: 'storyComponents',
    toQueryInput: (id) => ({ id }),
    extractCommand: 'extractStoryComponents',
    // One file with the names of the component id and one for each component, so that no file
    // repeats a component.
    staticFiles: ({ components, docs }, { id }) => ({
      [namesStaticPath(id)]: { components },
      ...Object.fromEntries(
        Object.entries(docs).map(([key, doc]) => [
          componentStaticPath(key),
          { docs: { [key]: doc } },
        ])
      ),
    }),
    writeComponent: (state, key, extracted) => {
      if (extracted) {
        const { docs, ...names } = extracted.payload;
        state.components[key] = names;
        for (const [docKey, doc] of Object.entries(docs)) {
          state.docs[docKey] ??= doc;
        }
      } else {
        delete state.components[key];
      }
      const named = new Set(
        Object.values(state.components).flatMap(({ components }) => Object.values(components))
      );
      for (const docKey of Object.keys(state.docs)) {
        if (!named.has(docKey)) {
          delete state.docs[docKey];
        }
      }
    },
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
