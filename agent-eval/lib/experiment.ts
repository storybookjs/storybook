import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import type { ExperimentConfig, RunCompleteContext } from '@vercel/agent-eval';
import { collectTranscriptUsage } from './usage.ts';

// The 8xx line: hand-crafted evals for the current plugin/MCP workflow,
// one per workflow behavior branch. This is the set that always runs on CI.
const CORE_STORYBOOK_EVALS = [
  '801-create-accessible-component',
  '802-create-component',
  '803-edit-component',
  '804-write-story-for-existing-component',
  '805-non-visual-refactor',
  '806-browse-request',
  '807-docs-request',
  '808-shared-infra-fallback',
  '810-fix-failing-tests',
  '811-fix-a11y-violations',
  '812-first-story-empty-project',
  '813-monorepo-leaf-create-component',
  '814-write-stories-for-fetching-component',
  '815-write-stories-for-fetching-component-without-msw',
  '816-edit-component-and-review',
] as const;

// The 82x block: lifecycle-skill evals (storybook-init / storybook-upgrade /
// storybook-setup). They only run on the plugin experiments — the MCP
// experiments require a Storybook already running at :6006/mcp, which these
// fixtures don't have.
const LIFECYCLE_STORYBOOK_EVALS = [
  '820-init-no-storybook',
  '821-upgrade-from-sb9',
  '822-upgrade-from-stable',
  '823-setup-outdated-storybook',
  '824-setup-themed-app',
  '825-setup-class-theme-literal-colors',
] as const;

// A fixture that composes a private Storybook, which only the tools CLI answers with a notice:
// addon-mcp signs the agent in to that Storybook instead, which a sandbox cannot do.
const PRIVATE_COMPOSITION_STORYBOOK_EVALS = ['817-private-composed-storybook'] as const;

const PLUGIN_ONLY_STORYBOOK_EVALS = [
  ...LIFECYCLE_STORYBOOK_EVALS,
  ...PRIVATE_COMPOSITION_STORYBOOK_EVALS,
] as const;

// The 9xx line: MCP-only ports from the old /eval system that still cover
// unique tool shapes or fixtures the 8xx line does not (async mocks, story
// drift, a11y:false, preview-by-path/id, vitest CLI, etc.). Twins of 8xx
// scenarios (901/902/905/907/911 MCP) and duplicate prompt shapes were
// removed. They only run under EVAL_STORYBOOK_LATEST=1 (or via EVAL_ONLY).
const PORTED_WORKFLOW_STORYBOOK_EVALS = [
  '903-create-component-async-fetch-reshaped-explicit-stories',
  '904-create-component-async-module-reshaped-explicit-stories',
  '906-existing-component-edit-story-reshaped-detailed',
  '908-run-story-tests',
  '909-run-tests-after-component-creation',
  '910-run-tests-without-a11y-explicit',
  '911-fix-failing-tests-vitest-cli',
  '912-fix-a11y-violations',
  '913-run-all-tests-final-verification',
  '914-preview-story-by-path',
  '915-preview-story-by-id',
  '915-preview-story-by-id-docs-first',
] as const;

type EvalName =
  | (typeof CORE_STORYBOOK_EVALS)[number]
  | (typeof PLUGIN_ONLY_STORYBOOK_EVALS)[number]
  | (typeof PORTED_WORKFLOW_STORYBOOK_EVALS)[number];

// EVAL_STORYBOOK_LATEST=1 pins the sandbox Storybook to the stable release
// instead of `next`. The 8xx line and the plugin skills target the current
// workflow and are not compatible with the stable release, so latest runs
// switch to the ported 9xx line and skip the plugin experiments.
const STORYBOOK_LATEST = process.env.EVAL_STORYBOOK_LATEST === '1';

