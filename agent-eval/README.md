# Agent Evaluation Suite

For benchmark setup and story-writing runs on real repos, see [`scripts/eval/`](../scripts/eval/README.md); for upgrade QA of real projects across operating systems, see [`ecosystem-qa/`](../ecosystem-qa/README.md).

Runs coding agents (Claude Code and Codex) against fixture projects in
sandboxes and asserts that they follow the Storybook workflows this repo
ships — writing stories, previewing or reviewing them, and running story
tests through the MCP server or the plugin skills.

## Setup

1. **Install dependencies:**

   `agent-eval` is its own pnpm project with its own `pnpm-lock.yaml`, so a `pnpm install` at the
   repository root leaves its dependencies out. Install both, the root first:

   ```bash
   pnpm install
   pnpm --dir agent-eval install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env.local
   ```

   Edit `.env.local` and add your API keys (see comments in `.env.example` for options):
   - **Agent keys**: `ANTHROPIC_API_KEY` is required for the Claude Code experiments and for failure classification, both of which use the direct Anthropic API. `OPENAI_API_KEY` is required for the Codex experiments, which use the direct Codex API.
   - **Sandbox access**: this suite is configured with `sandbox: 'auto'`, which uses Vercel Sandbox when access-token credentials (`VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`, and `VERCEL_TOKEN`) are present and falls back to local Docker otherwise. Set `sandbox: 'docker'` to force Docker-only experiments.

## Running Evals

Run the commands below from inside `agent-eval/`.

### Preview (no cost)

See what will run without making API calls:

```bash
pnpm eval:dry
```

### Run Experiments

Run the default experiments:

```bash
pnpm eval
```

Run a single experiment:

```bash
pnpm exec agent-eval cc-mcp-haiku-5.5-medium
```

