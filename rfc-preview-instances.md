# RFC: One story component for every preview the manager renders

## Summary

The manager renders previews in several places, and each place has its own code for it: the main canvas, composed Storybooks, the review grid, and the experimental manager-docs addon.

This RFC proposes one manager-side component, here called `<Story>`, that renders one story in one preview frame. The eventual goal is that **every preview the manager shows is a `<Story>`**: a review cell, a story embedded in a docs page, a story from a composed Storybook, and finally the main canvas itself.

Underneath it sits one primitive, the **preview instance**: an iframe whose identity the manager assigns, with its own args and globals, addressed and identified by that identity. `<Story>` is what people use; the preview instance is what makes it possible.

The technical design is in `technical-proposal-preview-instances.md`.

## Problem Statement

### The same component has been written several times

The review grid and the manager-docs prototype each implement the same things separately:

| Concern | Review grid | Manager-docs prototype |
| --- | --- | --- |
| Mount near the viewport, evict far from it | `usePreviewThumbnail.ts` | `ManagerDocsCanvas.tsx` |
| Limit concurrent boots | `previewScheduler.ts` | `iframe-pool.ts` |
| Learn the content size from the frame | `iframe.resize` message | its own height protocol |
| Build the preview URL for a story | `getPreviewHref` | `sessionFrameSearch` |
| Identify the sender by `event.source` | yes | yes, through a core patch |
| Loading and settle state | `previewThumbnailState.ts` | `iframe-session.ts` |

