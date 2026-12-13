import type { internal_UniversalStore } from 'storybook/internal/core-server';
import type { Status, StoryId } from 'storybook/internal/types';
import type { API_HashEntry } from 'storybook/internal/types';
import type { Report } from 'storybook/preview-api';

export interface VitestError extends Error {
  VITEST_TEST_PATH?: string;
  VITEST_TEST_NAME?: string;
  stacks?: Array<{
    line: number;
    column: number;
    file: string;
    method: string;
  }>;
}

export type ErrorLike = {
  message: string;
  name?: string;
  stack?: string;
  cause?: ErrorLike;
};

/** Globals a caller asked specific stories to run under, keyed by story id. */
export type GlobalsByStoryId = Record<StoryId, Record<string, unknown>>;

/**
 * What a test run is configured with, shared by the Node side that sends it and the Vitest
 * worker that reads it. Readers of the known fields are typechecked against this shape; the index
 * signature keeps existing `Record<string, unknown>` callers working, so extra keys still pass.
 */
export type RunConfig = {
  a11y?: boolean;
  globalsByStoryId?: GlobalsByStoryId;
  [key: string]: unknown;
};

export type RunTrigger =
  | 'run-all'
  | 'global'
  | 'watch'
  | Extract<API_HashEntry['type'], string>
  | `external:${string}`;

export type A11yRunReport = Report['result'];

export type CurrentRun = {
  triggeredBy: RunTrigger | undefined;
  config: RunConfig;
  componentTestStatuses: Status[];
  a11yStatuses: Status[];
  componentTestCount: {
    success: number;
    error: number;
  };
  a11yCount: {
    success: number;
    warning: number;
    error: number;
  };
  // Backwards compatibility for consumers that still read the legacy a11y-only shape.
  a11yReports: Record<StoryId, A11yRunReport[]>;
  reports: Record<StoryId, Report[]>;
  totalTestCount: number | undefined;
  // How many story files the file filters of the run matched; undefined without file filters
  matchedFileCount: number | undefined;
  storyIds: StoryId[] | undefined;
  startedAt: number | undefined;
  finishedAt: number | undefined;
  unhandledErrors: VitestError[];
  coverageSummary:
    | {
        status: 'positive' | 'warning' | 'negative' | 'unknown';
        percentage: number;
      }
    | undefined;
};

export type StoreState = {
  config: {
    coverage: boolean;
    a11y: boolean;
  };
  watching: boolean;
  cancelling: boolean;
  fatalError:
    | {
        message: string | undefined;
        error: ErrorLike;
      }
    | undefined;
  currentRun: CurrentRun;
};

export type CachedState = Pick<StoreState, 'config'>;

export type TriggerRunEvent = {
  type: 'TRIGGER_RUN';
  payload: {
    storyIds?: string[] | undefined;
    /** Vitest file filters, as in `vitest Button`: only the story files they match run. */
    fileFilters?: string[];
    /** Story index import paths: only these story files run. */
    storyFiles?: string[];
    triggeredBy: RunTrigger;
    configOverride?: RunConfig;
  };
};

export type CancelRunEvent = {
  type: 'CANCEL_RUN';
};
export type ToggleWatchingEvent = {
  type: 'TOGGLE_WATCHING';
  payload: {
    to: boolean;
  };
};
export type FatalErrorEvent = {
  type: 'FATAL_ERROR';
  payload: {
    message: string;
    error: ErrorLike;
  };
};
export type TestRunCompletedEvent = {
  type: 'TEST_RUN_COMPLETED';
  payload: StoreState['currentRun'];
};
export type StoreEvent =
  | TriggerRunEvent
  | CancelRunEvent
  | FatalErrorEvent
  | ToggleWatchingEvent
  | TestRunCompletedEvent;

export type Store = ReturnType<typeof internal_UniversalStore.create<StoreState, StoreEvent>>;
