# shadcn-svelte test Storybook

Every [shadcn-svelte](https://www.shadcn-svelte.com) component with the examples of its docs as
stories, on this monorepo's own Storybook packages. It is the Storybook to try live editing of a
story's code on, in Svelte: each story is an example's markup written out, without args.

## Run it

Compile the monorepo first (`yarn` and `yarn nx run-many -t compile` at the root), then here:

```sh
yarn install
yarn storybook          # dev, on http://localhost:6014
yarn build-storybook    # static, in storybook-static/
```

The Storybook packages come from `../../code` through `resolutions` with `file:`, which copies
them on install: after a change in `code/`, compile it and run `yarn install` here again.

## Check it

- `yarn smoke` renders every story of the static build and reports those that fail.
- `yarn round-trip [story id filter]` gives every story the code its page shows, as the editor
  does, and reports the stories whose code does not run or draws another story.
- `yarn check-docs [page...]` compares every stories file with shadcn-svelte's docs at the commit
  the stories come from: the descriptions word for word, the story names with the headings, and
  what each story draws with what its docs example draws (both rendered with Svelte's server
  renderer). It fetches that commit of shadcn-svelte into `node_modules/.cache` once.

`smoke` and `round-trip` check a running Storybook instead with
`STORYBOOK_URL=http://localhost:6014`. They drive Playwright's Chromium: run
`yarn playwright install chromium` here if it is missing.

## Where it comes from

- `src/lib/components/ui`, `src/lib/utils.ts`, `src/lib/hooks` and `src/app.css` are what the
  shadcn-svelte CLI (1.8.2) installs, untouched: `shadcn-svelte init --preset vega` (the style its
  docs show) and `shadcn-svelte add --all`.
- `src/stories/<page>.stories.svelte` holds the examples of that docs page, in its order, each
  named after its heading. The page's description is the JSDoc of the meta, and the prose under an
  example's heading is the HTML comment above its story, word for word. A description that holds
  `-->` cannot be an HTML comment; it is the story's `parameters.docs.description.story`.
- A story is the example's markup, written out: data that only the markup reads is written in it.
  State stays where the component needs it, in the file's instance script; where two examples of a
  page declare the same name, the later one has the story's name appended (`valueDisabled`).
- The other files in `src/lib` and `src/stories/data-table` are helpers of shadcn-svelte's docs
  that some examples import, and `static/avatars` its images.
- `.storybook/app-layout.svelte` mounts around every story what the layout of shadcn-svelte's docs
  mounts around every example: its mode watcher, tooltip provider and toaster.

The stories are formatted as shadcn-svelte formats its examples. Storybook shows a story's code as
the project's Prettier writes it (`.prettierrc`, with `prettier-plugin-svelte`).

shadcn-svelte is under the MIT licence (`LICENSE.md`).
