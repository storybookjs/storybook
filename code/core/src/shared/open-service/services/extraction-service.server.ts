import type { ChannelLike } from 'storybook/internal/channels';
import { STORY_INDEX_INVALIDATED } from 'storybook/internal/core-events';

import invariant from 'tiny-invariant';

import { getComponentIdFromEntry } from '../../../common/utils/component-id.ts';
import {
  getStoryImportPathFromEntry,
  isEligibleStoryEntry,
  isManifestEntry,
  selectComponentEntriesByComponentId,
} from '../../../common/utils/select-component-entry.ts';
import { OpenServiceDocgenMissingComponentError } from '../../../server-errors.ts';
import type { IndexEntry, StoryIndex } from '../../../types/modules/indexer.ts';
import { settleList } from '../../../common/utils/provider-list.ts';
import { getService, registerService } from '../server.ts';
import type {
  CommandCtx,
  InferSchemaInput,
  Commands,
  Queries,
  ServiceDefinition,
  ServiceInstance,
  ServiceRegistrationOptions,
} from '../types.ts';
import { fromComponentStateKey, toComponentStateKey } from './component-state-key.ts';
import { type ExtractionDetail, covers } from './extraction-detail.ts';
import type { ModuleGraphService } from './module-graph/definition.ts';
import { toStoryIndexPath } from './module-graph/types.ts';

/** Extraction services key provider-extracted payloads by component id under `components`. */
type ExtractionServiceState = { components: Record<string, unknown> };

type AllComponentsQuery = { get(input?: unknown): unknown };

// An extraction still running, with the runtime state it writes to and the detail it extracts at.
type RunningExtraction = { state: object; extraction: Promise<unknown>; detail: ExtractionDetail };

// One extraction of a component, from its start until its payload is written or dropped.
type Run = { detail: ExtractionDetail; settled: Promise<void> };

export type ExtractionScope = 'all' | 'manifest';

export type ExtractionSlot = {
  /** Which state slot this extraction writes to. */
  slot: 'components' | 'nonManifestComponents';
  /** The index entry passed to the provider for this slot. */
  entry: IndexEntry;
  /** Whether the component currently has distinct manifest and full-index entries. */
  split: boolean;
};

const slotKeyOf = (id: string, slot: ExtractionSlot['slot']): string =>
  slot === 'components' ? `c:${id}` : `n:${id}`;

type RegisteredExtraction = {
  // The detail to extract a component at once it is back in the index, keyed by slot key.
  idsToExtractAgain: Map<string, ExtractionDetail>;
  // By slot key. A call joins the one running in its runtime when that one extracts at least
  // the detail the call asks for; a refresh never joins.
  running: Map<string, RunningExtraction>;
  storySignature: (entry: IndexEntry) => string;
  detailOf: (payload: unknown) => ExtractionDetail;
  // The fullest detail among the extractions of a slot that have not settled.
  unsettledDetail: (slotKey: string) => ExtractionDetail | undefined;
  hasSplit?: (input: ExtractionInput) => boolean;
};

const registeredExtractions = new WeakMap<object, RegisteredExtraction>();

export type ExtractionInput = {
  /** The entry {@link selectComponentEntriesByComponentId} picks for the component. */
  entry: IndexEntry;
  /** The entry {@link selectComponentEntriesByComponentId} picks among manifest-tagged entries. */
  manifestEntry?: IndexEntry;
  /** Every story of the component, which spans several CSF files when they share a title. */
  storyEntries: readonly IndexEntry[];
  /** The detail asked for, for a service that extracts at more than one. */
  detail?: ExtractionDetail;
};

type ExtractionResult<TPayload> = PromiseSettledResult<TPayload | undefined>;

/**
 * Extracts the components that a caller asks for together: one result per input, in the same
 * order. A static build asks for every component in one call, and a docs page for one.
 */
type ExtractionProvider<TPayload> = (
  inputs: readonly ExtractionInput[]
) => Promise<ExtractionResult<TPayload>[]>;

/** The `{ name, message }` shape both extraction payloads carry under `error`. */
export type ExtractionError = { name: string; message: string };

export const toExtractionError = (error: unknown): ExtractionError =>
  error instanceof Error
    ? { name: error.name, message: error.message }
    : { name: 'Error', message: String(error) };

export type RegisterExtractionServiceOptions<
  TState extends ExtractionServiceState,
  TQueries extends Queries<TState>,
  TCommands extends Commands<TState>,
  TQueryName extends keyof TQueries & string = keyof TQueries & string,
  TPayload = TState['components'][string],
