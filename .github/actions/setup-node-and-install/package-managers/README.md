# Package managers for CI

`install.sh` installs the pnpm and Yarn releases that `package.json` lists, from `package-lock.json`, which pins their integrity. CI uses it instead of Corepack, which Node 25 and later no longer ship.

## Bumping pnpm or Yarn

Only bump to a release that is at least 7 days old. In this folder:

1. Run `npm install --package-lock-only --ignore-scripts --save-exact pnpm@<version>` (or `@yarnpkg/cli-dist@<version>`).
2. Run `npm ci --ignore-scripts && npm audit signatures`, which checks the new tarball against npm's signatures once, then delete the folder's `node_modules`.
3. Run `pnpm test scripts/ci/setup-node-and-install.test.ts` from the repository root. For pnpm, paste the `packageManager` value it expects into the root `package.json` and into every `test-storybooks` project that pins pnpm. The published sandboxes pin the root value, so the next nightly `generate-sandboxes` run updates all of them. For Yarn, paste the value it expects into the `packageManager` of `test-storybooks/server-kitchen-sink/package.json`.

Yarn stays only for trees from before the switch to pnpm, such as `main` until a release brings pnpm to it (#37329).
