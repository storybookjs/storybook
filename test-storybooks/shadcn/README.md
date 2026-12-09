# shadcn/ui test Storybook

Every [shadcn/ui](https://ui.shadcn.com) component with its stories, on this monorepo's own
Storybook packages. It is the Storybook to try live editing of a story's code on: its stories take no
args and are the function itself, `meta.story(() => <JSX />)`, written out so that the code under a
story is the whole example.

## Run it

Compile the monorepo first (`yarn` and `yarn nx run-many -t compile` at the root), then here:

```sh
yarn install
yarn storybook          # dev, on http://localhost:6010
yarn build-storybook    # static, in storybook-static/
```

The Storybook packages come from `../../code` through `resolutions` with `file:`, which copies
them on install: after a change in `code/`, compile it and run `yarn install` here again.

## Check it

- `yarn smoke` renders every story of the static build and reports those that fail.
- `yarn round-trip [story id filter]` gives every story its own shown code back, as the editor
  does, and reports the stories whose code cannot be edited, does not run, or draws another story.

Both check a running Storybook instead with `STORYBOOK_URL=http://localhost:6010`. They drive
Playwright's Chromium: run `yarn playwright install chromium` here if it is missing.

## Where it comes from

The components and the stories' content come from
[kasperpeulen/shadcn-storybook](https://github.com/kasperpeulen/shadcn-storybook), which imported
them from shadcn's own docs examples. The stories are written as functions, without constants or
helpers that their JSX reads; state is held with `useState` in the story, and a play function
opens an overlay only where it cannot be seen otherwise.

The components are shadcn/ui's, under its MIT licence (`LICENSE.md`).

The project keeps that repository's Prettier setup (`.prettierrc`, with
`prettier-plugin-tailwindcss`): the stories are written in it, and Storybook writes a story's shown
code with the project's own Prettier. `yarn format` formats the files.
