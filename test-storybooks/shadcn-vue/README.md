# shadcn-vue test Storybook

Every [shadcn-vue](https://www.shadcn-vue.com) component with the examples of its docs as stories,
on this monorepo's own Storybook packages. It is the Storybook to try live editing of a Vue story's
code on: a story is its example's template, written out, with no args.

## Run it

Compile the monorepo first (`yarn` and `yarn nx run-many -t compile` at the root), then here:

```sh
yarn install
yarn storybook          # dev, on http://localhost:6011
yarn build-storybook    # static, in storybook-static/
```

The Storybook packages come from `../../code` through `resolutions` with `file:`, which copies them
on install: after a change in `code/`, compile it and run `yarn install` here again.

## Check it

- `yarn smoke` renders every story of the static build and reports those that fail.
- `yarn round-trip [story id filter]` gives every story its own shown code back, as the editor
  does, and reports the stories whose code cannot be edited, does not run, or draws another story.
- `yarn check-texts <shadcn-vue>/apps/v4/content/docs/components` compares the JSDoc of every meta
  and story with shadcn-vue's docs, in a clone of shadcn-vue at the commit below, and reports the
  count that match and every exception. Stories and check read the docs by one definition
  (`scripts/docs-texts.ts`): the check proves that nothing was written by hand, not that the
  definition is right.

`smoke` and `round-trip` check a running Storybook instead with
`STORYBOOK_URL=http://localhost:6011`. They drive Playwright's Chromium: run
`yarn playwright install chromium` here if it is missing.

## Where it comes from

From [unovue/shadcn-vue](https://github.com/unovue/shadcn-vue) at `e2781aef67b4`, under its MIT
licence (`LICENSE.md`):

- `src/components/ui` is the registry's `apps/v4/registry/new-york-v4/ui`, as the shadcn-vue CLI
  puts it in a project: the registry's `@/registry/new-york-v4/` imports point to the project. The
  sidebar block and the examples' helpers (`src/blocks`, `src/components/demo`,
  `src/lib/message-scroller-demo.ts`) come along the same way. `AttachmentTrigger` draws a
  `Primitive` it does not import, which Nuxt imports in shadcn-vue's docs: here it draws an unknown
  `<primitive>`, and `yarn smoke` says so for attachment's Trigger story.
- `src/index.css` is the CSS of the docs' manual installation, with `shadcn-vue/tailwind.css`, which
  the components' utilities need, and the entrance animations of the message scroller's examples.
- `src/stories` has a file for each page of `apps/v4/content/docs/components`, and a story for each
  example on it (`components/demo/*.vue`), in the order of the page. pin-input and toast have no
  file: both are deprecated, and their pages show no example.

A story is its example as a render object, `{ components, setup, template }`, the form that Vue's
docs provider prints and live editing edits:

- The template is the example's, with what it reads of the script's constants written out: a
  `v-for` over a constant list or a range (`v-for="i in 5"`) becomes its items, and a read of a
  constant that comes to a text, a number or a boolean becomes that value, so a `v-if` on it takes
  its branch. A constant it reads as an object (a chart config, a data table's rows) or that holds a text
  of more than one line (a code sample) stays in `setup` under its name. TypeScript is left out of
  the template's expressions, as a template compiled in the browser reads JavaScript.
- `setup` is the example's `<script setup>`, without its imports, which are the story file's. What
  Nuxt imports or registers by itself (`ref`, `computed`, the docs app's `MessageAnimated`) is
  imported. A component that `setup` makes for a tag (`defineComponent`, VueUse's
  `createReusableTemplate`) is made in the render and registered, as a tag finds only registered
  components.
- The meta's JSDoc is the page's description and the text above its first heading; a story's JSDoc
  is the text under its example's heading. `yarn check-texts` says what exactly.

What the docs app mounts around every example, a `TooltipProvider` and the sonner `Toaster` at the
top, is the preview's one decorator. Nuxt's `NuxtLink`, which two breadcrumb examples use, is a
plain link (`src/lib/nuxt-components.ts`).

`.prettierrc` is shadcn-vue's code style (no semicolons, single quotes): the stories' `setup` is its
examples' script, and Storybook writes a story's shown code with the project's Prettier.