> = {
  /** Resolves to the same object until the index changes, and to a new one when it does. */
  getIndex: () => Promise<StoryIndex>;
  provider: ExtractionProvider<TPayload>;
  /**
   * Builds the payload stored for a component whose provider threw during the fan-out.
   *
   * Supplied per service because the payload shapes differ and both are validated against their
   * service's output schema.
   */
  buildErrorPayload: (input: { id: string; entry: IndexEntry; error: ExtractionError }) => TPayload;
  /** Query whose static files hold the eligible components, one file per component id. */
  queryName: TQueryName;
  /** Command that extracts and stores one component's payload. Keyed against the service's commands. */
  extractCommand: keyof TCommands & string;
  /**
   * Command that extracts the components it is given, each as the extract command does, in one
   * call of the provider. Keyed against the service's commands.
   */
  extractManyCommand: keyof TCommands & string;
  /** Command that extracts every component in the story index. Keyed against the service's commands. */
  extractAllCommand: keyof TCommands & string;
  toQueryInput: (id: string) => InferSchemaInput<TQueries[TQueryName]['input']>;
  /** The detail of a stored payload, for a service that extracts at more than one. */
  detailOf?: (payload: TPayload) => ExtractionDetail;
  /**
   * Whether the extract-all command leaves a stored payload as it is when it is asked for `detail`.
   * By default it extracts every component again.
   */
  reuseStored?: (stored: TPayload, detail: ExtractionDetail) => boolean;
  /**
   * Whether a component has distinct manifest and full-index entries that should be stored in
   * separate slots (`components` for manifest, `nonManifestComponents` for full-index).
   */
  hasSplit?: (input: ExtractionInput) => boolean;
  /** Reads the stored payload for a given slot, when split slots are enabled. */
  readSlot?: (state: TState, key: string, slot: ExtractionSlot['slot']) => TPayload | undefined;
  writeComponent?: (
    state: TState,
    key: string,
    extracted: { payload: TPayload; input: ExtractionInput } | undefined,
    target?: { slot: ExtractionSlot['slot']; split: boolean }
  ) => void;
  storySignature?: (entry: IndexEntry) => string;
  // Handlers for the service's commands other than the two extraction ones.
  commands?: ServiceRegistrationOptions<TState, TQueries, TCommands>['commands'];
};

/**
 * Re-extracts already-cached components when the module graph reports story file changes.
 *
 * `latestStoryChanges` reports `{ revision, storyFiles }`. The revision is the authoritative
 * "something changed" trigger; `storyFiles` is an optimization hint that is sometimes legitimately
 * empty (e.g. after a story-index invalidation). When the hint is empty we refresh every
 * already-extracted component; when populated we refresh only those with a story file among the
 * bumped files.
 *
 * When the story index is invalidated, a stored component that left the index (renamed title,
 * deleted file) is extracted again, which removes its payload. So is one whose stories changed, and
 * one that came back. The module-graph change can arrive before the index is invalidated, so only the
 * invalidation reads an index that already holds the change.
 */
export function subscribeExtractionServiceToModuleGraphChanges<
  TState extends ExtractionServiceState,
  TQueries extends Queries<TState>,
  TCommands extends Commands<TState>,
