# Web Awesome test Storybook

Every component of [Web Awesome](https://webawesome.com) 3, the successor of Shoelace, with the
examples of its docs as stories, on this monorepo's own Storybook packages
(`@storybook/web-components-vite`). It is the Storybook to try live editing of a Web Components
story's code on: a story writes out its example's html, with no args.

Only the free, MIT-licensed package `@awesome.me/webawesome` is used. Web Awesome Pro's components,
themes and palettes are not in it. Six examples draw less without Pro:

- Popup's Default, Placement, Arrows and Border use `wa-combobox`, and Number Ticker's Stat Cards
  uses `wa-sparkline`. Those are Pro components, so those tags stay undefined here.
- Icon's Duotone uses Font Awesome Pro's duotone icons. They need a Font Awesome kit code, so the
  icons stay empty here, as the docs page's callout says.

## Run it

Compile the monorepo first (`yarn` and `yarn nx run-many -t compile` at the root), then here:

```sh
yarn install
yarn storybook          # dev, on http://localhost:6014
yarn build-storybook    # static, in storybook-static/
```

The Storybook packages come from `../../code` through `resolutions` with `file:`, which copies them
on install: after a change in `code/`, compile it and run `yarn install` here again.

## Check it

- `yarn smoke` renders every story of the static build and reports those that fail: an error of
  the page or in the console, nothing visible, or a Web Awesome element that is not drawn as a
  component (its tag undefined, or no shadow root), so a story whose Web Awesome did not load does
  not pass as unstyled text. It always reports seven:
  - the five examples with a Pro component, whose file the loader asks for and does not find;
  - Code Highlighter's Custom Grammars, which asks for its `haiku` grammar at
    `dist/assets/grammars/haiku.js` before its script registers it;
  - Zoomable Frame/Permissions Sandboxing, whose example shows a frame that blocks a script, and the
    browser logs that it did.
- `yarn type-in-stories [story id filter]` types in the code of every story as a person does: it
  clicks in the code under the story, types ` zq` at its end and waits for the story to draw it,
  then deletes `zq` and compares what the story draws from that code with what it drew at first. The
  space it leaves keeps the code an edit (typed back to the shown code exactly, Storybook draws the
  story file again). It reports the stories whose code is read-only, is not their own html, does not
  redraw or draws another DOM, which element the controls are for as the page loads, and what the
  html uses that its code does not show. The results go to `type-in-stories.json`.
- `yarn check-texts <webawesome>/packages/webawesome/docs` compares the JSDoc of every meta and story
  with Web Awesome's docs pages, in a clone of Web Awesome at the tag below, and reports the count
  that match and every exception. It reads the pages by cutting their text at headings and code
  blocks with regular expressions, not by walking their lines as the stories were written.

The scripts check a running or served Storybook instead with `STORYBOOK_URL`, as
`STORYBOOK_URL=http://localhost:6014` or a build served under a path,
`STORYBOOK_URL=http://localhost:6712/web-awesome-example`. They
drive Playwright's Chromium: run `yarn playwright install chromium` here if it is missing.

## Where it comes from

From [shoelace-style/webawesome](https://github.com/shoelace-style/webawesome) at `v3.15.0`
(`9166643c`), the version of `@awesome.me/webawesome` from npm, under its MIT licence (`LICENSE.md`):

- `src/stories` has a file for each of the 78 component pages of the docs
  (`packages/webawesome/docs/docs/components`), and a story for each example on it, in the order of
  the page: 670 stories. The 18 examples marked `anatomy-only` are left out: the docs page does not
  show them, they only feed its anatomy diagram. So is Popup's Sync example, which the page keeps in a
  template comment.
- `public/assets` holds the docs site's files that examples load: two images, three logos and the
  page that Include loads. `assets/images/logo.svg`, which Button's download examples link to, is not
  in the docs site either.
- `public/examples/themes/showcase.html` is the docs site's theme showcase, which Zoomable Frame's
  examples load, rendered from its template with the themes and palettes the MIT package holds
  (3 of the docs site's 11 themes). It loads Web Awesome from `dist`, which `main.ts` serves from
  the package's build for a browser without a bundler (`dist-cdn`).
- The docs write these paths from the site's root (`/assets/…`, `/dist/…`,
  `/examples/themes/showcase`). Here they are relative to the preview (`assets/…`, `./dist/…`,
  `examples/themes/showcase.html`), so every file the built Storybook loads is found under any path
  and from any static server. Dropdown's link to the docs site (`/docs/`) is left as the docs write it.
- `.prettierrc` is Web Awesome's Prettier config, without its import-sorting plugin.

## What a story is

A story is a function that returns its example's html as a string:
``export const Variant = meta.story(() => `<wa-button variant="brand">Brand</wa-button>`)``.
Storybook's Web Components renderer draws a string as html. Storybook shows the html the string
holds as the story's code, without the backticks, and draws what is typed in it. Where the html
starts with text instead of a tag (the three Localization examples), it shows the string as a
template literal, backticks included.

- The html is the example's, as Prettier writes it 80 columns wide with Web Awesome's config, which
  is how Storybook shows the code under a story. A `<script>` without a type is a module, as the docs
  run it, so the examples on a docs page do not declare the same names twice.
- The meta names the page's element (`component: 'wa-button'`), and the controls open on it.
- The preview head loads Web Awesome's stylesheet and loader from `dist`, one copy that an example
  importing from `./dist` shares, and `main.ts` adds an import of every component after them. So
  every free tag is defined before a story is first drawn, and components upgrade in the same order
  on the first drawing as on a redraw. `data-webawesome` on the loader gives Web Awesome its base
  path, resolved against the page, for the files it loads later, as a code highlighter's grammars. Its classes (`wa-cluster`, `wa-stack`) are the stylesheet's.
- A meta's JSDoc is the element's summary, as the docs page shows it from the Custom Elements
  Manifest, and the page's text above its first heading. A story's JSDoc is the text above its
  example under its heading. A callout of the docs (`:::info`) is a quote. Links to the docs site
  are absolute.
- Storybook names a story by its export, so a story's name is its heading in capitals, and the first
  example of a page, which has no heading, is Default. 33 headings have a second or third example:
  those 37 stories are numbered (Accordion's second "Mode" example is Mode 2).
- The stories follow the light or dark mode of the system: Web Awesome's `wa-dark` class for the
  stories, and Storybook's own dark theme for a docs page.