// By default only the first eval of the active line runs, to keep costs low.
// EVAL_ALL=1 runs the full line; EVAL_ONLY=<name>[,<name>] narrows
// the set to specific evals for local debugging.
function resolveActiveEvals(): { core: EvalName[]; pluginOnly: EvalName[] } {
  const only = process.env.EVAL_ONLY;
  if (only !== undefined && only !== '') {
    const knownEvals = [
      ...CORE_STORYBOOK_EVALS,
      ...PLUGIN_ONLY_STORYBOOK_EVALS,
      ...PORTED_WORKFLOW_STORYBOOK_EVALS,
    ];
    const selected = only.split(',').map((name) => {
      const match = knownEvals.find((evalName) => evalName === name.trim());
      if (match === undefined) {
        throw new Error(
          `Unknown EVAL_ONLY entry "${name.trim()}". Valid evals: ${knownEvals.join(', ')}`
        );
      }
      if (
        STORYBOOK_LATEST &&
        !(PORTED_WORKFLOW_STORYBOOK_EVALS as readonly string[]).includes(match)
      ) {
        throw new Error(
          `EVAL_ONLY entry "${match}" cannot run with EVAL_STORYBOOK_LATEST=1: only the 9xx line supports the stable release.`
        );
      }
      return match;
    });
    const partitioned = {
      core: selected.filter(
        (name) => !(PLUGIN_ONLY_STORYBOOK_EVALS as readonly string[]).includes(name)
      ),
      pluginOnly: selected.filter((name) =>
        (PLUGIN_ONLY_STORYBOOK_EVALS as readonly string[]).includes(name)
      ),
    };
    if (partitioned.core.length === 0 && partitioned.pluginOnly.length > 0) {
      console.warn(
        'EVAL_ONLY selected only plugin-only evals; the MCP experiments will run zero evals.'
      );
    }
    return partitioned;
  }

  if (process.env.EVAL_ALL === '1') {
    return STORYBOOK_LATEST
      ? { core: [...PORTED_WORKFLOW_STORYBOOK_EVALS], pluginOnly: [] }
      : {
          core: [...CORE_STORYBOOK_EVALS],
          pluginOnly: [...PLUGIN_ONLY_STORYBOOK_EVALS],
        };
  }

  return STORYBOOK_LATEST
    ? { core: ['908-run-story-tests'], pluginOnly: [] }
    : { core: ['801-create-accessible-component'], pluginOnly: [] };
}

const ACTIVE_EVALS = resolveActiveEvals();

// Evals for the MCP experiments: the active line without the plugin-only evals. The lifecycle
// 82x evals need a Storybook the agent has not set up yet.
export const WORKFLOW_STORYBOOK_EVALS: EvalName[] = ACTIVE_EVALS.core;

// Plugin experiments additionally run the plugin-only evals. Under
// EVAL_STORYBOOK_LATEST=1 they run nothing: the plugin skills target the
// current workflow, not the stable release.
export const PLUGIN_STORYBOOK_EVALS: EvalName[] = STORYBOOK_LATEST
  ? []
  : [...ACTIVE_EVALS.core, ...ACTIVE_EVALS.pluginOnly];

// For an experiment outside the default set: its evals run only when the experiment is named on
// the command line (`agent-eval codex-plugin-gpt-6.1-sol-low`), so a bare `agent-eval`, which is
// what CI runs, skips it.
export function onlyWhenNamed(
  experimentUrl: string,
  evals: EvalName[],
  argv: string[] = process.argv
): EvalName[] {
  const name = path.basename(fileURLToPath(experimentUrl), '.ts');
  return argv.some((arg) => path.basename(arg, '.ts') === name) ? evals : [];
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const execFileAsync = promisify(execFile);
let checkoutRevision: Promise<{ commit: string; dirty: boolean }> | undefined;

function readCheckoutRevision(): Promise<{ commit: string; dirty: boolean }> {
  checkoutRevision ??= Promise.all([
    execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT }),
    execFileAsync('git', ['status', '--porcelain'], { cwd: REPO_ROOT }),
  ]).then(([head, status]) => ({
    commit: head.stdout.trim(),
    dirty: status.stdout.trim() !== '',
  }));
  return checkoutRevision;
}

async function attachRunMetadata({ runData }: RunCompleteContext) {
  const usage = runData.transcript
    ? collectTranscriptUsage(runData.transcript, runData.result.observedModel)
    : undefined;
  // Recording the commit is bookkeeping; a git failure must not fail the eval itself.
  const checkout = await readCheckoutRevision().catch(() => undefined);

  return {
    ...runData,
    result: {
      ...runData.result,
      metadata: {
        ...runData.result.metadata,
        ...(checkout ? { checkout } : {}),
        ...(usage ? { usage } : {}),
      },
    },
  };
}

export const DEFAULT_EXPERIMENT_CONFIG = {
  onRunComplete: attachRunMetadata,
  // Keep runs at 1: the runner starts all attempts in parallel (earlyExit only
  // aborts in-flight runs), so runs > 1 spins up extra sandboxes even on a pass.
  // EVAL_RUNS=<n> runs every eval n times to the end, to measure how often it passes.
  runs: Number(process.env.EVAL_RUNS ?? 1),
  earlyExit: process.env.EVAL_RUNS === undefined,
  // The runner default of 600s is too tight for opus-high on the plugin
  // path: passing runs have taken up to 458s (2026-07-03 CI runs).
  timeout: 900,
  // "auto" is recommended and uploads results to Vercel, making it easier to share
  // with the team. Switch to "docker" to run evals on your local machine, e.g. for
  // throwaway experiments, or in case of Vercel outage or payment issue.
  sandbox: 'auto',
  copyFiles: 'all',
  // Post-run script checks stay disabled: they fail on sandbox environment
  // flakiness (installs, ports) more often than on agent mistakes, and the
  // EVAL.ts assertions already cover the outcomes that matter.
  // scripts: ['typecheck', 'build', 'test:stories', 'lint'],
} satisfies Partial<ExperimentConfig>;
