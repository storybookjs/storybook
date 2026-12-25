---
name: setup
description: Use this skill when Storybook is already installed and the user wants it set up for the project, with a working `preview` file and stories for its real components. To write or update the stories of a component, use `$storybook:write-stories` instead.
---

Prerequisites:

1. Confirm Storybook is installed (a `storybook` dependency in `package.json`, or a `.storybook/` directory). If not, switch to `$storybook:init`.
2. If Storybook is older than 11.0, switch to `$storybook:upgrade` first, and come back here afterwards.

Run `npx storybook skills setup` from the project root (or the Storybook package in a monorepo), without `head` or `tail`. It edits no project files: it prints the setup guide for this project, which ships with the installed `storybook` package. Do not skip a step of the guide: setup is done only when its "Done when" list holds, which includes passing story tests.
