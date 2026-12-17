# RFC: One story component for every preview the manager renders

## Summary

The manager renders previews in several places, and each place has its own code for it: the main canvas, composed Storybooks, the review grid, and the experimental manager-docs addon.

This RFC proposes one manager-side component, here called `<Story>`, that renders one story in one preview frame. The eventual goal is that **every preview the manager shows is a `<Story>`**: a review cell, a story embedded in a docs page, a story from a composed Storybook, and finally the main canvas itself.

Underneath it sits one primitive, the **preview instance**: an iframe whose identity the manager assigns, with its own args and globals, addressed and identified by that identity. `<Story>` is what people use; the preview instance is what makes it possible.

The technical design is in `technical-proposal-preview-instances.md`.

A prototype of the core layer exists on this branch (commits `f554525f2261`, `952380632e97` and `e516b97e4e89`, based on `next` at `a16910194d04`). It builds the frame registry, a pool of reusable frames, a `<Story>` component, play turns, and a main canvas that can take over a warm pooled frame. It does not yet put the main canvas, composed refs or the review grid on `<Story>`. Each section below says what is built and what is still design. Paths are relative to `code/core/src` unless they start with `code/`.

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

The main canvas and composed refs are a third implementation (`FramesRenderer.tsx`). Draft PR #36971 proposes a shared frame pool, which would be a fourth; it is related prior work.

The prototype for this RFC has one pool meant to replace these copies: `manager/components/story/framePool.ts` (`createFramePool`, with defaults `DEFAULT_MAX_FRAMES = 8` and `DEFAULT_MAX_PARKED = 3`), hosted by `PreviewFrameSurface.tsx` and `frameHost.ts`. The review grid and the manager-docs prototype are not on it yet.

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

On `next`, globals in composition are disabled on purpose. In `code/core/src/manager-api/modules/globals.ts`, `updateGlobals` only targets the main preview, and `SET_GLOBALS` / `GLOBALS_UPDATED` from a ref are dropped. The reason is the singleton: a ref can define different `globalTypes` than the host.

