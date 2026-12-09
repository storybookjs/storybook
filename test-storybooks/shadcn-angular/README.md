# spartan/ui test Storybook

Every [spartan/ui](https://www.spartan.ng) component, the shadcn of Angular, with the examples of
its docs as stories, on this monorepo's own Storybook packages (`@storybook/angular-vite`). It is
the Storybook to try live editing of an Angular story's code on: a story is its example's template,
written out, with no args.

## Run it

Compile the monorepo first (`yarn` and `yarn nx run-many -t compile` at the root), then here:

```sh
yarn install
yarn storybook          # dev, on http://localhost:6012
yarn build-storybook    # static, in storybook-static/
```

The Storybook packages come from `../../code` through `resolutions` with `file:`, which copies them
on install: after a change in `code/`, compile it and run `yarn install` here again.

`.yarnrc.yml` lets `@spartan-ng/brain@1.11.3` past the monorepo's age gate: it was published on
7 December 2026, and the gate lets it through by itself from 14 December 2026 on.

## Check it

- `yarn smoke` renders every story of the static build and reports those that fail, with the
  errors in the console.
- `yarn type-in-stories [story id filter]` types in the code of every story as a person does: it
  clicks in the code under the story, types ` zq` at its end and waits for the story to draw it,
  then deletes `zq` and compares what the story draws from that code with what it drew at first. The
  space it leaves keeps the code an edit (typed back to the shown code exactly, Storybook draws the
  story file again), and Angular drops it. It reports the stories whose code is read-only, is not
  their own template, does not redraw or draws another DOM, which element the controls are for as
  the page loads, the names a template reads that its code does not show, and those that no prop
  holds. The results go to `type-in-stories.json`.
- `yarn check-texts <spartan>/apps/app/src/app/pages/(components)/components` compares the JSDoc
  of every meta and story with spartan's docs pages, in a clone of spartan at the commit below, and
  reports the count that match and every exception. It reads the pages by cutting their templates
  at their tags, not with Angular's template parser that the stories were written with.

The scripts check a running Storybook instead with `STORYBOOK_URL=http://localhost:6012`. They
drive Playwright's Chromium: run `yarn playwright install chromium` here if it is missing.

## Where it comes from

From [spartan-ng/spartan](https://github.com/spartan-ng/spartan) at `bbdfe3c2` (1.11.3), under its
MIT licence (`LICENSE.md`):

- `libs/ui` is spartan's styled layer, helm, as its CLI puts it in a project: `@spartan-ng/cli`
  1.11.3 ran `ng g @spartan-ng/cli:ui all` in an Angular 21 workspace with the style nova (the
  style of spartan's docs) in `components.json`, and wrote its classes into the components.
  `tsconfig.json` has the CLI's paths. The behaviour layer, `@spartan-ng/brain`, comes from npm.
- `src/styles.css` is the theme the CLI writes (`ng g @spartan-ng/cli:ui-theme`, neutral).
- `src/stories` has a file for each component page of spartan's docs app
  (`apps/app/src/app/pages/(components)/components`), and a story for each example on it, in the
  order of the page, under the page's names.
- `src/lib` holds the docs app's modules that examples import (the data table's cells, the message
  scroller's scripted chat, the questionnaire's labels) and the sidebar examples' stylesheet.

## What a story is

A story is the function that returns its example as a render object, `{ props, template }`:
``export const Demo = meta.story(() => ({ template: `...` }))``.

- Storybook names a story by its export, so a story's name is its heading in capitals, and 31
  stories show another name than their heading: the headings with brackets or punctuation
  (`Object (custom label)` is Object Custom Label; 19 in autocomplete, combobox, bubble, message
  scroller and pagination), the sidebar's headings (`HlmSidebarHeader` is Hlm Sidebar Header; 10
  class names and "You've created your first sidebar."), and avatar's `NgOptimizedImage`, Ng Optimized Image Example, as an export cannot have the
  name of the directive its file imports.
- The template is the example's template. The class of the example around it is the host
  element's classes, which a `<div>` around the template carries.
- What the class holds becomes the story's `props` under the same names: signals, computed values
  and methods. A value of the class that the template only reads is written into it: a `@for` over
  a constant list becomes its items, an `@if` on a constant takes its branch, and a read that comes
  to a text, a number or a boolean becomes that value. A list whose items stay objects (a select's
  options, which its items take whole), any other object (a chart's data, a table's rows) and a text
  of more than one line (a code sample) stay in `props`. A story holds only what its template, or a
  method it holds, reads. When the class's values read each other, they are consts of the render. `model()` is
  `signal()`: a story's props are no component's inputs, and a signal binds the same way.
- Every file's meta imports, in `moduleMetadata`, what its examples import, and provides the icons
  they draw with `provideIcons`. Its `component` is the helm class named after the page when the
  first story draws it, and else the first helm element of the page's library in the first story:
  the controls open on the first element that is that component.
- The meta's JSDoc is the page's lead and the text above its first heading; a story's JSDoc is the
  text under its example's heading, and the text between two examples under one heading is the
  second's. A link of the docs app leads to the page on spartan's site.

52 examples stay the component they are in spartan's docs, at the top of their story file, where
the meta imports them, and the story draws their tag, because a story's props are made outside an
injection context: 33 hold a signal form (`form()`), 11 use `inject()`, `viewChild()`,
`resource()`, `toSignal()` or `ngOnInit`, and 8 draw components of their own file. A comment above
each says why. The 12 sidebar examples are pages of their own in spartan's docs, shown in a frame;
their stories are full-screen, and a docs page shows them in a frame too.

What the docs app gives every example is the preview's one decorator: a router, for `routerLink`
and the examples that read query parameters.

## What is not here

- The 59 RTL examples: they read the docs app's `TranslateService` for their texts and its
  language picker for their direction.

`.prettierrc` is spartan's code style without its plugins: Storybook writes a story's shown code
with the project's Prettier.
