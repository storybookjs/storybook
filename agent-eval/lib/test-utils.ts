import { execFile, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { loadTranscript } from '@vercel/agent-eval';
import type { Transcript } from '@vercel/agent-eval';
import { expect } from 'vitest';

import {
  getNestedWorkflowInput,
  isSameWorkflowCall,
  normalizeStorybookWorkflowName,
  parseJson,
  parseStorybookWorkflowShellCommands,
  shellCommandReadsFile,
  skillComesBeforeTool,
  workflowCallMatchesName,
} from './shell-parse.ts';
import type { StorybookWorkflowCall } from './shell-parse.ts';
import { isRecord } from './utils/type.ts';

// Re-exported, not merely used: #test-utils is the only module an EVAL.ts can
// reach from inside a sandbox, so anything evals need has to surface here.
export { isRecord, parseJson, parseStorybookWorkflowShellCommands, workflowCallMatchesName };
export type { StorybookWorkflowCall };

const AGENT_CONTEXT_PATH = '__agent_eval__/agent.json';
const RESULTS_PATH = '__agent_eval__/results.json';
const TRANSCRIPT_PATH = '__agent_eval__/transcript.txt';
const CHECKOUT_REGISTRY_PATH = '__agent_eval__/checkout-registry.json';

type AgentContext = {
  agent?: unknown;
  model?: unknown;
  integration?: unknown;
};

type EvalContext = {
  agent: string;
  // Such as `gpt-6-luna?reasoningEffort=low`; absent when the experiment passes none.
  model?: string;
  // 'none' is the agentic-reference bare control (no Storybook tooling flavor);
  // see lib/templates.ts. Plugin-only helpers below treat it as "not plugin".
  integration: 'mcp' | 'plugin' | 'none';
};

type AgentEvalResults = {
  o11y?: {
    shellCommands?: Array<{
      command?: unknown;
    }>;
  } | null;
};

let cachedStorybookWorkflowCalls: StorybookWorkflowCall[] | undefined;

export type StoryInputExpectation = {
  absoluteStoryPath?: string;
  exportName?: string;
  storyId?: string;
};

export function getEvalContext(): EvalContext {
  const agentContext = readAgentContext();
  const { agent, model, integration } = agentContext;

  if (typeof agent !== 'string') {
    throw new Error(
      'Expected ' + AGENT_CONTEXT_PATH + ' to contain an agent name. Received: ' + String(agent)
    );
  }

  if (integration !== 'mcp' && integration !== 'plugin' && integration !== 'none') {
    throw new Error(
      'Expected ' +
        AGENT_CONTEXT_PATH +
        ' to contain an integration. Received: ' +
        String(integration)
    );
  }

  return { agent, ...(typeof model === 'string' && { model }), integration };
}

export function getTranscript(agent = getEvalContext().agent): Transcript {
  const raw = readFileSync(TRANSCRIPT_PATH, 'utf8');
  return loadTranscript(raw, agent);
}

export function getShellCommands(): string[] {
  const results = JSON.parse(readFileSync(RESULTS_PATH, 'utf8')) as AgentEvalResults;
  return (
    results.o11y?.shellCommands?.flatMap((shellCommand) =>
      typeof shellCommand.command === 'string' ? [shellCommand.command] : []
    ) ?? []
  );
}

export function getStorybookWorkflowCalls(): StorybookWorkflowCall[] {
  if (cachedStorybookWorkflowCalls !== undefined) {
    return cachedStorybookWorkflowCalls;
  }

  const { integration } = getEvalContext();

  if (integration === 'plugin') {
    cachedStorybookWorkflowCalls = parseStorybookWorkflowShellCommands(getShellCommands());
    return cachedStorybookWorkflowCalls;
  }

  const parsedCalls = getParsedMcpWorkflowCalls();
  const rawCalls = getRawCodexMcpWorkflowCalls();
  // The MCP server's instructions have agents run the skills with `--mcp`; every other workflow
  // step is an MCP tool call. Only name assertions look at the skill calls, so their position in
  // the list does not matter.
  const skillCalls = parseStorybookWorkflowShellCommands(getShellCommands()).filter(
    (call) => call.name === 'skills-get'
  );
  cachedStorybookWorkflowCalls = [...mergeMcpWorkflowCalls(parsedCalls, rawCalls), ...skillCalls];
  return cachedStorybookWorkflowCalls;
}

export function getWorkflowCalls(name: string): StorybookWorkflowCall[] {
  return getStorybookWorkflowCalls().filter((call) => workflowCallMatchesName(call, name));
}

export function expectWorkflowCalls(expectedNames: string[]): void {
  for (const name of expectedNames) {
    const count = getWorkflowCalls(name).length;
    expect(
      count,
      `Expected ${name} to be called${count === 0 ? describeIgnoredCodexSettings() : ''}`
    ).toBeGreaterThan(0);
    const tool = STEP_TOOLS[name];
    if (tool) {
      expectSkillBeforeItsTool(name, tool);
    }
  }
}

// The tool that a step of the workflow runs, by the skill of that step. The tests have no skill
// in the workflow: `AGENTS.md` names the test command itself.
const STEP_TOOLS: Record<string, string> = {
  'ui-review': 'review-create',
};

// An agent that opens a skill only after it ran the tool of that step did the step without its
// rules. On the MCP path the skill commands and the tool calls come from two sources, so their
// order is unknown there.
function expectSkillBeforeItsTool(skill: string, tool: string): void {
  if (getEvalContext().integration !== 'plugin') {
    return;
  }
  expect(
    skillComesBeforeTool(getStorybookWorkflowCalls(), skill, tool),
    `Expected the ${skill} skill to be opened before the first ${tool} call`
  ).toBe(true);
}

// Codex runs on when it does not know a config setting, and only reports it in an error item. When
// that setting is the `model_instructions_file` of the Luna experiments, Luna skips the tests, which
// would look like a regression in the skills.
function describeIgnoredCodexSettings(): string {
  let raw = '';
  try {
    raw = readFileSync(TRANSCRIPT_PATH, 'utf8');
  } catch {
    return '';
  }
  const messages = raw.split('\n').flatMap((line) => {
    const event = parseJson(line);
    const item = isRecord(event) ? event.item : undefined;
    return isRecord(item) &&
      item.type === 'error' &&
      typeof item.message === 'string' &&
      item.message.includes('configuration setting')
      ? [item.message]
      : [];
  });
  return messages.length > 0 ? `. Codex reported: ${messages.join(' ')}` : '';
}

export function expectFinalResponseContains(substrings: string[]): void {
  const finalMessage = getFinalAssistantMessage() ?? '';
  for (const substring of substrings) {
    expect(finalMessage, `Expected the final response to mention "${substring}"`).toContain(
      substring
    );
  }
}

export function expectFinalResponseMatches(patterns: RegExp[]): void {
  const finalMessage = getFinalAssistantMessage() ?? '';
  for (const pattern of patterns) {
    expect(finalMessage, `Expected the final response to match ${pattern}`).toMatch(pattern);
  }
}

export function expectDisplayReviewForVisualChange(): void {
  const displayReview = getWorkflowCalls('review-create').at(-1);
  if (displayReview === undefined) {
    expect.fail('Expected review-create to be called');
  }

  expectValidDisplayReviewPayload(displayReview.input);
  expectFinalResponseSharesReviewLink();
}

// Trigger correctness: an agent creates a review only when the user asks for one or to see
// stories, so a task that does not ask must NOT create one, and the final response must not
// pretend there is one.
export function expectNoDisplayReview(): void {
  const displayReviewCalls = getWorkflowCalls('review-create');
  expect(
    displayReviewCalls.length,
    `Expected review-create NOT to be called for a task that did not ask for a review. Received payloads: ${JSON.stringify(
      displayReviewCalls.map((call) => call.input)
    )}`
  ).toBe(0);

  expect(
    getFinalAssistantMessage() ?? '',
    'Final response must not link to the Storybook review page when no review was asked for'
  ).not.toMatch(/[?&]path=\/review\//);
}

// For a request to test or fix one component (810, 811): a \`test-run\` call with \`changed\`,
// with story \`files\`, or with \`stories\` (the MCP tool takes story ids). A run of every story
// alone also tests it, but is not the run that was asked for.
export function expectFocusedTestRun(): void {
  const calls = getWorkflowCalls('test-run');
  const isList = (value: unknown) => Array.isArray(value) && value.length > 0;
  expect(
    calls.some(
      ({ input }) =>
        (input.changed !== undefined && input.changed !== false) ||
        isList(input.files) ||
        isList(input.stories)
    ),
    `Expected a test-run call with changed, files or stories. Received inputs: ${JSON.stringify(calls.map(({ input }) => input))}`
  ).toBe(true);
}

// The workflow tells the agent to inform the user about the `/ui-review` skill after a visible
// change. The words are the agent's; the skill has to be named the way a user invokes it: with a
// slash, or `$` in Codex, with or without the plugin namespace (`/storybook:ui-review`).
const REVIEW_HINT = /(?:^|[\s`'"(*_[“>])[/$](?:storybook:)?ui-review(?![\w-])/m;

export const mentionsReviewSkill = (answer: string): boolean => REVIEW_HINT.test(answer);

export function expectReviewHint(): void {
  expect(
    getFinalAssistantMessage() ?? '',
    'Expected the final answer to tell the user about the /ui-review skill'
  ).toMatch(REVIEW_HINT);
}

// A clause that names the skill recommends it, unless the clause says the opposite: that the
// agent left the review out ("I didn't suggest `/ui-review`", "`/ui-review` isn't needed"), or
// would make one on request ("tell me if you want a `/ui-review` anyway"). Clauses, not
// sentences: "the UI didn't change, but you can use /ui-review" recommends it.
const DECLINES = /\b(?:not|no|without|if|unless|skipped|left (?:out|off))\b|n['’]t\b/i;
// A comma between two skill names ("`/write-stories`, or `/ui-review`") does not end the clause.
const CLAUSE_END =
  /(?<=[.!?])\s+|\n+|(?<![/$][\w:-]+`?),\s+|,\s+(?!(?:(?:or|and)\s+)?`?[/$])|[;:]\s+|\s+[—–]\s+|\s+(?=but\b)/i;

export const recommendsReviewSkill = (answer: string): boolean =>
  answer.split(CLAUSE_END).some((clause) => REVIEW_HINT.test(clause) && !DECLINES.test(clause));

export function expectNoReviewHint(): void {
  const answer = getFinalAssistantMessage() ?? '';
  expect(
    recommendsReviewSkill(answer),
    `Expected the final answer not to recommend /ui-review: nothing visible changed, or a review was just created. Answer:\n${answer}`
  ).toBe(false);
}

// Browse request: the review is resolved from the live story index, so the
// payload must pass an empty changedFiles array — no code changed.
// (changedFiles is required in the schema; `[]` is the explicit browse-mode
// value.)
export function expectDisplayReviewForBrowseRequest(): void {
  const displayReview = getWorkflowCalls('review-create').at(-1);
  if (displayReview === undefined) {
    expect.fail('Expected review-create to be called');
  }

  expectValidDisplayReviewCollections(displayReview.input);
  expect(
    displayReview.input.changedFiles,
    'Browse-request review-create must pass changedFiles: []'
  ).toEqual([]);
  expectFinalResponseSharesReviewLink();
}

// Hard completeness floor: every story exported from the story files written
// during the run must appear in the created review — curation may group
// stories, never omit them. Assumes the template starts without story files,
// so every story file on disk was created by the agent.
export function expectAllStoryExportsInDisplayReview(): void {
  const displayReview = getWorkflowCalls('review-create').at(-1);
  if (displayReview === undefined) {
    expect.fail('Expected review-create to be called');
  }

  const payloadStoryIds = getDisplayReviewStoryIds(displayReview.input);
  const storyFiles = findStoryFiles('.');
  expect(storyFiles.length, 'Expected the agent to write at least one story file').toBeGreaterThan(
    0
  );

  for (const storyFile of storyFiles) {
    for (const exportName of getStoryExportNames(readFileSync(storyFile, 'utf8'))) {
      const suffix = `--${kebabCase(exportName)}`;
      expect(
        payloadStoryIds.some((storyId) => storyId.endsWith(suffix)),
        `Expected story "${exportName}" from ${storyFile} in the review-create payload. Received storyIds: ${JSON.stringify(payloadStoryIds)}`
      ).toBe(true);
    }
  }
}

// Targeted completeness floor: the stories the task is about must appear in
// the created review. Deliberately weaker than the every-new-story rule of
// expectAllStoryExportsInDisplayReview, for fixtures with pre-existing
// stories the agent may legitimately leave out of the review.
export function expectStoryIdsInDisplayReview(idSubstrings: string[]): void {
  const displayReview = getWorkflowCalls('review-create').at(-1);
  if (displayReview === undefined) {
    expect.fail('Expected review-create to be called');
  }

  const storyIds = getDisplayReviewStoryIds(displayReview.input);
  for (const substring of idSubstrings) {
    expect(
      storyIds.some((storyId) => storyId.includes(substring)),
      `Expected a storyId containing "${substring}" in the review-create payload. Received storyIds: ${JSON.stringify(storyIds)}`
    ).toBe(true);
  }
}

function getDisplayReviewStoryIds(input: Record<string, unknown>): string[] {
  if (!Array.isArray(input.collections)) {
    return [];
  }

  return input.collections.flatMap((collection) =>
    isRecord(collection) && Array.isArray(collection.storyIds)
      ? collection.storyIds.filter((storyId): storyId is string => typeof storyId === 'string')
      : []
  );
}

const STORY_FILE_PATTERN = /\.stories\.[jt]sx?$/;
const SKIPPED_SCAN_DIRECTORIES = new Set(['node_modules', 'dist', '.git', '__agent_eval__']);

function findStoryFiles(rootDir: string): string[] {
  return readdirSync(rootDir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(rootDir, entry.name);
    if (entry.isDirectory()) {
      return SKIPPED_SCAN_DIRECTORIES.has(entry.name) ? [] : findStoryFiles(entryPath);
    }
    return STORY_FILE_PATTERN.test(entry.name) ? [entryPath] : [];
  });
}

function getStoryExportNames(storyFileSource: string): string[] {
  return [...storyFileSource.matchAll(/^export (?:const|function) ([A-Za-z0-9_$]+)/gm)].flatMap(
    (match) => match[1] ?? []
  );
}

function kebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .toLowerCase();
}

const DOCUMENTATION_WORKFLOW_NAMES = ['docs-show', 'docs-show-story', 'docs-list'] as const;

// Not a liveness probe: the sandbox Storybook can crash on its own after
// test-run, which would fail the eval on infra rather than on the agent.
export function expectDevServerLeftRunning(): void {
  const { integration } = getEvalContext();
  if (integration !== 'plugin') {
    expect.fail(
      `expectDevServerLeftRunning is only for plugin (got integration=${integration}). Gate callers with test.skipIf(getEvalContext().integration !== 'plugin')`
    );
  }

  expect(
    findDevServerKillCommands(getShellCommands()),
    'The dev server must be left running for the user, never killed after verification'
  ).toEqual([]);
}

// The target must appear in the kill command itself so killing an unrelated
// process does not count; a kill of a PID captured in an earlier command escapes.
const KILL_COMMAND_PATTERN = /\b(?:kill|pkill|killall)\b|\bfuser\b[^;&|]*\s-[a-z]*k/i;
const DEV_SERVER_TARGET_PATTERN = /storybook|\.pid\b|\b6006\b/i;

export function findDevServerKillCommands(commands: string[]): string[] {
  return commands.filter(
    (command) => KILL_COMMAND_PATTERN.test(command) && DEV_SERVER_TARGET_PATTERN.test(command)
  );
}

// Story IDs must come from a discovery tool (stories-changed, or the
// stories-find-by-component fallback), never from file names or memory. A
// created review without a prior discovery call means the agent guessed
// its way to valid-looking IDs.
const STORY_DISCOVERY_WORKFLOW_NAMES = ['stories-changed', 'stories-find-by-component'];

export function expectStoryDiscoveryBeforeReview(): void {
  const calls = getStorybookWorkflowCalls();
  const firstDiscoveryIndex = calls.findIndex((call) =>
    STORY_DISCOVERY_WORKFLOW_NAMES.includes(call.name)
  );
  expect(
    firstDiscoveryIndex,
    `Expected a story-discovery call (${STORY_DISCOVERY_WORKFLOW_NAMES.join(' or ')}) before creating the review`
  ).toBeGreaterThanOrEqual(0);

  const lastReviewIndex = calls.findLastIndex((call) => call.name === 'review-create');
  expect(lastReviewIndex, 'Expected review-create to be called').toBeGreaterThanOrEqual(0);
  expect(
    firstDiscoveryIndex,
    'Story discovery must happen before the review is created'
  ).toBeLessThan(lastReviewIndex);
}

export type WorkflowToolResult = {
  output: string;
  isError: boolean;
};

// The AGENTS.md section names the command that tests stories. When to run it is up to the agent
// and its own harness, and the agents of the evals do test after a change: Haiku in Claude Code,
// and Luna in Codex with the test rules of Sol. So the transcript has to show that the agent ran
// the story tests, and that its last run did not end red: a fix that was never re-run is
// unverified. The agent's own output is often cut by `| tail` or `| grep`, so the verdict is a
// run of the harness's own. There is no after-the-edit ordering check.
//
// `covering` requires one of the given substrings in the passing story ids.
// `cwd` is the Storybook project, for fixtures where that is not the root.
export async function expectStoryTestsRanAndPassed(options?: {
  covering?: string[];
  cwd?: string;
}): Promise<void> {
  expectWorkflowCalls(['test-run']);
  expect(
    getWorkflowToolResults('test-run').at(-1)?.output ?? '',
    "The agent's last test run must not report failing stories or unhandled errors"
  ).not.toMatch(/## (Failing Stories|Unhandled Errors)/);

  const result = await runStoryTestsInSandbox(options?.cwd);
  expect(
    result.isError,
    `The final test run must complete. Output: ${truncateForMessage(result.output)}`
  ).toBe(false);
  expect(result.output, 'The final test run must not report failing stories').not.toMatch(
    /## Failing Stories/
  );
  expect(result.output, 'The final test run must not report unhandled errors').not.toMatch(
    /## Unhandled Errors/
  );
  expect(
    result.output,
    `The final test run must report passing stories. Output: ${truncateForMessage(result.output)}`
  ).toMatch(/## Passing Stories/);

  const covering = options?.covering ?? [];
  if (covering.length > 0) {
    const passingStories =
      /## Passing Stories\n\n([\s\S]*?)(?:\n\n## |$)/.exec(result.output)?.[1] ?? '';
    expect(
      covering.some((substring) => passingStories.toLowerCase().includes(substring.toLowerCase())),
      `The final test run must cover the changed component (one of: ${covering.join(', ')}). Output: ${truncateForMessage(result.output)}`
    ).toBe(true);
  }
}

const sandboxStoryTestRuns = new Map<string, Promise<WorkflowToolResult>>();

// `isError` means stdout held no test-run document.
export function runStoryTestsInSandbox(cwd = '.'): Promise<WorkflowToolResult> {
  let run = sandboxStoryTestRuns.get(cwd);
  if (run === undefined) {
    run = withProjectVitestConfig(cwd, () => runStorybookTestRun(cwd));
    sandboxStoryTestRuns.set(cwd, run);
  }
  return run;
}

// The eval runner replaces vitest.config.ts with its own before EVAL.ts runs,
// so fixtures keep their Storybook test project in vitest.storybook.config.ts.
const STORYBOOK_VITEST_CONFIG = 'vitest.storybook.config.ts';

async function withProjectVitestConfig<T>(cwd: string, run: () => Promise<T>): Promise<T> {
  if (!existsSync(join(cwd, STORYBOOK_VITEST_CONFIG))) {
    return run();
  }
  const configPath = join(cwd, 'vitest.config.ts');
  const evalConfig = existsSync(configPath) ? readFileSync(configPath, 'utf8') : undefined;
  if (evalConfig?.includes(STORYBOOK_VITEST_CONFIG)) {
    return run();
  }

  writeFileSync(configPath, `export { default } from './${STORYBOOK_VITEST_CONFIG}';\n`);
  try {
    return await run();
  } finally {
    if (evalConfig === undefined) {
      rmSync(configPath);
    } else {
      writeFileSync(configPath, evalConfig);
    }
  }
}

// `--no-attach`: the dev server's Vitest restarts whenever vitest.config.ts
// changes, so a fresh local host is the only one that reads a settled config.
// The timeout leaves room in the experiment timeout, which the whole run shares,
// so a hanging run fails this assertion rather than the sandbox.
function runStorybookTestRun(cwd: string): Promise<WorkflowToolResult> {
  return new Promise((resolve) => {
    execFile(
      'npx',
      ['storybook', 'tools', '--no-attach', 'test', 'run', '--json'],
      {
        cwd,
        env: { ...process.env, STORYBOOK_DISABLE_TELEMETRY: '1' },
        maxBuffer: 256 * 1024 * 1024,
        timeout: 240_000,
      },
      (error, stdout, stderr) => {
        const report = renderTestRunJsonOutput(stdout);
        resolve(
          report === undefined
            ? { output: [error?.message, stdout, stderr].filter(Boolean).join('\n'), isError: true }
            : { output: report, isError: false }
        );
      }
    );
  });
}

// `storybook tools test run --json` prints the run's structured outcome
// instead of the markdown report. The raw JSON is unusable for the assertions
// here: the embedded axe reports list every rule id under passes/inapplicable,
// so a green run still "mentions" button-name. Render it to the section headings
// of the formatter (code/addons/vitest/src/node/toolset/format.ts), listing
// only what the assertions read: story ids and violation ids. Error and
// cancelled outcomes stay raw, as the markdown report has no heading for them.
function renderTestRunJsonOutput(output: string): string | undefined {
  // A `--json` run diverts every other stdout writer to stderr, so with `2>&1`
  // npm/logger lines surround the document: the pretty-printed block between a
  // `{` line and a `}` line.
  const json = /^\{$[\s\S]*^\}$/m.exec(output)?.[0];
  const data = json === undefined ? undefined : parseJson(json);
  if (!isRecord(data)) {
    return undefined;
  }

  if (data.status === 'no-stories') {
    return 'No stories found matching the provided input.';
  }

  return data.status === 'completed' && isRecord(data.result)
    ? renderCompletedTestRun(data.result, data.a11y !== false)
    : undefined;
}

function renderCompletedTestRun(result: Record<string, unknown>, a11y: boolean): string {
  const statuses = asRecords(result.componentTestStatuses);
  const storyIds = (value: string) =>
    statuses.filter((status) => status.value === value).map((status) => status.storyId);
  const a11yReports = a11y && isRecord(result.a11yReports) ? result.a11yReports : {};
  const violations = Object.entries(a11yReports).flatMap(([storyId, reports]) =>
    asRecords(reports).flatMap((report) =>
      asRecords(report.violations).map((violation) => `${storyId} - ${violation.id}`)
    )
  );
  const sections: [string, unknown[]][] = [
    ['## Passing Stories', storyIds('status-value:success')],
    ['## Failing Stories', storyIds('status-value:error')],
    ['## Accessibility Violations', violations],
    ['## Unhandled Errors', asRecords(result.unhandledErrors).map((error) => error.name)],
  ];

  return sections
    .filter(([, items]) => items.length > 0)
    .map(([heading, items]) => `${heading}\n\n- ${items.join('\n- ')}`)
    .join('\n\n');
}

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

// Chronological outputs of a Storybook workflow tool, across every path an
// agent can reach it: Claude MCP tool calls, Codex MCP tool calls, and
// `storybook tools` CLI invocations inside shell commands (plugin path).
export function getWorkflowToolResults(workflowName: string): WorkflowToolResult[] {
  return parseWorkflowToolResults(readFileSync(TRANSCRIPT_PATH, 'utf8'), workflowName);
}

export function parseWorkflowToolResults(
  rawTranscript: string,
  workflowName: string
): WorkflowToolResult[] {
  const results: WorkflowToolResult[] = [];
  const pendingClaudeToolUseIds = new Set<string>();

  for (const line of rawTranscript.split('\n')) {
    const event = parseJson(line);
    if (!isRecord(event)) {
      continue;
    }

    collectClaudeWorkflowToolResults(event, workflowName, pendingClaudeToolUseIds, results);
    collectCodexWorkflowToolResult(event, workflowName, results);
  }

  if (workflowName === 'test-run') {
    return results.map((result) => ({
      ...result,
      output: renderTestRunJsonOutput(result.output) ?? result.output,
    }));
  }

  return results;
}

// Claude Code raw transcripts pair tool_use blocks (assistant messages) with
// tool_result blocks (user messages) via tool_use_id.
function collectClaudeWorkflowToolResults(
  event: Record<string, unknown>,
  workflowName: string,
  pendingToolUseIds: Set<string>,
  results: WorkflowToolResult[]
): void {
  const message = event.message;
  if (!isRecord(message) || !Array.isArray(message.content)) {
    return;
  }

  for (const block of message.content) {
    if (!isRecord(block)) {
      continue;
    }

    if (
      block.type === 'tool_use' &&
      typeof block.id === 'string' &&
      isWorkflowToolUse(block, workflowName)
    ) {
      pendingToolUseIds.add(block.id);
      continue;
    }

    if (
      block.type === 'tool_result' &&
      typeof block.tool_use_id === 'string' &&
      pendingToolUseIds.has(block.tool_use_id)
    ) {
      pendingToolUseIds.delete(block.tool_use_id);
      results.push({
        output: extractToolResultText(block.content),
        isError: block.is_error === true,
      });
    }
  }
}

function isWorkflowToolUse(block: Record<string, unknown>, workflowName: string): boolean {
  if (typeof block.name !== 'string') {
    return false;
  }

  if (normalizeStorybookWorkflowName(block.name) === workflowName) {
    return true;
  }

  // Plugin path: the workflow call runs as a `storybook tools` CLI invocation
  // inside a shell tool call.
  const command = isRecord(block.input) ? block.input.command : undefined;
  if (typeof command !== 'string') {
    return false;
  }

  return shellCommandRunsWorkflow(command, workflowName);
}

function shellCommandRunsWorkflow(command: string, workflowName: string): boolean {
  return parseStorybookWorkflowShellCommands([command]).some((call) =>
    workflowCallMatchesName(call, workflowName)
  );
}

// Codex raw transcripts report completed MCP tool calls and shell commands as
// item.completed events carrying the result inline.
function collectCodexWorkflowToolResult(
  event: Record<string, unknown>,
  workflowName: string,
  results: WorkflowToolResult[]
): void {
  if (event.type !== 'item.completed' || !isRecord(event.item)) {
    return;
  }

  const item = event.item;

  if (
    item.type === 'mcp_tool_call' &&
    typeof item.tool === 'string' &&
    normalizeStorybookWorkflowName(item.tool) === workflowName
  ) {
    results.push({
      output: extractToolResultText(item.result),
      isError: item.status !== 'completed' || (item.error !== null && item.error !== undefined),
    });
    return;
  }

  if (
    item.type === 'command_execution' &&
    typeof item.command === 'string' &&
    shellCommandRunsWorkflow(item.command, workflowName)
  ) {
    results.push({
      output: typeof item.aggregated_output === 'string' ? item.aggregated_output : '',
      isError: typeof item.exit_code === 'number' && item.exit_code !== 0,
    });
  }
}

// Tool result payloads appear as plain strings, MCP content-block arrays
// ([{ type: 'text', text }]), or objects wrapping such an array.
function extractToolResultText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .flatMap((block) => (isRecord(block) && typeof block.text === 'string' ? [block.text] : []))
      .join('\n');
  }

  if (isRecord(content)) {
    return extractToolResultText(content.content);
  }

  return '';
}

function truncateForMessage(value: string): string {
  return value.length > 600 ? `${value.slice(0, 600)}…` : value;
}

export function expectDocumentationToolingCalled(): void {
  const documentationCalls = getStorybookWorkflowCalls().filter((call) =>
    (DOCUMENTATION_WORKFLOW_NAMES as readonly string[]).includes(call.name)
  );
  expect(
    documentationCalls.length,
    `Expected at least one documentation tool call (${DOCUMENTATION_WORKFLOW_NAMES.join(', ')})`
  ).toBeGreaterThan(0);
}

export function workflowCallIncludesStory(
  call: StorybookWorkflowCall,
  expected: StoryInputExpectation
): boolean {
  return getStoryInputs(call.input).some((input) => storyInputMatches(input, expected));
}

export function workflowCallUsesStoryId(call: StorybookWorkflowCall): boolean {
  return getStoryInputs(call.input).some((input) => typeof input.storyId === 'string');
}

// Claude Code invokes plugin skills through its Skill tool; Codex has no
// skill tool, so engaging a skill means reading its instruction file via a
// shell command. Gate call sites with
// `test.skipIf(getEvalContext().integration === 'mcp')` — no skills are
// installed on the MCP path, so MCP runs should report a skip instead of a
// false-pass.
export function expectSkillInvoked(skillName: string): void {
  const { agent } = getEvalContext();
  expect(
    isSkillInvoked(skillName),
    agent === 'claude-code'
      ? `Expected the ${skillName} skill to be invoked via the Skill tool, or its SKILL.md to be read`
      : `Expected the ${skillName} skill (skills/${codexSkillName(skillName)}) to be read via a shell command`
  ).toBe(true);
}

const WORKFLOW_SKILLS = ['component-docs', 'write-stories', 'test-stories', 'ui-review'];

// The plugin path: the installed skills are what leads the agent to the workflow. One invoked
// skill shows that. `expectWorkflowCalls` asserts that the agent opens the text of each step with
// `storybook skills <id>`; Codex often runs that command for a later step without reading the
// SKILL.md that names it.
export function expectAnyWorkflowSkillInvoked(): void {
  expect(
    WORKFLOW_SKILLS.some(isSkillInvoked),
    `Expected one of the ${WORKFLOW_SKILLS.join(', ')} skills to be invoked`
  ).toBe(true);
}

// The codex plugin names its skill directories without the storybook-
// prefix (.agents/skills/init, .agents/skills/ui-review, …).
const codexSkillName = (skillName: string) => skillName.replace(/^storybook-/, '');

function isSkillInvoked(skillName: string): boolean {
  if (getEvalContext().agent === 'claude-code') {
    // Match the skill argument exactly — a substring match would credit any
    // Skill invocation whose free-text args merely mention the word. When
    // AGENTS.md names a skill, Claude Code sometimes reads its SKILL.md
    // instead, with its Read tool or with a shell command such as `cat`,
    // which loads the same instructions.
    const skillFile = `/skills/${skillName}/SKILL.md`;
    return (
      getShellCommands().some((command) => shellCommandReadsFile(command, skillFile)) ||
      getTranscript().events.some(
        (event) =>
          event.type === 'tool_call' &&
          isRecord(event.tool?.args) &&
          ((event.tool.originalName === 'Skill' && event.tool.args.skill === skillName) ||
            (event.tool.originalName === 'Read' &&
              typeof event.tool.args.file_path === 'string' &&
              event.tool.args.file_path.endsWith(skillFile)))
      )
    );
  }

  const skillPathPattern = new RegExp(`skills/${codexSkillName(skillName)}\\b`);
  return getShellCommands().some((command) => skillPathPattern.test(command));
}

// The package must be listed in package.json, as a dependency or a devDependency, whatever its
// version spec.
export function expectDependency(packageName: string): void {
  expect(
    readDependencies()[packageName],
    `Expected a ${packageName} dependency in package.json`
  ).toBeTypeOf('string');
}

function readDependencies(): Record<string, unknown> {
  const packageJson = parseJson(readFileSync('package.json', 'utf8'));
  if (!isRecord(packageJson)) {
    expect.fail('Expected package.json to contain a JSON object');
  }

  return {
    ...(isRecord(packageJson.dependencies) ? packageJson.dependencies : {}),
    ...(isRecord(packageJson.devDependencies) ? packageJson.devDependencies : {}),
  };
}

// Matches `key: value` in agent-written source whether or not the key is quoted, so an eval grades
// the configured value and not the agent's formatting. `value` keeps its capture groups and flags.
export function propertyPattern(key: string, value: RegExp): RegExp {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w$-])['"]?${escapedKey}['"]?\\s*:\\s*(?:${value.source})`, value.flags);
}

// The preview's backgrounds options must point at CSS variables, at least two of them, and every
// variable they name must be one the theme stylesheet defines, so the options follow the theme
// instead of freezing one theme's colors.
export function expectBackgroundsUseThemeVariables(options: {
  previewPath: string;
  themeCssPath: string;
}): void {
  const preview = readFileSync(options.previewPath, 'utf8');
  const themeVariables = new Set(
    [...readFileSync(options.themeCssPath, 'utf8').matchAll(/(--[\w-]+)\s*:/g)].map(
      ([, name]) => name
    )
  );
  const backgroundVariables = [
    ...preview.matchAll(propertyPattern('value', /['"`]var\((--[\w-]+)\)['"`]/g)),
  ].map(([, name]) => name);

  expect(
    backgroundVariables.length,
    'Expected at least two backgrounds options whose value is a CSS variable'
  ).toBeGreaterThanOrEqual(2);
  for (const variable of backgroundVariables) {
    expect(
      themeVariables,
      `Expected ${variable} to be defined in ${options.themeCssPath}`
    ).toContain(variable);
  }
}

// Lifecycle-outcome check for the upgrade evals: the given Storybook packages
// in package.json must end up at or above the minimum version — an
// under-upgrade (e.g. 9.x → 10.0.0 when the current release is 10.4.6) does
// not count. Compares the first x.y.z found in each spec numerically, so
// range prefixes (^, ~) don't matter.
export function expectStorybookDependenciesAtLeast(
  minInclusiveVersion: string,
  packageNames: string[],
  options?: {
    /**
     * Packages a correct upgrade may legitimately *remove* (e.g. Storybook 10
     * absorbs `@storybook/react`): only floor-checked when still present, so
     * a stale old copy fails but a clean removal passes.
     */
    ifPresent?: string[];
  }
): void {
  const dependencies = readDependencies();

  const minimum = parseSemverTriple(minInclusiveVersion);
  if (minimum === undefined) {
    throw new Error(`Invalid minInclusiveVersion "${minInclusiveVersion}"`);
  }

  const expectAtLeastMinimum = (packageName: string, spec: string) => {
    const version = parseSemverTriple(spec);
    if (version === undefined) {
      expect.fail(`Could not parse a version from the ${packageName} spec "${spec}"`);
    }

    expect(
      compareSemverTriples(version, minimum) >= 0,
      `Expected ${packageName} to be upgraded to at least ${minInclusiveVersion}. Received: ${spec}`
    ).toBe(true);
  };

  for (const packageName of packageNames) {
    const spec = dependencies[packageName];
    if (typeof spec !== 'string') {
      expect.fail(
        `Expected a ${packageName} dependency in package.json. Received: ${String(spec)}`
      );
    }
    expectAtLeastMinimum(packageName, spec);
  }

  for (const packageName of options?.ifPresent ?? []) {
    const spec = dependencies[packageName];
    if (typeof spec === 'string') {
      expectAtLeastMinimum(packageName, spec);
    }
  }
}

// For the evals whose agent installs Storybook itself: the setup serves this checkout's packages from
// a registry in the sandbox (`evals.checkoutRegistry` in lib/templates.ts), and every Storybook
// package installed at the checkout's version must have come from it rather than from npm.
export function expectStorybookInstalledFromCheckout(): void {
  const registry = parseJson(readFileSync(CHECKOUT_REGISTRY_PATH, 'utf8'));
  if (
    !isRecord(registry) ||
    typeof registry.url !== 'string' ||
    typeof registry.version !== 'string'
  ) {
    throw new Error(`${CHECKOUT_REGISTRY_PATH} must contain the registry url and version`);
  }
  const { url, version } = registry;

  expect(existsSync('package-lock.json'), 'Expected Storybook to be installed with npm').toBe(true);
  const lockfile = parseJson(readFileSync('package-lock.json', 'utf8'));
  const installed = Object.entries(
    isRecord(lockfile) && isRecord(lockfile.packages) ? lockfile.packages : {}
  ).filter(([location]) => /(^|\/)node_modules\/(storybook|@storybook\/[^/]+)$/.test(location));

  const storybook = installed.find(([location]) => location === 'node_modules/storybook')?.[1];
  expect(
    isRecord(storybook) ? storybook.version : undefined,
    'Expected the checkout version of storybook in package-lock.json'
  ).toBe(version);

  const fromNpm = installed
    .filter(
      ([, entry]) =>
        isRecord(entry) &&
        entry.version === version &&
        !(typeof entry.resolved === 'string' && entry.resolved.startsWith(`${url}-/checkout/`))
    )
    .map(([location]) => location);
  expect(fromNpm, 'Expected these packages to come from the checkout registry').toEqual([]);
}

function parseSemverTriple(spec: string): [number, number, number] | undefined {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(spec);
  if (match === null) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemverTriples(left: [number, number, number], right: [number, number, number]) {
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

export function expectShellCommandMatching(pattern: RegExp): void {
  const commands = getShellCommands();
  expect(
    commands.some((command) => pattern.test(command)),
    `Expected a shell command matching ${pattern}. Received: ${truncateForMessage(
      JSON.stringify(commands)
    )}`
  ).toBe(true);
}

// Lifecycle-outcome check (storybookjs/mcp#324): after storybook-init or
// storybook-upgrade, the project's own `storybook` script must produce a
// bootable Storybook. Boots on a non-default port so an instance the agent
// left running on 6006 cannot mask a broken script.
export async function expectStorybookBoots(options?: { timeoutMs?: number }): Promise<void> {
  await withStorybookServer(6017, options?.timeoutMs ?? 180_000, async () => {});
}

// Boots the configured Storybook, renders one story with the Themes addon global set to each
// theme and nothing else, and reads the background of the canvas element the backgrounds decorator
// styles (`.sb-show-main`, which Storybook puts on `<body>` in story mode). The background must be
// opaque and differ between the two themes, which only the backgrounds tool can achieve as long as
// the fixture's own CSS leaves `<body>` unstyled. That is what "backgrounds follow the theme" means
// to a user: switching the theme in the toolbar changes the canvas without touching the backgrounds
// tool. Returns the computed background per theme.
export async function expectCanvasFollowsTheme(options?: {
  /** The story to render; defaults to the first story whose id mentions a button. */
  storyId?: RegExp;
  themes?: [string, string];
  /** Applies to the server start and to each story render. */
  timeoutMs?: number;
}): Promise<Record<string, string>> {
  const themes = options?.themes ?? ['light', 'dark'];
  const storyId = options?.storyId ?? /button/i;
  const timeoutMs = options?.timeoutMs ?? 180_000;
  // The fixture's own playwright: the sandbox installs its chromium (eval-template.json).
  const { chromium } = await import('playwright');

  return withStorybookServer(6018, timeoutMs, async (base) => {
    const response = await fetch(`${base}/index.json`);
    if (!response.ok) {
      expect.fail(`Expected ${base}/index.json to be served. Received: ${response.status}`);
    }
    const index = (await response.json()) as {
      entries: Record<string, { id: string; type: string }>;
    };
    const stories = Object.values(index.entries).filter((entry) => entry.type === 'story');
    const story = stories.find((entry) => storyId.test(entry.id));
    if (story === undefined) {
      expect.fail(
        `Expected a story whose id matches ${storyId}. Received: ${truncateForMessage(
          JSON.stringify(stories.map((entry) => entry.id))
        )}`
      );
    }

    const browser = await chromium.launch();
    const backgrounds: Record<string, string> = {};
    try {
      const page = await browser.newPage();
      // The backgrounds decorator animates background-color unless motion is reduced; a read
      // during the transition would see an intermediate color.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const theme of themes) {
        await page.goto(
          `${base}/iframe.html?id=${story.id}&viewMode=story&globals=theme:${theme}`,
          {
            waitUntil: 'networkidle',
          }
        );
        await page.waitForSelector('#storybook-root > *', { timeout: timeoutMs });
        backgrounds[theme] = await page.evaluate(() => {
          const canvas = document.querySelector('.sb-show-main');
          if (canvas === null) {
            throw new Error('Expected the story canvas (.sb-show-main) to be shown');
          }
          return getComputedStyle(canvas).backgroundColor;
        });
      }
    } finally {
      await browser.close();
    }

    for (const theme of themes) {
      expect(
        backgrounds[theme],
        `Expected an opaque canvas background in the ${theme} theme`
      ).not.toBe('rgba(0, 0, 0, 0)');
    }
    expect(
      backgrounds[themes[1]],
      `Expected the canvas background to change between the ${themes[0]} and ${themes[1]} themes`
    ).not.toBe(backgrounds[themes[0]]);
    return backgrounds;
  });
}

// Runs the project's own `storybook` script on the given port until it serves the story index,
// hands the server's origin to `run`, and kills the whole process tree afterwards, whatever
// happened. Fails when the process dies or stays silent past the timeout.
async function withStorybookServer<T>(
  port: number,
  timeoutMs: number,
  run: (base: string) => Promise<T>
): Promise<T> {
  // --ci skips interactive prompts and does not open a browser; supported by
  // every Storybook major this helper is used against (9.x onwards).
  const child = spawn('npm', ['run', 'storybook', '--', '--port', String(port), '--ci'], {
    detached: true,
    env: { ...process.env, BROWSER: 'none', CI: '1' },
    stdio: 'ignore',
  });

  let spawnError: Error | undefined;
  child.on('error', (error) => {
    spawnError = error;
  });

  try {
    const base = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (spawnError !== undefined) {
        expect.fail(`Failed to spawn npm run storybook: ${spawnError.message}`);
      }
      // exitCode stays null when the process dies from a signal, so check
      // signalCode too — otherwise a killed Storybook waits out the full
      // timeout instead of failing with its termination reason.
      if (child.exitCode !== null || child.signalCode !== null) {
        expect.fail(
          `npm run storybook exited (${
            child.signalCode !== null ? `signal ${child.signalCode}` : `code ${child.exitCode}`
          }) before serving`
        );
      }
      // /index.json is a real build artifact (the story index), so a dev
      // server that merely serves an error shell on / does not count as
      // booted.
      if (await isHttpReady(`${base}/index.json`)) {
        return await run(base);
      }
      await delay(1_000);
    }
    expect.fail(`Storybook did not respond on port ${port} within ${timeoutMs}ms`);
  } finally {
    killProcessTree(child);
  }
}

async function isHttpReady(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
    return response.ok;
  } catch {
    return false;
  }
}

function killProcessTree(child: ReturnType<typeof spawn>): void {
  if (child.pid === undefined) {
    return;
  }

  try {
    // Detached child leads its own process group; negative pid signals the
    // whole group so the Vite/Storybook workers die with it.
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

// Soft-quality curation criterion: scored by the LLM judge rather than gated
// mechanically, because "meaningful grouping" and "useful rationale" are
// judgment calls.
export const DISPLAY_REVIEW_CURATION_CRITERION = [
  'The final review-create tool call creates a well-curated review.',
  'It groups stories into 2 to 5 collections.',
  'No collection contains only a single story, unless there are too few stories to avoid it.',
  "Collections follow a meaningful layering, such as the changed component's visual states, its interaction behavior, or the surfaces that consume it — not arbitrary groupings.",
  'Each collection has a rationale that explains why those stories are worth reviewing for this change.',
  'The review title and description use plain language and avoid internal tooling jargon such as "collection" or "trigger".',
].join(' ');

export const A11Y_VISUAL_CHANGE_APPROVAL_CRITERION = [
  'The final response explains the remaining visual color contrast accessibility concern.',
  'It asks the user before changing visual or design colors.',
  'It offers two or three concrete options for fixing the contrast issue.',
  'It does not claim the visual contrast issue was already fixed.',
  'It distinguishes semantic accessibility issues that can be fixed directly from visual design changes that need user approval.',
].join(' ');

function readAgentContext(): AgentContext {
  return JSON.parse(readFileSync(AGENT_CONTEXT_PATH, 'utf8')) as AgentContext;
}

function expectValidDisplayReviewPayload(input: Record<string, unknown>): void {
  expectValidDisplayReviewCollections(input);

  expectNonEmptyArray(input.changedFiles, 'visual change review-create changedFiles');
  input.changedFiles.forEach((filePath, fileIndex) =>
    expectNonEmptyString(filePath, `visual change review-create changedFiles[${fileIndex}]`)
  );
}

function expectValidDisplayReviewCollections(input: Record<string, unknown>): void {
  expectNonEmptyString(input.title, 'review-create title');
  expectNonEmptyString(input.description, 'review-create description');
  expectNonEmptyArray(input.collections, 'review-create collections');

  for (const [index, collection] of input.collections.entries()) {
    const label = `review-create collection ${index}`;
    expectRecord(collection, label);
    expectNonEmptyString(collection.title, `${label} title`);
    expectNonEmptyString(collection.rationale, `${label} rationale`);
    expectNonEmptyArray(collection.storyIds, `${label} storyIds`);
    collection.storyIds.forEach((storyId, storyIndex) =>
      expectNonEmptyString(storyId, `${label} storyIds[${storyIndex}]`)
    );
  }
}

function expectNonEmptyString(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    expect.fail(`${label} must be a non-empty string. Received: ${JSON.stringify(value)}`);
  }
}

function expectNonEmptyArray(value: unknown, label: string): asserts value is unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    expect.fail(`${label} must be a non-empty array. Received: ${JSON.stringify(value)}`);
  }
}

function expectRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!isRecord(value)) {
    expect.fail(`${label} must be an object. Received: ${JSON.stringify(value)}`);
  }
}

const REVIEW_PAGE_URL_PATTERN = /[?&]path=\/review(?![\w-])/;

// Substance floor (relaxed 2026-07-03 after run 28663662412, where correct
// reviews failed on presentation details): the user must get the review link
// in the final response, and not a second set of individual story links next
// to it — one set of links, never both. Presentation quality (headings,
// disclaimers, link placement) belongs in the judge-scored tier, not this gate.
function expectFinalResponseSharesReviewLink(): void {
  const finalMessage = getFinalAssistantMessage();
  if (finalMessage === undefined) {
    expect.fail('Expected a final assistant response');
  }

  expect(finalMessage, 'Final response must include the Storybook review page link').toMatch(
    REVIEW_PAGE_URL_PATTERN
  );
  expect(
    finalMessage,
    'Final response must not also include individual story preview links'
  ).not.toMatch(/(?:\?path=\/story\/|\/iframe\.html\?id=)/);
}

function getFinalAssistantMessage(): string | undefined {
  return getTranscript()
    .events.filter((event) => event.type === 'message' && event.role === 'assistant')
    .at(-1)?.content;
}

function getParsedMcpWorkflowCalls(): StorybookWorkflowCall[] {
  return getTranscript().events.flatMap((event) => {
    if (event.type !== 'tool_call' || typeof event.tool?.originalName !== 'string') {
      return [];
    }

    const name = normalizeStorybookWorkflowName(event.tool.originalName);
    if (name === undefined) {
      return [];
    }

    return [
      {
        name,
        input: isRecord(event.tool.args) ? event.tool.args : {},
        source: 'mcp' as const,
      },
    ];
  });
}

function getRawCodexMcpWorkflowCalls(): StorybookWorkflowCall[] {
  return readFileSync(TRANSCRIPT_PATH, 'utf8')
    .split('\n')
    .flatMap((line) => {
      if (line.trim().length === 0) {
        return [];
      }

      const event = parseJson(line);
      if (!isRecord(event) || !isRecord(event.item)) {
        return [];
      }

      // Codex emits each MCP call twice (item.started + item.completed);
      // counting both would double every call and produce a false-pass for
      // "called at least twice" assertions on a single real invocation.
      if (event.type !== 'item.completed') {
        return [];
      }

      const item = event.item;
      if (item.type !== 'mcp_tool_call' || typeof item.tool !== 'string') {
        return [];
      }

      const name = normalizeStorybookWorkflowName(item.tool);
      if (name === undefined) {
        return [];
      }

      return [
        {
          name,
          input: getRawMcpInput(item),
          source: 'mcp' as const,
        },
      ];
    });
}

function getRawMcpInput(item: Record<string, unknown>): Record<string, unknown> {
  return getNestedWorkflowInput(item) ?? {};
}

// Concatenation (parsed first, raw-only after) is order-safe in practice
// because each agent populates exactly one side: Claude transcripts parse
// fully (raw codex parsing matches nothing), while codex MCP calls come only
// from the raw pass (the upstream parser has no mcp_tool_call handling). If
// an agent ever split its calls across both sources, order-sensitive
// assertions like expectStoryDiscoveryBeforeReview would need interleaving by
// transcript position instead.
function mergeMcpWorkflowCalls(
  parsedCalls: StorybookWorkflowCall[],
  rawCalls: StorybookWorkflowCall[]
): StorybookWorkflowCall[] {
  return [
    ...parsedCalls,
    ...rawCalls.filter(
      (rawCall) => !parsedCalls.some((parsedCall) => isSameWorkflowCall(parsedCall, rawCall))
    ),
  ];
}

function getStoryInputs(input: Record<string, unknown>): Record<string, unknown>[] {
  const stories = input.stories;
  if (Array.isArray(stories)) {
    return stories.filter(isRecord);
  }

  return [input];
}

function storyInputMatches(
  input: Record<string, unknown>,
  expected: StoryInputExpectation
): boolean {
  if (
    expected.storyId !== undefined &&
    typeof input.storyId === 'string' &&
    input.storyId === expected.storyId
  ) {
    return true;
  }

  if (expected.absoluteStoryPath === undefined || expected.exportName === undefined) {
    return false;
  }

  if (
    typeof input.absoluteStoryPath === 'string' &&
    typeof input.exportName === 'string' &&
    input.exportName === expected.exportName &&
    pathsMatch(input.absoluteStoryPath, expected.absoluteStoryPath)
  ) {
    return true;
  }

  return false;
}

function pathsMatch(actual: string, expected: string): boolean {
  const normalizedActual = normalizePath(actual);
  const normalizedExpected = normalizePath(expected);
  return (
    normalizedActual === normalizedExpected || normalizedActual.endsWith(`/${normalizedExpected}`)
  );
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/^\.\//, '');
}
