import { logger } from 'storybook/internal/client-logger';
import {
  CONFIG_ERROR,
  CURRENT_STORY_WAS_SET,
  DOCS_PREPARED,
  PRELOAD_ENTRIES,
  RESET_STORY_ARGS,
  SELECT_STORY,
  SET_CONFIG,
  SET_CURRENT_STORY,
  SET_FILTER,
  SET_INDEX,
  SIDEBAR_FILTER_CHANGED,
  STORY_ARGS_UPDATED,
  STORY_CHANGED,
  STORY_FINISHED,
  STORY_INDEX_INVALIDATED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_SPECIFIED,
  type StoryFinishedPayload,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import { sanitize, toId } from 'storybook/internal/csf';
import type { NavigateOptions } from 'storybook/internal/router';
import { queryFromLocation } from 'storybook/internal/router';
import type {
  API_ComposedRef,
  API_DocsEntry,
  API_FilterFunction,
  API_HashEntry,
  API_IndexHash,
  API_LeafEntry,
  API_LoadedRefData,
  API_PreparedStoryIndex,
  API_StoryEntry,
  API_TestEntry,
  API_ViewMode,
  Args,
  ComponentTitle,
  DocsPreparedPayload,
  SelectStoryPayload,
  StatusValue,
  StoryId,
  StoryIndex,
  StoryName,
  StoryPreparedPayload,
  Tag,
  TagsOptions,
} from 'storybook/internal/types';
import { isReviewManagerRoute } from '../../shared/review/routes.ts';

import { throttle } from 'es-toolkit/function';

import { BUILT_IN_FILTERS } from '../../shared/constants/tags.ts';
import { countStatusesByValue } from '../../shared/status-store/index.ts';
import { getEventMetadata } from '../lib/events.ts';
import {
  addPreparedStories,
  getComponentLookupList,
  getStoriesLookupList,
  isOwnEntry,
  transformStoryIndexToStoriesHash,
} from '../lib/stories.ts';
import type { ModuleFn } from '../lib/types.tsx';
import { buildNavigationUrl } from '../lib/url.ts';
import type { ComposedRef } from '../root.tsx';
import { fullStatusStore } from '../stores/status.ts';
import { computeStatusFilterFn, parseStatusesParam, serializeStatusesParam } from './statuses.ts';
import {
  computeStaticFilterFn,
  computeTagsFilterFn,
  getDefaultTagsFromPreset,
  parseTagsParam,
  serializeTagsParam,
} from './tags.ts';

/** Sent by composed Storybooks built with 10.x or earlier (their addon-links). */
type LegacySelectStoryPayload = {
  /** @deprecated Use `title`. */
  kind?: ComponentTitle;
  /** @deprecated Use `name`. */
  story?: StoryName;
  viewMode?: API_ViewMode;
  scrollTo?: string;
};

/**
 * Accepts the deprecated `kind`/`story` keys so cross-story links inside composed
 * Storybooks built with 10.x or earlier keep navigating; everything downstream is modern-only.
 */
type SelectStoryEvent = SelectStoryPayload | LegacySelectStoryPayload;

const normalizeSelectStoryPayload = (payload: SelectStoryEvent): SelectStoryPayload => {
  if ('storyId' in payload) {
    return payload;
  }
  const { viewMode, scrollTo } = payload;
  const title =
    ('title' in payload && payload.title) || ('kind' in payload ? payload.kind : undefined);
  const name =
    ('name' in payload && payload.name) || ('story' in payload ? payload.story : undefined);
  return { title, name, viewMode, scrollTo };
};

const STORY_INDEX_PATH = './index.json';

const TAGS_FILTER = 'tags-filter';
const STATIC_FILTER = 'static-filter';
const STATUS_FILTER = 'status-filter';
const STATUS_CHANGE_REBUILD_THROTTLE = 500;

const BUILT_IN_TAG_IDS = new Set(Object.keys(BUILT_IN_FILTERS));

type Direction = -1 | 1;
type ParameterName = string;

type StoryUpdate = Partial<
  Pick<API_StoryEntry, 'prepared' | 'parameters' | 'initialArgs' | 'argTypes' | 'args'>
>;

type DocsUpdate = Partial<Pick<API_DocsEntry, 'prepared' | 'parameters'>>;

export interface SubState extends API_LoadedRefData {
  storyId: StoryId;
  internal_index?: API_PreparedStoryIndex;
  viewMode: API_ViewMode;
  filters: Record<string, API_FilterFunction>;
  tagPresets: TagsOptions;
  defaultIncludedTagFilters: Tag[];
  defaultExcludedTagFilters: Tag[];
  includedTagFilters: Tag[];
  excludedTagFilters: Tag[];
  includedStatusFilters: StatusValue[];
  excludedStatusFilters: StatusValue[];
}

export interface SubAPI {
  /**
   * The `storyId` method is a reference to the `toId` function from `@storybook/csf`, which is used
   * to generate a unique ID for a story. This ID is used to identify a specific story in the
   * Storybook index.
   *
   * @type {typeof toId}
   */
  storyId: typeof toId;
  /**
   * Resolves a story, docs, component or group ID to its corresponding hash entry in the index.
   *
   * @param {StoryId} storyId - The ID of the story to resolve.
   * @param {string} [refsId] - The ID of the refs to use for resolving the story.
   * @returns {API_HashEntry} - The hash entry corresponding to the given story ID.
   */
  resolveStory: (storyId: StoryId, refsId?: string) => API_HashEntry | undefined;
  /**
   * Resolves an entry ID to the first docs or story entry that qualifies as its child.
   * Use this to implement preloading or navigating from a group/component entry.
   *
   * @param {StoryId} entryId - The ID of the entry to resolve.
   * @param {string} [refId] - The ID of the ref the entry belongs to.
   * @returns {API_LeafEntry | undefined} The first qualifying child for `entryId`.
   */
  resolveLeafEntry: (entryId: StoryId, refId?: string) => API_LeafEntry | undefined;
  /**
   * Selects the first story to display in the Storybook UI.
   *
   * @returns {void}
   */
  selectFirstStory: () => void;
  /**
   * Selects a story to display in the Storybook UI.
   *
   * @param {string} [kindOrId] - The kind or ID of the story to select.
   * @param {StoryId} [story] - The ID of the story to select.
   * @param {Object} [obj] - An optional object containing additional options.
   * @param {string} [obj.ref] - The ref ID of the story to select.
   * @param {API_ViewMode} [obj.viewMode] - The view mode to display the story in.
   * @returns {void}
   */
  selectStory: (
    kindOrId?: string,
    story?: StoryId,
    obj?: { ref?: string; viewMode?: API_ViewMode; scrollTo?: string }
  ) => void;
  /**
   * Returns the current story's data, including its ID, kind, name, and parameters.
   *
   * @returns {API_LeafEntry} The current story's data.
   */
  getCurrentStoryData: () => API_LeafEntry;
  /**
   * Returns the current story index.
   *
   * @returns {API_PreparedStoryIndex | undefined} The current story index, or undefined if not yet
   *   loaded.
   */
  getIndex: () => API_PreparedStoryIndex | undefined;
  /**
   * Sets the prepared story index to the given value.
   *
   * @param {API_PreparedStoryIndex} index - The prepared story index to set.
   * @returns {Promise<void>} A promise that resolves when the prepared story index has been set.
   */
  setIndex: (index: API_PreparedStoryIndex) => Promise<void>;

  /**
   * Jumps to the first entry of the next or previous component, or to the next or previous
   * unattached docs page. At the edge of a Storybook, continues into the next or previous composed
   * Storybook that has entries, in sidebar order.
   *
   * @param {Direction} direction - The direction to jump. Use -1 to jump backwards and 1 to jump
   *   forwards.
   * @returns {void}
   */
  jumpToSubtree: (direction: Direction) => void;
  /**
   * Jumps to the next or previous story in the story index. At the edge of a Storybook, continues
   * into the next or previous composed Storybook that has entries, in sidebar order.
   *
   * @param {Direction} direction - The direction to jump. Use -1 to jump to the previous story, and
   *   1 to jump to the next story.
   * @returns {void}
   */
  jumpToStory: (direction: Direction) => void;
  /**
   * Returns the data for the given story ID and optional ref ID.
   *
   * @param {StoryId} storyId - The ID of the story to retrieve data for.
   * @param {string} [refId] - The ID of the ref to retrieve data for. If not provided, retrieves
   *   data for the default ref.
   * @returns {API_LeafEntry} The data for the given story ID and optional ref ID.
   */
  getData: (storyId: StoryId, refId?: string) => API_LeafEntry;
  /**
   * Returns a boolean indicating whether the given story ID and optional ref ID have been prepared.
   *
   * @param {StoryId} storyId - The ID of the story to check.
   * @param {string} [refId] - The ID of the ref to check. If not provided, checks all refs for the
   *   given story ID.
   * @returns {boolean} A boolean indicating whether the given story ID and optional ref ID have
   *   been prepared.
   */
  isPrepared: (storyId: StoryId, refId?: string) => boolean;
  /**
   * Returns the parameters for the given story ID and optional ref ID.
   *
   * @param {StoryId | { storyId: StoryId; refId: string }} storyId - The ID of the story to
   *   retrieve parameters for, or an object containing the story ID and ref ID.
   * @param {ParameterName} [parameterName] - The name of the parameter to retrieve. If not
   *   provided, returns all parameters.
   * @returns {API_StoryEntry['parameters'] | any} The parameters for the given story ID and
   *   optional ref ID.
   */
  getParameters: (
    storyId: StoryId | { storyId: StoryId; refId: string },
    parameterName?: ParameterName
  ) => API_StoryEntry['parameters'] | any;
  /**
   * Returns the current value of the specified parameter for the currently selected story.
   *
   * @template S - The type of the parameter value.
   * @param {ParameterName} [parameterName] - The name of the parameter to retrieve. If not
   *   provided, returns all parameters.
   * @returns {S} The value of the specified parameter for the currently selected story.
   */
  getCurrentParameter<S>(parameterName?: ParameterName): S;
  /**
   * Updates the arguments for the given story with the provided new arguments.
   *
   * @param {API_StoryEntry | API_TestEntry} story - The story to update the arguments for.
   * @param {Args} newArgs - The new arguments to set for the story.
   * @returns {void}
   */
  updateStoryArgs(story: API_StoryEntry | API_TestEntry, newArgs: Args): void;
  /**
   * Resets the arguments for the given story to their initial values.
   *
   * @param {API_StoryEntry | API_TestEntry} story - The story to reset the arguments for.
   * @param {string[]} [argNames] - An optional array of argument names to reset. If not provided,
   *   all arguments will be reset.
   * @returns {void}
   */
  resetStoryArgs: (story: API_StoryEntry | API_TestEntry, argNames?: string[]) => void;
  /**
   * Finds the leaf entry for the given story ID in the given story index.
   *
   * @param {API_IndexHash} index - The story index to search for the leaf entry in.
   * @param {StoryId} storyId - The ID of the story to find the leaf entry for.
   * @returns {API_LeafEntry | undefined} The leaf entry for the given story ID, or undefined if no
   *   leaf entry was found.
   */
  findLeafEntry(index: API_IndexHash, storyId: StoryId): API_LeafEntry | undefined;
  /**
   * Finds the leaf story ID for the given component or group ID in the given index.
   *
   * @param {API_IndexHash} index - The story index to search for the leaf story ID in.
   * @param {StoryId} storyId - The ID of the story to find the leaf story ID for.
   * @returns {StoryId | undefined} The ID of the leaf story, or undefined if no leaf story was
   *   found.
   */
  findLeafStoryId(index: API_IndexHash, storyId: StoryId): StoryId | undefined;
  /**
   * Finds all the leaf story IDs for the given entry ID in the given index.
   *
   * @param {StoryId} entryId - The ID of the entry to find the leaf story IDs for.
   * @returns {StoryId[]} The IDs of all the leaf stories, or an empty array if no leaf stories were
   *   found.
   */
  findAllLeafStoryIds(entryId: string): StoryId[];
  /**
   * Finds the ID of the sibling story in the given direction for the given story ID in the given
   * story index.
   *
   * @param {StoryId} storyId - The ID of the story to find the sibling of.
   * @param {API_IndexHash} index - The story index to search for the sibling in.
   * @param {Direction} direction - The direction to search for the sibling in.
   * @param {boolean} toSiblingGroup - When true, skips over leafs within the same group.
   * @returns {StoryId} The ID of the sibling story, or null if no sibling was found.
   */
  findSiblingStoryId(
    storyId: StoryId,
    index: API_IndexHash,
    direction: Direction,
    toSiblingGroup: boolean // when true, skip over leafs within the same group
  ): StoryId;
  /**
   * Fetches the story index from the server.
   *
   * @returns {Promise<void>} A promise that resolves when the index has been fetched.
   */
  fetchIndex: () => Promise<void>;
  /**
   * Updates the story with the given ID with the provided update object.
   *
   * @param {StoryId} storyId - The ID of the story to update.
   * @param {StoryUpdate} update - An object containing the updated story information.
   * @param {API_ComposedRef} [ref] - The composed ref of the story to update.
   * @returns {Promise<void>} A promise that resolves when the story has been updated.
   */
  updateStory: (storyId: StoryId, update: StoryUpdate, ref?: API_ComposedRef) => Promise<void>;
  /**
   * Updates the documentation for the given story ID with the given update object.
   *
   * @param {StoryId} storyId - The ID of the story to update.
   * @param {DocsUpdate} update - An object containing the updated documentation information.
   * @param {API_ComposedRef} [ref] - The composed ref of the story to update.
   * @returns {Promise<void>} A promise that resolves when the documentation has been updated.
   */
  updateDocs: (storyId: StoryId, update: DocsUpdate, ref?: API_ComposedRef) => Promise<void>;
  /**
   * Sets the preview as initialized.
   *
   * @param {ComposedRef} [ref] - The composed ref of the story to set as initialized.
   * @returns {Promise<void>} A promise that resolves when the preview has been set as initialized.
   */
  setPreviewInitialized: (ref?: ComposedRef) => Promise<void>;
  /**
   * Registers one sidebar filter. A story or docs entry shows only when every registered filter
   * passes. Pass a function that always returns true to stop filtering for that id.
   */
  setFilter: (id: string, filterFunction: API_FilterFunction) => Promise<void>;
  /**
   * Registers several sidebar filters at once, then re-applies the story index.
   */
  setFilters: (filters: Record<string, API_FilterFunction>) => Promise<void>;

  /** Resets tag filters in the sidebar to the default filters. */
  resetTagFilters(): Promise<void>;
  /**
   * Replaces all tag filters in the sidebar with the provided included and excluded lists.
   *
   * @param included The tags to include in the filtered stories list
   * @param excluded The tags to filter out (exclude) from the stories list
   */
  setAllTagFilters(included: Tag[], excluded: Tag[]): Promise<void>;
  /**
   * Adds tag filters to the included or excluded filter lists. Included filters are included in the
   * stories list, whereas excluded filters are filtered out.
   *
   * @param tags The tags to add as filters.
   * @param excluded Whether to add the tags to the include or exclude filter list.
   */
  addTagFilters(tags: Tag[], excluded: boolean): Promise<void>;
  /**
   * Removes tag filters from both the included and excluded filter lists.
   *
   * @param tags The tags to remove from filters.
   */
  removeTagFilters(tags: Tag[]): Promise<void>;

  /** Resets status filters in the sidebar (clears both included and excluded). */
  resetStatusFilters(): Promise<void>;
  /**
   * Replaces all status filters in the sidebar with the provided included and excluded lists.
   *
   * @param included The status values to include in the filtered stories list
   * @param excluded The status values to filter out (exclude) from the stories list
   */
  setAllStatusFilters(included: StatusValue[], excluded: StatusValue[]): Promise<void>;
  /**
   * Adds status filters to the included or excluded filter lists.
   *
   * @param statuses The status values to add as filters.
   * @param excluded Whether to add to the include or exclude filter list.
   */
  addStatusFilters(statuses: StatusValue[], excluded: boolean): Promise<void>;
  /**
   * Removes status filters from both the included and excluded filter lists.
   *
   * @param statuses The status values to remove from filters.
   */
  removeStatusFilters(statuses: StatusValue[]): Promise<void>;
}

const removedOptions = ['enableShortcuts', 'theme', 'showRoots'];

function removeRemovedOptions<T extends Record<string, any> = Record<string, any>>(options?: T): T {
  if (!options || typeof options === 'string') {
    return options!;
  }
  const result: T = { ...options } as T;

  removedOptions.forEach((option) => {
    if (option in result) {
      delete result[option];
    }
  });

  return result;
}

type FilterType = 'tag' | 'status';

const FILTER_KEYS = {
  tag: { included: 'includedTagFilters', excluded: 'excludedTagFilters' },
  status: { included: 'includedStatusFilters', excluded: 'excludedStatusFilters' },
} as const;

type FilterTelemetryChange = {
  filterType: FilterType;
  filterId: string;
  action: 'include' | 'exclude' | 'remove';
};

export const init: ModuleFn<SubAPI, SubState> = ({
  fullAPI,
  store,
  navigate,
  provider,
  state: { location } = {} as any,
  storyId: initialStoryId,
  viewMode: initialViewMode,
  docsOptions = {},
}) => {
  const navigateWithQueryParams = (path: string, options?: NavigateOptions) => {
    const { customQueryParams } = store.getState();
    navigate(buildNavigationUrl(path, customQueryParams ?? {}), options);
  };

  const persistFilters = (inputPatch: Parameters<typeof store.setState>[0]) => {
    return store.setState(inputPatch, {
      persistence: 'url' as const,
      serialize: (s: ReturnType<typeof store.getState>) => {
        const tagsValue = serializeTagsParam(s.includedTagFilters, s.excludedTagFilters);
        const statusesValue = serializeStatusesParam(
          s.includedStatusFilters,
          s.excludedStatusFilters
        );
        return { tags: tagsValue ?? null, statuses: statusesValue ?? null };
      },
    });
  };

  let urlFilterTelemetryEmitted = false;

  const addFilters = async (
    type: FilterType,
    items: string[],
    excluded: boolean
  ): Promise<void> => {
    const { included, excluded: excludedKey } = FILTER_KEYS[type];
    const state = store.getState();
    const newIncluded = new Set(state[included] as string[]);
    const newExcluded = new Set(state[excludedKey] as string[]);
    for (const item of items) {
      const [target, other] = excluded ? [newExcluded, newIncluded] : [newIncluded, newExcluded];
      other.delete(item);
      target.add(item);
    }
    await persistFilters({
      [included]: Array.from(newIncluded),
      [excludedKey]: Array.from(newExcluded),
    });
  };

  const removeFilters = async (type: FilterType, items: string[]): Promise<void> => {
    const { included, excluded } = FILTER_KEYS[type];
    const state = store.getState();
    const itemSet = new Set(items);
    await persistFilters({
      [included]: (state[included] as string[]).filter((v) => !itemSet.has(v)),
      [excluded]: (state[excluded] as string[]).filter((v) => !itemSet.has(v)),
    });
  };

  const emitFilterTelemetry = (trigger: 'interaction' | 'url', changed?: FilterTelemetryChange) => {
    const state = store.getState();
    const includedTags = (state.includedTagFilters ?? []).filter((id) => BUILT_IN_TAG_IDS.has(id));
    const excludedTags = (state.excludedTagFilters ?? []).filter((id) => BUILT_IN_TAG_IDS.has(id));

    const includedStatuses = state.includedStatusFilters ?? [];
    const excludedStatuses = state.excludedStatusFilters ?? [];

    const storyCounts: Record<string, number> = {};
    const entries = state.internal_index ? Object.values(state.internal_index.entries) : [];
    for (const tagId of new Set([...includedTags, ...excludedTags])) {
      const filterDef = BUILT_IN_FILTERS[tagId as keyof typeof BUILT_IN_FILTERS];
      storyCounts[tagId] = entries.filter((entry) => filterDef(entry)).length;
    }
    if (includedStatuses.length > 0 || excludedStatuses.length > 0) {
      const statusCounts = countStatusesByValue(fullStatusStore.getAll());
      for (const statusValue of new Set([...includedStatuses, ...excludedStatuses])) {
        if (statusCounts[statusValue] !== undefined) {
          storyCounts[statusValue] = statusCounts[statusValue];
        }
      }
    }

    provider.channel?.emit(SIDEBAR_FILTER_CHANGED, {
      trigger,
      changed,
      activeTagFilters: { included: includedTags, excluded: excludedTags },
      activeStatusFilters: { included: includedStatuses, excluded: excludedStatuses },
      storyCounts,
    });
  };

  // The one lookup behind a jump and its preload, so that the two cannot drift apart.
  const findJumpTarget = (
    direction: Direction,
    toSiblingGroup: boolean
  ): { storyId: StoryId; refId?: string } | undefined => {
    const { filteredIndex, storyId, refs, refId } = store.getState();
    const hash = refId ? refs[refId]?.filteredIndex : filteredIndex;

    // cannot navigate when there's no current selection
    if (!hash || !api.getData(storyId, refId)) {
      return undefined;
    }

    const getJumpGroups = (index: API_IndexHash) =>
      toSiblingGroup
        ? getComponentLookupList(index)
        : getStoriesLookupList(index).map((id) => [id]);

    const siblingId = api.findSiblingStoryId(storyId, hash, direction, toSiblingGroup);
    if (siblingId) {
      return { storyId: siblingId, refId };
    }

    // an entry outside the jump groups, such as a filtered-out story, is not at an edge
    if (!getJumpGroups(hash).some((ids) => ids.includes(storyId))) {
      return undefined;
    }

    // built like the sidebar's dataset, because an object puts numeric ref ids first
    const localId = 'storybook_internal';
    const storybooks = Object.entries<{ filteredIndex?: API_IndexHash }>({
      [localId]: { filteredIndex },
      ...refs,
    });
    const position = storybooks.findIndex(([id]) => id === (refId || localId));
    const storybooksAhead =
      direction > 0 ? storybooks.slice(position + 1) : storybooks.slice(0, position).reverse();

    for (const [id, { filteredIndex: index = {} }] of storybooksAhead) {
      const targetId = getJumpGroups(index).at(direction > 0 ? 0 : -1)?.[0];
      if (targetId) {
        return { storyId: targetId, refId: id === localId ? undefined : id };
      }
    }
    return undefined;
  };

  const api: SubAPI = {
    storyId: toId,
    getData: (storyId, refId): any => {
      const result = api.resolveStory(storyId, refId);
      if (result?.type === 'story' || result?.type === 'docs') {
        return result;
      }
      return undefined;
    },
    isPrepared: (storyId, refId) => {
      const data = api.getData(storyId, refId);
      if (!data) {
        return false;
      }
      return data.type === 'story' ? data.prepared : true;
    },
    resolveStory: (storyId, refId) => {
      const { refs, index } = store.getState();
      if (refId && !refs[refId]) {
        return undefined;
      }
      if (refId) {
        return refs?.[refId]?.index?.[storyId] ?? undefined;
      }
      return index ? index[storyId] : undefined;
    },
    resolveLeafEntry: (entryId, refId) => {
      const { refs, index, filteredIndex } = store.getState();
      const entry = (refId ? refs[refId]?.index : index)?.[entryId];
      if (entry?.type === 'docs' || entry?.type === 'story') {
        return entry;
      }
      const filteredHash = refId ? refs[refId]?.filteredIndex : filteredIndex;
      return entry && filteredHash ? api.findLeafEntry(filteredHash, entryId) : undefined;
    },
    getCurrentStoryData: () => {
      const { storyId, refId } = store.getState();

      return api.getData(storyId, refId);
    },
    getIndex: () => {
      const { internal_index } = store.getState();
      return internal_index;
    },
    getParameters: (storyIdOrCombo, parameterName) => {
      const { storyId, refId } =
        typeof storyIdOrCombo === 'string'
          ? { storyId: storyIdOrCombo, refId: undefined }
          : storyIdOrCombo;
      const data = api.getData(storyId, refId);

      if (['story', 'docs'].includes(data?.type)) {
        const { parameters } = data;

        if (parameters) {
          return parameterName ? parameters[parameterName] : parameters;
        }
      }

      return null;
    },
    getCurrentParameter: (parameterName) => {
      const { storyId, refId } = store.getState();
      const parameters = api.getParameters({ storyId, refId: refId as string }, parameterName);
      // FIXME Returning falsey parameters breaks a bunch of toolbars code,
      // so this strange logic needs to be here until various client code is updated.
      return parameters || undefined;
    },
    jumpToSubtree: (direction) => {
      const target = findJumpTarget(direction, true);

      if (target) {
        api.selectStory(target.storyId, undefined, { ref: target.refId });
      }
    },
    jumpToStory: (direction) => {
      const target = findJumpTarget(direction, false);

      if (target) {
        api.selectStory(target.storyId, undefined, { ref: target.refId });
      }
    },
    selectFirstStory: () => {
      const state = store.getState();
      const { filteredIndex } = state;

      if (filteredIndex) {
        const firstStory = Object.keys(filteredIndex).find(
          (id) => filteredIndex[id].type === 'story'
        );
        if (firstStory) {
          api.selectStory(firstStory);
        }
        return;
      }

      const { index } = state;
      if (!index) {
        return;
      }

      const firstStory = Object.keys(index).find((id) => index[id].type === 'story');

      if (firstStory) {
        api.selectStory(firstStory);
        return;
      }

      navigateWithQueryParams('/');
    },
    selectStory: (titleOrId = undefined, name = undefined, options = {}) => {
      const { ref, scrollTo } = options;
      const { storyId, index, filteredIndex, refs, settings } = store.getState();

      const gotoStory = (entry?: API_HashEntry) => {
        if (entry?.type === 'docs' || entry?.type === 'story') {
          store.setState({ settings: { ...settings, lastTrackedStoryId: entry.id } });
          navigateWithQueryParams(
            `/${entry.type}/${entry.refId ? `${entry.refId}_${entry.id}` : entry.id}${scrollTo ? `#${scrollTo}` : ''}`
          );
          return true;
        }
        return false;
      };

      const kindSlug = storyId?.split('--', 2)[0];
      const hash = ref ? refs[ref].index : index;
      const filteredHash = ref ? refs[ref].filteredIndex : filteredIndex;
      if (!hash || !filteredHash) {
        return;
      }

      if (!name) {
        // Find the entry (group, component, story or docs) that is referred to
        const entry = titleOrId
          ? hash[titleOrId] ||
            hash[sanitize(titleOrId)] ||
            // Unattached docs pages have no entry keyed by their title
            Object.values(hash).find(
              (e) => e.type === 'docs' && sanitize(e.title) === sanitize(titleOrId)
            )
          : hash[kindSlug];

        if (!entry) {
          throw new Error(`Unknown id or title: '${titleOrId}'`);
        }

        gotoStory(api.resolveLeafEntry(entry.id, ref));
      } else if (!titleOrId) {
        // Navigate to a named story/docs within the current component (i.e. "kind")
        // This is a slugified version of the kind, but that's OK, our toId function is idempotent
        gotoStory(hash[toId(kindSlug, name)]);
      } else {
        const id = ref ? `${ref}_${toId(titleOrId, name)}` : toId(titleOrId, name);
        if (hash[id]) {
          gotoStory(hash[id]);
        } else {
          // Support legacy API with component permalinks, where kind is `x/y` but permalink is 'z'
          const entry = hash[sanitize(titleOrId)];
          if (entry?.type === 'component') {
            const foundId = entry.children.find((childId) => hash[childId].name === name);
            gotoStory(foundId ? hash[foundId] : undefined);
          }
        }
      }
    },
    findLeafEntry(index, storyId) {
      const entry = index[storyId];
      if (!entry) {
        return undefined;
      }
      if (entry.type === 'docs' || entry.type === 'story') {
        return entry;
      }

      const ownEntryId =
        entry.type === 'component'
          ? entry.children.find((childId) => isOwnEntry(entry, index[childId]))
          : undefined;
      const childId = ownEntryId ?? entry.children.find((childId) => index[childId]);
      return childId ? api.findLeafEntry(index, childId) : undefined;
    },
    findLeafStoryId(index, storyId) {
      return api.findLeafEntry(index, storyId)?.id;
    },
    findAllLeafStoryIds(entryId) {
      const { index } = store.getState();
      if (!index) {
        return [];
      }
      const findChildEntriesRecursively = (currentEntryId: StoryId, results: StoryId[] = []) => {
        const node = index[currentEntryId];
        if (!node) {
          return results;
        }
        if (node.type === 'story') {
          results.push(node.id);
        }
        if ('children' in node) {
          node.children?.forEach((childId) => findChildEntriesRecursively(childId, results));
        }
        return results;
      };
      return findChildEntriesRecursively(entryId, []);
    },
    findSiblingStoryId(storyId, index, direction, toSiblingGroup): any {
      if (toSiblingGroup) {
        const lookupList = getComponentLookupList(index);
        const position = lookupList.findIndex((i) => i.includes(storyId));

        // cannot navigate beyond fist or last
        if (position === lookupList.length - 1 && direction > 0) {
          return;
        }
        if (position === 0 && direction < 0) {
          return;
        }

        if (lookupList[position + direction]) {
          return lookupList[position + direction][0];
        }
        return;
      }
      const lookupList = getStoriesLookupList(index);
      const position = lookupList.indexOf(storyId);

      // cannot navigate beyond fist or last
      if (position === lookupList.length - 1 && direction > 0) {
        return;
      }
      if (position === 0 && direction < 0) {
        return;
      }

      return lookupList[position + direction];
    },
    updateStoryArgs: (story, updatedArgs) => {
      const { id: storyId, refId } = story;
      provider.channel?.emit(UPDATE_STORY_ARGS, {
        storyId,
        updatedArgs,
        options: { target: refId },
      });
    },
    resetStoryArgs: (story, argNames) => {
      const { id: storyId, refId } = story;
      provider.channel?.emit(RESET_STORY_ARGS, {
        storyId,
        argNames,
        options: { target: refId },
      });
    },
    fetchIndex: async () => {
      try {
        const result = await fetch(STORY_INDEX_PATH);

        if (result.status !== 200) {
          throw new Error(await result.text());
        }

        const storyIndex = (await result.json()) as StoryIndex;

        await api.setIndex(storyIndex);
      } catch (err: any) {
        await store.setState({ indexError: err });
      }
    },
    // The story index we receive on SET_INDEX is "prepared" in that it has parameters
    // The story index we receive on fetchStoryIndex is not, but all the prepared fields are optional
    // so we can cast one to the other easily enough
    setIndex: async (input) => {
      const { filteredIndex: oldFilteredHash, index: oldHash, filters } = store.getState();
      const allStatuses = fullStatusStore.getAll();
      const newFilteredHash = transformStoryIndexToStoriesHash(input, {
        provider,
        docsOptions,
        filters,
        allStatuses,
        statusFilterKey: STATUS_FILTER,
      });
      const newHash = transformStoryIndexToStoriesHash(input, {
        provider,
        docsOptions,
        filters: {},
        allStatuses,
      });

      await store.setState({
        internal_index: input,
        filteredIndex: addPreparedStories(newFilteredHash, oldFilteredHash),
        index: addPreparedStories(newHash, oldHash),
        indexError: undefined,
      });
    },
    // FIXME: is there a bug where filtered stories get added back in on updateStory???
    updateStory: async (
      storyId: StoryId,
      update: StoryUpdate,
      ref?: API_ComposedRef
    ): Promise<void> => {
      if (!ref) {
        const { index, filteredIndex } = store.getState();
        if (index && index[storyId]) {
          index[storyId] = {
            ...index[storyId],
            ...update,
          } as API_StoryEntry;
        }
        if (filteredIndex && filteredIndex[storyId]) {
          filteredIndex[storyId] = {
            ...filteredIndex[storyId],
            ...update,
          } as API_StoryEntry;
        }
        if (index || filteredIndex) {
          await store.setState({ index, filteredIndex });
        }
      } else {
        const { id: refId, index, filteredIndex }: any = ref;
        // Cache the runtime enrichment on the ref so it survives index (re)builds in `setRef` and is
        // applied even when it arrives before the ref index is first composed (the deep-link race in
        // #34553, where the preview sends STORY_PREPARED once, before the index has been composed).
        const storyUpdates = {
          ...ref.storyUpdates,
          [storyId]: { ...ref.storyUpdates?.[storyId], ...update },
        };
        if (index && index[storyId]) {
          index[storyId] = {
            ...index[storyId],
            ...update,
          } as API_StoryEntry;
        }
        if (filteredIndex && filteredIndex[storyId]) {
          filteredIndex[storyId] = {
            ...filteredIndex[storyId],
            ...update,
          } as API_StoryEntry;
        }
        await fullAPI.updateRef(refId, { index, filteredIndex, storyUpdates });
      }
    },
    updateDocs: async (
      docsId: StoryId,
      update: DocsUpdate,
      ref?: API_ComposedRef
    ): Promise<void> => {
      if (!ref) {
        const { index, filteredIndex } = store.getState();
        if (index) {
          index[docsId] = {
            ...index[docsId],
            ...update,
          } as API_DocsEntry;
        }
        if (filteredIndex) {
          filteredIndex[docsId] = {
            ...filteredIndex[docsId],
            ...update,
          } as API_DocsEntry;
        }
        if (index || filteredIndex) {
          await store.setState({ index, filteredIndex });
        }
      } else {
        const { id: refId, index, filteredIndex }: any = ref;
        const storyUpdates = {
          ...ref.storyUpdates,
          [docsId]: { ...ref.storyUpdates?.[docsId], ...update },
        };
        if (index && index[docsId]) {
          index[docsId] = {
            ...index[docsId],
            ...update,
          } as API_DocsEntry;
        }
        if (filteredIndex && filteredIndex[docsId]) {
          filteredIndex[docsId] = {
            ...filteredIndex[docsId],
            ...update,
          } as API_DocsEntry;
        }
        await fullAPI.updateRef(refId, { index, filteredIndex, storyUpdates });
      }
    },
    setPreviewInitialized: async (ref) => {
      if (!ref) {
        store.setState({ previewInitialized: true });
      } else {
        fullAPI.updateRef(ref.id, { previewInitialized: true });
      }
    },

    setFilter: async (id, filterFunction) => {
      await api.setFilters({ [id]: filterFunction });
    },

    setFilters: async (filters) => {
      await store.setState((state) => ({ filters: { ...state.filters, ...filters } }));
      if (!(await applyCurrentFilters())) {
        return;
      }

      for (const id of Object.keys(filters)) {
        provider.channel?.emit(SET_FILTER, { id });
      }
    },

    resetTagFilters: async () => {
      await persistFilters((s) => ({
        includedTagFilters: s.defaultIncludedTagFilters,
        excludedTagFilters: s.defaultExcludedTagFilters,
      }));

      await recomputeTagsFilter();
    },

    setAllTagFilters: async (included: Tag[], excluded: Tag[]) => {
      await persistFilters({ includedTagFilters: included, excludedTagFilters: excluded });

      await recomputeTagsFilter();
    },

    addTagFilters: async (tags: Tag[], excluded: boolean) => {
      await addFilters('tag', tags, excluded);
      await recomputeTagsFilter();
      if (tags.length === 1 && BUILT_IN_TAG_IDS.has(tags[0])) {
        emitFilterTelemetry('interaction', {
          filterType: 'tag',
          filterId: tags[0],
          action: excluded ? 'exclude' : 'include',
        });
      }
    },

    removeTagFilters: async (tags: Tag[]) => {
      await removeFilters('tag', tags);
      await recomputeTagsFilter();
      if (tags.length === 1 && BUILT_IN_TAG_IDS.has(tags[0])) {
        emitFilterTelemetry('interaction', {
          filterType: 'tag',
          filterId: tags[0],
          action: 'remove',
        });
      }
    },

    resetStatusFilters: async () => {
      await persistFilters({ includedStatusFilters: [], excludedStatusFilters: [] });
      await recomputeStatusFilter();
    },

    setAllStatusFilters: async (included: StatusValue[], excluded: StatusValue[]) => {
      const prevState = store.getState();
      const prevIncluded = new Set(prevState.includedStatusFilters ?? []);
      const prevExcluded = new Set(prevState.excludedStatusFilters ?? []);
      const nextIncluded = new Set(included);
      const nextExcluded = new Set(excluded);

      await persistFilters({ includedStatusFilters: included, excludedStatusFilters: excluded });
      await recomputeStatusFilter();

      const changedIds = new Set<StatusValue>([
        ...prevIncluded,
        ...prevExcluded,
        ...nextIncluded,
        ...nextExcluded,
      ]);
      for (const id of changedIds) {
        const wasIncluded = prevIncluded.has(id);
        const wasExcluded = prevExcluded.has(id);
        const isIncluded = nextIncluded.has(id);
        const isExcluded = nextExcluded.has(id);
        if (wasIncluded === isIncluded && wasExcluded === isExcluded) {
          continue;
        }
        let action: FilterTelemetryChange['action'];
        if (isIncluded) {
          action = 'include';
        } else if (isExcluded) {
          action = 'exclude';
        } else {
          action = 'remove';
        }
        emitFilterTelemetry('interaction', {
          filterType: 'status',
          filterId: id,
          action,
        });
      }
    },

    addStatusFilters: async (statuses: StatusValue[], excluded: boolean) => {
      await addFilters('status', statuses, excluded);
      await recomputeStatusFilter();
      if (statuses.length === 1) {
        emitFilterTelemetry('interaction', {
          filterType: 'status',
          filterId: statuses[0],
          action: excluded ? 'exclude' : 'include',
        });
      }
    },

    removeStatusFilters: async (statuses: StatusValue[]) => {
      await removeFilters('status', statuses);
      await recomputeStatusFilter();
      if (statuses.length === 1) {
        emitFilterTelemetry('interaction', {
          filterType: 'status',
          filterId: statuses[0],
          action: 'remove',
        });
      }
    },
  };

  const applyCurrentFilters = async () => {
    const { internal_index: index } = store.getState();

    if (!index) {
      return false;
    }

    await api.setIndex(index);

    const refs = await fullAPI.getRefs();
    for (const [refId, { internal_index, ...ref }] of Object.entries(refs)) {
      await fullAPI.setRef(refId, { ...ref, storyIndex: internal_index }, true);
    }

    return true;
  };

  // Simple queue so status-filter rebuilds never overlap.
  let statusFilterRebuildQueued = false;
  let statusFilterRebuildInFlight = false;

  const flushStatusFilterRebuild = async () => {
    if (statusFilterRebuildInFlight) {
      return;
    }
    statusFilterRebuildInFlight = true;
    try {
      while (statusFilterRebuildQueued) {
        statusFilterRebuildQueued = false;
        try {
          await applyCurrentFilters();
        } catch (error) {
          logger.warn('Failed to rebuild story index after status change:', error);
        }
      }
    } finally {
      statusFilterRebuildInFlight = false;
      if (statusFilterRebuildQueued) {
        void flushStatusFilterRebuild();
      }
    }
  };

  const requestStatusFilterRebuild = () => {
    statusFilterRebuildQueued = true;
    void flushStatusFilterRebuild();
  };

  const recomputeTagsFilter = () => {
    const { includedTagFilters, excludedTagFilters } = store.getState();
    return api.setFilters({
      [TAGS_FILTER]: computeTagsFilterFn(includedTagFilters, excludedTagFilters),
    });
  };

  const recomputeStatusFilter = () => {
    const { includedStatusFilters, excludedStatusFilters } = store.getState();
    return api.setFilters({
      [STATUS_FILTER]: computeStatusFilterFn(
        includedStatusFilters ?? [],
        excludedStatusFilters ?? []
      ),
    });
  };

  // On initial load, the local iframe will select the first story (or other "selection specifier")
  // and emit STORY_SPECIFIED with the id. We need to ensure we respond to this change.
  provider.channel?.on(
    STORY_SPECIFIED,
    function handler(
      this: any,
      {
        storyId,
        viewMode,
      }: {
        storyId: string;
        viewMode: API_ViewMode;
        [k: string]: any;
      }
    ) {
      const { sourceType } = getEventMetadata(this, fullAPI)!;

      if (sourceType === 'local') {
        const state = store.getState();
        const isCanvasRoute =
          !isReviewManagerRoute(state.path, state.customQueryParams) &&
          (state.path === '/' || state.viewMode === 'story' || state.viewMode === 'docs');
        const stateHasSelection = state.viewMode && state.storyId;
        const stateSelectionDifferent = state.viewMode !== viewMode || state.storyId !== storyId;
        const { type } = state.index?.[state.storyId] || {};
        const isLeaf = type === 'story' || type === 'docs';

        /**
         * When storybook starts, we want to navigate to the first story. But there are a few
         * exceptions:
         *
         * - If the current storyId and viewMode are already set/correct AND the url section is a
         *   leaf-type.
         * - If the user has navigated away already.
         * - If the user started storybook with a specific page-URL like "/settings/about"
         */
        if (isCanvasRoute) {
          const { filteredIndex } = state;

          if (filteredIndex && !stateHasSelection) {
            const storyPassesFilter = filteredIndex[storyId]?.type === 'story';

            if (!storyPassesFilter) {
              const firstFiltered = filteredIndex
                ? Object.keys(filteredIndex).find((id) => {
                    const entry = filteredIndex[id];
                    return entry.type === 'story' || entry.type === 'docs';
                  })
                : undefined;

              if (firstFiltered) {
                navigateWithQueryParams(`/${viewMode}/${firstFiltered}`);
              }

              return;
            }
          }

          if (stateHasSelection && stateSelectionDifferent && isLeaf) {
            // The manager state is correct, the preview state is lagging behind
            provider.channel?.emit(SET_CURRENT_STORY, {
              storyId: state.storyId,
              viewMode: state.viewMode,
            });
          } else if (stateSelectionDifferent) {
            // The preview state is correct, the manager state is lagging behind
            navigateWithQueryParams(`/${viewMode}/${storyId}`);
          }
        }
      }
    }
  );

  // The CURRENT_STORY_WAS_SET event is the best event to use to tell if a ref is ready.
  // Until the ref has a selection, it will not render anything (e.g. while waiting for
  // the preview.js file or the index to load). Once it has a selection, it will render its own
  // preparing spinner.
  provider.channel?.on(CURRENT_STORY_WAS_SET, function handler(this: any) {
    const { ref } = getEventMetadata(this, fullAPI)!;
    api.setPreviewInitialized(ref);
  });

  provider.channel?.on(STORY_CHANGED, function handler(this: any) {
    const { sourceType } = getEventMetadata(this, fullAPI)!;

    if (sourceType === 'local') {
      const options = api.getCurrentParameter('options');

      if (options) {
        fullAPI.setOptions(removeRemovedOptions(options));
      }
    }
  });

  provider.channel?.on(
    STORY_PREPARED,
    function handler(this: any, { id, ...update }: StoryPreparedPayload) {
      const { ref } = getEventMetadata(this, fullAPI)!;
      api.updateStory(id, { ...update, prepared: true }, ref);

      if (!ref) {
        if (!store.getState().hasCalledSetOptions) {
          const { options } = update.parameters;
          fullAPI.setOptions(removeRemovedOptions(options));
          store.setState({ hasCalledSetOptions: true });
        }
      }
    }
  );

  // Preloading sibling components is a speculative performance optimization. It shouldn't compete
  // with actual story rendering for resources, so delay it until the story is done loading.
  provider.channel?.on(
    STORY_FINISHED,
    function handler(this: any, { storyId: finishedStoryId }: StoryFinishedPayload) {
      const { sourceType } = getEventMetadata(this, fullAPI)!;
      if (sourceType !== 'local') {
        return;
      }
      const preloadSiblings = () => {
        const { storyId, refId } = store.getState();
        if (storyId !== finishedStoryId) {
          return;
        }
        // the iframe of another Storybook may not be loaded yet, so only preload from the current one
        const toBePreloaded = Array.from(
          new Set(
            [findJumpTarget(1, true), findJumpTarget(-1, true)].flatMap((target) =>
              target && target.refId === refId ? [target.storyId] : []
            )
          )
        );
        if (toBePreloaded.length > 0) {
          provider.channel?.emit(PRELOAD_ENTRIES, {
            ids: toBePreloaded,
            source: 'sibling',
            options: { target: refId },
          });
        }
      };
      if (typeof globalThis.requestIdleCallback === 'function') {
        globalThis.requestIdleCallback(preloadSiblings);
      } else {
        setTimeout(preloadSiblings, 1);
      }
    }
  );

  provider.channel?.on(
    DOCS_PREPARED,
    function handler(this: any, { id, ...update }: DocsPreparedPayload) {
      const { ref } = getEventMetadata(this, fullAPI)!;
      api.updateStory(id, { ...update, prepared: true }, ref);
    }
  );

  provider.channel?.on(SET_INDEX, function handler(this: any, index: API_PreparedStoryIndex) {
    const { ref } = getEventMetadata(this, fullAPI)!;

    if (!ref) {
      api.setIndex(index);
      const options = api.getCurrentParameter('options');
      fullAPI.setOptions(removeRemovedOptions(options!));
    } else {
      fullAPI.setRef(ref.id, { ...ref, storyIndex: index }, true);
    }
  });

  provider.channel?.on(SELECT_STORY, function handler(this: any, rawPayload: SelectStoryEvent) {
    const { ref } = getEventMetadata(this, fullAPI)!;
    const payload = normalizeSelectStoryPayload(rawPayload);

    if ('storyId' in payload) {
      const { storyId, viewMode, scrollTo } = payload;
      fullAPI.selectStory(storyId, undefined, { viewMode, scrollTo, ref: ref?.id });
    } else if (payload.title || payload.name) {
      const { title, name, viewMode, scrollTo } = payload;
      fullAPI.selectStory(title, name, { viewMode, scrollTo, ref: ref?.id });
    } else {
      logger.warn('Received a SELECT_STORY event without storyId, title or name; ignoring it.');
    }
  });

  provider.channel?.on(
    STORY_ARGS_UPDATED,
    function handleStoryArgsUpdated(
      this: any,
      { storyId, args }: { storyId: StoryId; args: Args }
    ) {
      const { ref } = getEventMetadata(this, fullAPI)!;
      api.updateStory(storyId, { args }, ref);
    }
  );

  // When there's a preview error, we don't show it in the manager, but simply
  provider.channel?.on(CONFIG_ERROR, function handleConfigError(this: any, err: any) {
    const { ref } = getEventMetadata(this, fullAPI)!;
    api.setPreviewInitialized(ref);
  });

  provider.channel?.on(STORY_MISSING, function handleConfigError(this: any, err: any) {
    const { ref } = getEventMetadata(this, fullAPI)!;
    api.setPreviewInitialized(ref);
  });

  provider.channel?.on(SET_CONFIG, async () => {
    const {
      includedTagFilters,
      excludedTagFilters,
      includedStatusFilters,
      excludedStatusFilters,
      tagPresets,
    } = store.getState();

    await api.setFilters({
      [STATIC_FILTER]: computeStaticFilterFn(tagPresets),
      [TAGS_FILTER]: computeTagsFilterFn(includedTagFilters, excludedTagFilters),
      [STATUS_FILTER]: computeStatusFilterFn(includedStatusFilters, excludedStatusFilters),
    });
  });

  fullStatusStore.onAllStatusChange(
    throttle(requestStatusFilterRebuild, STATUS_CHANGE_REBUILD_THROTTLE, {
      edges: ['leading', 'trailing'],
    })
  );

  // Compute default tag filter values from presets
  const tagPresets: TagsOptions = globalThis.TAGS_OPTIONS || {};
  const defaultTags = getDefaultTagsFromPreset(tagPresets);

  const { tags, statuses } = queryFromLocation(location ?? ({ search: '' } as any));
  const parsedTags = parseTagsParam(tags);
  const hasTagsParam = tags !== undefined;
  const initialIncluded: Tag[] = hasTagsParam ? parsedTags.included : defaultTags.included;
  const initialExcluded: Tag[] = hasTagsParam ? parsedTags.excluded : defaultTags.excluded;

  const parsedStatuses = parseStatusesParam(statuses);
  const initialIncludedStatuses: StatusValue[] = parsedStatuses.included;
  const initialExcludedStatuses: StatusValue[] = parsedStatuses.excluded;

  const initialFilters: Record<string, API_FilterFunction> = {
    [STATIC_FILTER]: computeStaticFilterFn(tagPresets),
    [TAGS_FILTER]: computeTagsFilterFn(initialIncluded, initialExcluded),
    [STATUS_FILTER]: computeStatusFilterFn(initialIncludedStatuses, initialExcludedStatuses),
  };

  return {
    api,
    state: {
      storyId: initialStoryId as string,
      viewMode: initialViewMode,
      hasCalledSetOptions: false,
      previewInitialized: false,
      filters: initialFilters,
      tagPresets,
      defaultIncludedTagFilters: defaultTags.included,
      defaultExcludedTagFilters: defaultTags.excluded,
      includedTagFilters: initialIncluded,
      excludedTagFilters: initialExcluded,
      includedStatusFilters: initialIncludedStatuses,
      excludedStatusFilters: initialExcludedStatuses,
    },
    init: async () => {
      provider.channel?.on(STORY_INDEX_INVALIDATED, () => api.fetchIndex());

      await api.fetchIndex();

      if (urlFilterTelemetryEmitted) {
        return;
      }
      urlFilterTelemetryEmitted = true;

      const hasBuiltInTagFilters =
        initialIncluded.some((id) => BUILT_IN_TAG_IDS.has(id)) ||
        initialExcluded.some((id) => BUILT_IN_TAG_IDS.has(id));
      const hasStatusFilters =
        initialIncludedStatuses.length > 0 || initialExcludedStatuses.length > 0;

      if (hasBuiltInTagFilters || hasStatusFilters) {
        emitFilterTelemetry('url');
      }
    },
  };
};
