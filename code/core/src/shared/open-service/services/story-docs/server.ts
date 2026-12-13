import type { ChannelLike } from 'storybook/internal/channels';
import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import {
  getStoryImportPathFromEntry,
  isEligibleStoryEntry,
  isManifestEntry,
} from '../../../../common/utils/select-component-entry.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import {
  type ExtractionInput,
  registerExtractionService,
  subscribeExtractionServiceToModuleGraphChanges,
  toExtractionError,
} from '../extraction-service.server.ts';
import { type StoryDocsServiceState, storyDocsServiceDef } from './definition.ts';
import {
  isSnippetTemplate,
  prependToTemplate,
  stripHoles,
} from '../../../../docs-tools/snippetTemplate.ts';
import { importPrefix } from './snippet.ts';
import type { StoryDoc, StoryDocsById, StoryDocsPayload, StoryDocsProvider } from './types.ts';

export type RegisterStoryDocsServiceOptions = {
  /**
   * Returns the current story index when a service needs it. Callers should bind this to a
   * pre-resolved generator so each call does not re-await generator initialization.
   */
  getIndex: () => Promise<StoryIndex>;
  /**
   * `extract` of the fully composed story-docs provider chain from
   * `presets.apply('experimental_storyDocsProvider', ...)`.
   */
  storyDocsProvider: StoryDocsProvider['extract'];
  /**
   * `features.experimentalLiveServerSnippets`. Without it the story docs carry no templates, so
   * agents and the components manifest read what they read before live snippets.
   */
  liveSnippets?: boolean;
};

type FileResult = PromiseSettledResult<StoryDocsPayload | undefined>;

// Drops a template the preview cannot fill: one without a template's shape, or one that does not
// print the story's snippet while no arg changes. Without live snippets, drops every template.
function withoutUnfillableTemplate(story: StoryDoc, liveSnippets: boolean): StoryDoc {
  const { template, ...doc } = story;
  const fillable =
    template === undefined ||
    (liveSnippets && isSnippetTemplate(template) && stripHoles(template) === story.snippet);
  return fillable ? story : doc;
}

const withoutUnfillableTemplates = (payload: StoryDocsPayload | undefined, liveSnippets: boolean) =>
  payload && {
    ...payload,
    stories: Object.fromEntries(
      Object.entries(payload.stories).map(([id, story]) => [
        id,
        withoutUnfillableTemplate(story, liveSnippets),
      ])
    ),
  };

function storyDocFromFile(entry: IndexEntry, result: FileResult): StoryDoc | undefined {
  if (result.status === 'rejected') {
    return { id: entry.id, name: entry.name, error: toExtractionError(result.reason) };
  }
  const story = result.value?.stories[entry.id];
  if (story?.snippet === undefined) {
    return story;
  }
  const prefix = importPrefix(result.value?.import);
  return {
    ...story,
    snippet: prefix + story.snippet,
    ...(story.template !== undefined && { template: prependToTemplate(prefix, story.template) }),
  };
}

// CSF files that share a title share a component id, but `entry` stands for only one of them.
function withStoriesFromEveryFile(provider: StoryDocsProvider['extract'], liveSnippets: boolean) {
  return async ({ entry, storyEntries }: ExtractionInput) => {
    const fileEntries = [
      ...new Map(storyEntries.map((storyEntry) => [storyEntry.importPath, storyEntry])).values(),
    ];
    if (fileEntries.length < 2 && (isEligibleStoryEntry(entry) || fileEntries.length === 0)) {
      return withoutUnfillableTemplates(await provider({ entry }), liveSnippets);
    }

    const results = await Promise.allSettled(
      fileEntries.map(async (fileEntry) =>
        withoutUnfillableTemplates(await provider({ entry: fileEntry }), liveSnippets)
      )
    );
    const resultByFile = Object.fromEntries(
      fileEntries.map((fileEntry, index) => [fileEntry.importPath, results[index]])
    );

    let component: Omit<StoryDocsPayload, 'import' | 'stories'>;
    if (isEligibleStoryEntry(entry)) {
      const selected = resultByFile[entry.importPath];
      if (selected.status === 'rejected') {
        throw selected.reason;
      }
      if (!selected.value) {
        return undefined;
      }
      // `import` describes one file, so each snippet carries the import block of its own file instead.
      const { import: _import, stories: _stories, ...rest } = selected.value;
      component = rest;
    } else {
      // `entry` is not an eligible story (e.g. a manifest attached-MDX entry when only !manifest
      // stories exist). Never fail extraction because of a !manifest story file, while still
      // collecting each file's stories or per-story error for full-index consumers.
      const fulfilled = results.find(
        (result): result is PromiseFulfilledResult<StoryDocsPayload> =>
          result.status === 'fulfilled' && result.value !== undefined
      );
      if (fulfilled) {
        const { import: _import, stories: _stories, ...rest } = fulfilled.value;
        component = rest;
      } else {
        component = {
          id: getComponentIdFromEntry(entry),
          name: entry.title,
          path: getStoryImportPathFromEntry(entry) ?? entry.importPath,
        };
      }
    }

    return {
      ...component,
      stories: Object.fromEntries(
        storyEntries.flatMap((storyEntry) => {
          const story = storyDocFromFile(storyEntry, resultByFile[storyEntry.importPath]);
          return story ? [[storyEntry.id, story]] : [];
        })
      ),
    };
  };
}

function writeComponent(
  state: StoryDocsServiceState,
  key: string,
  extracted: { payload: StoryDocsPayload; input: ExtractionInput } | undefined
) {
  if (!extracted) {
    delete state.components[key];
    delete state.nonManifestStories[key];
    return;
  }
  const { payload, input } = extracted;
  const manifestStoryIds = new Set(input.storyEntries.filter(isManifestEntry).map(({ id }) => id));
  const manifestStories: StoryDocsById = {};
  const nonManifestStories: StoryDocsById = {};
  for (const [id, story] of Object.entries(payload.stories)) {
    const target = manifestStoryIds.has(id) ? manifestStories : nonManifestStories;
    target[id] = story;
  }
  state.components[key] = { ...payload, stories: manifestStories };
  if (Object.keys(nonManifestStories).length > 0) {
    state.nonManifestStories[key] = nonManifestStories;
  } else {
    delete state.nonManifestStories[key];
  }
}

/** Registers the `core/story-docs` open service against the process-global registry. */
export function registerStoryDocsService(options: RegisterStoryDocsServiceOptions) {
  return registerExtractionService(storyDocsServiceDef, {
    getIndex: options.getIndex,
    provider: withStoriesFromEveryFile(options.storyDocsProvider, Boolean(options.liveSnippets)),
    buildErrorPayload: ({ id, entry, error }) => ({
      id,
      name: entry.title,
      path: getStoryImportPathFromEntry(entry) ?? entry.importPath,
      stories: {},
      error,
    }),
    queryName: 'storyDocs',
    extractCommand: 'extractStoryDocs',
    extractAllCommand: 'extractAllStoryDocs',
    toQueryInput: (id) => ({ id, scope: 'all' as const }),
    writeComponent,
    storySignature: (entry) => `${entry.id} manifest=${isManifestEntry(entry)}`,
  });
}

export function subscribeStoryDocsToModuleGraphChanges(options: {
  channel: ChannelLike;
  getIndex: () => Promise<StoryIndex>;
  workingDir: string;
}) {
  subscribeExtractionServiceToModuleGraphChanges(storyDocsServiceDef, {
    ...options,
    allQueryName: 'storyDocsForAllComponents',
    extractCommand: 'extractStoryDocs',
  });
}
