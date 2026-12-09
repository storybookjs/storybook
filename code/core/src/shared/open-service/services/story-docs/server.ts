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
import { isSnippetTemplate, stripHoles } from '../../../../docs-tools/snippetTemplate.ts';
import { importPrefix } from './snippet.ts';
import type {
  PrintedStoryDoc,
  StoryDoc,
  StoryDocsById,
  StoryDocsPayload,
  StoryDocsProvider,
} from './types.ts';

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
   * `features.experimentalLiveServerSnippets`. Without it the story docs carry no templates: a
   * story's code follows no args.
   */
  liveSnippets?: boolean;
};

type FileResult = PromiseSettledResult<StoryDocsPayload | undefined>;

// A story as the Storybook UI reads it: its `markup` and `narrow` as code, or as a template it fills
// with the args. A provider's `template` and `markupRange` are how it printed them, and stay with it.
// Without live snippets every template is its code, so the story's code follows no args; nor does
// one without a template's shape.
function withReadableCode(story: PrintedStoryDoc, liveSnippets: boolean): StoryDoc {
  const { template: _template, markupRange: _markupRange, markup, narrow, ...doc } = story;
  const code = (form: unknown) =>
    typeof form === 'string'
      ? form
      : !isSnippetTemplate(form)
        ? undefined
        : liveSnippets
          ? form
          : stripHoles(form);
  const [shown, narrowShown] = [code(markup), code(narrow)];
  return shown === undefined
    ? doc
    : { ...doc, markup: shown, ...(narrowShown !== undefined && { narrow: narrowShown }) };
}

const withReadableStoryCode = (
  payload: StoryDocsPayload<PrintedStoryDoc> | undefined,
  liveSnippets: boolean
): StoryDocsPayload | undefined =>
  payload && {
    ...payload,
    stories: Object.fromEntries(
      Object.entries(payload.stories).map(([id, story]) => [
        id,
        withReadableCode(story, liveSnippets),
      ])
    ),
  };

function storyDocFromFile(entry: IndexEntry, result: FileResult): StoryDoc | undefined {
  if (result.status === 'rejected') {
    return { id: entry.id, name: entry.name, error: toExtractionError(result.reason) };
  }
  const story = result.value?.stories[entry.id];
  const prefix = importPrefix(result.value?.import);
  // The markup of a story stays without the import block of its file.
  return story?.snippet !== undefined && prefix
    ? { ...story, snippet: prefix + story.snippet, markup: story.markup ?? story.snippet }
    : story;
}

// CSF files that share a title share a component id, but `entry` stands for only one of them.
function withStoriesFromEveryFile(provider: StoryDocsProvider['extract'], liveSnippets: boolean) {
  return async ({ entry, storyEntries }: ExtractionInput) => {
    const fileEntries = [
      ...new Map(storyEntries.map((storyEntry) => [storyEntry.importPath, storyEntry])).values(),
    ];
    if (fileEntries.length < 2) {
      return withReadableStoryCode(await provider({ entry }), liveSnippets);
    }

    const results = await Promise.allSettled(
      fileEntries.map(async (fileEntry) =>
        withReadableStoryCode(await provider({ entry: fileEntry }), liveSnippets)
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