>(
  definition: ServiceDefinition<TState, TQueries, TCommands>,
  options: {
    channel: ChannelLike;
    workingDir: string;
    getIndex: () => Promise<StoryIndex>;
    allQueryName: keyof TQueries & string;
    /** Input of the all-components query that returns the components stored at any detail. */
    allQueryInput?: unknown;
    extractManyCommand: keyof TCommands & string;
  }
) {
  const runtime = getService<ServiceInstance<TState, TQueries, TCommands>>(definition.id, {
    internal: true,
  });
  const moduleGraph = getService<ModuleGraphService>('core/module-graph', { internal: true });
  const allQuery: AllComponentsQuery = runtime.queries[options.allQueryName];
  const registered = registeredExtractions.get(runtime);
  invariant(registered, `Extraction service "${definition.id}" is not registered.`);
  const { idsToExtractAgain, running, storySignature, detailOf, unsettledDetail, hasSplit } =
    registered;
  const resolveSlotFor = (
    input: ExtractionInput,
    scope: ExtractionScope
  ): ExtractionSlot | undefined => {
    if (!hasSplit) {
      return { slot: 'components', entry: input.entry, split: false };
    }
    const split = hasSplit(input);
    if (scope === 'manifest') {
      return input.manifestEntry
        ? { slot: 'components', entry: input.manifestEntry, split }
        : undefined;
    }
    return split
      ? { slot: 'nonManifestComponents', entry: input.entry, split: true }
      : { slot: 'components', entry: input.entry, split: false };
  };
  const hasAnySplit = (index: StoryIndex | undefined): boolean => {
    if (!hasSplit || !index) {
      return false;
    }
    for (const input of getExtractionInputs(index).values()) {
      if (hasSplit(input)) {
        return true;
      }
    }
    return false;
  };
  const slotKeyFor = (id: string, index: StoryIndex | undefined, scope: ExtractionScope) => {
    if (!hasSplit) {
      return slotKeyOf(id, 'components');
    }
    const input = index ? getExtractionInputs(index).get(id) : undefined;
    const slot = input ? resolveSlotFor(input, scope)?.slot : undefined;
    return slotKeyOf(id, slot ?? 'components');
  };
  // The detail of each stored component. Every read of the query validates and copies all stored
  // components.
  const readStoredDetails = (
    scope: ExtractionScope = 'all'
  ): ReadonlyMap<string, ExtractionDetail> => {
    const queryInput =
      scope === 'manifest'
        ? { ...(options.allQueryInput as Record<string, unknown> | undefined), scope: 'manifest' }
        : options.allQueryInput;
    return new Map(
      Object.entries(allQuery.get(queryInput) as Record<string, unknown>).map(([key, payload]) => [
        fromComponentStateKey(key),
        detailOf(payload),
      ])
    );
  };
  const extractMany = (
    runtime.commands as Record<
      string,
      (input: {
        ids: string[];
        detail?: ExtractionDetail;
        scope?: ExtractionScope;
      }) => Promise<unknown>
    >
  )[options.extractManyCommand];
  // At the fullest detail that is stored, still being extracted, or was stored when the component
  // left the index, so that its payload replaces what those read before the change.
  const refreshDetail = (
    slotKey: string,
    storedDetail: ExtractionDetail | undefined
  ): ExtractionDetail => {
    const details = [storedDetail, unsettledDetail(slotKey), idsToExtractAgain.get(slotKey)];
    return details.includes('basic') && !details.includes('full') ? 'basic' : 'full';
  };

  // One call of the provider for the components that one change refreshes at one detail and scope.
  const refreshComponents = (
    ids: string[],
    storedDetails: ReadonlyMap<string, ExtractionDetail | undefined>,
    scope: ExtractionScope,
    index: StoryIndex | undefined
  ) => {
    const idsByDetail = Map.groupBy(ids, (id) =>
      refreshDetail(slotKeyFor(id, index, scope), storedDetails.get(id))
    );
    // A refresh never joins an extraction that is running: it read the files before the change.
    ids.forEach((id) => running.delete(slotKeyFor(id, index, scope)));
    return Promise.all(
      Array.from(idsByDetail, ([detail, idsAtDetail]) =>
        extractMany({
          ids: idsAtDetail,
          ...(detail === 'basic' ? { detail } : {}),
          ...(scope === 'manifest' ? { scope } : {}),
        }).catch(() => undefined)
      )
    );
  };

  const refreshExtracted = async (
    componentIds: Iterable<string>,
    index: StoryIndex | undefined
  ) => {
    const ids = Array.from(componentIds);
    if (ids.length === 0) {
      return;
    }
    const storedDetails = readStoredDetails('all');
    // An extraction still running read the files before the change, so it is refreshed too.
    const idsToRefresh = ids.filter(
      (id) => storedDetails.has(id) || unsettledDetail(slotKeyFor(id, index, 'all')) !== undefined
    );
    const tasks: Promise<unknown>[] = [];
    if (idsToRefresh.length > 0) {
      tasks.push(refreshComponents(idsToRefresh, storedDetails, 'all', index));
    }
    if (hasAnySplit(index) || hasAnySplit(previousIndex)) {
      const manifestDetails = readStoredDetails('manifest');
      const manifestIdsToRefresh = ids.filter(
        (id) =>
          manifestDetails.has(id) ||
          unsettledDetail(slotKeyFor(id, index, 'manifest')) !== undefined
      );
      if (manifestIdsToRefresh.length > 0) {
        tasks.push(refreshComponents(manifestIdsToRefresh, manifestDetails, 'manifest', index));
      }
    }
    await Promise.all(tasks);
  };

  moduleGraph.queries.latestStoryChanges.subscribe(undefined, async ({ data }) => {
    if (!data || data.revision === 0) {
      return;
    }

    // An unindexable story (e.g. a syntax error mid-edit) must not become an unhandled rejection.
    const index = await options.getIndex().catch(() => undefined);
    if (!index) {
      return;
    }

    const changedStoryFiles = new Set(data.storyFiles);
    const entries = Object.values(index.entries);
    const affectedEntries =
      changedStoryFiles.size === 0
        ? entries
        : entries.filter((entry) => {
            const storyFilePath = getStoryImportPathFromEntry(entry);
            return (
              storyFilePath &&
              changedStoryFiles.has(toStoryIndexPath(storyFilePath, options.workingDir))
            );
          });

    await refreshExtracted(new Set(affectedEntries.map(getComponentIdFromEntry)), index);
  });

  // The story signatures of each component at the last sweep, so a component whose stories changed (a
  // renamed title in one of its files) is extracted again.
  let previousIndex: StoryIndex | undefined;
  let previousSignatures: Map<string, string> | undefined;
  void options.getIndex().then(
    (index) => {
      previousIndex ??= index;
      previousSignatures ??= getStorySignatureByComponent(index, storySignature);
    },
    () => undefined
  );

  options.channel.on(STORY_INDEX_INVALIDATED, async () => {
    const index = await options.getIndex().catch(() => undefined);
    if (!index) {
      return;
    }

    const signatures = getStorySignatureByComponent(index, storySignature);
    const storedDetails = readStoredDetails('all');
    for (const [id, detail] of storedDetails) {
      if (
        !signatures.has(id) ||
        (previousSignatures !== undefined && previousSignatures.get(id) !== signatures.get(id))
      ) {
        idsToExtractAgain.set(slotKeyFor(id, index, 'all'), detail);
      }
    }
    const splitSweep = hasAnySplit(index) || hasAnySplit(previousIndex);
    const manifestDetails = splitSweep ? readStoredDetails('manifest') : undefined;
    if (manifestDetails) {
      for (const [id, detail] of manifestDetails) {
        if (
          !signatures.has(id) ||
          (previousSignatures !== undefined && previousSignatures.get(id) !== signatures.get(id))
        ) {
          idsToExtractAgain.set(slotKeyFor(id, index, 'manifest'), detail);
        }
      }
    }
    previousIndex = index;
    previousSignatures = signatures;

    const allRefreshIds = new Set<string>();
    for (const slotKey of idsToExtractAgain.keys()) {
      const id = slotKey.slice(2);
      if (signatures.has(id) || storedDetails.has(id)) {
        allRefreshIds.add(id);
      }
    }
    const tasks: Promise<unknown>[] = [
      refreshComponents([...allRefreshIds], storedDetails, 'all', index),
    ];
    if (manifestDetails) {
      const manifestRefreshIds = new Set<string>();
      for (const slotKey of idsToExtractAgain.keys()) {
        const id = slotKey.slice(2);
        if (
          manifestDetails.has(id) &&
          getExtractionInputs(index).get(id)?.manifestEntry !== undefined
        ) {
          manifestRefreshIds.add(id);
        }
      }
      if (manifestRefreshIds.size > 0) {
        tasks.push(refreshComponents([...manifestRefreshIds], manifestDetails, 'manifest', index));
      }
    }
    await Promise.all(tasks);
  });
}

