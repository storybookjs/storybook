import type { ChannelLike } from 'storybook/internal/channels';
import {
  getStoryImportPathFromEntry,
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
  sliceTemplate,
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
// print the story's snippet while no arg changes. Without live snippets, drops every template, and
// the holes of the formatted markup with it. Formatted markup without a template's shape is dropped.
function withoutUnfillableTemplate(story: StoryDoc, liveSnippets: boolean): StoryDoc {
  const { template, formatted, ...doc } = story;
  const fillable =
    template === undefined ||
    (liveSnippets && isSnippetTemplate(template) && stripHoles(template) === story.snippet);
  const forms =
    formatted && Object.values(formatted).every(isSnippetTemplate) ? formatted : undefined;
  return {
    ...doc,
    ...(fillable && template && { template }),
    ...(forms && {
      formatted: fillable
        ? forms
        : Object.fromEntries(
            Object.entries(forms).map(([width, form]) => [width, [stripHoles(form)]])
          ),
    }),
  };
}

// Drops a markup range that is no part of the story's snippet, or that its template cannot print
// by itself because it cuts through a hole, and the formatted markup of that range.
function withoutUnreadableMarkupRange(story: StoryDoc): StoryDoc {
  const { markupRange, formatted: _formatted, ...doc } = story;
  if (markupRange === undefined) {
    return story;
  }
  const { start, end } = markupRange;
  const readable =
    story.snippet !== undefined &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    0 <= start &&
    start <= end &&
    end <= story.snippet.length &&
    (story.template === undefined || sliceTemplate(story.template, start, end) !== undefined);
  return readable ? story : doc;
}

const withoutUnfillableTemplates = (payload: StoryDocsPayload | undefined, liveSnippets: boolean) =>
  payload && {
    ...payload,
    stories: Object.fromEntries(
      Object.entries(payload.stories).map(([id, story]) => [
        id,
        withoutUnreadableMarkupRange(withoutUnfillableTemplate(story, liveSnippets)),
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
  if (!prefix) {
    return story;
  }
  const { start, end } = story.markupRange ?? { start: 0, end: story.snippet.length };
  return {
    ...story,
    snippet: prefix + story.snippet,
    ...(story.template !== undefined && { template: prependToTemplate(prefix, story.template) }),
    markupRange: { start: start + prefix.length, end: end + prefix.length },
  };
}

// CSF files that share a title share a component id, but `entry` stands for only one of them.
function withStoriesFromEveryFile(provider: StoryDocsProvider['extract'], liveSnippets: boolean) {
  return async ({ entry, storyEntries }: ExtractionInput) => {
    const fileEntries = [
      ...new Map(storyEntries.map((storyEntry) => [storyEntry.importPath, storyEntry])).values(),
    ];
    if (fileEntries.length < 2) {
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

    const selected = resultByFile[entry.importPath];
    if (selected.status === 'rejected') {
      throw selected.reason;
    }
    if (!selected.value) {
      return undefined;
    }

    // `import` describes one file, so each snippet carries the import block of its own file instead.
    const { import: _import, ...component } = selected.value;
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
    queryName: 'storyDocs',
    extractCommand: 'extractStoryDocs',
    extractAll: {
      command: 'extractAllStoryDocs',
      buildErrorPayload: ({ id, entry, error }) => ({
        id,
        name: entry.title,
        path: getStoryImportPathFromEntry(entry) ?? entry.importPath,
        stories: {},
        error,
      }),
    },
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
