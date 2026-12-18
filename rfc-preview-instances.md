# RFC for preview instances in the manager

**Draft.** The implementation is internal. We propose one manager-side `<Story>` component for embedding a story, with a registered preview iframe underneath it. The [technical proposal](./technical-proposal-preview-instances.md) describes the implementation and its limits.

## Why this matters

Imagine a docs page with two examples of the same button. Change the label on the left, switch the theme on the right, then step through a play function. Each example should keep its own state. The page URL and the canvas panels should still describe the story selected by the route.

A story ID identifies the example in the story index. Both copies have that ID. Even their iframe URLs can match. The manager needs to know **which window sent a message** and **which copy an edit belongs to**. It also needs to keep the page usable when an article or a review contains dozens of examples.

The review grid, the manager-docs experiment and the main canvas have each had to solve parts of this problem. Keeping identity, scheduling and reuse in core lets each surface concentrate on its layout and interaction model.

## Proposed experience

This example uses the internal components to show the intended behavior. The names and props are open for review.

```tsx
<PreviewFrameSurface>
  <PreviewInstanceScope>
    <FrameToolbar />
    <Story id="button--primary" args={{ label: 'Save' }} experimental_openInCanvas />
  </PreviewInstanceScope>
  <PreviewInstanceScope>
    <FrameToolbar />
    <Story id="button--primary" args={{ label: 'Publish' }} />
  </PreviewInstanceScope>
</PreviewFrameSurface>
```

- Each live story has its own args, globals and channel. A scope connects its toolbar and panels to that story. Existing addons outside a scope keep following the route.
- The surface lends frames to nearby stories, prioritizes visible ones and limits how many documents stay alive. An embedded story can also own a dedicated iframe.
- **Open in canvas** selects the story with its current edits. When possible, the canvas takes the same iframe, preserving local component state and scroll position. A fresh canvas can still receive the story's args.
- A static story is a frozen, display-only preview. A review cell can reuse its document when it returns to view.

## Prototype status

| Surface | Available in this branch | Boundary |
| --- | --- | --- |
| Review | The grids in a review summary share a pool of muted thumbnails. | Frozen documents can only be reused for the same preview URL. The grid retains its own sizing and loading UI. |
| Embedded stories | Live and static `<Story>`, composed stories via `refId`, scoped Controls, Interactions, Actions and a toolbar. | The development demo exercises these together. Manager-docs and a multi-story canvas remain future consumers. |
| Canvas and composition | The manager registers host and composed frames. The host canvas can adopt a pooled story frame. | `FramesRenderer` still renders the canvas and refs. Custom `renderPreview` implementations keep their existing entry point. |

The manager components are internal to Storybook. There is no new addon type or export from `storybook/manager-api`. Existing docs pages and the addon-docs `<Story>` block keep their rendering model.

### What changes in composition

A composed Storybook is a **ref**. When the user chooses a global on the host toolbar, the visible ref receives the choice if it declares that key. The ref keeps its own defaults for untouched keys. Resetting the host choice restores the ref's initial value. The host owns the toolbar definitions, user globals and URL. The selected ref supplies the current story's overrides.

A host story and a ref story with the same ID are distinct selections. Controls track readiness separately, including when a ref story opens directly. Saving edits to a ref from the host UI is disabled.

This addresses part of the behavior described in [#15805](https://github.com/storybookjs/storybook/issues/15805), [#20001](https://github.com/storybookjs/storybook/issues/20001), [#30058](https://github.com/storybookjs/storybook/issues/30058) and [#21510](https://github.com/storybookjs/storybook/issues/21510). Ref-only toolbar definitions ([#17759](https://github.com/storybookjs/storybook/issues/17759)) and choosing a docgen data source for a remote story ([#36555](https://github.com/storybookjs/storybook/issues/36555)) remain separate questions.

### Limits users can encounter

- Browsers without `moveBefore` keep live frames in a positioned layer. Opening a story in the canvas loads a separate document, and review thumbnails reload when they return from eviction.
- Play functions compete for the page's keyboard focus. Cooperating embedded previews take turns. A long pause in the debugger can outlast the turn, and older previews can play independently.
- An Interactions tab title can collect steps before its panel opens. If neither mounts until after play, the earlier steps are missing. Actions start accumulating when their panel mounts.
- A cross-origin frame cannot use the same iframe-based debugger storage. The cross-origin interaction issues in [#21502](https://github.com/storybookjs/storybook/issues/21502), [#23429](https://github.com/storybookjs/storybook/issues/23429) and [#23898](https://github.com/storybookjs/storybook/issues/23898) remain relevant.
- Each live document runs a preview runtime. An idle document can still run scripts. Frame limits apply per surface, and dedicated iframes sit outside those limits.

## Why this design

| Alternative | Tradeoff |
| --- | --- |
| Let each addon identify frames with a URL parameter and bridge their messages | Every addon must reproduce sender checks, state isolation and scheduling. Older previews may ignore the parameter. |
| Render the whole page in one iframe | Efficient for a gallery, but the stories share a document, its styles and its focus. |
| Deliver all events globally and filter in each panel | Every existing listener would need to distinguish multiple copies of the same story. Scoped delivery keeps that responsibility in the transport. |
| Share only the channel registry | Surfaces would still implement viewport tracking, boot limits, frame reuse and cleanup independently. |
| Replace the main canvas first | Every Storybook would depend on the new component before smaller surfaces had established its behavior. Incremental adoption keeps the canvas DOM and addon contracts in use. |

## Prior work and next decisions

The manager-docs experiment (`norbert/0423fe9b`) demonstrated isolated stories in an article. The review grid contributed scheduling and content measurement. [#36971](https://github.com/storybookjs/storybook/pull/36971) explored a shared pool for the story view and docs, including moving the active frame and replaying events.

The longer-term goal is to host every manager preview through the same component. The following steps need separate decisions.

1. **Docs and review.** Keep MDX authoring and layout in the docs addon. Decide where it renders ([discussion #38251](https://github.com/storybookjs/storybook/discussions/38251)), how it requests content size and whether review cells ever need live interaction.
2. **Addon API.** Settle naming alongside the addon-docs block, define how older refs expose capabilities and decide which tools and shortcuts belong to a frame. Measure memory and boot pressure across several surfaces before choosing a page-wide budget.
3. **Canvas and refs.** Preserve custom canvases, wrappers, navigation, focus and services. Decide how the manager obtains initial globals and preview readiness on a page that never mounts the main preview.
4. **State across navigation.** Explore a manager session that outlives its iframe and a single route binding that writes the URL. Decide what a shareable link should restore. Today only an explicit move to the canvas carries embedded edits into the route.

## Try it

In the internal Storybook development server, open [the preview instances demo](./code/.storybook/preview-instances-demo.tsx) at `/?path=/preview-instances/`.

Edit frame C, step through A and check that B stays finished. Open C in the canvas and check the edited label in Controls. Then open a review with several rows, scroll away and back, and compare the behavior with and without `moveBefore`.