// A changed index is a new object, so the inputs of an index are worked out once, not per component.
// Every extraction of that index shares them, so each component's story list is frozen.
const inputsByIndex = new WeakMap<StoryIndex, ReadonlyMap<string, ExtractionInput>>();

const getExtractionInputs = (index: StoryIndex): ReadonlyMap<string, ExtractionInput> => {
  let inputs = inputsByIndex.get(index);
  if (inputs) {
    return inputs;
  }
  const entries = Object.values(index.entries);
  const storyEntries = Map.groupBy(entries.filter(isEligibleStoryEntry), getComponentIdFromEntry);
  const manifestEntries = selectComponentEntriesByComponentId(entries.filter(isManifestEntry));
  inputs = new Map(
    Array.from(selectComponentEntriesByComponentId(entries), ([id, entry]) => {
      const manifestEntry = manifestEntries.get(id);
      return [
        id,
        {
          entry,
          ...(manifestEntry ? { manifestEntry } : {}),
          storyEntries: Object.freeze(storyEntries.get(id) ?? []),
        },
      ];
    })
  );
  inputsByIndex.set(index, inputs);
  return inputs;
};

const getStorySignatureByComponent = (
  index: StoryIndex,
  storySignature: (entry: IndexEntry) => string
): Map<string, string> =>
  new Map(
    Array.from(getExtractionInputs(index), ([id, { entry, manifestEntry, storyEntries }]) => [
      id,
      [entry, ...(manifestEntry ? [manifestEntry] : []), ...storyEntries]
        .map(storySignature)
        .join('\n'),
    ])
  );

/**
 * Registers one component-id-keyed extraction service (`core/docgen` or `core/story-docs`).
 *
 * Both services share the same wiring: the static files of the eligible component entries, an
 * `extract` command that runs the provider chain and stores the payload, an `extractMany` command
 * that does so for the components it is given, and an `extractAll` command that asks the provider
 * for every component of the index. The provider takes the components that are asked for
 * together, so each of these is one call of it. The per-component pick and the static files both
 * use {@link selectComponentEntriesByComponentId} so a component id always resolves to the same
 * index entry.
 */
export function registerExtractionService<
  TState extends ExtractionServiceState,
  TQueries extends Queries<TState>,
  TCommands extends Commands<TState>,
  TQueryName extends keyof TQueries & string,
