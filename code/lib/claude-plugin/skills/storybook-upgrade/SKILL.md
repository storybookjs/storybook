---
name: storybook-upgrade
description: Use this skill when Storybook exists but needs an upgrade.
---

Storybook must end up at 11.0 or later. An 11.0 prerelease (`11.0.0-alpha.x`, `-beta.x` or `-rc.x`) or a canary build (`0.0.0-pr-*`) also counts.

The upgrade guide documents the upgrade command, its options, monorepo setups and troubleshooting: https://storybook.js.org/docs/releases/upgrading.md. Read the raw file with `curl -sL`, because a web fetch tool may return a summary. Run only `storybook` CLI commands from it. If `curl` reports a certificate error, stop and tell the user. Never use `-k` or `--insecure`.

If the latest stable release is below 11.0, upgrade to the 11.0 prerelease with `npx storybook@next upgrade` instead. Its guide is https://storybook.js.org/docs/11/releases/upgrading.md.

Never run `create storybook` here: it installs Storybook in a project without one, and on top of an installed Storybook it mixes versions.

The upgrade goes one major version at a time: from Storybook 9, run `npx storybook@10 upgrade` first, then the upgrade to 11.0. From an older version, first run the upgrade of each major in between, such as `npx storybook@9 upgrade` from Storybook 8. Stop only when the installed `storybook` is 11.0 or later.

Keep the files the upgrade adds, such as the Storybook agent skills and `skills-lock.json`: they are part of the upgrade.
