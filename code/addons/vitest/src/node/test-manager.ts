import type { TestError } from 'vitest';
import type { TestResult, TestState } from 'vitest/node';

import type { internal_UniversalStore } from 'storybook/internal/core-server';
import type {
  Options,
  PreviewAnnotation,
  Status,
  StatusStoreByTypeId,
  StatusValue,
  StoryIndex,
  TestProviderStoreById,
} from 'storybook/internal/types';

import type { BuilderOptions } from '@storybook/builder-vite';

import { throttle } from 'es-toolkit/function';
import { omit } from 'es-toolkit/object';
import type { Report } from 'storybook/preview-api';

import { STATUS_TYPE_ID_A11Y, STATUS_TYPE_ID_COMPONENT_TEST, storeOptions } from '../constants.ts';
import type {
  CurrentRun,
  RunConfig,
  RunTrigger,
  StoreEvent,
  StoreState,
  TriggerRunEvent,
  VitestError,
} from '../types.ts';
import { errorToErrorLike } from '../utils.ts';
import { VitestManager, toModuleId } from './vitest-manager.ts';

// The axe rules that passed or did not apply make up nearly all of a run's a11y results, and the
// run-end event carries every story's results to each browser on the server channel.
const trimA11yReport = (report: Report): Report => {
  if (report.type !== 'a11y' || !report.result) {
    return report;
  }
  return {
    ...report,
    result: omit(report.result as Record<string, unknown>, ['passes', 'inapplicable']),
  };
};

export type TestManagerOptions = {
  storybookOptions: Options;
  configLoader?: BuilderOptions['configLoader'];
  store: internal_UniversalStore<StoreState, StoreEvent>;
  componentTestStatusStore: StatusStoreByTypeId;
  a11yStatusStore: StatusStoreByTypeId;
  testProviderStore: TestProviderStoreById;
  previewAnnotations: PreviewAnnotation[];
  onError?: (message: string, error: Error) => void;
  onReady?: () => void;
  onBusyChange?: (busy: boolean) => void;
};

