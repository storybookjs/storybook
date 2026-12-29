# Testing Expectations

This document is canonical for testing practice: which kind of test to write, how to run each suite, component and unit test guidance, `memfs` filesystem tests, global stubbing rules, and type tests.
`AGENTS.md` owns the pointer to this file.

> [!IMPORTANT]
> **For React components, write Storybook stories with `play` functions. Do NOT write `*.test.tsx` unit tests.**
> Behavior, accessibility, and interaction assertions belong in `*.stories.tsx` co-located with the component, executed via the Storybook Vitest project.
> Unit tests (`*.test.ts(x)`) are reserved for pure utilities, hooks, and non-React modules where rendering is not involved.

| Suite                    | Command                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Story tests (components) | `pnpm storybook:vitest`, or `pnpm exec vitest run --config code/vitest.config.ts <story-file>`                                                           |
| Unit tests               | `pnpm test <pattern>` (e.g. `pnpm test csf-tools`); the full suite is large, so run focused patterns while iterating                                     |
| Unit tests in watch mode | `pnpm test:watch`                                                                                                                                        |
| Visual validation        | Storybook UI or Chromatic                                                                                                                                |
| E2E                      | `pnpm task e2e-tests --start-from auto` or `pnpm task e2e-tests-dev --start-from auto`                                                                   |
| Smoke checks             | `pnpm task smoke-test --start-from auto`                                                                                                                 |
| Tools attach coverage    | `cd code && pnpm exec playwright test -c e2e-internal/playwright.config.ts e2e-internal/tools-attach.spec.ts` (same checkout as the running internal UI) |

Fork CI compiles with `--no-link` before unit tests to generate the declarations required by distribution contract tests.

Test runs print console output only for failing tests (`silent: 'passed-only'` in the root `vitest.config.ts`).
In `code/` packages, `code/vitest-setup.ts` routes direct `process.stdout` and `process.stderr` writes, such as `@clack/prompts` output, through the console, so the same rule applies to them.
Add `--silent=false` to see the logs of passing tests, for example `pnpm test csf-tools --silent=false`.
`code/vitest-setup.ts` also stubs `getProcessAncestry` to return an empty ancestry; a test that needs the real one calls `vi.unmock`, as `process-ancestry.test.ts` does.

When writing tests for components:

- Add or update `<Component>.stories.tsx` with stories covering each behavior; use `play` functions with `expect`, `userEvent`, `within` from `storybook/test`
- Mock external context (e.g. `ManagerContext.Provider`) inside story decorators or `beforeEach`

When writing unit tests (utilities, hooks, non-React modules):

- Export functions that need direct tests
- Test real behavior, not just syntax patterns
- Make the input and expected result easy to read together. For a mapper with stable output, prefer `toMatchInlineSnapshot` when it shows the full result more clearly, as in the automigration fix tests.
- Use coverage when useful: `pnpm exec vitest run --coverage <test-file>`
- Mock external dependencies like file system access and loggers
- Use Node's path.resolve to wrap expected FS paths when writing path-related tests, so they work on Windows

## Specify the current behaviour, not its history

> [!IMPORTANT]
> Write each test as if the behaviour it covers had always existed. Its name says what the code does, and its assertions check that outcome. A test framed against an earlier behaviour describes history: it reads as noise once nobody remembers the old code, and an assertion that an old symptom is absent passes for code that does nothing.

- Name the behaviour, not the change. Not "refreshes on a dry run too", "no longer prompts", or "lists a notification instead of saying that no migration applies".
- Assert the outcome the code produces, not the absence of an old symptom. For example, assert that a dry run lists a manual migration in `fixResults` and `fixSummary.manual`, not that it does not log "No migrations were applicable".
- A negative assertion is fine when it is part of the contract, such as a dry run not running an install, and so is a contrast between modes, such as "records the install instead of running it".

## Filesystem tests with `memfs`

For unit tests that touch `node:fs` / `node:fs/promises`, use [`memfs`](https://github.com/streamich/memfs) instead of real temp directories or wholesale `node:fs` mocks:

- Import `vol` from `memfs` and call `vol.reset()` in `beforeEach`
- Seed virtual files with `vol.fromNestedJSON({ '/absolute/path/file.json': '...' })` or memfs `writeFile` after redirecting spies
- Use `vi.mock('node:fs/promises', { spy: true })` and, in `beforeEach`, point `mkdir` / `writeFile` / `readFile` at `memfs.fs.promises` (see `code/core/src/shared/open-service/server.test.ts`)
- Assert disk state with `vol.toJSON()` when helpful

Do **not** use `/tmp` paths or replace `node:fs/promises` with a full async factory mock unless a test file already standardizes on the spy redirect pattern above.

## Globals in tests: never assign `globalThis.*` directly

> [!IMPORTANT]
> Under no circumstances may a test mutate a global by assigning it directly (e.g. `globalThis.FEATURES = {...}`, `globalThis.window = ...`, `global.fetch = ...`). Direct assignment leaks across tests and files — Vitest does not restore it — so it silently changes behavior in unrelated tests and creates order-dependent flakiness.

Use Vitest's global stubbing instead, which is tracked and restorable:

- Set a global with `vi.stubGlobal('FEATURES', { docgenServer: true })`.
- Under `code/`, don't unstub by hand: `code/vitest.shared.ts` sets `unstubGlobals: true`, so Vitest undoes every stub before each test. The Vitest configs outside `code/`, such as `scripts/`, don't set it; restore there in `afterEach(() => vi.unstubAllGlobals())`.
- For a value used by every test in a file, stub it in `beforeEach`; for a one-off override, call `vi.stubGlobal` inside that single test. Never stub at module level, in `vi.hoisted` or in `beforeAll`: Vitest undoes those before the first test. The one exception is a global that the code under test reads once at import; stub that in `vi.hoisted` and say why in a comment.
- Never capture-and-restore by hand (`const original = globalThis.X; ... globalThis.X = original`); `vi.stubGlobal` and its unstubbing do this correctly, including deleting keys that did not previously exist.

This applies to all ambient globals, not just `FEATURES` (e.g. `window`, `document`, `navigator`, `fetch`, `IS_REACT_ACT_ENVIRONMENT`).

## Type tests (`*.test-d.ts`)

Vitest type-checks `*.test-d.ts` files with the TypeScript 7 native compiler, the same one `pnpm task check` uses. They are never executed at runtime.

- A package with type tests sets `test.typecheck.enabled: true` in its `vitest.config.ts`; the checker itself comes from `code/vitest.shared.ts`.
- Run them from the repo root with `pnpm exec vitest run --project <project> test-d`, where `<project>` is the config's `test.name` or else the package name (e.g. `core`, `@storybook/angular`).
- Assert with `expectTypeOf` and use `// @ts-expect-error` for inputs that must be rejected; an unused directive fails the test.
