# Storybook verification map

What users can do in the internal Storybook UI and the tools CLI, how to drive it, and what proves it.
Find the feature you changed, then use its file as the recipe.

| Feature | Covers | Source |
| --- | --- | --- |
| [Controls](controls.md) | Edit args, reset, share by URL, save to the story file | `core/src/controls`, `core/src/component-meta`, `addons/docs/src/blocks/controls` |
| [Docs and Code panel](docs-and-code.md) | Docs pages, snippets, live source | `addons/docs`, `core/src/docs-tools`, `open-service/services/story-docs` |
| [Sidebar and search](sidebar-and-search.md) | Browse, search, filter by tag, shortcuts | `core/src/manager`, `core/src/manager-api` |
| [Component tests](component-tests.md) | Run tests from the sidebar, read results | `addons/vitest`, `core/src/component-testing` |
| [Tools CLI](tools-cli.md) | `storybook tools`, attached to a running instance | `core/src/cli/tools`, `core/src/shared/open-service`, `addons/mcp` |

## Baseline

- `verify launch` has returned and `verify doctor` is ok.
- Settings, sidebar state and the instance registry start empty.
- Commands are literal. Run them from the repository root.

## Conventions

- Target by `--role` and `--name`. Use `--row <entry-id>` for sidebar rows, `--in preview` for the canvas.
- `--name` matches a part of the name. Add `--exact` when a longer name also matches.
- A panel's name can end in a count, such as `Controls 1`. Target what is inside it by its own name.
- A recipe that writes to a source file uses one without uncommitted changes, so `git checkout -- <file>` restores it.
- When a path is unreachable, run `verify skip` with the command you tried and what was missing.

## Not mapped

No recipe exists yet for the accessibility, actions, interactions and visual tests panels, the toolbar (viewport, backgrounds, zoom), settings pages, composed Storybooks, reviews, onboarding, or the mobile layout (`verify launch --viewport 500x900`).
You can still drive them. Find the names with `verify look`, and add a file when you had to work the recipe out.

## Entry contract

An H1, one paragraph on what the user gets, then exactly four H2s:

1. `Sub-features`: a short id and one line for each behaviour.
2. `How to get to it (user POV)`: every entry point.
3. `Driving it with verify`: preconditions, then one bullet per action with its command and the observable result.
4. `Gotchas`: what wastes or invalidates a run.

Describe behaviour, not implementation.
