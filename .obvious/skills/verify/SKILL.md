---
name: verify
description: Proves a change works in the running internal Storybook UI or the `storybook tools` CLI, the way a user meets it, and leaves evidence. Use after implementing or fixing anything a user can see or run, before you commit or open a PR, and when asked to verify, try out, screenshot or demonstrate a change. Runs on its own port and never touches a Storybook that is already running.
metadata:
  internal: true
---

# Verify

Start Storybook, use the changed feature like a user, and keep proof. Work without asking the user.

In this skill, `verify` stands for `node .agents/skills/verify/scripts/verify.ts`, run from the repository root.
`verify --help` lists the commands and `verify <command> --help` their options.

## Route the change

Look at the packages your diff touches.

| You touched | Prove it with |
| --- | --- |
| `code/core` manager, manager-api, components, preview, core-server, open services, `cli/tools` | This skill |
| `code/addons/*`, `code/renderers/react`, `code/frameworks/react-vite`, `code/builders/builder-vite` | This skill |
| Any other renderer, framework or builder, or behaviour that depends on one | A [sandbox](../../guidelines/sandboxes.md) with a matching template |
| `init`, `upgrade`, automigrations, `create-storybook`, `cli-storybook` | [`real-world-qa`](../real-world-qa/SKILL.md) |
| Static build output (`storybook build`) | `cd code && pnpm storybook:ui:build`. This skill drives only the dev server |
| Only types, tests, docs, CI or `scripts/` | Nothing to drive. Say so |

A change can need two rows: shared code in `code/core` that behaves differently per framework also needs a sandbox.
A pass here says nothing about the other rows. Report them as not verified.

## Run

1. **Launch.** `verify launch` compiles, starts an isolated Storybook on a free port, and opens it in a headless browser. About 5 s, or up to a minute after a large change. It is ready when it returns.
2. **Plan.** Read the diff and [`features/README.md`](features/README.md), then the file of the feature you changed. Write down what a user does, what they must then see, and what your change could break next to it: the reset, the reload, the empty and the error state.
3. **Explore.** Drive freely. `verify look` prints the names to target.
4. **Prove.** `verify attempt --reason "explored"`, then drive the plan once, clean.
5. **Report.** `verify report`, then open the screenshots it lists and check that they show what you claim. When a check failed because its target was missing, the actual text is in the `.aria.yml` next to the screenshot.
6. **Clean up.** `verify cleanup`. Evidence stays in `.cache/verify/runs/<id>/`. Copy it out before you delete a worktree.

After a code change, run `verify restart`. The canvas compiles some packages from source, so a story can show your change while the manager still runs the old one. The driver refuses to drive a stale build.

| You changed | Needed |
| --- | --- |
| Stories, MDX, `template/` files, `.storybook/preview.tsx` | Nothing. They reload |
| Any other source, or `.storybook/main.ts` and `manager.tsx` | `verify restart` |

Run `verify doctor` when anything looks off. It is read-only.

## What counts as proof

- **Act as a user does**: visible UI, shortcuts, links, real commands. `expect --js` may read state. It must never cause it.
- **Check the result and its side effect**: a changed URL, a written file, a state that survives `reload`.
- **Show that the check can fail.** Before the action, run it with `--not`. A check that already passes proves nothing.
- **Compare exact values.** "The panel is visible" misses a wrong count, order or label. Assert the value your change computes, with more than one input.
- **Wait for a state, never for a time.** `expect` polls. Give a slow state `--timeout`.
- **A failed step stays failed.** Do not loosen a check to get a pass. Fix the code and `restart`, or report the bug. Only when the check itself was wrong, start a new `attempt` and say why. The report keeps the old one.
- **Say what you did not check.** `verify skip --what ... --why ...` makes the verdict `incomplete`, which is an honest result.
- **Leave other instances alone.** Never pass their URL, never stop them, never free a port.

When you report back, give the verdict, the path of `report.md`, what the evidence shows, and what was not verified.

## Keep the map true

A PR that changes a mapped feature updates its file in [`features/`](features/) in the same PR. When a handle in the map is wrong but the feature works, fix the map now.
`verify recipe <feature>` runs every command in that file and reports, so it shows whether the entry still holds. It proves the map, not your change: a change needs its own attempt.
