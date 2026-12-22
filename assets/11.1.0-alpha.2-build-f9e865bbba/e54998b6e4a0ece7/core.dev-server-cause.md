# core.dev-server: cause

Symptom: `npm run storybook:dev -- --ci --exact-port -p 6006` exits with `Could not resolve "storybook/internal/docs-tools/snippets"` at `node_modules/.store/@storybook/addon-docs@11.1.0-alpha.2-27Jd5aPeN9XNZd75EK-aVw/node_modules/@storybook/addon-docs/dist/manager.js:17`. See `dev.log`.

Why: `@storybook/addon-docs@11.1.0-alpha.2` resolves its `storybook` peer to `storybook@10.6.11`. Its nested link `.../addon-docs/node_modules/storybook` points to `node_modules/.store/storybook@10.6.11-*`, whose `exports` has no `./internal/docs-tools/snippets`. `npm ls storybook` marks that link `invalid: "^11.1.0-alpha.2"`. `doctor-post.log` reports `storybook installed in 2 versions: 11.1.0-alpha.2, 10.6.11`.

Source of the 10.6.11 copy: these workspaces were not bumped by the upgrade and still declare Storybook 10:
- `test/storybook-playwright/package.json:25` `"@storybook/react-vite": "^10.6.6"`
- `test/storybook-playwright/package.json:29` `"storybook": "^10.6.6"`
- `tools/eslint/package.json:36` `"eslint-plugin-storybook": "^10.6.3"`
`doctor-post.log` names both under "Outdated Workspace Packages".

Upgrade step that made the tree: the first `npm install` failed with ERESOLVE on the peer `storybook@^11.0.0` required by `storybook-addon-tag-badges@4.1.2` (a third-party addon, prerelease 11.1.0-alpha.2 does not satisfy `^11.0.0`). The upgrade then retried with `--legacy-peer-deps` (see `upgrade.log`), which did not force the peer to 11.1.0-alpha.2 and kept the 10.x copy.

Fix tried: bump those three entries to `^11.1.0-alpha.2` (the range doctor suggests), then reinstall. See `unblock.md`.

Final workaround that passed: the three entries above pinned to the same pkg.pr.new addresses as `storybook/package.json` (`^11.1.0-alpha.2` had let npm pull `storybook@11.1.0-alpha.3` from the registry, so it was not used), then `npm install --legacy-peer-deps --allow-remote=all`. After that the link resolves to `storybook@11.1.0-alpha.2` and the dev server starts with 1241 entries.

Reproduced a second time with the upgrade's own lockfile (`e1ca109`) restored: the link resolves to `storybook@10.6.11` and the dev server fails with the same error (`dev-as-produced.log`).
