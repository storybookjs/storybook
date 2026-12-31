# Overrides and exact versions

This file explains overrides in `pnpm-workspace.yaml` and exact versions in `package.json` files that need more than a line of explanation. A short reason for an override goes in a YAML comment above it in `pnpm-workspace.yaml`. Overrides are used to specify a specific version of a package to be used, even if a different version is specified as a dependency of another package.

The repository's overrides live in the `overrides` field of the root `pnpm-workspace.yaml`, which replaced the `resolutions` field of the root `package.json` that Yarn used. Each key selects the dependencies that an override applies to:

- `pkg` overrides every dependency on `pkg`, e.g. `react`.
- `pkg@range` only overrides dependencies on `pkg` whose requested range falls within `range`, e.g. `dom-accessibility-api@^0.5.9`.
- `parent>child` only overrides `child` where `parent` depends on it, e.g. `react-joyride>type-fest`. The parent can be narrowed to a version or range as well, e.g. `polka@1.0.0-next.28>@polka/url`.

An override with the value `-` removes the dependency instead of replacing its version, e.g. `'@angular/build>vitest': '-'`. When you add, rename or remove an override key, also update `EXISTING_RESOLUTIONS` in `scripts/ecosystem-ci/existing-resolutions.js`. Ecosystem CI copies every override that is not in that set into its sandboxes, and `existing-resolutions.test.ts` fails until the two match.

Patched packages are listed under `patchedDependencies` in the same file, not under `overrides`; the patches live in `patches/` and are created with `pnpm patch <pkg>@<version>` followed by `pnpm patch-commit <dir>`. Each `patchedDependencies` key pins an exact version, and pnpm fails the install with `ERR_PNPM_UNUSED_PATCH` when a key no longer matches an installed version. So when you upgrade a patched package, move its patch in the same change. Remove the old key from `pnpm-workspace.yaml` before you install the new version: the install fails while the old key is unused, and `pnpm patch` only finds versions that are in `pnpm-lock.yaml`. Then run `pnpm patch <pkg>@<new version>`, reapply the changes from the old patch file, run `pnpm patch-commit <dir>`, and delete the old file from `patches/`. If the upgrade makes the patch unnecessary, remove the key and the file instead.

`packageExtensions` in `pnpm-workspace.yaml` supplies dependencies that third-party packages import without declaring them. Use an exact package version and explain the import above the entry. Use a peer dependency when the package needs to share the consuming workspace's version, as the Angular Vite plugin does with the Angular compilers.

When upgrading a package with an extension, check whether the new version still needs it. Remove the entry if upstream fixed the import or declared the dependency. Otherwise, update the selector and verify the affected build or test. Run `pnpm dedupe` and `pnpm test scripts/utils/workspace-config.test.ts` to check the lockfile and catch stale entries.

## path/to/package.json

example-library@3.4.6 (bug: 3.5.x): Pinned as there is a bug in version 3.5.x that prevents foo from doing bar.

## pnpm-workspace.yaml

The default catalog sets the TypeScript range for workspace `devDependencies` and the root `typescript` override. To change that range, edit `catalog.typescript` and update the matching override in `agent-eval/pnpm-workspace.yaml`. That project installs independently.

Use `"typescript": "catalog:"` for development dependencies in the root workspace. Keep explicit ranges in `dependencies` and `peerDependencies` because linked sandboxes and test projects install packages directly from their source directories without the root catalog. `pnpm pack` expands catalog references in the published manifests.

The root workspace uses [`trustPolicy: no-downgrade`](https://pnpm.io/10.x/settings#trustpolicy). When pnpm resolves a version, it checks whether an earlier publication of that package had stronger evidence of trusted publishing or provenance. A frozen install can reuse the lockfile without making this check. Run `pnpm dedupe --check` to exercise it.

If pnpm reports `ERR_PNPM_TRUST_DOWNGRADE`, use `pnpm why -r <package>` to find the dependency chain. Prefer a version that passes. If a downgrade is necessary, explain the publishing history and why the version is needed in the PR. Limit `trustPolicyExclude` to the exact versions under review. Combine versions of the same package in one entry with `||` because pnpm 10 uses the first matching entry. Remove each exception when its version leaves the lockfile.

dom-accessibility-api@^0.6.3 (for `^0.5.9` and `^0.5.14`): `@testing-library/dom` asks for 0.5 while `@testing-library/jest-dom` 7 asks for 0.6, so `storybook/test` would bundle both. 0.6 only adds `isDisabled`, support for `aria-description` and the `none` role.

resolve@1.22.14 (`patchedDependencies`): Yarn's Plug'n'Play compatibility patch, which Yarn applied by itself. `resolve` is bundled into `@storybook/react`, `@storybook/react-vite` and `@storybook/preset-react-webpack`, and users on Yarn PnP need that bundled copy to resolve through PnP, so the patch stays although this repository no longer uses Yarn.

## code/core/package.json

react-router-dom@~6.16.0: From 6.17, the bundled router declarations add a global `Document.startViewTransition` overload. Importing `storybook/preview-api` then makes its return value incompatible with the DOM `ViewTransition` type.

## package.json

vitest@5.0.5, @vitest/*@5.0.5 (devDependencies of `package.json`, `code/package.json`, `scripts/package.json`, `agent-eval/package.json`, `code/addons/vitest/package.json`, `code/lib/eslint-plugin/package.json`; dependencies bundled by `code/core/package.json`): `@vitest/mocker` 5.1.0 autospies the prototypes of built-in constructors that a mocked module exports, replacing e.g. `String.prototype` methods with spies globally. Pinned so the repository has one version of each `@vitest/*` package and stays off 5.1.x until that is fixed.

## agent-eval/pnpm-workspace.yaml

`agent-eval` is its own pnpm project, so the root overrides do not reach it.

@ai-sdk/anthropic@^2.0.0, radix-ui@1.6.0 (for `^1.4.3`), @vercel/agent-eval@1.2.0 (`patchedDependencies`): Moved here from the root `pnpm-workspace.yaml`, where only `agent-eval` used them.

@babel/runtime@^7.28.4, @babel/types@^7.28.4, @types/node@^22.19.1, caniuse-lite@1.0.30001810, esbuild@^0.28.0, typescript@^6.0.3: Copies of the root overrides. They keep `agent-eval` on the versions it resolved to as a root workspace. Without them it gets, for example, a second `typescript` 5.9 and two copies of `esbuild` 0.27. `scripts/ci/agent-tooling.test.ts` fails when a copy differs from the root.

## ecosystem-qa/pnpm-workspace.yaml

@babel/runtime@^7.28.4, esbuild@^0.28.0: Copies of the root overrides, for the same reason as in `agent-eval/pnpm-workspace.yaml`.
