import type { ChannelLike } from 'storybook/internal/channels';
import {
  type BlockedNetwork,
  detectBlockedNetwork,
  formatBlockedNetwork,
  RERUN_OUTSIDE_SANDBOX,
} from 'storybook/internal/common';
import {
  findStoryIds,
  type FoundStory,
  type NotFoundStory,
  type StoryInput,
} from 'storybook/internal/core-server';
import { OpenServiceTestRunTimeoutError } from 'storybook/internal/server-errors';
import type { StoryIndex } from 'storybook/internal/types';

import { TRIGGER_TEST_RUN_REQUEST, TRIGGER_TEST_RUN_RESPONSE } from '../../constants.ts';
import type { GlobalsByStoryId, RunConfig } from '../../types.ts';
import type { TestRunOutput, TestRunResult, TestRunSelection } from './definition.ts';
import { displayPath } from './format.ts';

/** Default wait for a matching channel response before failing the queued run. */
export const DEFAULT_TEST_RUN_TIMEOUT_MS = 30 * 60 * 1000;

export type TestChannel = Pick<ChannelLike, 'on' | 'off' | 'emit'>;

export type TriggerTestRunResponse = {
  requestId: string;
  status: 'completed' | 'error' | 'cancelled';
  result?: TestRunResult;
  error?: {
    message: string;
    error?: unknown;
  };
};

/**
 * Creates a queue that ensures concurrent callers run one at a time.
 * Call `wait()` for your turn, then call the returned `done()` when finished.
 */
export function createAsyncQueue() {
  let tail: Promise<void> = Promise.resolve();

  async function wait(): Promise<() => void> {
    let done!: () => void;
    const gate = new Promise<void>((resolve) => {
      done = resolve;
    });

    const previousTail = tail;
    tail = previousTail.then(
      () => gate,
      () => gate
    );

    await previousTail.catch(() => {});

    return done;
  }

  return { wait };
}

export type TriggerTestRunParams = {
  channel: TestChannel;
  requestEvent: string;
  responseEvent: string;
  storyIds?: string[];
  fileFilters?: string[];
  storyFiles?: string[];
  config?: RunConfig;
  actor: string;
  /** Max wait for a matching response. Defaults to {@link DEFAULT_TEST_RUN_TIMEOUT_MS}. */
  timeoutMs?: number;
};

/**
 * Triggers a test run over the Storybook channel and resolves with the matching response.
 * Terminal statuses (`completed` / `error` / `cancelled`) all resolve — callers map them.
 * Rejects on emit failure, unexpected status, or timeout so the serial run queue can unblock.
 */
