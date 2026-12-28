import * as v from 'valibot';

import {
  storyInputArraySchema,
  type StoryIndexAccess,
  type StoryInput,
} from 'storybook/internal/core-server';
import { detectAgent } from 'storybook/internal/telemetry';
import {
  defineToolset,
  getToolset,
  type ToolsetCtx,
  type ToolsetDefinition,
  type ToolsetMethod,
  type ToolsetOutcome,
  type ToolsetTelemetryReport,
} from 'storybook/open-service';

import type { ErrorLike } from '../../types.ts';
import { countTestRunFailures, formatTestRun, summarizeTestRun } from './format.ts';
import { createAsyncQueue, runStoryTests, type ChangedStories, type TestChannel } from './run.ts';

const errorLikeSchema: v.GenericSchema<ErrorLike> = v.object({
  message: v.string(),
  name: v.optional(v.string()),
  stack: v.optional(v.string()),
  cause: v.optional(v.lazy(() => errorLikeSchema)),
});

const statusSchema = v.looseObject({
  value: v.string(),
  typeId: v.string(),
  storyId: v.string(),
  title: v.string(),
  description: v.string(),
});

/**
 * Addon-vitest `CurrentRun`-compatible result. Kept intentionally loose on nested report payloads
 * so the service contract stays stable across a11y/report shape tweaks.
 */
const testRunResultSchema = v.object({
  triggeredBy: v.optional(v.any()),
  config: v.record(v.string(), v.any()),
  componentTestStatuses: v.array(statusSchema),
  a11yStatuses: v.array(statusSchema),
  componentTestCount: v.object({
    success: v.number(),
    error: v.number(),
  }),
  a11yCount: v.object({
    success: v.number(),
    warning: v.number(),
    error: v.number(),
  }),
  a11yReports: v.record(v.string(), v.array(v.any())),
  reports: v.record(v.string(), v.array(v.any())),
  totalTestCount: v.optional(v.number()),
  matchedFileCount: v.optional(v.number()),
  storyIds: v.optional(v.array(v.string())),
  startedAt: v.optional(v.number()),
  finishedAt: v.optional(v.number()),
  unhandledErrors: v.array(v.any()),
  coverageSummary: v.optional(
    v.object({
      status: v.union([
        v.literal('positive'),
        v.literal('warning'),
        v.literal('negative'),
        v.literal('unknown'),
      ]),
      percentage: v.number(),
    })
  ),
});

/** What `files`, `changed` and `stories` selected, for the summary line. */
const selectionSchema = v.object({
  files: v.optional(
    v.object({
      filters: v.array(v.string()),
      /** How many story files Vitest matched. Not there when the call stopped before that. */
      storyFileCount: v.optional(v.number()),
    })
  ),
  changed: v.optional(
    v.object({
      /** How many stories `stories changed` listed. */
      storyCount: v.number(),
      /** The git ref the changes are listed since, when one was passed. */
      since: v.optional(v.string()),
      /** Changed files in the Storybook config directory, which can affect every story. */
      changedConfigFiles: v.array(v.string()),
      /** Changed files change detection has not caught up with yet. */
      pendingFiles: v.array(v.string()),
    })
  ),
  /** How many story ids `stories` gave. */
  inputStoryCount: v.optional(v.number()),
  /** Stories the run was asked for. */
  storyCount: v.optional(v.number()),
});

const testRunOutputSchema = v.variant('status', [
  v.object({
    status: v.literal('no-stories'),
    /** Why the selection is empty when that is a mistake; empty when nothing was affected. */
    notFoundMessages: v.array(v.string()),
    selection: v.optional(selectionSchema),
  }),
  v.object({
    status: v.literal('completed'),
    result: testRunResultSchema,
    selection: v.optional(selectionSchema),
    /** Story ids that matched nothing. The rest ran, but they fail the call. */
    notFoundMessages: v.optional(v.array(v.string())),
  }),
  v.object({
    status: v.literal('error'),
    error: v.object({
      message: v.string(),
      error: v.optional(errorLikeSchema),
    }),
  }),
  v.object({
    status: v.literal('cancelled'),
  }),
]);

export type TestRunResult = v.InferOutput<typeof testRunResultSchema>;
export type TestRunOutput = v.InferOutput<typeof testRunOutputSchema>;
export type TestRunSelection = v.InferOutput<typeof selectionSchema>;

/**
 * What `run` renders: the run result plus whether accessibility tests were part of this run, which
 * the result payload itself does not state.
 */
export type TestRunData = TestRunOutput & { a11y: boolean };