The main canvas and composed refs are a third implementation (`FramesRenderer.tsx`), and a draft PR for a shared frame pool (#36971) would be a fourth.

### Core has no single concept for "a preview"

| Consumer | Manager → preview | Preview → manager | State |
| --- | --- | --- | --- |
| Main canvas | Broadcast to the active frame | Accepted from `data-is-storybook` frames | One global set of args and globals |
| Composition (refs) | `options.target`, matched against the iframe's DOM id | The preview declares its own `refId`; the manager then finds the frame by origin and pathname | Per ref for the index; globals not supported |
| Review cells | Left out of broadcasts | Dropped | None; display-only |
| Manager-docs prototype | A new DOM attribute | A new URL param; the preview filters events itself | Per instance, held by the addon |

Two assumptions sit under all of this:

1. **A frame is identified by its URL**, or by what the preview says about itself. Several frames of the same Storybook all load `/iframe.html`.
2. **Manager state is keyed by story id, and globals are a singleton.** The same story shown twice with different args has nowhere to live.

### Bugs this causes today

Globals in composition are disabled on purpose. In `code/core/src/manager-api/modules/globals.ts`, `updateGlobals` only targets the main preview, and `SET_GLOBALS` / `GLOBALS_UPDATED` from a ref are dropped. The reason is the singleton: a ref can define different `globalTypes` than the host.

- [#15805](https://github.com/storybookjs/storybook/issues/15805) — `globalTypes` do not work with composition (open since 2021)
- [#20001](https://github.com/storybookjs/storybook/issues/20001) — support `globals` changes in composition
- [#30058](https://github.com/storybookjs/storybook/issues/30058) — theme switch does not re-render a composed story until reload
- [#17759](https://github.com/storybookjs/storybook/issues/17759) — the toolbar shows the host's items, not the ref's
- [#21510](https://github.com/storybookjs/storybook/issues/21510) — backgrounds, measure, outline and the a11y toolbar do not work in refs. These are the globals-driven addons. Controls work only by accident: they send a bare `refId` as the target, which matches no iframe id, and the transport falls back to the active frame.

A second group comes from the instrumenter keeping its state on `window.parent`, which throws for a cross-origin ref: [#21502](https://github.com/storybookjs/storybook/issues/21502), [#23429](https://github.com/storybookjs/storybook/issues/23429), [#23898](https://github.com/storybookjs/storybook/issues/23898).

### Every new surface meets the same choice

A feature that shows several previews can disconnect them from the channel, as review cells do, and get display-only previews. Or it can connect them and patch core, as the manager-docs prototype did with about 900 lines. A canvas showing many stories at once would face the same choice.

## The goal

```tsx
<Story id="button--primary" />                       // live, full fidelity
<Story id="button--primary" args={{ size: 'lg' }} /> // its own args
<Story id="button--primary" mode="static" />         // a review cell
<Story id="card--default" refId="design-system" />   // from a composed Storybook
```

This is a sketch of the shape, not a final API. What matters is the contract:

- **One story, one frame, one identity.** Each `<Story>` owns its args and globals. Two of the same story do not interfere.
- **Capabilities, not kinds.** A frame is live or static, can or cannot defer play, can or cannot be debugged. A composed Storybook on an older version gets fewer capabilities, stated explicitly, instead of silently broken addons.
- **Toolbar and panels attach to a `<Story>`.** The existing manager API keeps meaning "the story the route selects", so addons that know nothing about this keep working.
- **The preview needs no changes to be hosted.** An older or cross-origin ref works with what it does today.

### How each surface gets there

| Step | Surface | What changes for users |
| --- | --- | --- |
| 1 | Review cells | Nothing visible; the grid's private frame code is replaced |
| 2 | Docs in the manager | Stories embedded in a page, each isolated, with its own controls |
| 3 | Composed Storybooks | Globals and toolbar addons work for refs |
| 4 | Main canvas | Nothing visible; the story route is one full-size `<Story>` |

Steps 1 and 2 are new or contained surfaces, so they carry the least risk and prove the component. Step 3 fixes the oldest bugs. Step 4 is last because it touches every user, and by then the component has three consumers behind it.

After step 4, `FramesRenderer`'s frame hosting and the per-surface frame code are gone, and a canvas of many stories is a layout of `<Story>` components, not a new subsystem.

### Who owns the state

The end state has one owner type for every preview (section 20 of the technical proposal):

- **A session owns args and globals.** A session mirrors one preview document: its globals, plus args per story it has shown. It lives in the manager and outlives the frame, because the canvas is unmounted on pages and under the review summary. `<Story>` is a view of a session.
- **The route binds one session to the URL.** One explicit writer keeps the URL in step with the bound session, replacing today's URL updates that happen as side effects of channel events. "Main" means "the session the route is bound to".
- **A composed Storybook is the same session type**, with a trust and capability profile. It is not identical: a ref's globals are not in the URL, and what a ref reports is treated as data.
- **The bound story does not own its selection.** The route does, and a story changes it by navigating.

What "every frame is equal" means under this design:

- **Equal by state: yes, for every `<Story>`.** Any story can be promoted to the canvas, meaning its args and globals become the route's.
- **Equal by document: only partly.** Swapping which live frame is the canvas without a reload is designed but unproven. It works only for frames the canvas itself rendered, on a current preview, and it has no caller until the frame pool (draft PR #36971) exists. Component state, scroll position and a running play do not move with it.

Also true throughout:

- **The DOM contract is kept.** The id `storybook-preview-iframe`, the wrapper id and the `data-is-storybook` attribute stay, because tests and addons outside this repo select them.
- **Navigating between stories still reuses one frame without a reload.**
- **Not solved:** a session that never mounts a host preview still has no readiness and no preview-implemented services.

## Non-goals

- **Shipping manager-docs.** It stays an experiment. With `<Story>` in core it shrinks to an MDX parser and an article layout.
- **Shipping a multi-story canvas.** It is a reason to get the component right, not a deliverable.
- **Replacing addon-docs.** Docs pages that render many stories inside one preview iframe keep working as they do.
- **Fixing every composition bug.** Connection and CORS failures, and refs whose Controls query the host's data ([#36555](https://github.com/storybookjs/storybook/issues/36555)), are separate.
- **Changing the preview protocol for existing refs.**

## Implementation

Two layers. The lower one can ship, and fix bugs, before the component exists.

### Layer 1: preview instances

1. **Identity is assigned and resolved by the manager.** Every preview iframe the manager renders is registered. Messages are posted to that frame's window only, and the sender of an inbound message is resolved by `event.source`, which a page cannot forge. Origin checks stay as they are.
2. **State is per instance.** Args, globals and `globalTypes` are stored per instance. The existing API reads and writes the instance the route selects.
3. **Instrumenter state leaves `window.parent`.** This removes the cross-origin failure and the collision between two frames of one story.
4. **Play is controlled per instance.** The manager can ask an instance to render without playing, then run or cancel its play. Running a play is a fresh mount that plays, which leaves the play code every story runs through unchanged, at the cost of one extra render per scheduled play. Static review cells cannot be commanded, so they only gain a "nothing mounted" signal at first.

### Layer 2: the `<Story>` component

- Creates and owns one preview instance, and reports its size, readiness and play state.
- Handles mounting near the viewport, eviction, and a shared limit on concurrent boots.
- Provides a scope, so the stock toolbar and panels can be bound to it.
- Is exported as an experimental manager API. No addon is named in core.

## Prior Art

- **Composition** already routes events from a ref to that ref's state. This generalises it from "another Storybook" to "another preview".
- **The review grid** already renders extra previews with viewport-based mounting, a boot limit and a size message.
- **The manager-docs prototype** (`norbert/0423fe9b`) implements per-instance args, globals and interactions end to end, and has a `<SB.Story>` authoring tag with `height` and `ratio` options.
- **Draft PR #36971** proposes a pool of previews shared by the story view and docs.
- **addon-docs `<Story>`** renders a story inside the preview. The name overlap needs a decision.

## Deliverables

1. Tests that pin today's composition and play behaviour. No source change.
2. Sender resolution and addressing by registered frame.
3. Per-instance globals; globals enabled for refs. Closes the globals issues above.
4. Instrumenter state out of `window.parent`.
5. Play control.
6. `<Story>` as an experimental API; the review grid moves onto it.
7. Manager-docs rebuilt on `<Story>`.
8. Composed refs rendered through `<Story>`.
9. The main canvas rendered through `<Story>`; `FramesRenderer` removed.

10. One explicit route binding that writes the URL; sessions as the owner of args and globals.
11. Promotion of any `<Story>` to the canvas by state.
12. Swapping the canvas between live frames, together with the frame pool.

Items 1 to 5 are useful without the component. Items 8 to 12 are the eventual goal; they are designed in sections 19 and 20 of the technical proposal, and item 12 is gated on prototypes.

## Risks

- **The main canvas is the highest-risk step.** It runs for every user. The current design pins the "main" role to one fixed iframe; making the canvas a `<Story>` means that role must become assignable.
- **Composition regressions.** Transport and globals changes run for every user with refs, and composition has no end-to-end test today.
- **Security.** The transport's sender checks were hardened recently. Changes there need a security-minded review.
- **Addon compatibility.** Addons read globals and the current story as singletons. The route-selected rule is meant to keep them working.
- **Custom canvases.** A manager UI that supplies its own preview through `renderPreview` must keep working.
- **Cost of many previews.** Each `<Story>` is a full preview runtime.
- **API commitment.** A component named `<Story>` in the manager API will be used, and is hard to take back.

## Unresolved Questions

- **Should a review cell ever go live?** That decides whether review and docs converge fully or only share the hosting layer.
- **What is a session with no main preview?** Host `globalTypes` and readiness come from the main frame today.
- **Where does per-instance state live in the URL?**
- **Naming.** `<Story>` already exists in addon-docs with a different meaning.
- **Older refs.** Which capabilities degrade, and how is that shown?
- **Globals inheritance.** Does a host toolbar change apply to a ref that defines the same global?
- **Ordering** against draft PR #36971 and the `kasper/live-editing` integration branch, which touch the same transport code.

## Alternatives considered / Abandoned Ideas

- **Keep extra previews off the channel and let each addon bridge privately.** Possible today, but it depends on untyped internals, every addon rebuilds the same bridge, and composition's bugs stay.
- **Merge the prototype's core changes as they are.** Core would name one addon in four subsystems, and identity based on a URL param cannot serve older refs.
- **Stop at the primitive, without a component.** Fixes the bugs, but every surface would still write its own frame hosting.
- **Start with the main canvas.** It is the cleanest end state and the worst first step: the highest blast radius with no consumer yet proving the component.
- **Render many stories in one iframe.** Works for a gallery; gives up the isolation this exists to provide.
