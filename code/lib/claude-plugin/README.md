# Storybook plugin for Claude Code

Develop UI with your project's existing components. The plugin gives Claude skills to look up component props and usage examples, write stories, run interaction and accessibility tests, and show changed components in a Storybook review. It can also install, set up, and upgrade Storybook.

## Requirements

- A local project. The skills run commands in your project, so the plugin works in Claude Code, not in claude.ai chat.
- Storybook 11.0 or later. If your project has an older Storybook, or none, use `/storybook-upgrade` or `/storybook-init` first.
- Story tests need [`@storybook/addon-vitest`](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon).
- Accessibility tests need [`@storybook/addon-a11y`](https://storybook.js.org/docs/writing-tests/accessibility-testing).

## Install

In Claude Code, add the Storybook marketplace and install the plugin:

```sh
claude plugin marketplace add storybookjs/storybook
claude plugin install storybook@storybook
```

Run `claude plugin list` to confirm that `storybook@storybook` is installed.

## How to use

Ask Claude in your own words. Claude picks the skill that fits. Try prompts like:

- "Add Storybook to this project."
- "Which components do we already have for forms? Show me their props."
- "Write stories for this component's key states and interactions."
- "Run the tests for the stories I changed and explain any failures."
- "Show me the components affected by my changes in Storybook."

You can also call a skill by name, for example `/write-stories`.

## Skills

| Skill                | What it does                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/component-docs`    | Looks up your components, with their props and usage examples, so Claude reuses them instead of building duplicates.                                   |
| `/write-stories`     | Gives the rules for the stories of your project: which states get a story, and how to write imports, `play` functions, and mocks.                      |
| `/test-stories`      | Runs your story tests, with their accessibility checks, and reports the result.                                                                        |
| `/ui-review`         | Creates a [UI review](https://storybook.js.org/docs/ai/skills/ui-review): a page that shows the stories a change affects, or the ones you name.        |
| `/storybook-init`    | Adds Storybook to a project that does not have it, then sets it up.                                                                                    |
| `/storybook-setup`   | Configures Storybook to render your components and writes the first stories.                                                                           |
| `/storybook-upgrade` | Upgrades Storybook to 11.0 or later, one major version at a time.                                                                                      |

The component docs, story writing, story testing, UI review, and setup skills get their instructions from your project's `storybook` CLI, so that guidance matches your installed version. The init and upgrade skills use the plugin's bundled instructions; the upgrade skill also reads the online upgrade guide. See [Skills and plugins](https://storybook.js.org/docs/ai/skills) for details.

## Follow the workflow on every UI change

To make Claude use the skills on every UI change without a prompt, add the [Storybook section](https://storybook.js.org/docs/ai/agents-md) to your project's `AGENTS.md`. Storybook adds it for you when you set up Storybook 11 with AI features, or when you accept the `skills` automigration during an upgrade.

## Data and network use

The plugin has no server of its own. It does not collect data or send your code anywhere. The skills tell Claude to:

- Run `npx storybook` commands in your project. If Storybook is not installed, `npx` downloads it from the npm registry.
- Install or upgrade Storybook packages from the npm registry, with `/storybook-init` and `/storybook-upgrade`.
- Fetch the upgrade guide from `storybook.js.org`, with `/storybook-upgrade`.
- Use your local Storybook dev server, with `/ui-review`. If it is not running, Claude starts it with your project's Storybook script. Reviews stay on that local server.

The Storybook CLI sends anonymous usage data unless you turn it off. See [Telemetry](https://storybook.js.org/docs/configure/telemetry).

## Support

Report problems in the [Storybook issue tracker](https://github.com/storybookjs/storybook/issues/new?template=bug_report.yml).

## License

MIT