/**
 * The outcome split for `test.run`, following the Vitest convention: only a run that completes
 * without failures succeeds. A failed outcome still carries its full report, so clients keying on
 * `ok` cannot count it as a pass while agents keep the diagnostic detail.
 */
export type TestRunSuccessData = Extract<TestRunOutput, { status: 'completed' | 'no-stories' }> & {
  a11y: boolean;
};

export type TestRunFailureData = Extract<
  TestRunOutput,
  { status: 'completed' | 'no-stories' | 'error' | 'cancelled' }
> & {
  a11y: boolean;
};

const runInputSchema = v.strictObject({
  stories: v.optional(
    v.pipe(
      storyInputArraySchema,
      v.description(
        `Stories to test for focused feedback. Omit this field, \`files\` and \`changed\` to run tests for all available stories.
Prefer running tests for specific stories while developing to get faster feedback.
Prefer { storyId } when you don't already have story file context, since this avoids filesystem discovery.
Use { storyId } when IDs were discovered from documentation tools.
Use { absoluteStoryPath + exportName } only when you're currently working in a story file and already know those values.`
      )
    )
  ),
  files: v.optional(
    v.pipe(
      v.array(
        v.pipe(
          v.string(),
          // An empty entry, as from an unset variable, would match every story file.
          v.minLength(1),
          // Vitest reads `Button.stories.tsx:12` as the test at that line, which the runner cannot run.
          v.regex(
            /^(?!.*:\d+(-\d+)?$)/,
            'A line number after a file is not supported. To test one story, pass it in stories.'
          )
        )
      ),
      v.description(
        `Story files to test: each entry selects the story files whose path contains it (case-insensitive), or that an absolute path or directory points to. Only story files match; to test the stories that depend on a changed component, use \`changed\`.`
      )
    )
  ),
  changed: v.optional(
    v.pipe(
      // An empty ref, as from an unset variable in CI, must not read as "not changed".
      v.union([v.boolean(), v.pipe(v.string(), v.minLength(1))]),
      v.description(
        'Test the story files of the changed stories that the stories changed tool lists: new and modified stories, and the stories that depend on changed files. true for the uncommitted changes, or a git ref (a branch, tag or commit) for what this branch committed since it forked from that ref, plus the uncommitted changes. Combined with files or stories, only the stories that match both run.'
      )
    )
  ),
  a11y: v.optional(
    v.pipe(
      v.boolean(),
      v.description(
        'Whether to run accessibility tests. Defaults to true. Disable if you only need component test results.'
      )
    ),
    true
  ),
  reporter: v.optional(
    v.pipe(
      v.picklist(['default', 'minimal', 'verbose']),
      v.description(
        'How much to report about what does not fail the run; failures are always reported in full. minimal: counts, and the rules of the accessibility warnings. default: also counts per story file, and one line per accessibility warning. verbose: every passing story, and every element of the accessibility warnings. Defaults to minimal for agents and to default for people.'
      )
    )
  ),
});

export type TestReporter = 'default' | 'minimal' | 'verbose';

// Inferring this from the schema would make the exported toolset type unnameable in declaration
// output, because core's valibot types live in a private declaration chunk.
type RunInput = {
  stories?: StoryInput[];
  files?: string[];
  changed?: boolean | string;
  a11y: boolean;
  reporter?: TestReporter;
};

export type TestToolset = ToolsetDefinition<
  'test',
  {
    run: ToolsetMethod<
      v.GenericSchema<
        {
          stories?: StoryInput[];
          files?: string[];
          changed?: boolean | string;
          a11y?: boolean;
          reporter?: TestReporter;
        },
        RunInput
      >,
      ToolsetOutcome<TestRunSuccessData, TestRunFailureData>
    >;
  }
>;

/**
 * The accessibility half of this tool's contract only holds when addon-a11y is enabled, so the
 * promise is dropped from the description rather than made and then broken.
 */
function describeRun(a11yEnabled: boolean): string {
  const [reports, details] = a11yEnabled
    ? [
        'the failing stories and accessibility violation reports',
        'passing stories and accessibility warnings',
      ]
    : ['the failing stories', 'passing stories'];
  return [
    'Run story tests.',
    'Use changed for the stories your changes affect, or files for specific story files, and leave both out to run every story.',
    `Results will include ${reports}. The reporter argument sets how much they say about ${details}.`,
    ...(a11yEnabled
      ? [
          'For visual/design accessibility violations (for example color contrast), ask the user before changing styles.',
        ]
      : []),
  ].join('\n');
}

