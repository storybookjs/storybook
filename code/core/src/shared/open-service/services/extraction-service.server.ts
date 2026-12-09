import type { ChannelLike } from 'storybook/internal/channels';
import { STORY_INDEX_INVALIDATED } from 'storybook/internal/core-events';

import invariant from 'tiny-invariant';

import { getComponentIdFromEntry } from '../../../common/utils/component-id.ts';
import {
  getStoryImportPathFromEntry,
  isEligibleStoryEntry,
  selectComponentEntriesByComponentId,
} from '../../../common/utils/select-component-entry.ts';
import { OpenServiceDocgenMissingComponentError } from '../../../server-errors.ts';
import type { IndexEntry, StoryIndex } from '../../../types/modules/indexer.ts';
import { getService, registerService } from '../server.ts';
import type {
  CommandCtx,
  InferSchemaInput,
  InferSchemaOutput,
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

type RegisteredExtraction = {
  // The detail to extract a component at once it is back in the index.
  idsToExtractAgain: Map<string, ExtractionDetail>;
  // By component id. A call joins the one running in its runtime when that one extracts at least
  // the detail the call asks for; a refresh never joins.
  running: Map<string, RunningExtraction>;
  storySignature: (entry: IndexEntry) => string;
  detailOf: (payload: unknown) => ExtractionDetail;
  // The fullest detail among the extractions of a component that have not settled.
  unsettledDetail: (id: string) => ExtractionDetail | undefined;
};

const registeredExtractions = new WeakMap<object, RegisteredExtraction>();

export type ExtractionInput = {
  /** The entry {@link selectComponentEntriesByComponentId} picks for the component. */
  entry: IndexEntry;
  /** Every story of the component, which spans several CSF files when they share a title. */
  storyEntries: readonly IndexEntry[];
  /** The detail asked for, for a service that extracts at more than one. */
  detail?: ExtractionDetail;
};

type ExtractionProvider<TPayload> = (input: ExtractionInput) => Promise<TPayload | undefined>;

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
  /** Query whose `staticInputs` enumerate the eligible component ids. */
  queryName: TQueryName;
  /** Command that extracts and stores one component's payload. Keyed against the service's commands. */
  extractCommand: keyof TCommands & string;
  /** For a service that extracts every component in the story index at once. */
  extractAll?: {
    /** Command that does so. Keyed against the service's commands. */
    command: keyof TCommands & string;
    /**
     * Builds the payload stored for a component whose provider threw during the fan-out.
     *
     * Supplied per service because the payload shapes differ and both are validated against their
     * service's output schema.
     */
    buildErrorPayload: (input: {
      id: string;
      entry: IndexEntry;
      error: ExtractionError;
    }) => TPayload;
  };
  toQueryInput: (id: string) => InferSchemaInput<TQueries[TQueryName]['input']>;
  /** The detail of a stored payload, for a service that extracts at more than one. */
  detailOf?: (payload: TState['components'][string]) => ExtractionDetail;
  /**
   * Whether the extract-all command leaves a stored payload as it is when it is asked for `detail`.
   * By default it extracts every component again.
   */
  reuseStored?: (stored: TState['components'][string], detail: ExtractionDetail) => boolean;
  writeComponent?: (
    state: TState,
    key: string,
    extracted: { payload: TPayload; input: ExtractionInput } | undefined
  ) => void;
  storySignature?: (entry: IndexEntry) => string;
  /** The static files of one component id, for a service whose component ids share state. */
  staticFiles?: (
    state: TState,
    input: InferSchemaOutput<TQueries[TQueryName]['input']>
  ) => Record<string, unknown>;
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
    extractCommand: keyof TCommands & string;
  }
) {
  const runtime = getService<ServiceInstance<TState, TQueries, TCommands>>(definition.id, {
    internal: true,
  });
  const moduleGraph = getService<ModuleGraphService>('core/module-graph', { internal: true });
  const allQuery: AllComponentsQuery = runtime.queries[options.allQueryName];
  const registered = registeredExtractions.get(runtime);
  invariant(registered, `Extraction service "${definition.id}" is not registered.`);
  const { idsToExtractAgain, running, storySignature, detailOf, unsettledDetail } = registered;
  // The detail of each stored component. Every read of the query validates and copies all stored
  // components.
  const readStoredDetails = (): ReadonlyMap<string, ExtractionDetail> =>
    new Map(
      Object.entries(allQuery.get(options.allQueryInput) as Record<string, unknown>).map(
        ([key, payload]) => [fromComponentStateKey(key), detailOf(payload)]
      )
    );
  const extract = (
    runtime.commands as Record<
      string,
      (input: { id: string; detail?: ExtractionDetail }) => Promise<unknown>
    >
  )[options.extractCommand];
  const refreshComponent = (id: string, storedDetail: ExtractionDetail | undefined) => {
    // At the fullest detail that is stored, still being extracted, or was stored when the component
    // left the index, so that its payload replaces what those read before the change.
    const details = [storedDetail, unsettledDetail(id), idsToExtractAgain.get(id)];
    const basic = details.includes('basic') && !details.includes('full');
    running.delete(id);
    return extract(basic ? { id, detail: 'basic' } : { id }).catch(() => undefined);
  };

  const refreshExtracted = async (componentIds: Iterable<string>) => {
    const ids = Array.from(componentIds);
    if (ids.length === 0) {
      return;
    }
    const storedDetails = readStoredDetails();
    // An extraction still running read the files before the change, so it is refreshed too.
    const idsToRefresh = ids.filter(
      (id) => storedDetails.has(id) || unsettledDetail(id) !== undefined
    );
    if (idsToRefresh.length === 0) {
      return;
    }
    await Promise.all(idsToRefresh.map((id) => refreshComponent(id, storedDetails.get(id))));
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

    await refreshExtracted(new Set(affectedEntries.map(getComponentIdFromEntry)));
  });

  // The story signatures of each component at the last sweep, so a component whose stories changed (a
  // renamed title in one of its files) is extracted again.
  let previousSignatures: Map<string, string> | undefined;
  void options.getIndex().then(
    (index) => {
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
    const storedDetails = readStoredDetails();
    for (const [id, detail] of storedDetails) {
      if (
        !signatures.has(id) ||
        (previousSignatures !== undefined && previousSignatures.get(id) !== signatures.get(id))
      ) {
        idsToExtractAgain.set(id, detail);
      }
    }
    previousSignatures = signatures;

    await Promise.all(
      [...idsToExtractAgain.keys()]
        .filter((id) => signatures.has(id) || storedDetails.has(id))
        .map((id) => refreshComponent(id, storedDetails.get(id)))
    );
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
  inputs = new Map(
    Array.from(selectComponentEntriesByComponentId(entries), ([id, entry]) => [
      id,
      { entry, storyEntries: Object.freeze(storyEntries.get(id) ?? []) },
    ])
  );
  inputsByIndex.set(index, inputs);
  return inputs;
};

const getStorySignatureByComponent = (
  index: StoryIndex,
  storySignature: (entry: IndexEntry) => string
): Map<string, string> =>
  new Map(
    Array.from(getExtractionInputs(index), ([id, { entry, storyEntries }]) => [
      id,
      [entry, ...storyEntries].map(storySignature).join('\n'),
    ])
  );

/**
 * Registers one component-id-keyed extraction service (`core/docgen`, `core/story-docs` or
 * `core/story-components`).
 *
 * The services share the same wiring: a `staticInputs` enumeration over the eligible component
 * entries, an `extract` command that runs the provider chain and stores the payload, and for most
 * an `extractAll` command that fans out over the index. The per-component pick and the
 * `staticInputs` enumeration both use {@link selectComponentEntriesByComponentId} so a component id
 * always resolves to the same index entry.
 */
export function registerExtractionService<
  TState extends ExtractionServiceState,
  TQueries extends Queries<TState>,
  TCommands extends Commands<TState>,
  TQueryName extends keyof TQueries & string,
  // What the provider extracts, for a service that stores it in another shape.
  TPayload = TState['components'][string],
>(
  definition: ServiceDefinition<TState, TQueries, TCommands>,
  options: RegisterExtractionServiceOptions<TState, TQueries, TCommands, TQueryName, TPayload>
) {
  const {
    getIndex,
    provider,
    queryName,
    extractCommand,
    extractAll,
    toQueryInput,
    detailOf = () => 'full',
    reuseStored = () => false,
    writeComponent = (state, key, extracted) => {
      if (extracted) {
        state.components[key] = extracted.payload;
      } else {
        delete state.components[key];
      }
    },
    storySignature = (entry: IndexEntry) => entry.id,
  } = options;

  // The registration object below is built with computed keys and cast to `ServiceRegistrationOptions`,
  // which defeats TS's per-key checking. Assert the names exist on the definition so a typo fails here
  // instead of silently registering nothing.
  invariant(
    queryName in definition.queries,
    `Extraction service "${definition.id}" has no query named "${queryName}".`
  );
  invariant(
    extractCommand in definition.commands &&
      (!extractAll || extractAll.command in definition.commands),
    `Extraction service "${definition.id}" is missing command "${[extractCommand, extractAll?.command].filter(Boolean).join('" or "')}".`
  );

  const idsToExtractAgain = new Map<string, ExtractionDetail>();
  const running = new Map<string, RunningExtraction>();
  // The latest extraction of each component in each runtime, and its latest at full detail, so an
  // older one that finishes later does not overwrite the payload of one that covers it. The static
  // build runs these handlers on runtimes of its own.
  const latestRunsByState = new WeakMap<object, Map<string, { any: Run; full?: Run }>>();
  // The runs of each component that have not settled, in every runtime.
  const unsettledRuns = new Map<string, Set<Run>>();
  const startRun = (ctx: CommandCtx<TState>, id: string, detail: ExtractionDetail) => {
    const runs =
      latestRunsByState.get(ctx.self.state) ?? new Map<string, { any: Run; full?: Run }>();
    latestRunsByState.set(ctx.self.state, runs);
    const settled = Promise.withResolvers<void>();
    const run: Run = { detail, settled: settled.promise };
    runs.set(id, { any: run, full: detail === 'full' ? run : runs.get(id)?.full });
    const unsettled = unsettledRuns.get(id) ?? new Set<Run>();
    unsettledRuns.set(id, unsettled.add(run));
    // A full run yields to a later full run only: a later basic run extracts less than it does.
    const latest = () => runs.get(id)?.[detail === 'full' ? 'full' : 'any'];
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
          unsettledRuns.delete(id);
        }
        settled.resolve();
      },
    };
  };

  const resolveInputs = async () => getExtractionInputs(await getIndex());

  const writePayload = (
    state: TState,
    id: string,
    extracted: { payload: TPayload; input: ExtractionInput } | undefined
  ): void => {
    writeComponent(state, toComponentStateKey(id), extracted);
  };

  const extractComponent = async (
    id: string,
    detail: ExtractionDetail,
    ctx: CommandCtx<TState>,
    isLatestRun: () => boolean
  ) => {
    const extractionInput = (await resolveInputs()).get(id);
    if (!extractionInput) {
      if (isLatestRun()) {
        idsToExtractAgain.set(id, detail);
        ctx.self.setState((state) => writePayload(state, id, undefined));
      }
      throw new OpenServiceDocgenMissingComponentError({ id });
    }
    const payload = await provider({ ...extractionInput, detail });
    // The file can be deleted or the title renamed while the provider runs. When the index cannot
    // be read, keep the payload.
    const latestInput = await resolveInputs().then(
      (inputs) => inputs.get(id),
      () => extractionInput
    );
    const indexed = latestInput !== undefined;
    if (isLatestRun()) {
      ctx.self.setState((state) =>
        writePayload(
          state,
          id,
          payload && latestInput && { payload, input: { ...latestInput, detail } }
        )
      );
      if (indexed) {
        idsToExtractAgain.delete(id);
      } else {
        idsToExtractAgain.set(id, detail);
      }
    }
    if (!indexed) {
      throw new OpenServiceDocgenMissingComponentError({ id });
    }
    return payload;
  };

  // Every component is resolved first and the state written once: one sync entry for the whole
  // extraction instead of one per component.
  const extractAllComponents = async (
    inputs: ReadonlyMap<string, ExtractionInput>,
    detail: ExtractionDetail,
    ctx: CommandCtx<TState>,
    isLatestRun: (id: string) => boolean,
    buildErrorPayload: NonNullable<typeof extractAll>['buildErrorPayload']
  ) => {
    const results = await Promise.all(
      Array.from(inputs, async ([id, input]) => {
        try {
          return [id, await provider({ ...input, detail })] as const;
        } catch (error) {
          // A provider is not required to be total, so one component's failure must not
          // discard every other component's payload.
          return [
            id,
            buildErrorPayload({ id, entry: input.entry, error: toExtractionError(error) }),
          ] as const;
        }
      })
    );
    // A component that left the index while the providers ran does not get its payload back.
    const current = await resolveInputs().catch(() => inputs);
    const latestResults = results.filter(([id]) => isLatestRun(id));
    for (const [id] of latestResults) {
      if (current.has(id)) {
        idsToExtractAgain.delete(id);
      } else {
        idsToExtractAgain.set(id, detail);
      }
    }
    ctx.self.setState((state) => {
      for (const [id, payload] of latestResults) {
        const input = current.get(id);
        writePayload(state, id, payload && input && { payload, input: { ...input, detail } });
      }
    });
  };

  const service = registerService(definition, {
    queries: {
      [queryName]: {
        staticInputs: async () => {
          const inputs = await resolveInputs();
          return Array.from(inputs.keys(), toQueryInput);
        },
        ...(options.staticFiles && { staticFiles: options.staticFiles }),
      },
    },
    commands: {
      ...options.commands,
      [extractCommand]: {
        handler: (input: { id: string; detail?: ExtractionDetail }, ctx: CommandCtx<TState>) => {
          const { id, detail = 'full' } = input;
          const joined = running.get(id);
          if (joined?.state === ctx.self.state && covers(joined.detail, detail)) {
            return joined.extraction;
          }
          const run = startRun(ctx, id, detail);
          const extraction = extractComponent(id, detail, ctx, run.isLatest).finally(async () => {
            if (running.get(id)?.extraction === extraction) {
              running.delete(id);
            }
            await run.settle();
          });
          running.set(id, { state: ctx.self.state, extraction, detail });
          return extraction;
        },
      },
      ...(extractAll && {
        [extractAll.command]: {
          handler: async (
            input: { detail?: ExtractionDetail } | undefined,
            ctx: CommandCtx<TState>
          ) => {
            const detail = input?.detail ?? 'full';
            const allInputs = await resolveInputs();
            const reusedIds = new Set(
              Array.from(allInputs.keys()).filter((id) => {
                const stored = ctx.self.state.components[toComponentStateKey(id)];
                return (
                  stored !== undefined &&
                  !idsToExtractAgain.has(id) &&
                  reuseStored(stored as TState['components'][string], detail)
                );
              })
            );
            const inputs = new Map(Array.from(allInputs).filter(([id]) => !reusedIds.has(id)));
            // The runs that a reused payload still waits for: a refresh writes before the caller reads.
            const latestRuns = latestRunsByState.get(ctx.self.state);
            const refreshes = Array.from(reusedIds).flatMap((id) => {
              const latest = latestRuns?.get(id);
              return [latest?.any.settled, latest?.full?.settled];
            });
            const runs = new Map(
              Array.from(inputs.keys(), (id) => [id, startRun(ctx, id, detail)])
            );
            try {
              await Promise.all([
                extractAllComponents(
                  inputs,
                  detail,
                  ctx,
                  (id) => runs.get(id)?.isLatest() === true,
                  extractAll.buildErrorPayload
                ),
                ...refreshes,
              ]);
            } finally {
              await Promise.all(Array.from(runs.values(), (run) => run.settle()));
            }
          },
        },
      }),
    },
  } as unknown as ServiceRegistrationOptions<TState, TQueries, TCommands>);
  // A second registration returns the first instance, whose commands write the first set.
  if (!registeredExtractions.has(service)) {
    registeredExtractions.set(service, {
      idsToExtractAgain,
      running,
      storySignature,
      detailOf: detailOf as (payload: unknown) => ExtractionDetail,
      unsettledDetail: (id) => {
        const details = Array.from(unsettledRuns.get(id) ?? [], (run) => run.detail);
        return details.includes('full') ? 'full' : details[0];
      },
    });
  }
  return service;
}