>(
  definition: ServiceDefinition<TState, TQueries, TCommands>,
  options: RegisterExtractionServiceOptions<TState, TQueries, TCommands, TQueryName>
) {
  const {
    getIndex,
    provider,
    buildErrorPayload,
    queryName,
    extractCommand,
    extractManyCommand,
    extractAllCommand,
    toQueryInput,
    detailOf = () => 'full',
    reuseStored = () => false,
    hasSplit,
    readSlot = (state, key) => state.components[key] as TState['components'][string] | undefined,
    writeComponent = (state, key, extracted) => {
      if (extracted) {
        state.components[key] = extracted.payload;
      } else {
        delete state.components[key];
      }
    },
    storySignature = (entry: IndexEntry) => entry.id,
  } = options;

  const resolveSlot = (
    input: ExtractionInput,
    scope: ExtractionScope = 'all'
  ): ExtractionSlot | undefined => {
    if (!hasSplit) {
      return { slot: 'components', entry: input.entry, split: false };
    }
    const split = hasSplit(input);
    if (scope === 'manifest') {
      return input.manifestEntry
        ? { slot: 'components', entry: input.manifestEntry, split }
        : undefined;
    }
    return split
      ? { slot: 'nonManifestComponents', entry: input.entry, split: true }
      : { slot: 'components', entry: input.entry, split: false };
  };

  // The registration object below is built with computed keys and cast to `ServiceRegistrationOptions`,
  // which defeats TS's per-key checking. Assert the names exist on the definition so a typo fails here
  // instead of silently registering nothing.
  invariant(
    queryName in definition.queries,
    `Extraction service "${definition.id}" has no query named "${queryName}".`
  );
  invariant(
    [extractCommand, extractManyCommand, extractAllCommand].every(
      (command) => command in definition.commands
    ),
    `Extraction service "${definition.id}" is missing command "${extractCommand}", "${extractManyCommand}" or "${extractAllCommand}".`
  );

  const idsToExtractAgain = new Map<string, ExtractionDetail>();
  const running = new Map<string, RunningExtraction>();
  // The latest extraction of each slot in each runtime, and its latest at full detail, so an
  // older one that finishes later does not overwrite the payload of one that covers it. The static
  // build runs these handlers on runtimes of its own.
  const latestRunsByState = new WeakMap<object, Map<string, { any: Run; full?: Run }>>();
  // The runs of each slot that have not settled, in every runtime.
  const unsettledRuns = new Map<string, Set<Run>>();
  const startRun = (ctx: CommandCtx<TState>, slotKey: string, detail: ExtractionDetail) => {
    const runs =
      latestRunsByState.get(ctx.self.state) ?? new Map<string, { any: Run; full?: Run }>();
    latestRunsByState.set(ctx.self.state, runs);
    const settled = Promise.withResolvers<void>();
    const run: Run = { detail, settled: settled.promise };
    runs.set(slotKey, { any: run, full: detail === 'full' ? run : runs.get(slotKey)?.full });
    const unsettled = unsettledRuns.get(slotKey) ?? new Set<Run>();
    unsettledRuns.set(slotKey, unsettled.add(run));
    // A full run yields to a later full run only: a later basic run extracts less than it does.
    const latest = () => runs.get(slotKey)?.[detail === 'full' ? 'full' : 'any'];
    const isLatest = () => latest() === run;
    return {
      isLatest,
      // A superseded run settles after the run that replaced it, so whoever awaited it sees the
      // newer payload.
      settle: async () => {
        if (!isLatest()) {
          await latest()?.settled;
        }
        unsettled.delete(run);
        if (unsettled.size === 0) {
          unsettledRuns.delete(slotKey);
        }
        settled.resolve();
      },
    };
  };

  const resolveInputs = async () => getExtractionInputs(await getIndex());

  type TPayload = TState['components'][string];

  // One call of the provider for the components of `ids` that are in the index, with the result of
  // each by its id. An index that cannot be read fails each extraction, which reads it too.
  const provide = (
    ids: readonly string[],
    detail: ExtractionDetail,
    scope: ExtractionScope
  ): Promise<ReadonlyMap<string, ExtractionResult<TPayload>>> =>
    resolveInputs().then(
      async (inputs) => {
        const indexed = ids.flatMap((id) => {
          const input = inputs.get(id);
          const target = input ? resolveSlot(input, scope) : undefined;
          return input && target ? [{ id, input: { ...input, entry: target.entry, detail } }] : [];
        });
        const results = await settleList(
          indexed.map(({ input }) => input),
          provider
        );
        return new Map(indexed.map(({ id }, index) => [id, results[index]]));
      },
      () => new Map()
    );

  const writePayload = (
    state: TState,
    id: string,
    extracted: { payload: TState['components'][string]; input: ExtractionInput } | undefined,
    target?: { slot: ExtractionSlot['slot']; split: boolean }
  ): void => {
    writeComponent(state, toComponentStateKey(id), extracted, target);
  };

  // `provided` is what the provider has for the component, from a call that may have asked for
  // others with it.
  const extractComponent = async (
    id: string,
    detail: ExtractionDetail,
    scope: ExtractionScope,
    slotKey: string,
    target: ExtractionSlot | undefined,
    ctx: CommandCtx<TState>,
    isLatestRun: () => boolean,
    provided: Promise<ExtractionResult<TPayload> | undefined>
  ) => {
    const extractionInput = (await resolveInputs()).get(id);
    const resolvedTarget =
      target ?? (extractionInput ? resolveSlot(extractionInput, scope) : undefined);
    if (!extractionInput || !resolvedTarget) {
      if (isLatestRun()) {
        idsToExtractAgain.set(slotKey, detail);
        ctx.self.setState((state) =>
          writePayload(
            state,
            id,
            undefined,
            resolvedTarget && { slot: resolvedTarget.slot, split: resolvedTarget.split }
          )
        );
      }
      throw new OpenServiceDocgenMissingComponentError({ id });
    }
    const providerInput: ExtractionInput = {
      ...extractionInput,
      entry: resolvedTarget.entry,
      detail,
    };
    // The call that `provided` comes from read the index when this extraction did. Should it not
    // have the component, the extraction asks for it itself.
    const result = (await provided) ?? (await settleList([providerInput], provider))[0];
    if (result.status === 'rejected') {
      throw result.reason;
    }
    const payload = result.value;
    // The file can be deleted or the title renamed while the provider runs. When the index cannot
    // be read, keep the payload.
    const latestInput = await resolveInputs().then(
      (inputs) => inputs.get(id),
      () => extractionInput
    );
    const latestTarget = latestInput ? resolveSlot(latestInput, scope) : undefined;
    const indexed = latestInput !== undefined && latestTarget !== undefined;
    const sameTarget =
      latestTarget !== undefined &&
      latestTarget.slot === resolvedTarget.slot &&
      getStoryImportPathFromEntry(latestTarget.entry) ===
        getStoryImportPathFromEntry(resolvedTarget.entry);
    if (isLatestRun()) {
      if (indexed && sameTarget) {
        ctx.self.setState((state) =>
          writePayload(
            state,
            id,
            payload && { payload, input: { ...latestInput, entry: latestTarget.entry, detail } },
            { slot: latestTarget.slot, split: latestTarget.split }
          )
        );
        idsToExtractAgain.delete(slotKey);
      } else if (!indexed) {
        ctx.self.setState((state) =>
          writePayload(state, id, undefined, {
            slot: resolvedTarget.slot,
            split: resolvedTarget.split,
          })
        );
        idsToExtractAgain.set(slotKey, detail);
      } else {
        // The component's slot or file changed while this extraction ran; do not overwrite the new slot.
        idsToExtractAgain.set(slotKeyOf(id, latestTarget.slot), detail);
      }
    }
    if (!indexed) {
      throw new OpenServiceDocgenMissingComponentError({ id });
    }
    return payload;
  };

  // The extraction of a slot that a call joins: one that runs in its runtime, at a detail
  // that covers the one the call asks for.
  const joinable = (slotKey: string, detail: ExtractionDetail, ctx: CommandCtx<TState>) => {
    const joined = running.get(slotKey);
    return joined?.state === ctx.self.state && covers(joined.detail, detail)
      ? (joined.extraction as Promise<TPayload | undefined>)
      : undefined;
  };

  const startExtraction = (
    id: string,
    detail: ExtractionDetail,
    scope: ExtractionScope,
    slotKey: string,
    target: ExtractionSlot | undefined,
    ctx: CommandCtx<TState>,
    provided: Promise<ExtractionResult<TPayload> | undefined>
  ): Promise<TPayload | undefined> => {
    const run = startRun(ctx, slotKey, detail);
    const extraction = extractComponent(
      id,
      detail,
      scope,
      slotKey,
      target,
      ctx,
      run.isLatest,
      provided
    ).finally(async () => {
      if (running.get(slotKey)?.extraction === extraction) {
        running.delete(slotKey);
      }
      await run.settle();
    });
    running.set(slotKey, { state: ctx.self.state, extraction, detail });
    return extraction;
  };

  // The extraction of each of `ids`: the one it joins, or a new one. The new ones start now, before
  // the index is read, and share one call of the provider.
  const extractMany = async (
    ids: readonly string[],
    detail: ExtractionDetail,
    scope: ExtractionScope,
    ctx: CommandCtx<TState>
  ) => {
    const inputs = hasSplit ? await resolveInputs().catch(() => undefined) : undefined;
    const provided = Promise.withResolvers<ReadonlyMap<string, ExtractionResult<TPayload>>>();
    const started: string[] = [];
    const extractions = Array.from(new Set(ids), (id) => {
      const input = inputs?.get(id);
      const target = input ? resolveSlot(input, scope) : undefined;
      const slotKey = slotKeyOf(id, target?.slot ?? 'components');
      const joined = !hasSplit || target ? joinable(slotKey, detail, ctx) : undefined;
      if (joined) {
        return joined;
      }
      started.push(id);
      return startExtraction(
        id,
        detail,
        scope,
        slotKey,
        target,
        ctx,
        provided.promise.then((results) => results.get(id))
      );
    });
    provided.resolve(provide(started, detail, scope));
    return extractions;
  };

  // Every component is resolved first and the state written once: one sync entry for the whole
  // extraction instead of one per component.
  const extractAllComponents = async (
    items: ReadonlyArray<{
      id: string;
      slotKey: string;
      input: ExtractionInput;
      target: ExtractionSlot;
    }>,
    detail: ExtractionDetail,
    scope: ExtractionScope,
    ctx: CommandCtx<TState>,
    isLatestRun: (slotKey: string) => boolean
  ) => {
    const provided = await settleList(
      items.map(({ input, target }) => ({ ...input, entry: target.entry, detail })),
      provider
    );
    // A provider is not required to be total, so one component's failure must not discard every
    // other component's payload.
    const results = items.map(({ id, slotKey, target }, index) => {
      const result = provided[index];
      return {
        id,
        slotKey,
        target,
        payload:
          result.status === 'fulfilled'
            ? result.value
            : buildErrorPayload({
                id,
                entry: target.entry,
                error: toExtractionError(result.reason),
              }),
      };
    });
    // A component that left the index while the providers ran does not get its payload back.
    const current = await resolveInputs().catch(
      () => new Map(items.map(({ id, input }) => [id, input] as const))
    );
    const latestResults = results.filter(({ slotKey }) => isLatestRun(slotKey));
    for (const { id, slotKey, target } of latestResults) {
      const latestInput = current.get(id);
      const latestTarget = latestInput ? resolveSlot(latestInput, scope) : undefined;
      const sameTarget =
        latestTarget !== undefined &&
        latestTarget.slot === target.slot &&
        getStoryImportPathFromEntry(latestTarget.entry) ===
          getStoryImportPathFromEntry(target.entry);
      if (latestTarget && sameTarget) {
        idsToExtractAgain.delete(slotKey);
      } else if (latestTarget) {
        idsToExtractAgain.set(slotKeyOf(id, latestTarget.slot), detail);
      } else {
        idsToExtractAgain.set(slotKey, detail);
      }
    }
    ctx.self.setState((state) => {
      for (const { id, payload, target } of latestResults) {
        const input = current.get(id);
        const latestTarget = input ? resolveSlot(input, scope) : undefined;
        if (!latestTarget) {
          writePayload(state, id, undefined, { slot: target.slot, split: target.split });
          continue;
        }
        const sameTarget =
          latestTarget.slot === target.slot &&
          getStoryImportPathFromEntry(latestTarget.entry) ===
            getStoryImportPathFromEntry(target.entry);
        if (!sameTarget) {
          continue;
        }
        writePayload(
          state,
          id,
          payload && input
            ? { payload, input: { ...input, entry: latestTarget.entry, detail } }
            : undefined,
          { slot: latestTarget.slot, split: latestTarget.split }
        );
      }
    });
  };

  // Shared per-static-build extraction batch. `buildStaticFiles()` fans out one `load` per
  // component in a `Promise.all` wave, all with `ctx.isStaticBuild === true`. The first call starts
  // one provider call for every eligible component and subsequent static-build calls in the wave
  // await the same promise, so the provider runs once per static build while each snapshot still
  // flows through `load`, command output validation, and `writeComponent`.
  type StaticPrefetch = {
    input: ExtractionInput;
    result: ExtractionResult<TPayload>;
    target: ExtractionSlot;
  };
  let staticBuildBatch: Promise<ReadonlyMap<string, StaticPrefetch>> | undefined;
  let staticBuildUsers = 0;

  const prefetchStaticBuild = async (): Promise<ReadonlyMap<string, StaticPrefetch>> => {
    const entries: Array<{ slotKey: string; input: ExtractionInput; target: ExtractionSlot }> = [];
    for (const [id, input] of await resolveInputs()) {
      const split = hasSplit ? hasSplit(input) : false;
      if (split && input.manifestEntry) {
        entries.push({
          slotKey: slotKeyOf(id, 'components'),
          input: { ...input, entry: input.manifestEntry, detail: 'full' as const },
          target: { slot: 'components', entry: input.manifestEntry, split: true },
        });
        entries.push({
          slotKey: slotKeyOf(id, 'nonManifestComponents'),
          input: { ...input, entry: input.entry, detail: 'full' as const },
          target: { slot: 'nonManifestComponents', entry: input.entry, split: true },
        });
      } else {
        entries.push({
          slotKey: slotKeyOf(id, 'components'),
          input: { ...input, detail: 'full' as const },
          target: { slot: 'components', entry: input.entry, split: false },
        });
      }
    }
    const results = await settleList(
      entries.map(({ input }) => input),
      provider
    );
    return new Map(
      entries.map(
        ({ slotKey, input, target }, index) =>
          [slotKey, { input, result: results[index], target }] as const
      )
    );
  };

  const service = registerService(definition, {
    queries: {
      [queryName]: {
        staticInputs: async () => Array.from(await resolveInputs(), ([id]) => toQueryInput(id)),
      },
    },
    commands: {
      ...options.commands,
      [extractCommand]: {
        handler: async (
          {
            id,
            detail = 'full',
            scope = 'all',
          }: { id: string; detail?: ExtractionDetail; scope?: ExtractionScope },
          ctx: CommandCtx<TState>
        ) => {
          if (detail === 'full' && ctx.isStaticBuild) {
            staticBuildUsers += 1;
            const batch = (staticBuildBatch ??= prefetchStaticBuild());
            try {
              const allPrefetched = await batch;
              const manifestPrefetched = allPrefetched.get(slotKeyOf(id, 'components'));
              const nonManifestPrefetched = allPrefetched.get(
                slotKeyOf(id, 'nonManifestComponents')
              );
              const requested =
                scope === 'all' && nonManifestPrefetched
                  ? nonManifestPrefetched
                  : manifestPrefetched;
              if (requested) {
                const slotsToWrite = [manifestPrefetched, nonManifestPrefetched].filter(
                  (item): item is StaticPrefetch =>
                    item !== undefined && item.result.status === 'fulfilled'
                );
                if (slotsToWrite.length > 0) {
                  ctx.self.setState((state) => {
                    for (const item of slotsToWrite) {
                      const value =
                        item.result.status === 'fulfilled' ? item.result.value : undefined;
                      writePayload(state, id, value && { payload: value, input: item.input }, {
                        slot: item.target.slot,
                        split: item.target.split,
                      });
                    }
                  });
                }
                if (requested.result.status === 'rejected') {
                  throw requested.result.reason;
                }
                return requested.result.value;
              }
            } finally {
              staticBuildUsers -= 1;
              if (staticBuildUsers === 0) {
                staticBuildBatch = undefined;
              }
            }
          }
          const extractions = await extractMany([id], detail, scope, ctx);
          return extractions[0];
        },
      },
      [extractManyCommand]: {
        handler: async (
          {
            ids,
            detail = 'full',
            scope = 'all',
          }: { ids: string[]; detail?: ExtractionDetail; scope?: ExtractionScope },
          ctx: CommandCtx<TState>
        ) => {
          const extractions = await Promise.allSettled(await extractMany(ids, detail, scope, ctx));
          // The payloads there are. A component that failed, as one that has none, is left out.
          return extractions.flatMap((extraction) =>
            extraction.status === 'fulfilled' && extraction.value ? [extraction.value] : []
          );
        },
      },
      [extractAllCommand]: {
        handler: async (
          input: { detail?: ExtractionDetail; scope?: ExtractionScope } | undefined,
          ctx: CommandCtx<TState>
        ) => {
          const detail = input?.detail ?? 'full';
          const scope = input?.scope ?? 'all';
          const allInputs = await resolveInputs();
          const candidates = Array.from(allInputs).flatMap(([id, extractionInput]) => {
            const target = resolveSlot(extractionInput, scope);
            if (!target) {
              return [];
            }
            const slotKey = slotKeyOf(id, target.slot);
            return [{ id, slotKey, input: extractionInput, target }];
          });
          const reusedSlotKeys = new Set(
            candidates
              .filter(({ id, slotKey, target }) => {
                const stored = readSlot(ctx.self.state, toComponentStateKey(id), target.slot);
                return (
                  stored !== undefined &&
                  !idsToExtractAgain.has(slotKey) &&
                  reuseStored(stored as TState['components'][string], detail)
                );
              })
              .map(({ slotKey }) => slotKey)
          );
          const toExtract = candidates.filter(({ slotKey }) => !reusedSlotKeys.has(slotKey));
          // The runs that a reused payload still waits for: a refresh writes before the caller reads.
          const latestRuns = latestRunsByState.get(ctx.self.state);
          const refreshes = Array.from(reusedSlotKeys).flatMap((slotKey) => {
            const latest = latestRuns?.get(slotKey);
            return [latest?.any.settled, latest?.full?.settled];
          });
          const runs = new Map(
            toExtract.map(({ slotKey }) => [slotKey, startRun(ctx, slotKey, detail)])
          );
          try {
            await Promise.all([
              extractAllComponents(
                toExtract,
                detail,
                scope,
                ctx,
                (slotKey) => runs.get(slotKey)?.isLatest() === true
              ),
              ...refreshes,
            ]);
          } finally {
            await Promise.all(Array.from(runs.values(), (run) => run.settle()));
          }
        },
      },
    },
  } as unknown as ServiceRegistrationOptions<TState, TQueries, TCommands>);
  // A second registration returns the first instance, whose commands write the first set.
  if (!registeredExtractions.has(service)) {
    registeredExtractions.set(service, {
      idsToExtractAgain,
      running,
      storySignature,
      detailOf: detailOf as (payload: unknown) => ExtractionDetail,
      hasSplit,
      unsettledDetail: (slotKey) => {
        const details = Array.from(unsettledRuns.get(slotKey) ?? [], (run) => run.detail);
        return details.includes('full') ? 'full' : details[0];
      },
    });
  }
  return service;
}
