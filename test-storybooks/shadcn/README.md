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

It is [kasperpeulen/shadcn-storybook](https://github.com/kasperpeulen/shadcn-storybook), unchanged
except in two ways: its stories are written out as functions, and it has no MDX pages. Its stories
came from shadcn's own docs examples, and render here what they render there, text for text, in the
same order under the same names. Storybook names a function story by its export, so where a name
such as `Card` is taken in the file, and for Typography's `H1`–`H4`, a story is shown under the
export name there, such as "Accordion Card". Written out means without constants or helpers that the JSX reads:
data is inline, and a story holds only the state and hooks it uses itself. There are no play
functions, as there are none there. The description of each component and story is its JSDoc, the
prose of that repository's MDX page for it, word for word.

The Storybook setup is Storybook's own: its layout and docs theme, with an outline on each docs page
(`docs.toc`). The preview only loads the project's CSS and mounts the toasters an app mounts once.

The components are shadcn/ui's, under its MIT licence (`LICENSE.md`).

The project keeps that repository's Prettier setup (`.prettierrc`, with
`prettier-plugin-tailwindcss`): the stories are written in it, and Storybook writes a story's shown
code with the project's own Prettier. `yarn format` formats the files.