/** Matches the banner that vitest-plugin/setup-file.ts prepends to the message of failed stories. */
const DEBUG_BANNER_RE =
  /\n?(?:\x1B\[\d+m)?Click to debug the error directly in Storybook: [^\n]*\n+/g;

/**
 * `error.stack` holds the raw browser stack, pointing at the Vite URLs of Storybook's pre-bundled
 * internals. Vitest replaces it with `error.stacks`: source-mapped frames with Storybook's
 * instrumentation filtered out, matching what its own terminal output shows.
 */
function formatError(error: TestError): string {
  if (!error.stacks?.length) {
    return error.stack || error.message || '';
  }
  const message = (error.message ?? '').replace(DEBUG_BANNER_RE, '');
  const frames = error.stacks.map(
    ({ method, file, line, column }) =>
      `    at ${method || '<anonymous>'} (${file}:${line}:${column})`
  );
  return [message, ...frames].join('\n');
}

const testStateToStatusValueMap: Record<TestState | 'warning', StatusValue> = {
  pending: 'status-value:pending',
  passed: 'status-value:success',
  warning: 'status-value:warning',
  failed: 'status-value:error',
  skipped: 'status-value:unknown',
};

const testStateSeverity: Record<TestState | 'warning', number> = {
  skipped: 0,
  pending: 1,
  passed: 2,
  warning: 3,
  failed: 4,
};

/** A list without reports ranks below every state. */
const getWorstReportSeverity = (reports: Report[]) =>
  Math.max(-1, ...reports.map(({ status }) => testStateSeverity[status]));

export class TestManager {
  public store: TestManagerOptions['store'];

  public vitestManager: VitestManager;

  private componentTestStatusStore: TestManagerOptions['componentTestStatusStore'];

  private a11yStatusStore: TestManagerOptions['a11yStatusStore'];

  private testProviderStore: TestManagerOptions['testProviderStore'];

  private runAbortController?: AbortController;

  private onReady?: TestManagerOptions['onReady'];

  private onBusyChange?: TestManagerOptions['onBusyChange'];

  private activeOperations = 0;

  public storybookOptions: Options;

  public readonly configLoader?: TestManagerOptions['configLoader'];

  private _storyIndex: StoryIndex = { v: 5, entries: {} };

  public get storyIndex(): StoryIndex {
    return this._storyIndex;
  }

  public set storyIndex(index: StoryIndex) {
    const previousImportPaths = new Set(
      Object.values(this._storyIndex.entries).map((entry) => entry.importPath)
    );
    this._storyIndex = index;
    const newImportPaths = new Set(
      Object.values(index.entries)
        .map((entry) => entry.importPath)
        .filter((importPath) => !previousImportPaths.has(importPath))
    );
    // Files added to the index may never be reported by Vitest's own watcher (e.g. when they
    // live outside the Vite root), so make sure Vitest picks them up before the next run
    this.vitestManager.registerTestFiles([...newImportPaths].map(toModuleId));
  }

  public readonly previewAnnotations: PreviewAnnotation[];

  private batchedTestCaseResults: {
    storyId: string;
    testResult: TestResult;
    reports?: Report[];
  }[] = [];

  private runComponentTestStatuses = new Map<string, { state: TestState; status: Status }>();

  private runReports: CurrentRun['reports'] = {};

  constructor(options: TestManagerOptions) {
    this.store = options.store;
    this.componentTestStatusStore = options.componentTestStatusStore;
    this.a11yStatusStore = options.a11yStatusStore;
    this.testProviderStore = options.testProviderStore;
    this.onReady = options.onReady;
    this.onBusyChange = options.onBusyChange;
    this.storybookOptions = options.storybookOptions;
    this.configLoader = options.configLoader;
    this.previewAnnotations = options.previewAnnotations;

    this.vitestManager = new VitestManager(this);

    this.store.subscribe('TRIGGER_RUN', this.handleTriggerRunEvent.bind(this));
    this.store.subscribe('CANCEL_RUN', this.handleCancelEvent.bind(this));
    this.store
      .untilReady()
      .then(() => {
        return this.vitestManager.startVitest({
          coverage: this.store.getState().config.coverage,
        });
      })
      .then(() => this.onReady?.())
      .catch((e) => {
        this.reportFatalError('Failed to start Vitest', e);
      });
  }

  async handleTriggerRunEvent(event: TriggerRunEvent) {
    await this.withActivity(async () => {
      await this.vitestManager.stopPreviousRun();
      await this.runTestsWithState({
        // The stories of a run of files are known once Vitest has matched the files
        storyIds:
          event.payload.fileFilters || event.payload.storyFiles ? [] : event.payload.storyIds,
        triggeredBy: event.payload.triggeredBy,
        configOverride: event.payload.configOverride,
        callback: async () => {
          try {
            await this.vitestManager.vitestRestartPromise;
            await this.vitestManager.runTests(event.payload);
          } catch (err) {
            this.reportFatalError('Failed to run tests', err);
            throw err;
          }
        },
      });
    });
  }

  async withActivity<T>(operation: () => Promise<T>): Promise<T> {
    if (++this.activeOperations === 1) {
      this.onBusyChange?.(true);
    }
    try {
      return await operation();
    } finally {
      if (--this.activeOperations === 0) {
        this.onBusyChange?.(false);
      }
    }
  }

  async handleCancelEvent() {
    return this.withActivity(async () => {
      this.runAbortController?.abort();
      try {
        this.store.setState((s) => ({
          ...s,
          cancelling: true,
        }));
        await this.vitestManager.cancelCurrentRun();
      } catch (err) {
        this.reportFatalError('Failed to cancel tests', err);
      } finally {
        this.store.setState((s) => ({
          ...s,
          cancelling: false,
        }));
      }
    });
  }

  async runTestsWithState({
    storyIds,
    triggeredBy,
    configOverride,
    callback,
  }: {
    storyIds?: string[];
    triggeredBy: RunTrigger;
    configOverride?: RunConfig;
    callback: () => Promise<void>;
  }) {
    return this.withActivity(async () => {
      this.componentTestStatusStore.unset(storyIds);
      this.a11yStatusStore.unset(storyIds);

      this.throttledFlushTestCaseResults.cancel();
      this.batchedTestCaseResults = [];
      this.runComponentTestStatuses.clear();
      this.runReports = {};

      const runConfig = configOverride ?? this.store.getState().config;

      this.store.setState((s) => ({
        ...s,
        currentRun: {
          ...storeOptions.initialState.currentRun,
          triggeredBy,
          startedAt: Date.now(),
          storyIds: storyIds,
          config: runConfig,
        },
      }));
      const abortController = new AbortController();
      this.runAbortController = abortController;
      this.testProviderStore.setState('test-provider-state:running');
      try {
        await callback();
        this.store.send({
          type: 'TEST_RUN_COMPLETED',
          payload: {
            ...this.store.getState().currentRun,
            componentTestStatuses: [...this.runComponentTestStatuses.values()].map(
              ({ status }) => status
            ),
            a11yStatuses: Object.keys(this.runReports).flatMap(
              (storyId) => this.getRunA11yStatus(storyId) ?? []
            ),
            a11yReports: this.getRunA11yReports(),
            reports: this.runReports,
            importPaths: this.getRunImportPaths(),
          },
        });
        if (this.store.getState().currentRun.unhandledErrors.length > 0) {
          throw new Error('Tests completed but there are unhandled errors');
        }
        this.testProviderStore.setState(
          abortController.signal.aborted
            ? 'test-provider-state:pending'
            : 'test-provider-state:succeeded'
        );
      } catch {
        this.testProviderStore.setState('test-provider-state:crashed');
      } finally {
        if (this.runAbortController === abortController) {
          this.runAbortController = undefined;
        }
      }
    });
  }

  private getRunA11yReports(): CurrentRun['a11yReports'] {
    return Object.fromEntries(
      Object.entries(this.runReports).flatMap(([storyId, reports]) => {
        const a11yReports = reports.filter((report) => report.type === 'a11y');
        return a11yReports.length ? [[storyId, a11yReports.map((report) => report.result)]] : [];
      })
    );
  }

  private getRunImportPaths(): CurrentRun['importPaths'] {
    return Object.fromEntries(
      [...this.runComponentTestStatuses.keys()].flatMap((storyId) => {
        const entry = this.storyIndex.entries[storyId];
        return entry ? [[storyId, entry.importPath]] : [];
      })
    );
  }

  setRunStories(storyIds: string[], matchedFileCount: number | undefined) {
    this.componentTestStatusStore.unset(storyIds);
    this.a11yStatusStore.unset(storyIds);
    this.store.setState((s) => ({
      ...s,
      currentRun: { ...s.currentRun, storyIds, matchedFileCount },
    }));
  }

  onTestModuleCollected(collectedTestCount: number) {
    this.store.setState((s) => ({
      ...s,
      currentRun: {
        ...s.currentRun,
        totalTestCount: (s.currentRun.totalTestCount ?? 0) + collectedTestCount,
      },
    }));
  }

  onTestCaseResult(result: { storyId?: string; testResult: TestResult; reports?: Report[] }) {
    const { storyId, testResult, reports } = result;
    if (!storyId) {
      return;
    }

    const requestedStoryIds = this.store.getState().currentRun.storyIds;
    if (requestedStoryIds && !this.isRequestedStoryOrChild(storyId, requestedStoryIds)) {
      // In focused runs, Vitest name filtering can still pick up same-named tests in other files.
      // Drop those results here so status stores and run summaries only reflect requested stories.
      return;
    }

    this.batchedTestCaseResults.push({
      storyId,
      testResult,
      reports: reports?.map(trimA11yReport),
    });
    this.throttledFlushTestCaseResults();
  }

  private isRequestedStoryOrChild(storyId: string, requestedStoryIds: string[]) {
    if (requestedStoryIds.includes(storyId)) {
      return true;
    }

    const entry = this.storyIndex.entries[storyId];
    return entry?.type === 'story' && !!entry.parent && requestedStoryIds.includes(entry.parent);
  }

  // A story runs once per project and browser, but has one status. A pass must not replace a failure
  // of the same run, and two different failures must both stay readable.
  private keepWorstComponentTestStatus(state: TestState, status: Status): Status | undefined {
    const previous = this.runComponentTestStatuses.get(status.storyId);
    if (previous && testStateSeverity[state] < testStateSeverity[previous.state]) {
      return undefined;
    }

    let { description } = status;
    if (previous?.state === state) {
      const previousDescription = previous.status.description;
      description = `\n${previousDescription}\n`.includes(`\n${description}\n`)
        ? previousDescription
        : [previousDescription, description].filter(Boolean).join('\n\n');
    }

    const worstStatus = { ...status, description };
    this.runComponentTestStatuses.set(status.storyId, { state, status: worstStatus });
    return worstStatus;
  }

  private getRunA11yStatus(storyId: string): Status | undefined {
    const [worstReport] = (this.runReports[storyId] ?? [])
      .filter((report) => report.type === 'a11y')
      .sort((a, b) => testStateSeverity[b.status] - testStateSeverity[a.status]);
    return (
      worstReport && {
        storyId,
        typeId: STATUS_TYPE_ID_A11Y,
        value: testStateToStatusValueMap[worstReport.status],
        title: 'Accessibility tests',
        description: '',
        sidebarContextMenu: false,
      }
    );
  }

  // The reports must tell the same story as the status: per type, the project with the worst result
  // wins, and the last one on a tie.
  private keepWorstReports(previous: Report[], reports: Report[]): Report[] {
    const severity = (candidates: Report[], type: string) =>
      getWorstReportSeverity(candidates.filter((report) => report.type === type));
    const isReplaced = ({ type }: Report) => severity(reports, type) >= severity(previous, type);

    return [...previous.filter((report) => !isReplaced(report)), ...reports.filter(isReplaced)];
  }

  /**
   * Throttled function to process batched test case results.
   *
   * This function:
   *
   * 1. Takes all batched test case results and clears the batch
   * 2. Updates the status stores with the just-processed batch
   * 3. Accumulates full-run statuses and reports locally so the per-flush store payload stays bounded
   * 4. Updates the synced store with counts only
   *
   * The throttling (500ms) still batches channel traffic. Full-run arrays stay off the synced store
   * until run end, so a late flush cannot re-serialize the whole run.
   */
  throttledFlushTestCaseResults = throttle(() => {
    const testCaseResultsToFlush = this.batchedTestCaseResults;
    this.batchedTestCaseResults = [];

    this.componentTestStatusStore.set(
      testCaseResultsToFlush.flatMap(
        ({ storyId, testResult }) =>
          this.keepWorstComponentTestStatus(testResult.state, {
            storyId,
            typeId: STATUS_TYPE_ID_COMPONENT_TEST,
            value: testStateToStatusValueMap[testResult.state],
            title: 'Component tests',
            description: testResult.errors?.map(formatError).join('\n') ?? '',
            sidebarContextMenu: false,
          }) ?? []
      )
    );

    const a11yStatuses: Status[] = [];

    for (const { storyId, reports } of testCaseResultsToFlush) {
      if (reports?.length) {
        this.runReports[storyId] = this.keepWorstReports(this.runReports[storyId] ?? [], reports);
      }

      if (reports?.some((report) => report.type === 'a11y')) {
        a11yStatuses.push(this.getRunA11yStatus(storyId)!);
      }
    }

    if (a11yStatuses.length > 0) {
      this.a11yStatusStore.set(a11yStatuses);
    }

    this.store.setState((s) => {
      let { success: ctSuccess, error: ctError } = s.currentRun.componentTestCount;
      let { success: a11ySuccess, warning: a11yWarning, error: a11yError } = s.currentRun.a11yCount;
      testCaseResultsToFlush.forEach(({ testResult, reports }) => {
        if (testResult.state === 'passed') {
          ctSuccess++;
        } else if (testResult.state === 'failed') {
          ctError++;
        }
        reports
          ?.filter((r) => r.type === 'a11y')
          .forEach((report) => {
            if (report.status === 'passed') {
              a11ySuccess++;
            } else if (report.status === 'warning') {
              a11yWarning++;
            } else if (report.status === 'failed') {
              a11yError++;
            }
          });
      });
      const finishedTestCount = ctSuccess + ctError;

      return {
        ...s,
        currentRun: {
          ...s.currentRun,
          componentTestCount: { success: ctSuccess, error: ctError },
          a11yCount: {
            success: a11ySuccess,
            warning: a11yWarning,
            error: a11yError,
          },
          totalTestCount:
            finishedTestCount > (s.currentRun.totalTestCount ?? 0)
              ? finishedTestCount
              : s.currentRun.totalTestCount,
        },
      };
    });
  }, 500);

  onTestRunEnd(endResult: { totalTestCount: number; unhandledErrors: VitestError[] }) {
    this.throttledFlushTestCaseResults.flush();
    this.store.setState((s) => {
      const focusedRunTotal =
        s.currentRun.componentTestCount.success + s.currentRun.componentTestCount.error;

      return {
        ...s,
        currentRun: {
          ...s.currentRun,
          // For focused runs, keep totals aligned with filtered case results.
          // For full runs, use Vitest's reported total.
          totalTestCount: s.currentRun.storyIds ? focusedRunTotal : endResult.totalTestCount,
          unhandledErrors: endResult.unhandledErrors,
          finishedAt: Date.now(),
        },
      };
    });
  }

  onCoverageCollected(coverageSummary: StoreState['currentRun']['coverageSummary']) {
    this.store.setState((s) => ({
      ...s,
      currentRun: { ...s.currentRun, coverageSummary },
    }));
  }

  async reportFatalError(message: string, error: Error | any) {
    await this.store.untilReady();
    this.store.send({
      type: 'FATAL_ERROR',
      payload: {
        message,
        error: errorToErrorLike(error),
      },
    });
  }

  static async start(options: TestManagerOptions) {
    return new Promise<TestManager>((resolve) => {
      const testManager = new TestManager({
        ...options,
        onReady: () => {
          resolve(testManager);
          options.onReady?.();
        },
      });
    });
  }
}
