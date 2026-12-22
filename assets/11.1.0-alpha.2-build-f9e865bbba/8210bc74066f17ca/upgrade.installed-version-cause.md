# upgrade.installed-version: cause

- File: `pnpm-workspace.yaml`, `catalogs.storybook` (written by the upgrade, commit `94c051c3`).
- Each Storybook entry now reads `^https://pkg.pr.new/<pkg>@f9e865bb...`. The caret comes from the upgrade's version prefixing. It is not part of the pkg.pr.new address.
- pnpm reads `^https:/...` as a local `link:` path, not as a URL. `pnpm-lock.yaml` line 5959 shows `version: link:^https:/pkg.pr.new/storybook@f9e865bb...`.
- `packages/frontend/@n8n/storybook/node_modules/storybook` is a symlink to `../^https:/pkg.pr.new/storybook@...`. That target does not exist, so nothing is installed.
- `node -p "require('storybook/package.json').version"` fails with `Cannot find module 'storybook/package.json'`.
- `upgrade.log` still reports success (`Done!`, `exit=0`). Its doctor output says `@storybook/builder-vite 11.0.7 is installed, but storybook is 11.1.0-alpha.2` and lists `installed in 5 versions: link:^https:/pkg.pr.new/storybook@...`.
- Fix to try: remove the leading caret before `https://` in the `catalogs.storybook` entries of `pnpm-workspace.yaml`, then reinstall with `pnpm install --no-frozen-lockfile` (no `CI=1`).