- [#15805](https://github.com/storybookjs/storybook/issues/15805) — `globalTypes` do not work with composition (open since 2021)
- [#20001](https://github.com/storybookjs/storybook/issues/20001) — support `globals` changes in composition
- [#30058](https://github.com/storybookjs/storybook/issues/30058) — theme switch does not re-render a composed story until reload
- [#17759](https://github.com/storybookjs/storybook/issues/17759) — the toolbar shows the host's items, not the ref's
- [#21510](https://github.com/storybookjs/storybook/issues/21510) — backgrounds, measure, outline and the a11y toolbar do not work in refs. These are the globals-driven addons. Controls work only by accident: they send a bare `refId` as the target, which matches no iframe id, and the transport falls back to the active frame.

A second group comes from the instrumenter keeping its state on `window.parent`, which throws for a cross-origin ref: [#21502](https://github.com/storybookjs/storybook/issues/21502), [#23429](https://github.com/storybookjs/storybook/issues/23429), [#23898](https://github.com/storybookjs/storybook/issues/23898).

### Every new surface meets the same choice

A feature that shows several previews can disconnect them from the channel, as review cells do, and get display-only previews. Or it can connect them and patch core, as the manager-docs prototype did with about 900 lines. A canvas showing many stories at once would face the same choice.

### What the core change gives on its own

The core layer is worth having before any new surface uses it. The prototype shows three things. The first two are changes in the prototype. The third is a bug on `next` that was fixed upstream, not by the prototype.

**1. Composition: toolbar globals reach the shown ref (in the prototype).**

- A global the user picks on the host is sent to the frame of the composed Storybook on screen, for keys that ref declares in its `SET_GLOBALS` (`syncShownRefFrame`, `manager-api/modules/globals.ts`).
- The ref keeps its own defaults for globals the user did not pick. When a pick is undone, the ref goes back to its own initial value.
- The host is the single writer of the manager's user globals and of the URL. While a ref story is shown, `state.storyGlobals` and `state.globals` show that ref story's story globals. `GLOBALS_UPDATED` from a ref no longer writes the URL (`manager-api/modules/url.ts`).
- This is the behaviour #15805, #20001 and #30058 ask for, for globals that host and ref both declare. It was checked with unit tests and a Chromium smoke against a composed ref, not against each issue's reproduction.
- Not addressed: #17759. `getGlobalTypes` is unchanged, so the toolbar still shows the host's items, and a global only the ref declares cannot be picked.

**2. Composition: Controls and selection (in the prototype).**

- Controls load on a direct load of a ref story. The docgen gate is tracked per ref (`trackDocgenGate`, `controls/components/ControlsPanel.tsx`), and the panel refreshes on `STORY_UNCHANGED` and when a ref story was prepared before its index entry (`manager/container/Panel.tsx`).
- Switching between a host story and a ref story with the same id now selects the story. The selection effect compares `{ storyId, refId }` (`manager/components/preview/Preview.tsx`).
- Save from UI is off for a ref story: the Save bar is hidden and `saveStory` / `createStory` throw (`controls/manager.tsx`).

**3. A real bug on `next`, found by building the pool (fixed upstream).**

- A pool makes bursts of remounts routine. Under overlapping `FORCE_REMOUNT`s, `next` left the canvas blank: overlapping renderer teardowns led to overlapping React `act()` scopes.
- Measured on `next` at `013902790bd4` with a browser probe: the story was left unmounted in 115 of 300 rounds per story, with "overlapping act() calls" warnings.
- The fix is merged upstream as storybookjs/storybook#37871. With it the same probe shows 0 unmounted in 1000 rounds. The prototype's base includes that merge, and the prototype carries no fix of its own for this bug.
- What the prototype still changes in `preview-web/render/StoryRender.ts` has three parts: the play-turn lines, and two small changes that keep the manager's count of open renders for a frame correct.
  - Remounts that share a teardown share one render (`remountPromise`). Without it a superseded render emits `loading` with no end phase, the count never returns to zero, and the pool cannot park the frame.
  - A cycle that a remount replaces while it completes reports `aborted` (a `checkIfAborted` call in `render()`). The commit reports that without it the manager kept seven renders open after a burst of remounts 25 ms apart, and a story change on that frame took about four seconds instead of 130 ms. Those figures are from the commit message and were not re-run for this document.

**The same layer is what the next surfaces need.** Docs in the manager and the review grid both put many previews on one manager page. Each needs its own identity, its own args and globals, a bounded number of live documents, and plays that do not run over each other. That is the registry, the pool and play turns. Status today: review thumbnails are registered in the registry as muted frames, but the grid is not rendered by `<Story>` and is not pooled; manager-docs is not rebuilt on the component. The only caller of `<Story>` is a demo page in the internal Storybook (`code/.storybook/preview-instances-demo.tsx`).

## The goal

```tsx
<Story id="button--primary" />                       // live, full fidelity
<Story id="button--primary" args={{ size: 'lg' }} /> // its own args
<Story id="button--primary" mode="static" />         // a review cell
<Story id="card--default" refId="design-system" />   // from a composed Storybook
```

This is a sketch of the shape, not a final API. What matters is the contract:

- **One story, one identity, its own state.** Each `<Story>` owns its args and globals. Two of the same story do not interfere. In the prototype a `<Story>` inside a `<PreviewFrameSurface>` takes a frame from the pool while it is near the viewport and gives it back afterwards. Frames are re-used for other stories within one partition (`host`, or `ref:<refId>`). Outside a surface, or with `mode="static"`, a `<Story>` has its own iframe.
- **Capabilities, not kinds.** A frame is live or static, can or cannot defer play, can or cannot be debugged. A composed Storybook on an older version gets fewer capabilities, stated explicitly, instead of silently broken addons. This is still design. The prototype's frame record has a kind and a mode only: `{ id, element, kind: 'main' | 'ref' | 'instance', mode: 'live' | 'muted', refId? }` (`channels/postmessage/frames.ts`).
- **Toolbar and panels attach to a `<Story>`.** The existing manager API keeps meaning "the story the route selects", so addons that know nothing about this keep working. Not built in the committed prototype, which has no scope. A first scope component is in progress and not committed (see Layer 2).
- **An unchanged preview can be hosted and addressed.** An older or cross-origin ref works with what it does today. Two things need new preview code, and an older published preview does not have them: it takes no play turns (it plays at once), and it ignores the message that parks a spare frame (`UNSELECT_STORY`). A composed Storybook whose preview leaves a convergence step unanswered gets no warm frames; each of its stories gets a new document.

### How each surface gets there

| Step | Surface | What changes for users | In the prototype |
| --- | --- | --- | --- |
| 1 | Review cells | Nothing visible; the grid's private frame code is replaced | Not done. Cells register as muted instance frames (`usePreviewFrame('muted')`), and the thumbnail attribute and its transport branch are gone. `usePreviewThumbnail.ts` and `previewScheduler.ts` remain. The grid is not on `<Story>` and not pooled |
| 2 | Docs in the manager | Stories embedded in a page, each isolated, with its own controls | A demo page only. `<Story>` and the pool work on a page; manager-docs is not rebuilt on them |
| 3 | Composed Storybooks | Globals and toolbar addons work for refs | Done differently, and in part. The host pushes picked globals to the shown ref for keys the ref declares. The toolbar still shows the host's items |
| 4 | Main canvas | Nothing visible; the story route is one full-size `<Story>` | Not done. The canvas is still `FramesRenderer.tsx` and `Iframe.tsx`. It is registered in the frame registry and can take over a warm pooled frame (`utils/canvasSeat.ts`). Refs are still rendered by `FramesRenderer`; `<Story refId>` exists for embedding a ref story |

Steps 1 and 2 are new or contained surfaces, so they carry the least risk and prove the component. Step 3 fixes the oldest bugs. Step 4 is last because it touches every user, and by then the component has three consumers behind it.

After step 4, `FramesRenderer`'s frame hosting and the per-surface frame code are gone, and a canvas of many stories is a layout of `<Story>` components, not a new subsystem.

What the prototype has today is narrower: one registry and one pool for every preview, and a canvas that can adopt a `<Story>` frame. The canvas itself is still `IFrame`.

### Who owns the state

The end state has one owner type for every preview (section 20 of the technical proposal). Sessions and the route binding are not built. What the prototype has instead is promotion by state, `openStoryInCanvas` (`manager/components/story/openInCanvas.ts`): it navigates to the story with what the URL can carry, then sends the args and globals the canvas still lacks. The name `StorySession` exists in the code (`storyInstance.ts`) with a smaller meaning: `{ instance, disconnect }`, kept across a release and re-acquire of a pooled frame. URL writes are still side effects of channel events; the one change is that `GLOBALS_UPDATED` from a ref no longer writes the URL.

The design:

- **A session owns args and globals.** A session mirrors one preview document: its globals, plus args per story it has shown. It lives in the manager and outlives the frame, because the canvas is unmounted on pages and under the review summary. `<Story>` is a view of a session.
- **The route binds one session to the URL.** One explicit writer keeps the URL in step with the bound session, replacing today's URL updates that happen as side effects of channel events. "Main" means "the session the route is bound to".
- **A composed Storybook is the same session type**, with a trust and capability profile. It is not identical: a ref's globals are not in the URL, and what a ref reports is treated as data.
- **The bound story does not own its selection.** The route does, and a story changes it by navigating.

What "every frame is equal" means under this design:

- **Equal by state: yes for a host `<Story>`, in part for a ref `<Story>`.** A host story can be promoted to the canvas, meaning its args and user globals become the route's. For a ref `<Story>` only the story and its args are promoted; its globals are not.
- **Equal by document: partly, and built for one case.** A pooled live `<Story>` frame of the host Storybook can be handed to the canvas (`StoryHandle.experimental_openInCanvas`, then `offerFrameToCanvas` in `canvasSeat.ts`). The canvas moves that same iframe element into its seat with `Element.prototype.moveBefore`, so the document is not reloaded and its component state and scroll position are kept.
  - Conditions, by the code: the browser has `moveBefore`; the frame is same-origin, connected, idle and revealed; it shows that story in `story` view mode; it is not a ref frame.
  - For a swap on navigation the frame must also hold the manager's user globals and the entry's args (`isBindable`).
  - A frame that is still rendering or playing is not given, so a running play does not move.
  - At most `MAX_SPARE_CANVAS_FRAMES = 2` frames wait for the canvas.
  - Where `moveBefore` is missing, the canvas cannot adopt a frame, and navigation falls back to state only.
  - Measured in Chromium only (see Prototype status).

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
   - Built: the registry (`channels/postmessage/frames.ts`), sender resolution by window for instance frames and for registered canvas and ref frames, and a ref's `refId` taken from its record instead of from the message. An instance frame's events go only to that frame's subscribers and never reach the global channel.
   - Not built: outbound sends to the main and ref frames still pick the recipient from the DOM, and the DOM scans remain for unregistered senders.
2. **State is per instance.** Args, globals and `globalTypes` are stored per instance. The existing API reads and writes the instance the route selects.
   - Built: per-instance args and user globals live in the `StoryInstance` of the component (`manager/components/story/storyInstance.ts`), not in the manager store. In the committed prototype `globalTypes` are not stored per instance; the uncommitted scope work keeps the `globalTypes` a frame reports in the instance state.
3. **Instrumenter state leaves `window.parent`.** This removes the cross-origin failure and the collision between two frames of one story.
   - Built for same-origin instance frames only: a frame whose iframe element id starts with `storybook-instance-` keeps instrumenter state in its own memory (`instrumenter/instrumenter.ts`). The check reads `window.frameElement`, which a cross-origin frame cannot read. That covers same-origin pooled frames, inline `<Story>` frames and review thumbnails. Its state does not survive the debugger's reload.
   - Not built: main, ref and all other frames still read and write `window.parent`, so the cross-origin ref failure is unchanged. An instance frame on another origin (a `<Story refId>` of a cross-origin ref) also still reads and writes `window.parent`.
4. **One preview instance plays at a time: play turns.** This replaces the earlier plan (render without playing, then run or cancel a play on command), which is not built.
   - A preview instance asks for a turn before its play function runs: `PLAY_TURN_REQUESTED { storyId, token }`, preview to manager. The manager grants one turn at a time per manager page, in request order: `PLAY_TURN_GRANTED { token }`. The preview reports the end: `PLAY_TURN_ENDED { storyId?, token }`.
   - The token names one request of one document. A stale `PLAY_TURN_ENDED` from an earlier document or request therefore cannot release someone else's turn.
   - Limits in the prototype: `PLAY_TURN_LIMIT_MS = 10_000`, after which the turn passes on (the running play is not stopped), and `PLAY_TURN_WAITING_LIMIT = 8` waiting requests per frame.
   - Only a preview instance window asks for a turn. The main canvas does not.
   - A static (`embed` and `freeze`) instance does not play.

### Layer 2: the `<Story>` component

As built at `e516b97e4e89` (`manager/components/story/Story.tsx`):

- Props: `id`, `args`, `globals`, `refId`, `mode` (`'live' | 'static'`), `height`, `title`, `onStateChange`, `experimental_openInCanvas`.
- Reports `{ status: 'booting' | 'prepared' | 'rendered' | 'error', phase, args, globals, error }`. It does not report content size.
- Inside a `<PreviewFrameSurface>` it takes a pooled frame near the viewport and releases it when far from it. Boots share the review grid's scheduler (3 at a time). Outside a surface it has its own iframe and none of this applies.
- A re-used frame is brought to the wanted story, args and globals over its channel, without a reload.
- It provides no scope yet, so the stock toolbar and panels cannot be bound to it.
- It is not exported from `storybook/manager-api`. The only caller is the demo page `code/.storybook/preview-instances-demo.tsx`. No addon is named in core.

In progress, not committed: a scope component, `PreviewInstanceScope` (`manager/components/story/PreviewInstanceScope.tsx`, `instanceScope.ts`). A `<Story>` attaches its instance to the scope it is rendered in. The instance state gains `initialArgs`, `argTypes`, `parameters`, `storyGlobals` and `globalTypes`, and the instance gains its own channel and `updateArgs`, `resetArgs` and `updateGlobals`. The scope is not exported and nothing outside that folder renders it. That the stock toolbar and panels work inside it has not been shown.

Still design: binding the stock toolbar and panels through the scope, content size, and the export as an experimental manager API.

## Prototype status

Switches, all module constants: `REGISTER_CANVAS_FRAMES = true`, `STORY_USES_FRAME_POOL = true`, `CANVAS_TAKES_WARM_FRAMES = true`, `CANVAS_KEEPS_ITS_FRAME = false`, `MAX_SPARE_CANVAS_FRAMES = 2`. There is no `features` flag yet.

**Measured**, on the prototype rebased onto `next` at `a16910194d04`. The runs were not recorded against a commit, so it is not known whether they include the last commit, `e516b97e4e89`; they were not repeated for this document:

- Full compile passes. Unit suites pass: channels, manager-api, manager/components, instrumenter, shared, preview-api, controls, renderers/react. The core type check is clean. Lint reports 0 errors.
- Chromium smokes pass, each run twice: canvas (85 checks), composed ref (105), pool (53), isolation (46), limits (26), promotion (58), review (15).
- Remount burst probe: 0 stories left unmounted, on the canvas and in pooled frames.

**Not verified:**

- Firefox. It was not run on the rebased prototype. An earlier stage saw, in Firefox 142, the first frame to play after a click type nothing.
- A full side-by-side against clean `next`.
- A production build after the latest changes.

**Limits this design cannot remove:**

- **No `moveBefore`, no adoption.** Removing and re-inserting an iframe reloads its document; `moveBefore` is the only DOM operation that moves it and keeps the document. The code feature-detects it. It is missing in Safari and in Firefox before 144 (not checked here). There the pool keeps frames in one positioned layer and places them over their slots with a `clip-path`, and the canvas cannot take a warm frame.
- **A React keyed reorder of an ancestor reloads the frame.** React reorders with `insertBefore`, which removes and re-inserts the node, so the document loads again. This follows from browser behaviour; no test here covers it.
- **A hidden live document cannot be paused.** The browser offers no way to suspend one iframe of a page. A parked frame is told to unmount its story and the pool caps how many stay warm, but its document keeps running.
- **A ref frame cannot become the canvas.** The code excludes every ref frame. For a cross-origin one this is final: the manager cannot read that document.
- **Older published previews take no play turns.** The turn request is preview code; a published build without it plays at once.
- **The review grid is not pooled yet.** This one is missing work, not a limit of the design.

**Known narrow race.** An unselect is dropped if a remount starts between the manager's idle check and the park message. The preview ignores `UNSELECT_STORY` while its render is pending; the manager has already recorded the frame as showing nothing.

## Prior Art

- **Composition** already routes events from a ref to that ref's state. This generalises it from "another Storybook" to "another preview".
- **The review grid** already renders extra previews with viewport-based mounting, a boot limit and a size message.
- **The manager-docs prototype** (`norbert/0423fe9b`) implements per-instance args, globals and interactions end to end, and has a `<SB.Story>` authoring tag with `height` and `ratio` options.
- **Draft PR #36971** proposes a pool of previews shared by the story view and docs.
- **addon-docs `<Story>`** renders a story inside the preview. The name overlap needs a decision.

## Deliverables

Each item has its status in the prototype.

1. Tests that pin today's composition and play behaviour. No source change. **Not built** as a separate suite. One composition end-to-end spec exists (`test-storybooks/portable-stories-kitchen-sink/react/e2e-tests/composition.spec.ts`: sidebar, search and render of composed stories). No end-to-end test covers globals, Controls or play in a ref, which is what this work changes. The prototype adds unit tests for its own modules.
2. Sender resolution and addressing by registered frame. **Partly built**: the registry, and sender resolution by window for instance frames and for registered canvas and ref frames. Outbound sends to main and ref frames still go by DOM attribute.
3. Per-instance globals; globals enabled for refs. **Built to a different design**: the host pushes the globals the user picked to the shown ref, for keys the ref declares. No per-ref `globalTypes` in the toolbar, so #17759 stays open.
4. Instrumenter state out of `window.parent`. **Built for instance frames only.**
5. Play control. **Replaced by play turns**, which are built. Run and cancel on command are not.
6. `<Story>` as an experimental API; the review grid moves onto it. **The component exists.** It is not exported, and the review grid is not on it.
7. Manager-docs rebuilt on `<Story>`. **Not built**; a demo page only.
8. Composed refs rendered through `<Story>`. **Not built for the canvas.** `<Story refId>` exists for embedding a ref story.
9. The main canvas rendered through `<Story>`; `FramesRenderer` removed. **Not built.** The canvas adopts frames instead.

10. One explicit route binding that writes the URL; sessions as the owner of args and globals. **Not built.**
11. Promotion of any `<Story>` to the canvas by state. **Built** (`manager/components/story/openInCanvas.ts`).
12. Swapping the canvas between live frames, together with the frame pool. **Built with the prototype's own pool** (`canvasSeat.ts`, `framePool.ts`), for host frames, measured in Chromium only.

Also needed, and already in the base: the remount fix storybookjs/storybook#37871, merged upstream. The pool depends on it.

Items 1 to 5 are useful without the component. Items 8 to 12 are the eventual goal; they are designed in sections 19 and 20 of the technical proposal.

## Risks

- **The main canvas is the highest-risk step.** It runs for every user. `next` pins the "main" role to one fixed iframe. In the prototype the role is assignable: registering another element under the main frame id moves the record, with its window and play turns, and the adopted element takes the DOM id `storybook-preview-iframe` and `data-is-storybook`. That path is switched on in the prototype and measured in Chromium only. Code that holds a reference to the old iframe element, instead of selecting by id, will not see the adopted one.
- **Composition regressions.** Transport and globals changes run for every user with refs, and the one composition end-to-end spec covers the sidebar, search and render of composed stories, not globals, Controls or play in a ref.
- **Security.** The transport's sender checks were hardened recently. Changes there need a security-minded review.
- **Addon compatibility.** Addons read globals and the current story as singletons. The route-selected rule is meant to keep them working.
- **Custom canvases.** A manager UI that supplies its own preview through `renderPreview` must keep working.
- **Cost of many previews.** Each live frame is a full preview runtime. Inside a surface the number of documents is capped per surface (`maxFrames`, default 8), with at most `maxParked` (default 3) idle ones kept warm. These defaults were chosen in the prototype; they are not measured limits. Hidden live documents keep running: they are told to unmount their story but cannot be paused. A `<Story>` outside a surface has no cap.
- **Preview changes ride on the hot path.** Every story render in a selection preview now awaits one extra step before its play function (the turn request, which resolves at once outside an instance window), `remount()` gained `remountPromise`, and `render()` gained one `checkIfAborted` call on a forced remount.
- **API commitment.** A component named `<Story>` in the manager API will be used, and is hard to take back.

## Unresolved Questions

- **Should a review cell ever go live?** That decides whether review and docs converge fully or only share the hosting layer.
- **What is a session with no main preview?** Host `globalTypes` and readiness come from the main frame today.
- **Where does per-instance state live in the URL?**
- **Naming.** `<Story>` already exists in addon-docs with a different meaning.
- **Older refs.** Which capabilities degrade, and how is that shown?
- **Globals inheritance.** Does a host toolbar change apply to a ref that defines the same global? Answered in the prototype: yes. A global the user picked on the host is sent to the shown ref when the ref declares that key. The ref keeps its own defaults for keys the user did not pick, and goes back to its own initial value when the pick is undone. The host is the only writer of the manager's user globals and of the URL.
- **Do ref-only globals appear in the toolbar?** Today they do not. A ref that declares keys the host lacks still logs the old "not currently supported" warning.
- **Should the canvas document stay alive across the settings and review pages?** The code path exists behind `CANVAS_KEEPS_ITS_FRAME`, which is off.
- **One pool with one cap, or one pool per surface?** Today each `PreviewFrameSurface` has its own pool and its own cap.
- **Play-turn rules.** The 10 second limit, whether it should stop the play it times out, and whether the canvas stays exempt.
- **Ordering** against draft PR #36971 and the `kasper/live-editing` integration branch, which touch the same transport code.

## Alternatives considered / Abandoned Ideas

- **Keep extra previews off the channel and let each addon bridge privately.** Possible today, but it depends on untyped internals, every addon rebuilds the same bridge, and composition's bugs stay.
- **Merge the prototype's core changes as they are.** Core would name one addon in four subsystems, and identity based on a URL param cannot serve older refs.
- **Stop at the primitive, without a component.** Fixes the bugs, but every surface would still write its own frame hosting.
- **Start with the main canvas.** It is the cleanest end state and the worst first step: the highest blast radius with no consumer yet proving the component.
- **Render many stories in one iframe.** Works for a gallery; gives up the isolation this exists to provide.