// An MCP client is an agent, even when a person started the server that answers it.
function getDefaultReporter(ctx: ToolsetCtx): TestReporter {
  return ctx.transport === 'mcp' || detectAgent() ? 'minimal' : 'default';
}

/**
 * The report for a run that reached a verdict. A run that never got one — a channel error, a
 * cancellation — reports nothing, so the event counts runs whose numbers mean something.
 */
function runTelemetry(
  data: TestRunData,
  input: RunInput,
  reporter: TestReporter
): ToolsetTelemetryReport | undefined {
  const inputStoryCount = input.stories?.length ?? 0;
  const inputFileCount = input.files?.length ?? 0;
  const changed = input.changed ? { changed: true } : {};

  if (data.status === 'no-stories') {
    return {
      payload: {
        reporter,
        runA11y: data.a11y,
        inputStoryCount,
        inputFileCount,
        ...changed,
        matchedStoryCount: 0,
        passingStoryCount: 0,
        failingStoryCount: 0,
        a11yViolationCount: 0,
        unhandledErrorCount: 0,
      },
    };
  }

  if (data.status !== 'completed') {
    return undefined;
  }

  return {
    payload: {
      reporter,
      runA11y: data.a11y,
      inputStoryCount,
      inputFileCount,
      ...changed,
      // The stories the run was asked for; a full run falls back to the input count.
      matchedStoryCount: data.result.storyIds?.length ?? inputStoryCount,
      ...summarizeTestRun(data.result, data.a11y),
    },
  };
}

function isFailedRun(data: TestRunData): data is TestRunFailureData {
  switch (data.status) {
    case 'error':
    case 'cancelled':
      return true;
    case 'completed':
      return (
        Object.values(countTestRunFailures(data.result, data.a11y)).some((count) => count > 0) ||
        (data.notFoundMessages?.length ?? 0) > 0
      );
    case 'no-stories':
      // A filter or id that matched nothing fails, as in Vitest; `changed` affecting nothing passes.
      return data.notFoundMessages.length > 0;
    default: {
      // Type-only: a new status must decide its own pass/fail rather than falling through.
      const _exhaustive: never = data;
      return _exhaustive;
    }
  }
}

// `stories changed` itself, so both commands select the same stories for the same changes.
async function getChangedStories(ctx: ToolsetCtx, since?: string): Promise<ChangedStories> {
  const { data } = await getToolset('stories').methods.changed.handler(
    since === undefined ? {} : { since },
    ctx
  );
  return {
    storyIds: data.stories.map((story) => story.storyId),
    storyFiles: [...new Set(data.stories.map((story) => story.importPath))],
    changedConfigFiles: data.changedConfigFiles,
    pendingFiles: [...data.unindexedStoryFiles, ...data.pendingFiles],
  };
}

export type CreateTestToolsetOptions = {
  channel: TestChannel;
  storyIndex: StoryIndexAccess;
  /** Whether accessibility tests run alongside component tests (addon-a11y enabled). */
  a11yEnabled: boolean;
};

/**
 * Creates the public test API. Each registration owns a queue because addon-vitest supports one
 * live test run at a time.
 */
export function createTestToolset({
  channel,
  storyIndex,
  a11yEnabled,
}: CreateTestToolsetOptions): TestToolset {
  const queue = createAsyncQueue();

  return defineToolset({
    id: 'test',
    description: 'Run Storybook story tests via addon-vitest.',
    methods: {
      run: {
        input: runInputSchema,
        positional: 'files',
        title: 'Run Storybook tests',
        description: () => describeRun(a11yEnabled),
        handler: async (
          input,
          ctx
        ): Promise<ToolsetOutcome<TestRunSuccessData, TestRunFailureData>> => {
          const reporter = input.reporter ?? getDefaultReporter(ctx);
          const done = await queue.wait();
          try {
            const output = await runStoryTests({
              channel,
              getIndex: storyIndex.getIndex,
              stories: input.stories,
              files: input.files,
              changed: input.changed,
              getChangedStories: (since) => getChangedStories(ctx, since),
              a11y: input.a11y,
            });
            const data: TestRunData = { ...output, a11y: input.a11y };
            const markdown = formatTestRun(data, ctx, {
              a11yEnabled,
              reporter,
              // A story file saved halfway makes the index throw, which must not lose the results.
              storyIndex:
                reporter === 'default'
                  ? await storyIndex.getIndex().catch(() => undefined)
                  : undefined,
            });
            const telemetry = runTelemetry(data, input, reporter);
            return isFailedRun(data)
              ? { ok: false, data, markdown, telemetry }
              : { ok: true, data, markdown, telemetry };
          } finally {
            done();
          }
        },
      },
    },
  });
}
