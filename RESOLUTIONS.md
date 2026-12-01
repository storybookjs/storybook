# Resolutions and Exact versions

This file keeps track of any resolutions or exact versions specified in any `package.json` file. Resolutions are used to specify a specific version of a package to be used, even if a different version is specified as a dependency of another package.

## path/to/package.json

example-library@3.4.6 (bug: 3.5.x): Pinned as there is a bug in version 3.5.x that prevents foo from doing bar.

## package.json

dom-accessibility-api@^0.6.3 (for `^0.5.9` and `^0.5.14`): `@testing-library/dom` asks for 0.5 while `@testing-library/jest-dom` 7 asks for 0.6, so `storybook/test` would bundle both. 0.6 only adds `isDisabled`, support for `aria-description` and the `none` role.

vitest@5.0.5, @vitest/*@5.0.5 (devDependencies of `package.json`, `code/package.json`, `scripts/package.json`, `agent-eval/package.json`, `code/addons/vitest/package.json`; dependencies bundled by `code/core/package.json`): `@vitest/mocker` 5.1.0 autospies the prototypes of built-in constructors that a mocked module exports, replacing e.g. `String.prototype` methods with spies globally. Pinned so the repository has one version of each `@vitest/*` package and stays off 5.1.x until that is fixed.

## agent-eval/package.json

`agent-eval` is its own Yarn project, so the root resolutions do not reach it.

@ai-sdk/anthropic@^2.0.0, radix-ui@1.6.0 (for `^1.4.3`), @vercel/agent-eval@1.2.0 (patch): Moved here from the root `package.json`, where only `agent-eval` used them.

@babel/runtime@latest, @babel/types@^7.28.4, @types/node@^22.19.1, caniuse-lite@1.0.30001810, esbuild@^0.28.0, typescript@^6.0.3: Copies of the root resolutions. They keep `agent-eval` on the versions it resolved to as a root workspace. Without them it gets, for example, a second `typescript` 5.9 and two copies of `esbuild` 0.27. `scripts/ci/agent-tooling.test.ts` fails when a copy differs from the root.

## ecosystem-qa/package.json

@babel/runtime@latest, esbuild@^0.28.0: Copies of the root resolutions, for the same reason as in `agent-eval/package.json`.
