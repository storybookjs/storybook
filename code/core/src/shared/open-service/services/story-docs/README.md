# Story-docs open service (`core/story-docs`)

Per-story snippets, descriptions, and file-level import statements for docs pages, story pages,
and the components HTML debugger. Component prop docgen lives in the sibling `core/docgen`
service.

When `docgenServer` is enabled, the service is where a story's [markup](#markup) comes from,
replacing renderer `jsxDecorator`. The code under a story on a docs page and the Controls panel of
a story page ask it themselves, so the code waits for the service to answer and for nothing the
story does: a story that fails to load, or never renders, still shows its code. A service that
answers without markup of a story leaves the story's source as written.

The preview `storyDocsSourceBeforeEach` hook emits markup via `SNIPPET_RENDERED` only for what the
preview alone has on a story page: a `parameters.docs.source.transform`, and args the channel
cannot carry (see [Where the snippet is filled](#where-the-snippet-is-filled)). It also emits for
every story of a preview another Storybook composes (its URL has a `refId`): that Storybook's
manager has no story docs of this one. Every other story render asks nothing and emits nothing. That emit takes the place of the service's markup in the Controls
panel when it comes; the panel does not wait for it. A docs page runs the `transform` itself.

## Markup

A story's `snippet` is a whole example to copy into a file: it imports what it draws and declares
it. Next to the story itself, the Storybook UI shows only how the story is drawn, its `markup`.
Agents and the components manifest keep reading the snippet.

A provider prints a story as a `PrintedStoryDoc`: its `snippet`, the `template` of it (see
[Live snippets](#live-snippets)) and its `markupRange`, the `start` and `end` offset of the markup
in the snippet. Without a range, or with one that cuts through a hole, all of the snippet is
markup. `withFormattedCode` of `storybook/internal/common` then writes the story's `markup`, and
its `narrow` markup where that differs: the part of the snippet in the range as it reads by
itself, as the project's Prettier writes it 80 and 40 columns wide, with the holes of the template
that stand in that part. Where the story has no template whose holes it can keep, they are code.
The service sends `markup` and `narrow`, and leaves out the `template` and the `markupRange`: the
client only fills holes. Core never parses a snippet.

As it reads by itself, the markup has every line after its first without the indent of the line it
starts on, which is what a provider that indents its markup added to the lines of its code. Core
cannot tell a line of code from a line of a string that spans lines, which loses that indent too.
A provider therefore names a range only where taking it off changes no string (`readMarkup` reads a
range as core does).

React names the JSX of a story whose function takes nothing and only returns it: of
`const Primary = () => <Button label="Go" />;` the markup is `<Button label="Go" />`, and so it is
of a function with a block that only returns that JSX. Of a function that takes args or has
statements before its JSX it names the function, and a `function` declaration like that has no
range: it reads as it stands.

Angular (Vite) names the `template` of the host component it prints. That template stands in a
template literal, so its range says `templateLiteral`: the markup is then the text the literal
holds, without the `\` before a backtick, a `\` or a `${`. Its holes print as the template reads,
so its `printHole` escapes nothing for the literal.

A story of a [component spread over several story files](#components-spread-over-several-story-files)
keeps its markup without the import block the service puts before its snippet.

## Live snippets

The goal: after you change a control, the story's code shows how it is drawn with those args, and
it reads like code you would write. It does not have to be perfect; it has to be logical.

Live snippets are on by default; `features.experimentalLiveServerSnippets: false` opts out. While
it is off, the service sends every `markup` as code, without holes, and `storyArgsChanged` never
reports a change, so every runtime shows the static markup.

A story's `snippet` is static: it shows the args written in the story file, and it is what agents
and the components manifest read. So that the snippet follows the controls with `docgenServer` on,
a provider also emits a `template`: the same snippet split into code and holes, each hole a place an
arg prints with the `text` the snippet prints there. For a React story `Primary` with
`args: { label: 'Go', onClick: fn() }` and `render: (args) => <Button {...args} />`:

```ts
// snippet
'const Primary = () => <Button label="Go" onClick={fn()} />;'
// template
[
  'const Primary = () => <Button',
  { kind: 'attr', arg: 'label', text: ' label="Go"', space: ' ' },
  { kind: 'attr', arg: 'onClick', text: ' onClick={fn()}', space: ' ' },
  { kind: 'attrs', spread: true, except: ['label', 'onClick'], text: '' },
  ' />;',
]
```

The browser only fills in values: `printHole` prints a value for its place, and never reads or
rearranges the code around it. Anything that depends on that code, such as which attributes a
spread writes over, the provider decides when it writes the holes.

A hole reads one `arg`, or, as a `spread` hole, the args a control set, as a spread passes them.
A hole is flat: its `kind` and the renderer's own fields for that place stand next to the fields
core reads, `arg`, `spread`, `text` and `space`. Each renderer types its places as one union, which
its provider and its `printHole` share. Core owns only the contract, in `snippetTemplate.ts`, and
never reads a place's fields but its `kind`:

- An arg that holds its initial value (deep-equal) prints the hole's `text`, so nothing the
  controls did not change moves: an arg written as code, such as `fn()` or `shout`, stays as
  written.
- A changed arg prints what the renderer's `PrintHole`, registered with `registerPrintHole`,
  prints for the hole's place and the value. It never sees the code around the hole. A cleared arg
  prints what it prints for `undefined`, such as nothing for an attribute.
- A `spread` hole gets every arg a control set, and the renderer prints those its place does not
  print already. Project-level args, actions Storybook adds and args the server could not resolve
  show only once a control changes them.
- A hole's `space`, such as the whitespace before an attribute, is printed before the renderer's
  print unless that is empty; `withHoleSpace` moves the whitespace before the holes a provider
  names into them, so a cleared attribute leaves no gap.
- A renderer throws an `UnprintableArgError` for a value it cannot print, and the static snippet
  is shown with a warning that names the arg. Once the args change, a story whose markup is code
  shows its static markup with a warning that it does not follow them.

`stripHoles(template)`, every segment joined with each hole's `text`, is the snippet. A template
that does not print its snippet gives no holes to the markup, and the service sends markup without
a template's shape as none. A renderer's `printHole` prints a value with its `snippet-values.ts`,
the module its provider prints the static snippet with too.

A provider usually prints the snippet a second time with each place an arg prints marked, through
`createHoleMarks`, and turns the marks into holes. Marks are written with private-use characters the
snippet does not hold, so no code as written is read as a mark. `formatTemplate` writes a template
as one string, `⟦kind arg field=value… ~space⟫text⟧`, for test snapshots only.

The Controls panel, the code under a story on a docs page and the `Source` block show the static
markup while a story has the args it is written with, and fill its holes once the args change,
in dev and in static builds alike. The `warning` says what the snippet leaves out, which the filled
snippet leaves out too. The `Source` block shows it with either; the code of a story page and the
code under a story show none, as that code runs with the names of the story's file.

A story's `markup` is stored next to its `snippet`, in the same story docs, so the preview has it as
soon as the story docs load.

### Live code can be edited

The `liveSnippet` query says `live: true` when the `markup` it returns is a template filled with the
args, so that it follows them: it is how the story is drawn. A story whose markup is code, as every
story's is while live snippets are off, has static markup only, and no `live`.

That is what the Storybook UI reads to make a story's code an editor. Where the code it shows is
the service's markup and that markup is live, the code can be typed in, unless the story's preview
says it cannot (`useStoryCode` of `storybook/internal/components`). Everywhere else the
same code is only shown: without the docgen server, without live snippets, for a renderer without
a provider and for a story of a composed Storybook. A renderer makes its code an editor by bringing
a `template` here and a `renderFromCode` annotation to the preview.

A story whose snippet leaves out some of what it draws, such as a property html cannot set, says
`partial: true`. Its code follows the args, and is only shown: typed code would draw the story
without what it leaves out.

### The controls of code that can be edited

Where a story's code can be typed in, its controls are of one element of that code
(`useElementControls` of `storybook/internal/components`): the one the caret is in, and before a
caret is in one, the first that is the story's component. The table names it, "Props of `<X>`". Its
rows are the props of that element's component and what its tag writes, which comes first. A
control shows what the tag says, and setting it writes into the code with `withProp`, which is an
edit as typing is: the story is then drawn from the code, and no arg is set. A value the tag says
another way than by writing it out, such as a call, a function or JSX, has a row and no control.

The props of the story's own component are those the controls had already, from `core/docgen`. The
props of any other component the code names come from `core/story-components`, asked for when the
caret first comes to such an element. A plain element such as `<p>` has the rows its tag writes.

Code that is a function of the story's args (`takesArgs` of the renderer's `CodeLanguage`) keeps
the controls of those args, also once it is typed in: the typed function gets the args.

A renderer gets these controls for its code by registering a `CodeDialect` next to its `printHole`;
without one, the controls stay the story's args.

### Where the snippet is filled

The `liveSnippet` query fills one story's markup with the args that changed, and returns
`{ markup, narrow, warning, live, partial }`. Its input is a change set: `args` holds only the args that differ
from those the story is written with, and `unset` names the args the story no longer has. Every other arg keeps
its text from the static markup. The manager, the preview and the docs blocks compute the change
set with `argChanges` from `storybook/internal/docs-tools/snippets`, which compares by value and counts an arg
set to `undefined` as unset. With no change, the query returns the static markup. It runs in every runtime: the server, the manager and the preview each
register `core/story-docs`, and each fills with the `PrintHole` registered in that runtime. It has
no load of its own, so a new `args` input never extracts the story docs again; its `.loaded()`
loads them through the `storyDocs` query it reads.

A renderer gets its printer into each runtime with one module that calls `registerPrintHole` when
imported, named by `printHole` on its `experimental_storyDocsProvider`, next to the `extract` that
writes the templates it prints. With
`features.experimentalLiveServerSnippets` on, core imports that module on the server and adds it to
the `managerEntries`. In the preview the renderer imports it from its own preview annotations: with
CSF factories, builders import only the project's preview file, so a module core added through the
`previewAnnotations` preset would not load. The registry is on `globalThis`, since the manager
bundles the module with its own copy of `storybook/internal/docs-tools`.

That module also registers the renderer's `CodeDialect` with `registerCodeDialect`: how its language
writes a tag, in the terms of the same printers. `codeLanguage` of `storybook/internal/code-element`
reads and writes the elements of a story's code with it: the element a place of the code is in, what
its tag gives, and the code with one prop set, changed or taken out. Core parses the code, with the
parsers CodeMirror colours it with, and loads them with the first call; the dialect holds no parser.

- **Controls panel:** the code above a story's controls fills in the manager with the change set
  of the manager's `args` and `initialArgs`, which the preview sends through the channel. The
  channel drops functions and the entries of a Map or Set, so the manager cannot run a
  `parameters.docs.source.transform`, and cannot see a function, Map or Set arg the preview changed. For such a
  story the preview emits the markup, marked `previewOnly`, and the panel shows that emit in place
  of what it filled itself. Once the manager reads the args again, the preview takes the emit back
  with one that carries no markup.
- **Docs blocks:** the code under a story (`<Canvas>`) and `<Source>` fill in the preview.
- **Server:** `liveSnippet` fills there as well, with the same printer, and nothing calls it yet.
  It fills only the markup: no runtime fills the whole snippet with its imports any more, as the
  story docs no longer carry the `template` of it. Its `.loaded()` loads the story docs first,
  which on the server extracts them on every call; to fill more than once, load them once with
  `storyDocs.loaded` and then call `liveSnippet.get`.

The manager loads story docs only for a component it has none of. In dev the server's story docs
sync to the manager, and a load would extract them again; static story docs do not sync, so in a
static build the manager fetches its own. The server's extract command joins an extraction already
running for the same id, so a manager and a preview that load a component at once extract it once.

## Providers

Renderers contribute payloads through the `experimental_storyDocsProvider` preset chain. Its value
is `{ extract, printHole? }`: each preset receives the next provider and returns it with its own
`extract`, which may delegate to the next one, as `{ ...next, extract }`.
A renderer whose snippets depend on its own docgen worker builds that preset with `createWorkerGatedStoryDocsProvider` from `storybook/internal/core-server`.
The helper skips the renderer when its worker is not registered, reads only matching story files, logs a file it cannot read at debug level and hands it to the next provider, and merges its payload over the next provider's.
Vue, Svelte, Web Components and Angular use it; React has no worker gate and keeps its own preset.
Each renderer that emits a `template` also sets `printHole` (see
[Where the snippet is filled](#where-the-snippet-is-filled)), and writes each story's `markup` with
`withFormattedCode`. A renderer whose snippet holds more than how the story is drawn sets its
`markupRange` (see [Markup](#markup)); React does.

## Components spread over several story files

CSF files that share a `title` share a component id. The service extracts each of those files
once and returns their stories in one payload, in story-index order. `id`, `name`, and `path` come
from the file the component selection picks, which is also the only file `core/docgen` reads.

`import` describes one file, so such a payload leaves it unset and each snippet carries the import
block of its own file. A file whose extraction throws keeps its stories in the payload, each with
that `error`; a file the provider returns nothing for contributes no stories.

## Stories left out of the manifests

The Storybook UI shows every story, but the docs tools, the MCP and the components manifest show
only the stories tagged `manifest`. So every `storyDocs` read names a `scope`: `all` for the UI,
`manifest` for the others. The scope has no default, so code that leaves it out fails the type check
and the input validation, and cannot show a hidden story by mistake.

The state stores each story once. `components` holds each payload with only its stories tagged
`manifest`, and `nonManifestStories` holds the others; the `all` scope joins them. In a build,
`manifests/components.json` points at `components` in the same snapshot the UI loads, so a reader
that follows the `$ref` gets only the manifest stories. Read every story through the query, not
from `components`.

The tags come from the story index, so a change to a story's `manifest` tag extracts its component
again, even when no story file changed.

## Import snippets

Story-docs builds import statements from CSF import analysis, shared across providers by
`buildImportStatements` in `csf-tools`.

Where they end up differs by provider. React and Vue set the payload-level `import` field, which
`selectSnippetForStory` prepends to the story snippet. Angular instead emits a self-contained
snippet: its snippet is a host component that already carries its own imports, so prepending a
second import block would produce source that does not parse. New providers should follow Angular
and leave `import` unset; the field stays until React and Vue move over, and goes away with them.

The component `@import` JSDoc override tag is honored only where a provider already reads the
component source. Angular and Vue read it from the docgen payload's JSDoc tags; React derives
imports from resolved import paths and package name rewriting only. Svelte reads it from the
`@component` comment of the component file, and an `@import` on the meta wins over it. A member
such as `UI.Tag` keeps its namespace, imported from the tag's source when the tag names the member
and nothing else in the snippet reads the namespace.

Reading `core/docgen` from a story-docs build has a cost: a static build extracts each component a
second time, and in dev the stored docgen can still be the one from before an edit, because both
services refresh on the same module graph change.
