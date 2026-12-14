---
name: setup
description: Use this skill when Storybook is already installed and the user wants it set up for the project, with a working `preview` file and stories for its real components. To write or update the stories of a component, use `$storybook:write-stories` instead.
---

Prerequisites:

1. Storybook is installed when `package.json` lists a `storybook` dependency, of any version, or the project has a `.storybook/` directory (hidden: `ls -a` lists it, `rg --files` does not). Only when it has neither, switch to `$storybook:init`.
2. Storybook must be 11.0 or later. An 11.0 prerelease (`11.0.0-alpha.x`, `-beta.x` or `-rc.x`) or a canary build (`0.0.0-pr-*`) also counts. If it is older, or upgrade/repair is needed first, switch to `$storybook:upgrade` and come back here afterwards. When the user asked to set up or install Storybook, the upgrade is the first step of that setup: tell them which version you upgrade from before you run it. For other requests, switch only after the user explicitly approves an upgrade.

Run `npx storybook skills setup` in a command of its own, without `head` or `tail`, from the project root (or the Storybook package in a monorepo), and read its output: the setup guide for this project, which ships with the `storybook` package the project has installed. Do not skip a step of the guide: setup is done only when its "Done when" list holds, which includes passing story tests.