export function triggerTestRun({
  channel,
  requestEvent,
  responseEvent,
  storyIds,
  fileFilters,
  storyFiles,
  config,
  actor,
  timeoutMs = DEFAULT_TEST_RUN_TIMEOUT_MS,
}: TriggerTestRunParams): Promise<TriggerTestRunResponse> {
  return new Promise((resolve, reject) => {
    const requestId = `osa-test-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
        timeoutId = undefined;
      }
      channel.off(responseEvent, handleResponse);
    };

    const settle = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      callback();
    };

    const handleResponse = (payload: TriggerTestRunResponse) => {
      if (payload.requestId !== requestId) {
        return;
      }

      switch (payload.status) {
        case 'completed':
        case 'error':
        case 'cancelled':
          settle(() => resolve(payload));
          break;
        default: {
          // Type-only: a new response status must be handled here rather than silently
          // rejected. The runtime branch still guards against malformed channel payloads.
          const _exhaustive: never = payload.status;
          settle(() => reject(new Error(`Unexpected test run response: ${_exhaustive}`)));
        }
      }
    };

    channel.on(responseEvent, handleResponse);

    timeoutId = setTimeout(() => {
      settle(() => reject(new OpenServiceTestRunTimeoutError({ timeoutMs, requestId })));
    }, timeoutMs);

    try {
      channel.emit(requestEvent, {
        requestId,
        actor,
        storyIds,
        fileFilters,
        storyFiles,
        config,
      });
    } catch (error) {
      settle(() => reject(error instanceof Error ? error : new Error(String(error))));
    }
  });
}

function blockedRunResult(blocked: BlockedNetwork) {
  return {
    status: 'error' as const,
    error: {
      message: `The tests did not run: ${formatBlockedNetwork(blocked)}. This is not a problem in the code. ${RERUN_OUTSIDE_SANDBOX}`,
    },
  };
}

// A system that refuses ports stops Vitest before any test runs, which the run reports as an
// unhandled error, not as a test failure.
function blockedBeforeAnyTest(result: TestRunResult) {
  const ran = result.componentTestCount.success + result.componentTestCount.error;
  return ran === 0
    ? result.unhandledErrors.map((error) => detectBlockedNetwork(error)).find(Boolean)
    : undefined;
}

/** Whether two requested-globals values are the same, for plain JSON-shaped globals. */
function globalsEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => globalsEqual(item, b[index]))
    );
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord);
  return (
    aKeys.length === Object.keys(bRecord).length &&
    aKeys.every((key) => key in bRecord && globalsEqual(aRecord[key], bRecord[key]))
  );
}

/**
 * Collects the globals each selected story was asked to run under, keyed by story id.
 *
 * Selecting a story also runs its `.test()` children under their own ids, so the children inherit
 * the selector's globals. A story runs once per run, so asking for the same story (or a story and
 * one of its tests) under different globals is a conflict rather than a second run — and omitting
 * `globals` asks for the project defaults, so it conflicts with a custom set just the same.
 * Returns the conflict to report, or the map to send (undefined when nobody asked for globals).
 */
function collectGlobalsByStoryId(
  index: StoryIndex,
  found: FoundStory[],
  selectedIds: Set<string>
): { globalsByStoryId?: GlobalsByStoryId; conflict?: string } {
  const childIdsByParent = new Map<string, string[]>();
  for (const entry of Object.values(index.entries)) {
    if (entry.type === 'story' && entry.parent) {
      const siblings = childIdsByParent.get(entry.parent) ?? [];
      siblings.push(entry.id);
      childIdsByParent.set(entry.parent, siblings);
    }
  }

  const requested = new Map<string, Record<string, unknown>>();
  for (const { entry, input } of found) {
    if (!selectedIds.has(entry.id)) {
      continue;
    }
    const globals = input.globals ?? {};
    for (const storyId of [entry.id, ...(childIdsByParent.get(entry.id) ?? [])]) {
      const previous = requested.get(storyId);
      if (previous !== undefined && !globalsEqual(previous, globals)) {
        return {
          conflict:
            `Story "${storyId}" was requested with conflicting globals: ` +
            `${JSON.stringify(previous)} and ${JSON.stringify(globals)}. ` +
            'A story and its tests run once per run under one set of globals, and omitting ' +
            'globals means the project defaults. Run them separately to test both.',
        };
      }
      requested.set(storyId, globals);
    }
  }

  const globalsByStoryId = Object.fromEntries(
    [...requested].filter(([, globals]) => Object.keys(globals).length > 0)
  );
  return {
    globalsByStoryId: Object.keys(globalsByStoryId).length > 0 ? globalsByStoryId : undefined,
  };
}

/** What `stories changed` reports, as far as a test run needs it. */
export type ChangedStories = {
  storyIds: string[];
  /** The story files of those stories, as story index import paths. */
  storyFiles: string[];
  /** Changed files in the config directory, which can affect every story. */
  changedConfigFiles: string[];
  /** Changed files change detection has not caught up with, so their stories may be missing. */
  pendingFiles: string[];
};

export type RunStoryTestsParams = {
  channel: TestChannel;
  getIndex: () => Promise<StoryIndex>;
  stories?: StoryInput[];
  /** Story-file filters, which Vitest matches as it matches the file filters of `vitest Button`. */
  files?: string[];
  /**
   * Run the stories `stories changed` lists: `true` for the uncommitted changes, or a git ref to
   * also cover what is committed since it.
   */
  changed?: boolean | string;
  /** The `stories.changed` tool, so both commands share one definition of "changed". */
  getChangedStories?: (since?: string) => Promise<ChangedStories>;
  a11y?: boolean;
  actor?: string;
  requestEvent?: string;
  responseEvent?: string;
  /** Max wait for a matching channel response. Defaults to {@link DEFAULT_TEST_RUN_TIMEOUT_MS}. */
  timeoutMs?: number;
};

/**
 * Resolves story selectors, triggers addon-vitest via the channel, and maps the response to the
 * `test.run` output variant (`no-stories` / `completed` / `error` / `cancelled`).
 */
export async function runStoryTests({
  channel,
  getIndex,
  stories,
  files,
  changed,
  getChangedStories,
  a11y = true,
  actor = 'core/test',
  requestEvent = TRIGGER_TEST_RUN_REQUEST,
  responseEvent = TRIGGER_TEST_RUN_RESPONSE,
  timeoutMs = DEFAULT_TEST_RUN_TIMEOUT_MS,
}: RunStoryTestsParams): Promise<TestRunOutput> {
  let storyIds: string[] | undefined;
  let storyFiles: string[] | undefined;
  let globalsByStoryId: GlobalsByStoryId | undefined;
  let selection: TestRunSelection | undefined;
  const notFoundMessages: string[] = [];

  // Each form narrows the selection, as Vitest's file filters, `--changed` and `-t` do together.
  // `undefined` stands for every story.
  // An empty filter list filters nothing, as in Vitest.
  const filters = files?.length ? files : undefined;
  if (stories || filters || changed) {
    // First, because `stories changed` waits for a story file written a moment ago to be indexed:
    // the index read after it has that file.
    // No default: a caller that forgot to wire it must fail, not read as "nothing changed".
    const since = typeof changed === 'string' ? changed : undefined;
    const changedStories = changed ? await getChangedStories!(since) : undefined;
    const index = await getIndex();
    let candidates: Set<string> | undefined;
    const narrow = (ids: string[]) => {
      candidates = new Set(candidates ? ids.filter((id) => candidates!.has(id)) : ids);
    };
    selection = {};

    if (filters) {
      // Vitest matches the filters, so what they match is known after the run.
      selection.files = { filters };
    }

    if (changedStories) {
      const { storyIds: changedIds, changedConfigFiles, pendingFiles } = changedStories;
      selection.changed = {
        storyCount: changedIds.length,
        changedConfigFiles,
        pendingFiles,
        ...(since === undefined ? {} : { since }),
      };
      // Stories asked for by id are narrowed to the changed ones here; otherwise the changed story
      // files run as they are.
      if (stories) {
        narrow(changedIds);
      } else {
        storyFiles = changedStories.storyFiles;
      }
    }

    if (stories) {
      selection.inputStoryCount = stories.length;
      const resolved = findStoryIds(index, stories);
      notFoundMessages.push(
        ...resolved
          .filter((story): story is NotFoundStory => !('entry' in story))
          .map((story) => story.errorMessage)
      );
      const found = resolved.filter((story): story is FoundStory => 'entry' in story);
      narrow(found.map((story) => story.entry.id));

      const collected = collectGlobalsByStoryId(index, found, candidates ?? new Set());
      if (collected.conflict) {
        return { status: 'error', error: { message: collected.conflict } };
      }
      globalsByStoryId = collected.globalsByStoryId;
    }

    // Nothing to run. An unknown story id fails the call; `--changed` that finds nothing passes, as
    // Vitest's `--changed` does ("No affected test files found, exiting with code 0").
    if (candidates?.size === 0 || storyFiles?.length === 0) {
      return { status: 'no-stories', notFoundMessages, selection };
    }

    storyIds = candidates ? [...candidates] : undefined;
    selection.storyCount = storyIds?.length;
  }

  let response: TriggerTestRunResponse;
  try {
    response = await triggerTestRun({
      channel,
      requestEvent,
      responseEvent,
      storyIds,
      fileFilters: filters,
      storyFiles,
      config: { a11y, ...(globalsByStoryId ? { globalsByStoryId } : {}) },
      actor,
      timeoutMs,
    });
  } catch (error) {
    return {
      status: 'error',
      error: {
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }

  switch (response.status) {
    case 'completed': {
      if (!response.result) {
        return {
          status: 'error',
          error: { message: 'Test run completed but no result was returned' },
        };
      }
      const { result } = response;
      const blocked = blockedBeforeAnyTest(result);
      if (blocked) {
        return blockedRunResult(blocked);
      }
      if (selection?.files) {
        selection.files.storyFileCount = result.matchedFileCount ?? 0;
        // Vitest: "No test files found, exiting with code 1", or code 0 with `--changed`, which
        // turns on `passWithNoTests`.
        if (selection.files.storyFileCount === 0 && !changed) {
          notFoundMessages.push(
            `No story files found for ${selection.files.filters.map((file) => `\`${displayPath(file)}\``).join(', ')}.`
          );
        }
      }
      // A run of story files learns its stories from the files Vitest matched.
      if (selection && (filters || storyFiles)) {
        selection.storyCount = result.storyIds?.length;
        // A matched story file runs, so nothing to run means the filters selected no changed or
        // requested story. Changed story files that Vitest excludes run nothing, as on next.
        if (filters && result.storyIds?.length === 0) {
          return { status: 'no-stories', notFoundMessages, selection };
        }
      }
      return {
        status: 'completed',
        result,
        ...(selection ? { selection } : {}),
        ...(notFoundMessages.length > 0 ? { notFoundMessages } : {}),
      };
    }
    case 'error': {
      const blocked =
        detectBlockedNetwork(response.error) ?? detectBlockedNetwork(response.error?.error);
      if (blocked) {
        return blockedRunResult(blocked);
      }
      return {
        status: 'error',
        error: {
          message: response.error?.message ?? 'Test run failed with unknown error',
          ...(response.error?.error !== undefined
            ? { error: response.error.error as { message: string } }
            : {}),
        },
      };
    }
    case 'cancelled':
      return { status: 'cancelled' };
    default: {
      // Type-only: a new response status must be mapped here rather than collapsing into a
      // generic error. The runtime branch still guards against malformed channel payloads.
      const _exhaustive: never = response.status;
      return {
        status: 'error',
        error: { message: `Unexpected test run response: ${_exhaustive}` },
      };
    }
  }
}
