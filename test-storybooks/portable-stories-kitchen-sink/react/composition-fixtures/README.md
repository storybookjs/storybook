# Composition fixtures

The archives contain real React previews built with Storybook 7.6.18 and 8.0.0.
Both have v4 indexes without the `dev` tag. Only 7.6.18 supplies `stories.json`.
The shared Badge title tests selection by ref. The different Button paths test
search across refs, and the extra rows exercise the virtualized sidebar.

Each Button story uses its release's `useArgs` hook. Editing the label in
Controls changes the rendered button. Clicking it appends ` clicked` to that
label, so the manager must receive a new value from the preview.

The React dev server serves each preview from memory on its own loopback port.
Both listeners exit with the manager. Static builds omit these temporary refs.
The composition tests block requests to external hosts.

To regenerate the archives after editing the stories in `rebuild.ts`, install the
React kitchen sink's dependencies and run this from the repository root with the
Node version in `.nvmrc`.

```sh
node test-storybooks/portable-stories-kitchen-sink/react/composition-fixtures/rebuild.ts
```

Only this maintenance command needs npm registry access. It installs each
release in a separate temporary directory, limits dependency resolution to
packages published before 23 June 2024, and removes the directories after the build.
The archives omit the manager and its fonts.

Stop any Storybook running on port 6006 so Playwright can start a fresh manager
with its own fixture servers. Verify both viewports from the React kitchen sink
directory before committing the archives.

```sh
pnpm playwright-e2e composition.spec.ts --retries=0
```