AI agents validate their changes locally: only the evals affected by the change
(or the eval being fixed), one experiment at a time, with `EVAL_ONLY`. Never a
full line, and never several experiments in parallel. For runs on a pull
request, see [Running evals in CI](#running-evals-in-ci).

By default only the first core eval (`801-create-accessible-component`)
runs. Set `EVAL_ALL=1` to run the full hand-crafted line — the 8xx
workflow evals on every experiment plus the plugin-only evals on the plugin
experiments: the lifecycle 82x evals (`storybook-init`/`storybook-upgrade`
scenarios) and `817-private-composed-storybook` —
or `EVAL_ONLY=<name>[,<name>]` to debug specific evals one at a time:

```bash
EVAL_ALL=1 pnpm eval
EVAL_ONLY=803-edit-component pnpm eval
```

Every eval runs once, so one result says little about an eval that passes most
of the time. `EVAL_RUNS=<n>` runs each selected eval `n` times, to the end, and
the summary gives the pass rate. Measure it before and after a change to a text
that an eval covers:

```bash
EVAL_RUNS=5 EVAL_ONLY=803-edit-component pnpm exec agent-eval cc-plugin-haiku-5.5-medium
```

A full `EVAL_ALL=1` run (15 workflow evals × 4 experiments + 7
plugin-only evals × 2 plugin experiments) costs roughly **$0.50** in agent
tokens: about $0.007 per eval on Haiku 5.5 medium and on gpt-6-luna low with
Sol's test rules, against about $0.11 per eval on gpt-6.1-sol low. The
November 2026 measurement gave $0.45 with four plugin-only evals; the two
theme evals and `817-private-composed-storybook` add six plugin runs. The budget guardrail is **$75 per full run** — check the
usage metadata in the results playground before growing the eval set past it
(see [storybookjs/mcp#324](https://github.com/storybookjs/mcp/pull/324)).

The 9xx evals are a trimmed MCP-only set for shapes the 8xx line does not
cover (async mocks, story drift, tool params, preview-by-path/id, vitest CLI).
They never run on the default `next` matrix; under `EVAL_STORYBOOK_LATEST=1`
they become the active line (default smoke: `908-run-story-tests`), and
`EVAL_ONLY` accepts only 9xx names: the 8xx and 82x evals assert the current
workflow, which the stable release does not have. See `lib/experiment.ts`.
Twins of 8xx scenarios were removed.

Experiments named `<agent>-<integration>-<model>-<effort>` pin their model and
effort explicitly, so a CLI default change cannot silently change what runs.

Sandbox setup installs every Storybook package from the checkout under test,
so an eval run measures the code of the branch it runs on. Template and fixture
manifests list those packages as `workspace:*`. Setup compiles each of them
with `pnpm exec nx run-many -t compile -c production`, the build a publish uses
(only it emits type declarations), together with the monorepo packages they
depend on, packs them with `pnpm pack`
into `local-packages/`, and points the sandbox manifests and the root
`overrides` at those tarballs. The sandbox `postinstall` then fails the install
if `package-lock.json` resolves any of those packages from the registry,
because the checkout usually carries the same version as a published release,
so such a mix-up would otherwise go unnoticed. Each run's `result.json`
records the commit the run used and whether the working tree was dirty, under
`metadata.checkout`.

Setup runs inside each eval's timeout, so warm the nx cache before a run,
as CI does. A plain `pnpm exec nx run-many -t compile` does not warm it, because the
production build is cached separately:

```bash
pnpm compile:checkout
```

This covers what the sandbox installs up front. In the lifecycle evals
(820–825) the agent installs Storybook packages itself, with `npm create storybook`,
`storybook upgrade` or `storybook add`. Their fixtures set `"checkoutRegistry": true` under
`evals` in `package.json`, and setup then starts a small npm registry inside
the sandbox (`lib/checkout-registry-server.mjs`) and points the user-level npm
config at it. The registry:

- publishes the checkout's build under the `next` dist-tag and keeps `latest`
  on the published release, as during an 11.0 prerelease. Once the published
  `latest` is on the checkout's major (after the 11.0 release), the skills
  tell agents to install `@latest`, so the checkout's build is published under
  `latest` as well. It serves
  `create-storybook`, `@storybook/cli`, `storybook`, the React + Vite
  framework, the addons `create storybook` installs, the MCP addon (which an
  upgrade through 10.x adds), the Themes addon (which the setup skill sometimes
  adds), and the monorepo packages those depend on;
- withholds the published versions of the checkout's `major.minor` and up,
  so nothing in that line can come from npm;
- redirects every other request to npm.

Each lifecycle eval checks with `expectStorybookInstalledFromCheckout` that
the agent installed the checkout's build.

`817-private-composed-storybook` composes a private Storybook. Its fixture sets
`"privateStorybook": true` under `evals` in `package.json`, and setup then
starts a server at `http://localhost:6100` inside the sandbox that answers
every request with 401 and an OAuth challenge, as a private Storybook on
Chromatic does for a request without credentials. It runs on the plugin experiments only: with the MCP
server, addon-mcp signs the agent in to a private Storybook instead, which a
sandbox cannot do.

In the other evals, `storybook add` still adds a published addon next to the
checkout packages, with the same version number. Right after the version on
`next` is bumped and before that version is published, `storybook add`
therefore fails.

The harness commits the fixture to git before setup runs. Every experiment in
`experiments/` ends its `setup` with `commitSandboxBaseline`, which commits
everything setup wrote (the template, skills, MCP config), so
the template and setup files no longer look like the agent's changes:
`storybook tools stories changed` reports only what the agent changed, and
`git status` shows that plus the `package-lock.json` the harness's
`npm install` creates afterwards. The saved result projects therefore no longer
contain the template either. The agentic-reference experiments, which are
generated into `.agentic-ref/experiments/`, skip the commit, because their post-analysis reads the whole application from the saved
project.

Saved result projects never include the `local-packages/` tarballs, so a saved
`package.json` that points at them cannot be installed as-is; rerun the eval
from the commit in `metadata.checkout` instead.

Set `EVAL_STORYBOOK_LATEST=1` to install the published `latest` release of
every Storybook package instead, to check whether a behavior change (e.g. in
the documentation tooling) regressed since the last stable release:

```bash
EVAL_STORYBOOK_LATEST=1 pnpm eval
```

Configured experiments (Claude Code experiments use the direct Anthropic API
via `ANTHROPIC_API_KEY`; Codex experiments use the direct Codex API via
`OPENAI_API_KEY`):

- `cc-mcp-haiku-5.5-medium`: Claude Code (Haiku 5.5 at medium effort) with project-local Storybook MCP config in `.mcp.json` and the Storybook MCP server instructions in `AGENTS.md` (none with `EVAL_STORYBOOK_LATEST=1`).
- `cc-plugin-haiku-5.5-medium`: Claude Code (Haiku 5.5 at medium effort) with Storybook plugin skills copied to `.claude/skills`, and the Storybook section that `create storybook` writes in `AGENTS.md`.
- `codex-mcp-gpt-6-luna-low`: Codex (gpt-6-luna at low reasoning effort) with project-local Storybook MCP config in `.codex/config.toml` and the Storybook MCP server instructions in `AGENTS.md` (none with `EVAL_STORYBOOK_LATEST=1`).
- `codex-plugin-gpt-6-luna-low`: Codex (gpt-6-luna at low reasoning effort) with Storybook plugin skills copied to `.agents/skills`, and the Storybook section that `create storybook` writes in `AGENTS.md`.

The two Codex experiments give gpt-6-luna the test rules of gpt-6.1-sol in its system prompt: Luna's own rules say not to run tests unless asked. They stand in for gpt-6.1-sol in CI at about 1/12 of the cost.

These four are the default set: a bare `pnpm eval`, which is what CI runs, runs them and they have to stay green. Five more experiments run only when you name them by their exact file name (a glob does not select them), for example `pnpm exec agent-eval codex-plugin-gpt-6.1-sol-low`:

- `cc-plugin-sonnet-5.5-low`: Claude Code (Sonnet 5.5 at low effort).
- `cc-plugin-opus-5.5-medium`: Claude Code (Opus 5.5 at medium effort).
- `codex-plugin-gpt-6.1-sol-medium`: Codex (gpt-6.1-sol at medium reasoning effort).
- `codex-mcp-gpt-6.1-sol-low` and `codex-plugin-gpt-6.1-sol-low`: Codex (gpt-6.1-sol at low reasoning effort, with its own system prompt), set up like the two Luna experiments: MCP config and server instructions, or plugin skills.

## Running evals in CI

The Agent eval workflow (`.github/workflows/agent-eval.yml`) runs the evals in
CI in two cases:

- Every Monday at 08:00 UTC it runs all evals on `next`, deploys the
  results playground to Vercel production, and posts a summary to
  `#sb-monitoring` in Slack. Manual `workflow_dispatch` runs on `next` do the
  same.
- On a pull request, it runs when a maintainer adds the `agent-eval:eval`
  label.

Every run costs money in agent tokens. The default smoke eval is cheap, a
run of all evals costs roughly $0.50.

### When to use

Add `agent-eval:eval` to a PR that can change how coding agents work with
Storybook. For example, changes to:

- the MCP server and addon (`code/lib/mcp`, `code/addons/mcp`)
- the agent skills and instructions (`code/core/src/cli/skills`)
- the `storybook tools` CLI
- the eval suite itself (`agent-eval/`)

Other PRs do not need it. The weekly run catches regressions from other
changes.

Only humans add `agent-eval:` labels. An AI agent must never add them to a PR,
and must never start a `workflow_dispatch` eval run.

### How it works

Adding `agent-eval:eval` starts an eval run. Pushing more commits does not
start a new run, because every run costs money.

The workflow keeps one review thread on the PR: the eval gate thread. It is a
file-level review comment on the first changed file, and the workflow finds it
again by the `<!-- agent-eval-gate -->` marker in its first comment. The thread
is the merge proof for `agent-eval:eval`: the workflow resolves it only when
evals passed for the current PR head, and the target branch does not allow a
merge while a conversation is unresolved.

| PR state                                            | Gate thread                                                |
| --------------------------------------------------- | ---------------------------------------------------------- |
| Evals pending or running                            | Open: "evals required for head `<sha>`"                    |
| Evals failed, cancelled, timed out or skipped       | Open, with the outcome and links to the run and playground |
| Evals passed                                        | Resolved, with the results summary                         |
| Evals passed, but new commits were pushed meanwhile | Open, with the result marked stale                         |
| New commits pushed after that                       | Reopened: "evals required for new head `<sha>`"            |
| `agent-eval:eval` removed                           | Resolved: "not required"                                   |

The thread reopens on every push while `agent-eval:eval` is present, also when
someone resolved it by hand.

Removing `agent-eval:eval` opts the PR out of evals: the workflow cancels a
running eval and resolves the gate thread, with a note on who removed the label.

To run evals again, for example after a push or a failure, remove and re-add
the `agent-eval:eval` label. You can also run the workflow with
`workflow_dispatch` on the PR branch. The `pr_number` input selects the PR when
the branch has more than one open PR. The gate thread itself also explains
this.

A push, or adding another `agent-eval:` label, cancels a running eval, because
its result would not cover the new head or scope.

### Options

Add these labels next to `agent-eval:eval`. `workflow_dispatch` has a matching
input for each.

| Label / input                                      | Effect                                                                                                                                                                                                                    | When to use                                                                                                                                                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `agent-eval:all-evals` / `all_evals`               | Runs every 8xx workflow eval on every experiment, and the plugin-only evals (the 82x lifecycle evals for `storybook init` and `storybook upgrade`, and `817-private-composed-storybook`) on the plugin experiments, instead of the single smoke eval `801-create-accessible-component` | The smoke eval shows that the setup works and that the agent finds Storybook. Use all evals when the change affects a specific workflow, such as writing stories, docs, testing, init or upgrade. |
| `agent-eval:storybook-latest` / `storybook_latest` | Installs the published `latest` Storybook packages instead of the packages built from the PR, and runs the 9xx line                                                                                                       | Check whether a problem also exists in the last stable release. This is not related to the target branch of the PR: without this label, evals always use the code of the PR.                           |

The `evals` input (dispatch only) runs specific evals by name, for example
`803-edit-component`.

The labels are declared in `eval-conditions.json`. An `agent-eval:` label that
is not declared there gives a warning and has no effect.

### Troubleshooting

- **The label is on the PR, but evals did not start.** Evals only start when a
  label is added, not on push. Remove and re-add `agent-eval:eval`. PRs from
  forks never run evals, because they have no access to the secrets.
- **Evals passed, but the gate thread is still open.** The PR head changed
  during the run, so the result is stale. Or resolving the thread failed; the
  job summary says so. Run evals again, or resolve the thread by hand.
- **No Slack message after a weekly run.** The `SLACK_AGENT_EVAL_WEBHOOK_URL`
  secret is missing or stale. The Slack step warns and continues.
- **Vercel Sandbox authentication fails.** CI uses Vercel Sandbox through access-token credentials (`VERCEL_PROJECT_ID`,
  `VERCEL_TEAM_ID`, and `VERCEL_TOKEN`). Do not store a static
  `VERCEL_OIDC_TOKEN` in GitHub secrets; development OIDC tokens expire and
  Vercel-issued OIDC is only refreshed automatically inside Vercel-managed
  runtime/build contexts.

## Known Failures

Accepted eval failures are documented as a code comment directly above the
relaxed assertion in the affected `EVAL.ts`. The comment is self-contained:
the observed behavior, the evidence (CI run id and date), and the condition
for re-enabling. See the gates in `evals/807-docs-request/EVAL.ts` and
`evals/808-shared-infra-fallback/EVAL.ts` for the expected shape.

## Design-system misuse judging

`ds-coverage` measures how _much_ of a run's UI comes from the design system.

Each report also carries an instance-weighted view (`instances`): JSX inside a
reused local component counts once per estimated instantiation, so a
`LocalButton` used 100 times contributes its internal `DSButton` 100 times.
Multipliers come from a whole-graph usage census (recursion counted at depth
1, unused components floored at 1); the grouped summary tables report the
instance-weighted shares, the per-run tables show both. Static counts are
unchanged and stay in every report. Known blind spots, by design: list
multiplicity (`.map()`) and JSX-valued constants referenced as `{icon}` are
counted at their syntactic site. DS usage reached only behind a conditional
carries a fractional weight, so its instance share can legitimately read
lower than the static share.

`ds-misuse` measures whether the agent used it _well_, scoring the JSX nodes a
run introduced against the Droppy design system's own documentation:

- `correct-ds-decision` — was this the right DS component, or did a better DS
  alternative exist?
- `correct-ds-usage` — does this usage violate a documented guideline?
- `correct-local-decision` — should this have been local, or did a DS component
  with a relevant API exist?

Each is scored 1 / 0.5 / 0 per node and summarised as a mean in `[0, 1]`.

`node scripts/ds-coverage.ts <dir> --ds <pattern> --nodes` lists the
census records a tree produces. Note its `Nodes (N)` count is much smaller than
the `JSX nodes: N weighted` line above it — the former counts only judgeable
component elements, since hosts and unresolved tags are deliberately excluded.
The two are not meant to reconcile.

Unlike every other metric here, this one **costs money** — one Claude call per
run — so it lives behind its own command rather than running as part of
`results:analyze`:

```bash
pnpm results:analyze --recompute   # builds the baselines and node census first
pnpm judge:ds-misuse --latest      # then judges; roughly $0.10-0.15 per run
pnpm results:analyze --misuse      # reads the artifacts and prints the tables
```

It needs `ANTHROPIC_API_KEY` and aborts naming it if absent. Each run's
judgement is cached in its run directory as `ds-misuse.json` and reused until
the guidelines pin or `metricsVersion` moves; `--recompute` re-judges.

`--dry` (or `pnpm judge:ds-misuse:dry`) resolves the same selection, runs every
local check the real pass runs, and prints which runs it would judge, reuse from
cache, or skip.

Every arm is judged against **one pinned, complete** copy of the design system's
documentation (`DS_DOCS_PIN` in
`lib/agentic-reference/metrics/ds-misuse/ds-docs.ts`) — deliberately not the
docs variant that arm was served. Content variation between arms is the round's
independent variable, so judging each arm against what it saw would score a
degraded arm against a lowered bar.

## Shared Templates

Fixtures can opt into a shared starter project with package metadata:

```json
{
  "evals": {
    "template": "reshaped-storybook"
  }
}
```

Templates live in `agent-eval/templates/<template-name>` and are copied into the
sandbox during setup before the agent runs. They intentionally stay visible in
saved result project snapshots so eval runs are easy to inspect.

Three templates exist today:

- `reshaped-storybook`: the design-system shape — Reshaped components, full
  Storybook from the checkout, MSW, and the vitest story test setup.
- `vite-app`: a minimal React + Vite app with **no Storybook at all**. The
  lifecycle fixtures use it directly (820 init) or layer an old Storybook on
  top (821/822 upgrades and 823 setup-on-outdated, which list exact versions
  instead of `workspace:*`, so the harness keeps them); 812 layers a full
  Storybook setup with zero stories on top, and 824/825 a current Storybook plus a
  themed app for the setup skill: 824 switches CSS variables by a data attribute,
  825 writes literal colors per theme under an `html.dark` class, with the
  light theme being the absence of that class.
- `monorepo`: an npm-workspaces repo where the runnable Storybook lives in the
  `packages/ui` leaf, so evals can cover agents working inside a workspace
  package. `workspace:*` works in workspace package.json files too.

This keeps prompt variants small: each variant keeps its own `PROMPT.md`,
`EVAL.ts`, and metadata `package.json`, while shared app files stay in the
template.

The MCP experiments configure each agent through its project-local MCP file:
Claude Code gets `.mcp.json`, and Codex gets `.codex/config.toml`. The plugin
experiments do not write MCP config; they copy the Storybook plugin skills into
the agent's project skill directory instead. The template is responsible for
starting Storybook before the agent runs; `reshaped-storybook` does this from
`postinstall` so it runs after sandbox dependencies are installed.

Codex experiments use the direct `codex` agent with `OPENAI_API_KEY`. The
`codex-mcp` experiment cannot use `vercel-ai-gateway/codex` until the Gateway
path handles Codex's Responses namespace tool shape reliably. See
https://github.com/openai/codex/issues/26234.

## Agentic-reference cases

The agentic-reference research line (the `70x` workflow fixtures) works
differently from other evals. Instead of running a workflow and making
pass/fail assertions about its output, it collects the output of the LLM eval,
and performs an in-depth post-analysis that involves computing metrics,
running LLM judges, and comparing different experiments that used the same
workflow fixture for statistically significant changes to metrics.

Agentic reference uses the following concepts:

- An external app repo where the LLM workflow will run (e.g. Mealdrop)
- An external MCP app that provides Storybook content (e.g. the Droppy DS)
- A workflow fixture that contains the prompt to run
- An experiment case that defines which version of the app and MCP will be used

The Storybook instance used for agentic reference (either Base UI or Droppy)
generates dozens of different NPM packages with different stories and MDX docs.
This is performed by classifying the Storybook data and running two tailored
scripts on these repos: `pnpm experiment:freeze` and `pnpm experiment:publish`.
To use a different Storybook for agentic reference, it needs the same concepts
built in.

Much of agentic reference eval is about comparing these different MCP contents
to see which ones perform a set of workflows best. This is configured in
`lib/agentic-reference/cases.ts`, where `storybookMcpPackage` or `storybookMcpUrl`
can be passed to point to a published MCP package or deployed Chromatic MCP.
Experiments are generated with the `pnpm gen:agentic-ref` command, into a git
ignored folder, to avoid having to hand maintain dozens of experiments.

Control cases to compare against the Storybook MCP can choose to not provide any
instructions, or use `skillDirs` to provide competing skills. It's also possible
to pass a `transformPrompt` function to inject instructions to use a MCP, skill
or external resource based on whether you're testing agents' tool selection
behaviour or their raw performance once the tested tool has been selected.

To capture runs, first use the dry mode command to understand what will happen.
See below for options for this command. Runs can cost up to $25 each for larger
workflows.

```bash
pnpm eval:agentic-ref:dry
```

If you have run capture in the cloud via the GitHub action, you'll need to
download data locally with `pnpm results:download`.

Once runs have been captured, the agentic reference post-analysis computes
metrics for a control case and Storybook cases. This happens in
`scripts/analyze-results.ts`, via `pnpm results:analyze`.

Its tables cover one comparable set each — every stored run measuring the same
thing, however many result directories they were collected in, since a plan tops
a cell up in as many invocations as it takes.

What a run measured is read from the run's own artifacts
(`lib/agentic-reference/identity.ts`): the external-repo pin, the design-system
MCP served, the model, whether the case rewrote the prompt, and a digest of the
fixture's `PROMPT.md` and `EVAL.ts`. The harness's own fingerprint is not used —
it hashes the sample size and the whole fixture, so two collections of one cell
never match and an unrelated fixture edit invalidates everything.

Runs measuring something their cell no longer measures are kept in a group of
their own rather than averaged into the sample being collected today, and are
not printed unless `--superseded` is passed. With it, each such group says which
part of its measurement moved, e.g. `pin: yannbf/mealdrop@droppy-v2 →
yannbf/mealdrop@droppy-70pc`.

Where two external-repo pins name the same upstream tree — a re-tag, say — list
them in `BUNDLED_PINS` (`lib/agentic-reference/identity.ts`) and their runs are
aggregated as one sample.

Each result directory's own `summary.json` still describes only the runs beside
it.

Once all metrics have been computed, a separate script compares them for
statistical significance between experiments. The command for that is
`pnpm results:compare`.

### Selecting what runs

Choices can be passed as CLI options or environment variables. Flags take precedence over env vars.

| Flag                   | Selects                                                 | Env fallback              | Alternative name |
| ---------------------- | ------------------------------------------------------- | ------------------------- | ---------------- |
| `--experiments <list>` | cases, by name or glob (`agentic-ref-cc-control-none*`) | `AGENTIC_REF_EXPERIMENTS` | `--cases <list>` |
| `--evals <list>`       | evals, by name, number (`703`) or glob (`70*`)          | `AGENTIC_REF_EVALS`       | `--flows <list>` |
| `--runs <n>`           | repetitions per (experiment, eval) cell (default 10)    | `AGENTIC_REF_RUNS`        |                  |
| `--force`              | re-run cells that already have saved results            | `AGENTIC_REF_FORCE`       |                  |
| `--dry`                | print the plan, spend nothing                           | `AGENTIC_REF_DRY`         |                  |
| `--expect <n>`         | refuse to run unless the plan is exactly `n` evals      | `AGENTIC_REF_EXPECT`      |                  |

Each env fallback is the flag uppercased behind `AGENTIC_REF_`, and a flag always
beats its env var.
`--experiments` and `--evals` have alternative names to account for how we talk about them in the day to day (`--cases` and `--flows`).
These options take comma-separated values. Each value can be a full name, or a glob pattern. For evals, a number can also be passed.

The same options drive `pnpm eval:agentic-ref:dry`, `pnpm results:analyze` and
`pnpm results:compare`. `results:analyze` adds `--since <ISO date>`, `--latest`,
`--recompute`, `--superseded` and the `--general`/`--complexity`/`--coverage`
table flags, each with the same `AGENTIC_REF_` fallback.

Fallbacks key off the canonical flag name, never an alternative one:
`--recompute` reads `AGENTIC_REF_RECOMPUTE`, and its `--force` spelling stays
command-line only. Otherwise an `AGENTIC_REF_FORCE` exported to re-run a case
would go on to rebuild every committed baseline in the next analysis pass.

```bash
# Preview any invocation below at zero cost
pnpm eval:agentic-ref:dry

# Everything: every experiment × its evals
pnpm eval:agentic-ref

# One experiment, all of its evals
pnpm eval:agentic-ref --experiments agentic-ref-cc-control-none-opus-high

# A group of experiments, by glob (make sure to quote it)
pnpm eval:agentic-ref --experiments "agentic-ref-cc-*"

# One eval across every experiment that includes it
pnpm eval:agentic-ref --evals 703

# One cell: one experiment against one eval
pnpm eval:agentic-ref --experiments agentic-ref-cc-control-none-opus-high --evals 703

# Research sample: repeat every selected cell once
pnpm eval:agentic-ref --experiments "agentic-ref-cc-*" --runs 1

# Spend guard: run only if this selection is exactly the size expected
pnpm eval:agentic-ref --experiments "agentic-ref-cc-*" --evals 703 --runs 1 --expect 3
```

Completed (experiment, eval) cells are fingerprint-cached: re-running a
partially completed selection only executes what is missing (`--force`
overrides).

## Comparing cases (results:compare)

Compares a control case against treatment cases over recorded run artifacts:
per-metric OLS estimates with HC3 robust errors, Benjamini–Hochberg FDR
verdicts at 5%, and ECDF curves. Reproducible: everything derives from
`results/` alone.

```shell
pnpm results:compare:setup                   # one-time: installs uv + Python deps
pnpm results:compare                        # control-none vs all cases, auto workflows
pnpm results:compare --cases=do-dont --workflows=701          # one pair, one workflow
pnpm results:compare --cases=do-dont,full --workflows=701,703 # aggregation mode
pnpm results:compare --plan=1-levels-create                   # one plan's cases and workflows
pnpm results:compare --min-runs=5                             # quick look at a smaller gate
```

`--plan` scopes the comparison to one collection plan (`plans/<name>.plan.ts`,
by name or path) instead of every case with data, and gates cells at the
plan's target sample size unless `--min-runs` overrides it.

Which stored runs count is decided the same way the plan runner decides what
to reuse: a run whose measurement differs from what its (experiment, eval)
pair measures today is superseded and set aside. A cell pools every remaining
comparable run across all of its collection batches, so a sample topped up
over several invocations counts as one sample.

Output lands in `comparisons/<slug>/`: `report.md`, `estimates.csv|json`,
`curves/`, `dataset.csv`, `manifest.json`. When usable data is missing —
never collected, superseded, or not yet analyzed by the current metrics
code — the command exits and prints the exact
`pnpm eval:agentic-ref` / `pnpm results:analyze` commands to run.

### View Results

```bash
pnpm playground
```

Open [http://localhost:3000](http://localhost:3000) to browse results.

### Download CI Results

Pull the eval results produced by recent CI runs into the local
`agent-eval/results` directory, so they can be browsed in the local playground
and inspected by analysis tooling:

```bash
pnpm results:download        # latest 20 agent-eval-results artifacts
pnpm results:download 5      # or any count between 1 and 100
```

Requires an authenticated GitHub CLI (`gh auth login`) and a `tar` binary
(preinstalled on macOS and Linux). Result snapshots are
keyed by experiment name and run timestamp, so artifacts from multiple CI runs
merge into `agent-eval/results` without colliding, and re-running the command
is idempotent. Each artifact is roughly 20–40 MB extracted.

### Clear Out Interrupted Runs

A run stopped by something outside the experiment — a 402 from the gateway, an
eval timeout, an MCP endpoint that would not answer, the host killing a
container — still leaves a `run-N` directory behind, holding a transcript of how
far it got and no `project` tree. There is nothing in it to measure, so the
analysis skips it and the plan runner does not count it towards a cell's sample.

`pnpm results:prune` is what removes them:

```bash
pnpm results:prune                                  # list them, delete nothing
pnpm results:prune --experiments "agentic-ref-cc-*" # same selection grammar as the runner
pnpm results:prune --delete                         # remove them
```

It reports what stopped each run (billing, timeout, network), and `--delete`
removes the directories, along with any eval or result directory they leave
empty. Re-run `pnpm eval:plan --dry` afterwards to see the gaps they were
hiding.

### Deploy Results Playground

The `Agent eval` GitHub Actions workflow deploys the playground to Vercel
project `storybook-evals` after eval results have been written to
`agent-eval/results`.

- Pull requests from the main repository with the `agent-eval:eval` label
  create preview deployments.
- Manual runs on branches other than `next` create preview deployments.
- Manual and scheduled runs on `next` create production deployments.

The workflow deploys from the same runner that produced `agent-eval/results`,
so failed evals can still publish a playground with partial results. The final
workflow status still fails when the eval, build, or deploy step fails.

The workflow links the Vercel project at runtime instead of committing
`.vercel/project.json`. It uses the same Vercel access token for the Sandbox
evals and the Vercel CLI preview deployment, but those are separate steps:
Sandbox auth happens in `pnpm eval`, while the preview playground deployment
runs `vercel link`, `vercel pull`, `vercel build`, and
`vercel deploy --prebuilt`.

Configure these GitHub secrets before enabling the workflow:

- `VERCEL_TOKEN`: Vercel access token with Sandbox and deploy access to the Storybook team.
- `VERCEL_TEAM_ID`: Vercel team ID or slug for the Storybook account.
- `VERCEL_PROJECT_ID`: Vercel project ID used by Vercel Sandbox access-token auth.

The thin app wrapper in `agent-eval/app` re-exports routes from
`@vercel/agent-eval-playground` so Next.js can discover them from this package.
Run `pnpm playground:check-routes` after upgrading the playground package.
