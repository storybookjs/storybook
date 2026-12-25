# Tools CLI

`storybook tools` gives agents and scripts the docs, stories, reviews and tests of a project from a terminal. It attaches to a running Storybook, or loads the project itself.

## Sub-features

- `tools-help` lists the toolsets the project offers.
- `tools-docs` lists components and shows one.
- `tools-preview` returns links into the running instance.
- `tools-changed` lists the stories a file change affects.
- `tools-review` creates a review that the UI shows.
- `tools-local` works with `--no-attach`, and refuses tools that need a running Storybook.
- `tools-errors` exits with a non-zero code and says what to do.

## How to get to it (user POV)

- Run `npx storybook tools <toolset> <tool>` in the project.
- The same tools are served over MCP at `/mcp` of a running Storybook.

## Driving it with verify

Preconditions: `code/core/template/stories/names.stories.ts` has no uncommitted changes. `verify tools` adds the `--port` of this run.

- **Help.** `verify tools -h`. `verify expect --exit-code 0` and `verify expect --output-contains docs`.
- **List.** `verify tools docs list`. `verify expect --exit-code 0` and `verify expect --output-contains 'Button (example-button)'`.
- **Show.** `verify tools docs show --id example-button`. `verify expect --output-contains backgroundColor`.
- **Unknown id.** `verify tools docs show --id nope`. `verify expect --exit-code 1` and `verify expect --output-contains 'not found: "nope"'`.
- **Preview link.** `verify tools stories preview --stories '[{"storyId":"core-basics--basic"}]'`. `verify expect --output-contains '?path=/story/core-basics--basic'`. Open the link: `verify open /story/core-basics--basic`, then `verify expect --in preview --role button --name 'Click Me!'`.
- **Changed.** Edit a story file: `perl -pi -e 'print "// verify\n" if $. == 1' code/core/template/stories/names.stories.ts`. The sidebar offers the changed stories: `verify expect --timeout 30000 --role switch --name 'Show modified stories since last commit'`. `verify tools stories changed --json`, then `verify expect --output-contains core-names--prefix`. Restore: `git checkout -- code/core/template/stories/names.stories.ts`.
- **Review.** `verify tools review create --input '{"title":"Verify review","description":"Check.","collections":[{"title":"Basics","rationale":"Test.","storyIds":["core-basics--basic"]}],"changedFiles":[]}'`. `verify expect --exit-code 0`. The open page shows it: `verify click --role button --name 'Review 1 story: Verify review'`, then `verify expect --url-contains path=/review` and `verify expect --in manager --role heading --name 'Verify review'`. Dismiss it: `verify open /story/core-basics--basic`, then `verify click --role button --name 'Dismiss review'`.
- **Local.** `verify tools --no-attach stories preview --stories '[{"storyId":"core-basics--basic"}]'`, then `verify expect --not --exit-code 0`. `verify tools --no-attach docs list`, then `verify expect --exit-code 0` and `verify expect --output-contains 'Button (example-button)'`.

## Gotchas

- A review stays until it is dismissed, also after a reload. While it is there, the sidebar does not offer the changed stories.
- `--port`, `--attach`, `--no-attach`, `--cwd` and `--config-dir` go before the toolset. After it, they are arguments of the tool.
- Do not pass `--attach` without `--port`: attach also reads the registry in `~/.storybook`, and can pick another Storybook.
- The internal config prints `[open-service-...]` lines before the output. They are not a finding.
- Write a value that starts with a dash as `--output-contains='- Button'`.
- The `icons` source is a remote Storybook. Offline it reports an error in its own section, and the rest still works.
