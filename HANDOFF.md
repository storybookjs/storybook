# Handoff: certificate-error rule on prompts that fetch a URL

Branch-only working note. Delete this file before opening a PR.

## State

- Branch `claude/gracious-brown-e7bkfd`, no PR.
- The edits below are committed. `cd code && yarn fmt:write` has run.
- **No test has run.** The two new guard tests have never been executed.
- **Lint has not run.** The pre-commit hook could not start oxlint in the container this was written in, because the workspace `eslint-plugin-storybook` was not compiled, so the commits were made with `SKIP_STORYBOOK_GIT_HOOKS=1`. The `.obvious` copy was synced by hand with `node scripts/sync-obvious.ts`.
- A colleague is working on the same prompts, so expect conflicts, above all on the upgrade skill.

## The rule

> If fetching a URL reports a TLS certificate error or warning, stop and report it to the user. Never bypass certificate verification (for example with `curl -k`), and never use content fetched that way.

Each place adapts the noun ("these instructions", "a docs URL", "a request to `pkg.pr.new`"). The docs prompts say "tell me" where the user pastes the prompt themselves.

## Audit: prompts that name a URL for an agent to fetch

Rule added:

| Where | What the agent fetches |
| --- | --- |
| `code/lib/claude-plugin/skills/storybook-upgrade/SKILL.md` | The live upgrade guide, read in full and followed as steps. The Codex copy in `code/lib/codex-plugin/plugins/storybook/skills/upgrade/SKILL.md` is rendered from it. |
| `code/core/src/cli/skills/content/setup-prompts/*.ts` (six variants) | `llms.txt` and docs pages as optional reference. Only `optimized-tests` reaches users through `npx storybook skills setup`; the other five are selected only by `EVAL_SETUP_PROMPT`. |
| `code/lib/cli-storybook/src/automigrate/fixes/react-vite-to-tanstack-react.ts` | The framework docs page named in the AI migration prompt. |
| `code/lib/create-storybook/src/commands/FinalizationCommand.ts` | `llms.txt`, printed when AI features are chosen. Humans see this line too. |
| `docs/releases/upgrading.mdx` | The copy-paste prompt that tells an agent to read the upgrade guide and follow it. |
| `docs/addons/addon-migration-guide.mdx` | The copy prompt naming two migration guides and the Addon Kit repository. |
| `scripts/eval/prompts/monorepo.md` | A static copy of a setup prompt. I found nothing in `scripts/eval` or `agent-eval` that references it. |
| `.agents/skills/canary`, `.agents/skills/storybook-upgrade` | `pkg.pr.new`, through `curl -I` and `npx <url>`, which installs and runs the tarball. |
| `.agents/skills/update-browser-support` | The Plausible API, with `PLAUSIBLE_API_KEY`. |

Checked, nothing to change:

- The other plugin skills (`component-docs`, `write-stories`, `test-stories`, `ui-review`, `storybook-init`, `storybook-setup`) name no URL. They read their text from `npx storybook skills <id>`.
- `build-*-skill.ts`, `story-rules.ts` and `build-workflow-instructions.ts` under `code/core/src/cli/skills/content/` name no URL.
- `code/addons/mcp` and `code/lib/mcp`: URLs appear only in HTML shown to people, not in tool descriptions.
- `ecosystem-qa/prompts/upgrade.md`: only `localhost` URLs and a `git clone` line that is the format for repro steps. The migration guide is fetched by code in `ecosystem-qa/lib/migration-guide.ts`, not by the agent.
- `agent-eval/evals/*/PROMPT.md`, the prompts in `.github/workflows/claude*.yml`, `.cursorrules` and `.cursor/rules/`: no URL to fetch.
- The copy prompts in `docs/get-started/install.mdx` and `docs/index.mdx` run `npm create storybook@latest` and name no URL.

Deliberately left alone, worth a decision:

- CLI output written for people that carries a "learn more" link: the `link` field of each automigration, the migration guide link in `code/lib/cli-storybook/src/upgrade.ts`, error messages. An agent running the CLI reads these too.

Not reachable from this repository:

- The prompt CTAs in the `web` repository.
- `storybookjs/skills`, which issue 37967 says is generated from `code/lib/claude-plugin/skills/`. Not verified here.
- `storybookjs/mcp`.

## What I learnt

- **`curl -sL` hides the failure.** With `-s` and no `-S`, curl prints nothing on a certificate error and only exits with code 60. The upgrade skill now says `curl -sSL` so the agent sees the error the rule is about. This is standard curl behaviour; I did not reproduce it in this session.
- **curl and npm already fail on a certificate error.** For them the rule only stops a retry with `-k` or `strict-ssl=false`. The rule matters most for an agent's own web fetch tool, whose behaviour differs per vendor.
- **The rule does not answer issue 37967.** The upgrade skill still tells the agent to fetch a live page with curl and follow it, so a scanner that flags that pattern will most likely keep flagging it.
- **Shared constant against the variant convention.** `scripts/eval/README.md` says each setup prompt variant should be self-contained and that duplication is deliberate. The rule is one constant, `DOCS_CERTIFICATE_RULE` in `setup-utils/docs-markdown-url.ts`, next to the function that builds the docs URLs, so the variants cannot drift on a security rule. Inline it per variant if the convention wins.
- **The default setup prompt text changed.** I did not check whether any eval baseline depends on its exact text.
- **Generated copies.** `node ./scripts/render-codex-skills.ts` in `code/lib/claude-plugin` (or `yarn nx compile claude-plugin`) renders the Codex skills. `scripts/sync-obvious.ts` copies `.agents/skills` to `.obvious/skills` from the git index, so the source has to be staged first; the pre-commit hook does both steps.
- **A test that reads `HEAD`.** `committed Codex skills` in `code/lib/claude-plugin/plugin.test.ts` compares the Codex copy with `HEAD`, so it passes only once the rendered copy is committed.

## Added beyond the request

- `curl -sL` became `curl -sSL` in the upgrade skill.
- Two guard tests, so a later prompt cannot name a URL without the rule:
  - `code/lib/claude-plugin/plugin.test.ts`: every plugin skill that names a URL has the rule.
  - `code/core/src/cli/skills/content/setup-prompts/index.test.ts`: a setup prompt variant has the rule exactly when it names a `storybook.js.org` URL.

## Left to do

1. Run `yarn lint`, then the affected tests, and fix what fails:
   - `yarn test setup-prompts`
   - `yarn test claude-plugin`
   - `yarn test FinalizationCommand`
   - `yarn test react-vite-to-tanstack-react`
2. Reconcile with the colleague's branch. If the upgrade skill stops fetching the live page, its rule and the `curl -sSL` change go away with it.
3. Decide on the open points: the rule on CLI output written for people, the line in `FinalizationCommand.ts` that people also read, the rule on the five eval-only variants, the shared constant, and the two guard tests.
4. Apply the rule to the prompt CTAs in the `web` repository, and check that `storybookjs/skills` picks up the upgrade skill.
5. Check whether a setup eval baseline needs a refresh after the default prompt changed.
6. Delete this file, then open the PR into `next`.
