# Package managers for CI

`install.sh` installs the pnpm release that `package.json` lists, from `package-lock.json`, which pins its integrity. CI uses it instead of Corepack, which Node 25 and later no longer ship.

## Bumping pnpm

Only bump to a release that is at least 7 days old. In this folder:

1. Run `npm install --package-lock-only --ignore-scripts --save-exact pnpm@<version>`.
2. Run `npm ci --ignore-scripts && npm audit signatures`, which checks the new tarball against npm's signatures once, then delete the folder's `node_modules`.
3. Run `pnpm test scripts/ci/setup-node-and-install.test.ts` from the repository root. Paste the `packageManager` value it expects into the root `package.json` and into every `test-storybooks` project that pins pnpm. The published sandboxes pin the root value, so the next nightly `generate-sandboxes` run updates all of them.
