# Technical proposal: preview instances

Status: draft for review, revision 2 (after four verification reviews). The design text was written from read-only research on `next`. A prototype has since been built on this branch: `next` at `a16910194d04` plus commits `f554525f2261`, `952380632e97` and `e516b97e4e89` (72 files under `code/`). The section "Prototype status" after section 0 says what it built, what was measured and what is open. A section whose design differs from what was built starts with a "Prototype status" note.

Conventions used below:

- Paths are relative to `code/core/src` unless they start with `code/`. Seven prefixes are abbreviated so that same-named files cannot be confused:
  - `pm/` = `channels/postmessage/` (so `pm/index.ts` is never `channels/index.ts`)
  - `pw/` = `preview-api/modules/preview-web/` (so `pw/Preview.tsx` is the preview class, and `pw/render/StoryRender.ts` is the render)
  - `pstore/` = `preview-api/modules/store/`
  - `mapi/` = `manager-api/modules/`
  - `mprev/` = `manager/components/preview/` (so `mprev/Preview.tsx` is the manager component)
  - `ct/` = `component-testing/components/` (so `ct/Panel.tsx` is not `manager/container/Panel.tsx`)
  - `review/` = `manager/components/review/components/`
- All line numbers in the design text are on `next` as it was when each section was written (`code/core/package.json` was at `11.1.0-alpha.1`; it is `11.1.0-alpha.2` in this tree; "minor" means 11.x and "major" means 12.0). `next` has moved since (merged PR storybookjs/storybook#37871) and the prototype changed some cited files, so line numbers in `pm/index.ts`, `pw/PreviewWithSelection.tsx`, `pw/render/StoryRender.ts`, `mprev/Preview.tsx`, `mprev/FramesRenderer.tsx` and `mapi/globals.ts` no longer match this tree. Section 17 lists the anchors that moved. "Prototype status" notes cite files and symbol names in this tree.
- Every `path:line` was opened either while writing or by one of the verification reviews. Section 17 says which.
- "(map)" marks a claim taken from the subsystem maps and not re-checked. "(gh)" marks GitHub history checked with `gh`. "(branch)" marks something read on an integration branch, not on `next`.
- `spike:<path>` refers to commit c9452b3ded7.
- "UNVERIFIED:" marks an assumption nobody has checked. "By reading" means the code path was read and not executed.

---

## 0. Eventual goal (framing added after the review rounds)

The end state this proposal works towards is that **every preview the manager renders is one manager-side React component**, called `<Story>` in the RFC: a review cell, a story embedded in a docs page, a story from a composed Storybook, and finally the main canvas. Only the manager-side component is shared; the MDX `<SB.Story>` tag and its parser stay in the manager-docs addon.

How the sections below map onto that goal:

- Section 9.2 designs that component under the name `PreviewInstanceFrame`. In the prototype it is `Story` in `manager/components/story/Story.tsx`, with `PreviewFrameSurface.tsx` as its pool host. No file named `PreviewInstanceFrame` exists.
- The preview instance (sections 3 to 8) is the layer underneath it.
- Phases 0 to 5 are unchanged as a plan. Phase 4.1 plans to move the review grid onto the component. In the prototype the grid is not on the component: its cells only register as muted frames (`usePreviewFrame('muted')` in `review/usePreviewThumbnail.ts`).

What the goal adds that the sections below do **not** design, because they were written and verified before this framing:

- **Composed refs rendered through the component.** Today `mprev/FramesRenderer.tsx` renders them. That is still so in the prototype; `<Story refId>` exists for embedding a ref story.
- **The main canvas rendered through the component**, after which `FramesRenderer` is removed. This conflicts with a choice made below: the main role is pinned to the fixed iframe `storybook-preview-iframe`. It has to become assignable to a record. Open question 3 already raises this for draft PR #36971, and open question 5 (a session with no primary mounted) is the same problem from the other side. In the prototype the role is assignable: registering another element under the main frame id moves the record, with its window and play turns (`pm/frames.ts`), and `mprev/utils/canvasSeat.ts` does that when the canvas takes a warm frame (section 19.14). The canvas itself is still rendered by `FramesRenderer` and `IFrame`, not by the component.
- **A custom canvas supplied through `renderPreview`** must keep working when the canvas is a component. The prototype does not touch `renderPreview`.

These three are designed in section 19 and delivered as Phase 7.

Section 20 (Phase 8) then inverts state ownership: a manager-side session owns args and globals, one route binding writes the URL, and the main role is "which session is bound". It replaces parts of sections 5, 11 and 19; section 20.9 and 20.10 say which. Where section 19 and section 20 disagree, section 20 is the later decision.

**Reading guide.** Sections 1 to 17 are the first verified design (transport, state, instrumenter, addon API, Phases 0 to 6). Section 18 is play control; 18.0 is the play-turn protocol that was built. Section 19 is refs and the canvas through the component (Phase 7); 19.14 is the canvas adoption that was built. Section 20 is the state-owning story and the route binding (Phase 8). Each of 18, 19 and 20 ends with its own open questions and verification notes.

---

## Prototype status (added after the prototype was built)

The sections after this one were written by reading `next`, before anything was built. This section says where the prototype stands. Where it and a later section disagree about what exists, this section and the code are right; the later section is the design.

### Built and switched on

- **Frame registry** (`pm/frames.ts`). A record is `{ id, element, kind: 'main' | 'ref' | 'instance', mode: 'live' | 'muted', refId? }`. The sender of a message is resolved by window. Events of an `instance` frame go only to that frame's subscribers. Sections 3 and 4.
- **`<Story>`** (`manager/components/story/Story.tsx`), with per-instance args and user globals (`storyInstance.ts`). It is not exported from `storybook/manager-api`. Its one caller is the demo page `code/.storybook/preview-instances-demo.tsx`. Sections 5.5 and 9.
- **Frame pool** (`framePool.ts`, `frameHost.ts`, `framePositioner.ts`, `PreviewFrameSurface.tsx`, all in `manager/components/story/`). One pool per `PreviewFrameSurface`. A warm frame is re-used for another story of the same partition (`host` or `ref:<refId>`) without a reload. Sections 8 and 9.
- **Play turns.** One preview instance on the manager page plays at a time, by a tokenised request, grant and end. Section 18.0.
- **Canvas adoption.** The main canvas can take a warm pooled frame as its own document, on "Open in canvas" and on navigation. Section 19.14.
- **Composition.** Globals the user picked on the host reach the shown ref; the host is the single writer of the manager's user globals and of the URL, and while a ref story is shown `state.storyGlobals` and `state.globals` show that ref story's story globals (section 5.3). Controls load on a direct load of a ref story. A switch between a host story and a ref story with the same id selects the story. Save from UI is off for ref stories.
- **Review thumbnails** are muted registered frames. `data-is-storybook-thumbnail` and its transport branch are gone. The grid is not rendered by `<Story>` and is not pooled.
- **Instrumenter.** An instance frame keeps its state to itself (section 7).
- **Preview-side code:** play turns, `UNSELECT_STORY`, `remountPromise`, and an `aborted` report for a cycle that a remount replaces while it completes (section 6).

Not built at `e516b97e4e89`: capabilities and the handshake, scopes (a first one is in progress, see below), any public `experimental_` export, sessions and the route binding (section 20), the seat components of section 19, on-demand play control (18.1 to 18.11), bus hygiene and the sender-role gate (4.3, 4.7), per-ref `globalTypes` in the toolbar, and every `features.*` flag named in this document.

In progress, not committed: a scope. `PreviewInstanceScope`, `useHostApi` and `useInstanceScope` (`manager/components/story/PreviewInstanceScope.tsx`) and `createInstanceScope`, `createScopedApi` and `createScopedState` (`instanceScope.ts`). A `<Story>` attaches its instance to the scope it is rendered in. `StoryInstance` gains `id`, its own `channel`, `updateArgs`, `resetArgs` and `updateGlobals`; `StoryInstanceState` gains `initialArgs`, `argTypes`, `parameters`, `storyGlobals` and `globalTypes`. Nothing is exported from `storybook/manager-api`, nothing outside that folder renders the scope, and the name `experimental_PreviewInstanceScope` does not exist. That the stock toolbar and panels work inside it has not been shown. The "Prototype status" notes in sections 4.6, 5.4 and 9 and in the phase list describe `e516b97e4e89`, without this work.

### Switches

All are module constants read at import. No `features` flag exists yet.

| Constant | Value | File | Meaning |
| --- | --- | --- | --- |
| `REGISTER_CANVAS_FRAMES` | `true` | `mprev/utils/canvasFrames.ts` | canvas and ref frames are in the registry |
| `STORY_USES_FRAME_POOL` | `true` | `manager/components/story/Story.tsx` | a `<Story>` inside a surface takes pooled frames |
| `CANVAS_TAKES_WARM_FRAMES` | `true` | `mprev/utils/canvasSeat.ts` | the canvas takes the frame of a `<Story>` that is opened in it |
| `CANVAS_KEEPS_ITS_FRAME` | `false` | `mprev/utils/canvasSeat.ts` | keep an idle canvas document aside on a page without a canvas |
| `MAX_SPARE_CANVAS_FRAMES` | `2` | `mprev/utils/canvasSeat.ts` | frames that wait for the canvas |

Pool and scheduling numbers: `DEFAULT_MAX_FRAMES = 8`, `DEFAULT_MAX_PARKED = 3`, `BUSY_RELEASE_TIMEOUT_MS = 2000` (`framePool.ts`); boots go through the review scheduler, `MAX_CONCURRENT_PREVIEWS = 3` (`review/previewScheduler.ts`); `PLAY_TURN_LIMIT_MS = 10_000`, `PLAY_TURN_WAITING_LIMIT = 8` (`pm/frames.ts`). These are defaults chosen in the prototype, not measured limits.

### Measured

On the prototype rebased onto `next` at `a16910194d04`. The runs were not recorded against a commit, so it is not known whether they include the last commit, `e516b97e4e89`; they were not repeated for this document.

- Full compile passes.
- Unit suites pass: channels, manager-api, manager/components, instrumenter, shared, preview-api, controls, renderers/react.
- The core type check is clean. Lint reports 0 errors.
- Chromium smokes pass, each run twice: canvas (85 checks), composed ref (105), pool (53), isolation (46), limits (26), promotion (58), review (15).
- Remount burst probe: 0 stories left unmounted, on the canvas and in pooled frames.

### Not verified

- Firefox was not run on the rebased prototype. An earlier stage saw, in Firefox 142, the first frame to play after a click type nothing.
- A full side-by-side against clean `next`.
- A production build after the latest changes.
- Everything the design sections mark UNVERIFIED and the prototype does not build.

### The remount bug on `next`, fixed upstream

Building the pool surfaced a bug that is not the prototype's. A pool makes bursts of remounts routine. Under overlapping `FORCE_REMOUNT`s, `next` left the canvas blank: overlapping renderer teardowns led to overlapping React `act()` scopes.

- Measured on `next` at `013902790bd4` with a browser probe: the story was left unmounted in 115 of 300 rounds per story, with "overlapping act() calls" warnings.
- Fixed by merged PR storybookjs/storybook#37871 (the base of this branch). The same probe then shows 0 unmounted in 1000 rounds.
- The prototype carries no fix of its own. Its remaining delta in `pw/render/StoryRender.ts` has three parts: the play-turn lines, `remountPromise`, and one `checkIfAborted` call in `render()`. The last two keep the manager's count of open renders for a frame correct.
  - `remountPromise`: remounts that share a teardown share one render. Without it a superseded render emits `loading` with no end phase, the count never returns to zero, and the pool cannot park the frame.
  - `checkIfAborted` after `cancelRender()` on a forced remount: a cycle that a remount replaces while it completes reports `aborted`. The commit (`e516b97e4e89`) reports that without it the manager kept seven renders open after a burst of remounts 25 ms apart, and a story change on that frame took about four seconds instead of 130 ms. Those figures are from the commit message and were not re-run for this document.
- In `pw/PreviewWithSelection.tsx`, `onUnselectStory` (a spare frame) tears down the mounted render as well as the current one.

### Limits that remain, and why

| Limit | Why this design cannot remove it |
| --- | --- |
| No `Element.prototype.moveBefore`: the pool uses `layer` placement (one positioned layer, frames clipped with `clip-path`), and the canvas cannot adopt a warm frame | Removing and re-inserting an iframe loads its document again. `moveBefore` is the only DOM operation that moves it and keeps the document. The code feature-detects (`canMoveFrames`). Reported missing in Safari and in Firefox before 144; the versions were not checked here |
| A React keyed reorder of an ancestor reloads the frame | React reorders with `insertBefore`, which removes and re-inserts. The consumer's tree is outside the pool's control. Not covered by a test here |
| A hidden live document cannot be paused | The browser has no way to suspend one iframe of a page. A parked frame is hidden, inert and told to unmount its story (`UNSELECT_STORY`), and `maxParked` caps how many stay warm |
| No ref frame can become the canvas | The code excludes every frame with a `refId`. For a cross-origin ref this is final: the manager cannot read that document to check what it shows |
| An older published preview takes no play turns and cannot be parked | Both are preview code. A build without it plays at once and ignores `UNSELECT_STORY` |
| The review grid is not pooled | Not a limit of the design; the work is not done |

Known narrow race: an unselect is dropped if a remount starts between the manager's idle check and the park message. The preview ignores `UNSELECT_STORY` while its render is pending (`onUnselectStory`), and the manager has already recorded the frame as showing nothing (`unselect` in `storyInstance.ts`).

### Open decisions

1. Keep the canvas document alive across the settings and review pages (`CANVAS_KEEPS_ITS_FRAME`, off).
2. One pool with one cap, or one pool per surface (today: one per `PreviewFrameSurface`).
3. Whether globals that only a ref declares appear in the toolbar (today: no).
4. Play-turn rules: the 10 second limit, that it passes the turn on without stopping the play, and that the canvas is exempt.

---

## 1. Overview

The manager hosts more than one preview iframe in three ways today (composition, review thumbnails, the manager-docs prototype), each with its own identity scheme. This proposal replaces them with one primitive:

> A **preview instance** is an iframe the manager rendered and registered. The manager owns its identity. Messages are posted to that one window, and the sender of an inbound message is resolved from `event.source`. An unchanged preview can be hosted this way without knowing about it. Play turns and parking a spare frame need preview code (section 6).

The proposal takes the registry-based transport as its spine, delivers it in small steps, and applies the security rules that survived review. Three choices shape everything else:

1. **Isolation is a routing decision, not a filter.** A secondary instance's events never reach the manager's global channel. They go to that instance's own channel. No core handler then needs an "is this the main canvas?" guard, and no unaware addon can mix instances.
2. **Focus is derived, never free.** The existing manager API means "the active primary", which is the frame the route selects, exactly as `FramesRenderer` picks it today (`mprev/FramesRenderer.tsx:13-19`). Secondary instances are reached only through an explicit scope.
3. **The manager holds pending intent; the preview reports state.** Commands are sent once per pending change when a named gate opens. Nothing state-bearing is queued as a raw event, and a preview-originated change is adopted, not reverted.

Corrections to the draft RFC that come out of the code:

- **Ref controls are not addressed today.** `updateStoryArgs` and `resetStoryArgs` emit on the raw channel with a bare `refId` (`mapi/stories.ts:798-813`). The transport compares against the iframe DOM id (`pm/index.ts:211`), which is `storybook-ref-<id>` (`mprev/FramesRenderer.tsx:83`). The match fails and the send falls back to the active frame (`pm/index.ts:222`). The RFC sentence "controls and actions work because they already send with `target: refId`" should be removed.
- **Sibling `PRELOAD_ENTRIES` has the same bare `refId`, but a different consequence.** That emit only runs when `STORY_FINISHED` has `sourceType === 'local'` (`mapi/stories.ts:1255-1284`). For an ordinary ref the handler returns before emitting, so refs get no sibling preload at all. Only a ref on the host's own origin and base path reaches the bare-`refId` emit.
- **Instrumenter state does not have to move to the manager.** It only has to leave `window.parent` (section 7).
- **There are more than three multi-preview hosts.** Besides the three above:
  - Draft PR #36971, "Manager: A pool of previews that the story view and docs share", is open and based on `kasper/dev-server-cache-headers`, not `next` (gh).
  - The integration branch `kasper/live-editing` (PRs #38132 and #38139, merged there on 2026-12-08, gh) already rewrites the manager-side sender code and adds parent-only acceptance in the preview (branch). Section 4.7 lists the overlaps.
  - Two hosts on `next` whose parent is not a manager: the MCP addon's "preview stories" app, which renders one `iframe.html?id=` frame per story (`code/addons/mcp/src/tools/preview-stories/preview-stories-app-script.ts:141-160`, `:196-221`), and a docs-mode preview hosting nested story iframes for non-inline stories (`code/addons/docs/src/blocks/components/Story.tsx:97-106`).
- **"Proposed several times"** for a multi-story canvas has no support in public GitHub history (map). Reword around #18569/#25350 and #30454.

---

## 2. Design principles

1. **Manager-assigned identity.** Identity is the iframe element the manager rendered. It is never a URL and never something the preview says about itself. Prototype: the manager still assigns identity and routes by `event.source`. The preview now reads a marker the manager set: a window name that starts with `storybook-instance-` (`isPreviewInstanceWindow`) makes it ask for play turns and obey `UNSELECT_STORY`, and the instrumenter reads `frameElement.id`. The manager trusts neither for routing.
2. **No cooperation required.** An unmodified, older, cross-origin ref keeps working with only what it does today: post `{key, event, refId}` to `window.parent` (`pm/index.ts:160-169`, `:225-228`) and obey what reaches its window. Prototype: holds for hosting and addressing; play turns and parking are the exceptions.
3. **The manager accepts no more than today.** The sender rule from PR #36726 stays: a frame the manager rendered, matched by `event.source`, plus the origin check in dev (`pm/index.ts:333-359`). No new attribute widens the allow-list, and the registration functions are not reachable from addon code (section 4.2). Today the rule is a convention too: any manager addon can add `data-is-storybook` to an iframe. Prototype: the last point is not met. The registry sits on `globalThis` under `Symbol.for('storybook.channels.preview-frames')` and exposes register, send and broadcast, so any manager code can reach it. `pm/frames.ts` is not exported from `channels/index.ts`.
4. **The wire envelope does not change.** No new envelope field. New information is stamped by the manager on receipt. Prototype: holds. `instanceId` is stamped on receipt for instance frames and removed from the events of every other frame.
5. **Existing addresses keep resolving.** `storybook-preview-iframe`, `storybook-ref-<id>`, a bare `refId`, `storybook_internal`, and no target at all.
6. **Unaware addons see exactly today's population of events and state.** New surfaces are opt-in. The reverse direction has a stated limit: an untargeted manager emit reaches the active primary only, so an addon that syncs preview state through its own events does not reach secondary instances (section 4.4).
7. **Cooperation is additive and acknowledged.** A capability counts only after the preview has confirmed it can hear the manager.
8. **No addon is named in core, and no core path exists without a monorepo caller.** Thumbnails are the second consumer. That holds only with the frame contract in section 9.2; the first draft's contract could not carry them. Prototype: the second half is not met yet. `<Story>` has no caller in core, only the demo page in `code/.storybook`. Thumbnails use the registry, not the component.
9. **Per-instance data stays out of the flat manager store** unless it is low-frequency. Every `store.setState` runs a deep compare of the whole state (`manager-api/root.tsx:240-244`).
10. **Tests before transport changes.** Composition has thin coverage, has no e2e spec at all (section 12), and regressed once via #33416 (map).
11. **Input from a foreign frame is data.** It is parsed with stricter options, validated before it is stored, and never rendered as a React node (section 4.7).

---

## 3. Core model

> **Prototype status.** The model below is the design. The prototype's model is smaller (`pm/frames.ts`, `channels/types.ts`, `manager/components/story/storyInstance.ts`):
>
> - `PreviewFrameKind = 'main' | 'ref' | 'instance'` (no `legacy`). `PreviewFrameMode = 'live' | 'muted'`. `PreviewFrameRecord = { id, element, kind, mode, refId? }`. There is no `trust`, `routing`, `aliases`, `assignedUrl`, `originPolicy`, `expectedOrigin`, `sourceUrl`, `document` or `outbox` field. Routing is derived: kind `instance` is scoped (`isScopedPreviewFrame`).
> - The registry is a `Map` keyed by id. Instance ids are `storybook-instance-<counter>` (`createPreviewFrameId`), not `ownerId--key`.
> - `ChannelEvent` gained `instanceId` only. There is no `via`.
> - There is no `PreviewCapability`, `DegradedReason` or `PreviewInstanceSnapshot`, and no handshake. What a `<Story>` reports is `StoryInstanceState`, with status `'booting' | 'prepared' | 'rendered' | 'error'`.
> - Reserved names: nothing warns. In `api.emit` a ref whose id is an instance id wins over the instance (`mapi/channel.ts`), the opposite of "an exact instance id wins".
> - Ref globals are not four keys on `refs[id]`. They are in a module-local `Map` in `mapi/globals.ts` (`refFrames`), see 5.3.
> - There is no tenancy counter. A pooled frame is given another story with `StoryInstance.setStory` and brought to the wanted state by convergence steps (5.5).

```ts
/** Existing DOM ids are instance ids. New instances get a prefixed id. */
type PreviewInstanceId =
  | 'storybook-preview-iframe'       // main canvas (mprev/FramesRenderer.tsx:70)
  | `storybook-ref-${string}`        // one per composed ref (mprev/FramesRenderer.tsx:83)
  | `storybook-instance-${string}`;  // `${ownerId}--${encodeURIComponent(key)}`

type InstanceKind = 'main' | 'ref' | 'instance' | 'legacy'; // legacy: unregistered iframe[data-is-storybook]
type TrustClass = 'host' | 'foreign';                       // every ref is foreign, same-origin ones included
type InstanceMode = 'live' | 'muted';                       // 'held' is reserved for the frame pool
type Routing = 'main' | 'scoped';                           // main: events reach the global channel

/** Transport-side record. Lives in the channel module, never in React state. */
interface FrameRecord {
  id: PreviewInstanceId;
  aliases: string[];                 // bare refId; 'storybook_internal' for the main canvas
  element: HTMLIFrameElement;        // identity
  kind: InstanceKind;
  trust: TrustClass;
  refId?: string;                    // the manager's value; replaces the envelope's
  mode: InstanceMode;
  routing: Routing;
  assignedUrl: string;               // what the manager put in src
  originPolicy: 'pin' | 'any';       // per record; replaces tests on the DOM id prefix
  expectedOrigin: string | '*';      // from assignedUrl; '*' when src is missing and the page origin is opaque
  sourceUrl: string;                 // protocol//host/pathname, the shape event.source has today
  document: {
    seq: number;                     // manager-only counter; never sent to the preview
    peers: Set<string>;              // event.from ids seen for the current document
    phase: 'settled' | 'expecting-load' | 'expecting-peer';
    tentative: boolean;              // bump caused only by a never-seen `from`, not yet confirmed by `load`
    link: 'created' | 'connected' | 'reloading';
  };
  outbox: Array<{ event: ChannelEvent; options?: unknown }>;  // bounded; commands only
}

/** Inbound stamps become typed. source and refId keep today's meaning. */
interface ChannelEvent {
  type: string;
  from: string;
  args: any[];
  source?: string;                   // URL string (pm/index.ts:406-407)
  refId?: string;
  instanceId?: PreviewInstanceId;    // NEW, resolved from event.source
  via?: 'frame' | 'websocket';       // NEW, names the transport; absent for manager-local emits
}

/** State every preview has. */
interface PreviewGlobalsState {
  globals: Globals;
  userGlobals: Globals;
  storyGlobals: Globals;
  globalTypes: GlobalTypes;          // sanitised to plain data when the sender is foreign
}

type PreviewCapability =
  | 'select' | 'args' | 'globals' | 'remount'   // baseline: every preview that speaks today's events
  | 'embed' | 'freeze' | 'autoplay-off'         // URL contracts, decided by the preview at first render
  | 'content-size'                              // reports its content size (embed-only on next)
  | 'await-state'                               // holds first render for one state message
  | 'state-replace'                             // atomic retarget with a barrier
  | 'reload-notice'                             // announces the debugger's reload
  | 'play-control';                             // reserved; separate proposal

type DegradedReason =
  | 'legacy-preview' | 'unreachable' | 'timeout'
  | 'not-declared'      // a global key the preview does not declare
  | 'story-override'    // a global the story pins at parameters level
  | 'rejected'          // args the preview changed or dropped on validation
  | 'not-writable'      // a ref that never echoes a write
  | 'resource-limit';   // held back by the live-instance ceiling

/** Secondary instances only. Held in a per-instance external store, not in manager state. */
interface PreviewInstanceSnapshot {
  id: PreviewInstanceId;
  ownerId: string;
  refId?: string;
  mode: InstanceMode;
  readiness: 'created' | 'connected' | 'initialized' | 'error';
  tenancy: number;                              // +1 on every setStory; keys per-tenant addon state
  capabilities: PreviewCapability[];            // effective, i.e. acknowledged
  degraded: Array<{ what: PreviewCapability | 'reachability' | `global:${string}` | `arg:${string}`; reason: DegradedReason }>;
  selection: { storyId: StoryId; viewMode: 'story' | 'docs' };   // what the owner asked for
  pending: { args?: Args; globals?: Globals };                   // owner writes not yet confirmed
  reported: PreviewGlobalsState & {
    selection?: { storyId: StoryId; viewMode: 'story' | 'docs' };
    /** Keyed by story, because a docs-mode instance prepares several stories. */
    stories: Record<StoryId, Pick<API_StoryEntry, 'args' | 'initialArgs' | 'argTypes' | 'parameters' | 'prepared'>>;
    render?: { storyId: StoryId; phase: string };
    contentSize?: { width: number; height: number };
  };
}
```

Readiness has one meaning, the one `previewInitialized` has today. `'initialized'` is set on `CURRENT_STORY_WAS_SET`, and `'error'` on `CONFIG_ERROR` or `STORY_MISSING`; those are the three events that set `previewInitialized` for the host and per ref (`mapi/stories.ts:946-952`, `:1220-1223`, `:1333-1341`). The `PREVIEW_INITIALIZED` event exists (`pw/Preview.tsx:138`, `core-events/index.ts:62`) but is only used by the checklist (`manager/components/sidebar/useChecklist.ts:235`) and plays no part here. The handshake's third message is named `PREVIEW_HELLO_ACK` (section 6.2) so that there is no third "ready" signal.

Reserved names. Ref ids are the user's config keys, lowercased and otherwise unchecked (`core-server/utils/get-refs-from-config.ts:33`, `common/utils/get-storybook-refs.ts:37`, `:109`). A ref keyed `storybook-instance-x`, `storybook-ref-x`, `storybook_internal` or `storybook-preview-iframe` would shadow another address. Ref registration warns on those in 11.x and rejects them in 12.0. Until then the tiebreak is: an exact instance id wins over an alias.

Where state lives:

| Data | Main canvas | Ref | Secondary instance |
| --- | --- | --- | --- |
| Selection | `state.storyId/refId/viewMode`, route-derived (`manager-api/root.tsx:219-238`) | same route tuple | `selection` / `reported.selection` |
| Args, argTypes, parameters | `index[storyId]` (`mapi/stories.ts:857-878`) | `refs[id].index` + `storyUpdates` | `reported.stories[storyId]` |
| Globals and `globalTypes` | top-level state (`mapi/globals.ts:79-84`) | **new:** four optional keys on `refs[id]` | `reported` |
| Readiness | `state.previewInitialized` | `refs[id].previewInitialized` | `readiness` |

Presets, not types:

| Preset | kind | trust | mode | routing |
| --- | --- | --- | --- | --- |
| Main canvas | main | host | live | main |
| Ref frame | ref | foreign | live | main |
| Review thumbnail | instance | host | muted | scoped |
| Docs or canvas frame | instance | host (or foreign for a ref story) | live | scoped |

**An instance is a seat: one frame.** This is a decision; the first draft said it in section 3 and contradicted it in section 10.

- The `key` names the seat (`seat-3`, or a grid cell), not the content. A consumer that pools frames (manager-docs seats many story occurrences on few frames, spike:`code/addons/manager-docs/src/runtime/iframe-pool.ts`) keeps the state of unseated occurrences itself and passes it to `setStory` when it seats one.
- Core holds state for the seat only. `setStory` increments `tenancy`, and everything keyed by the instance that describes its content (scoped addon state, the interactions session, the actions list, `pending`, `degraded`) is reset.
- An occurrence without a seat has no instance. For its toolbar, `PreviewInstanceScope` also accepts a frameless source that the owner supplies (section 9.3). The spike renders a toolbar per occurrence and writes globals into its page model before any frame exists (spike:`code/addons/manager-docs/src/manager/ManagerDocsView.tsx`, `ManagerDocsCanvas.tsx`), so this is needed.
- Rejected alternative: instance = occurrence with attach and detach. It would make core hold state for content that has no frame, and it breaks the one-to-one mapping between registry records and elements that thumbnails and the frame pool rely on.

---

## 4. Identity and transport

### 4.1 What is wrong today

- The sender is found by two DOM scans per message: `querySelectorAll('iframe')` for the allow-list (`pm/index.ts:337-341`) and `querySelectorAll('iframe[data-is-storybook]')` for attribution (`pm/getEventSourceUrl.ts:24-26`).
- For same-origin frames the URL match wins; window identity is only reached when `location` access throws (`pm/getEventSourceUrl.ts:29-41`). Two local frames without `refId` give "found multiple candidates" and the event is dropped (`pm/getEventSourceUrl.ts:66-71`, `pm/index.ts:409-415`).
- `event.refId` is copied from the envelope the sender wrote (`pm/index.ts:389`, `:402-404`), and `getEventMetadata` prefers it (`manager-api/lib/events.ts:22-26`). By reading, a ref can claim another ref's id.
- An unmatched or not-yet-loaded target silently becomes the active frame (`pm/index.ts:205-222`). Besides the ref-controls case, this can misdeliver: `updateGlobals` targets `storybook-preview-iframe` (`mapi/globals.ts:68-76`), and if that frame is not loaded while a ref is active the message goes to the ref.
- A buffered event loses its options, so its target (`pm/index.ts:194-200`; `BufferedEvent` has no options field, `channels/types.ts:5-9`). The buffer is unbounded (`pm/index.ts:171-175`).
- There are two flush paths. Every accepted inbound message on the manager flushes the whole shared buffer (`pm/index.ts:429-431`). Separately, `setHandler` wraps the handler and flushes on the first handled inbound event if `#storybook-preview-iframe` exists (`pm/index.ts:109-118`, `:283-298`). That second path is hard-wired to the main canvas DOM id and also runs on the preview side.
- The manager parses every envelope with telejson and only `CHANNEL_OPTIONS` (`pm/index.ts:389-390`), whoever sent it.

### 4.2 The registry

> **Prototype status.** The module exists, with a different surface.
>
> - Exports of `pm/frames.ts`: `createPreviewFrameId`, `registerPreviewFrame(element, { id, kind, mode, refId? })`, `unregisterPreviewFrame`, `getPreviewFrame`, `listPreviewFrames`, `getPreviewFrameByWindow`, `isRetiredPreviewFrameWindow`, `subscribeToPreviewFrame`, `deliverToPreviewFrame`, `setPreviewFrameSender`, `hasPreviewFrameSender`, `sendToPreviewFrame`, `broadcastToPreviewFrames`, `createInstanceChannel`. There is no `updatePreviewFrame`, `setDefaultRecipient`, `setInstanceHandler` or `onDocumentChange`.
> - One registry per realm is settled: it is one object on `globalThis` under `Symbol.for('storybook.channels.preview-frames')`. The same choice makes it reachable from addon code, so the export rule below is not met.
> - Idempotence per `MessageEvent` exists (a `WeakSet` of delivered messages).
> - Core's `IFrame` registers in a layout effect keyed on `id`, not in a ref callback, and does not track `src` (`mprev/Iframe.tsx`). The main frame goes through `mountCanvasSeat`; other canvas frames through `getCanvasFrameInit`, which derives the kind from the id string.
> - The default recipient is still chosen from the DOM (`[data-is-storybook="true"]`), and the transport still reads `data-is-storybook` for registered canvas and ref frames.
> - Live instance frames carry `id` and `name` equal to the instance id; muted ones (thumbnails, a static `<Story>`) carry the id only. Pooled frames also carry `data-preview-frame` and `data-frame-state` (`frameHost.ts`). There is no `data-storybook-instance` attribute. Registering an element that has `data-is-storybook` as an instance throws.
> - Legacy adoption is the unchanged DOM path, with no deprecation warning.

New module `channels/postmessage/frames.ts`, a manager-realm singleton.

```ts
registerPreviewFrame(element: HTMLIFrameElement, init: {
  id: PreviewInstanceId; aliases?: string[]; kind: InstanceKind; trust: TrustClass;
  refId?: string; mode: InstanceMode; routing: Routing; assignedUrl: string;
}): () => void;
updatePreviewFrame(id: PreviewInstanceId, patch: { assignedUrl?: string; mode?: InstanceMode }): void;
setDefaultRecipient(id: PreviewInstanceId | null): void;
setInstanceHandler(id: PreviewInstanceId, handler: ChannelHandler | null): void;
onDocumentChange(listener: (record: FrameRecord) => void): () => void;
```

**Export surface.** `storybook/internal/channels` is a globalised manager package handed to every addon at runtime (`manager/globals/globals.ts:19`, `manager/globals/runtime.ts:7`, `:43`), and `createBrowserChannel` is exposed too (`manager/globals/exports.ts:440`). So:

- `registerPreviewFrame`, `updatePreviewFrame` and `setDefaultRecipient` are **not** part of that package's exports. Core reaches them through a non-globalised internal module (or through the transport instance held by `manager/runtime.tsx:34`). Otherwise any manager addon could register an element with `trust: 'host'` and any URL.
- A second manager-realm `PostMessageTransport` can exist, because addons can call `createBrowserChannel`. Registry side effects (document tracking, outbox flush) are therefore idempotent per `MessageEvent` (a `WeakSet` of handled events).
- The same globalisation settles, for addons, the question whether the registry is one instance. UNVERIFIED: that core manager code and the globals runtime share one copy of the module in the built bundle. (The prototype does not depend on it: the registry is one object on `globalThis`.)

**Registration and the default recipient.**

- Core's `IFrame` (`mprev/Iframe.tsx:29-47`) registers in a ref callback and updates the record when `src` changes.
- `ZoomIFrame.shouldComponentUpdate` flips `data-is-storybook` imperatively during the render phase and blocks every re-render of the iframe unless `src` changes (`components/components/Zoom/ZoomIFrame.tsx:21-36`). Two consequences. Props other than `src` never reach the element after mount, so a mode change goes through `updatePreviewFrame`, not through props. And the active frame switches before any effect runs today.
- `FramesRenderer`, which is not blocked by that `shouldComponentUpdate`, sets the default recipient in a layout effect from the same `active` value, and clears it (`setDefaultRecipient(null)`) in the effect's cleanup. A layout effect is later than today's render-phase flip but earlier than the passive effect that emits `SET_CURRENT_STORY` (`mprev/Preview.tsx:60-78`). Between render and commit the attribute and the registry disagree; nothing reads both.

**DOM contract.**

- `data-is-storybook` and `data-is-loaded` stay on main and ref frames as output for CSS (`mprev/FramesRenderer.tsx:44-51`), `ZoomIFrame`, e2e and addon selectors. The transport stops reading them for registered frames.
- An instance frame must **not** carry `data-is-storybook`. If it did, that CSS would hide or show it, and addon code that selects `[data-is-storybook="true"]` or `#storybook-preview-iframe` to find "the preview" would pick the wrong frame. Instance frames carry `data-storybook-instance="<id>"` as output only.

**Legacy adoption, both directions.** A custom canvas supplied through `provider.renderPreview` replaces `FramesRenderer` (`mprev/Preview.tsx:27`, `:173-174`; `mapi/provider.ts:6-11`). If it renders its own `iframe[data-is-storybook="true"]`, today it is both heard and sent to, because the transport selects recipients from the DOM (`pm/index.ts:233-244`).

- Inbound: an unregistered `iframe[data-is-storybook]` is accepted as today: same allow rule, same attribution through `getEventSourceUrl`, delivery to the global channel.
- Outbound: while no registered default recipient exists, unregistered `iframe[data-is-storybook="true"]` elements are the default recipients, as today.
- Both get a one-time deprecation warning. Removal of both is a 12.0 item.
- A canvas that renders no connected frame at all gets nothing, and untargeted preview commands are dropped (section 4.4).

Addons never register an element or a URL. They get a frame only through the API in section 9, whose `src` core computes from `(storyId, refId)`. The set of origins that can speak on the channel stays {own origin, configured ref origins}.

### 4.3 Inbound path (manager), in order

> **Prototype status.** The prototype implements a shorter path and none of the bus-hygiene rules. Actual order in `handleEvent` (`pm/index.ts`):
>
> 1. `getPreviewFrameByWindow(event.source)`: a scan over the records. There is no `WeakMap` cache.
> 2. A scoped (`instance`) record: dropped if muted or off its assigned origin; parsed with `allowSymbol: false`; stamped with `instanceId` and `source`; delivered to that frame's subscribers only.
> 3. A window of an instance frame that was unregistered (a retired window) is dropped silently.
> 4. A registered main or ref frame that still has `data-is-storybook`: accepted under `insecureIframeMessaging` or on its assigned origin. Everything else takes the old `isAllowedSender` DOM path.
> 5. Main and ref frames are parsed with plain `CHANNEL_OPTIONS`. So "foreign records parse with `allowSymbol: false`" is not what is built: the strict parse applies to instance frames of any origin and not to ref canvas frames.
> 6. For a registered ref frame `refId` comes from the record, whatever the message states. There is no dev warning on a mismatch.
> 7. Main-frame events are also delivered to the subscribers of the main frame id. Play-turn events from it stop there and never reach the global channel.
>
> Not built: raw `iframe.resize` handling in the registry (the review grid still matches it itself), document tracking in the transport, the namespace drops (`UNIVERSAL_STORE:*`, `services:*`), the sender-role gate, the `NAVIGATE_URL` guard, the `via` stamp. The thumbnail branch is removed, as step 4 below says.

1. **Dedupe.** If this `MessageEvent` was already handled by another transport instance, skip registry side effects.
2. **Record.** `record = registry.bySource(rawEvent.source)`: compare `record.element.contentWindow === rawEvent.source` over the records, with a `WeakMap<Window, FrameRecord>` cache validated on hit. No DOM query on the hot path.
3. **Raw size messages.** A non-channel `iframe.resize` message from a registered frame feeds `reported.contentSize` after validation (finite numbers, capped). This works for muted frames, because it is not a channel envelope (section 9.2).
4. **Muted.** `record.mode === 'muted'`: return before parsing, without a warning. This replaces the `data-is-storybook-thumbnail` branch (`pm/index.ts:360-362`).
5. **No record.** Legacy adoption if the frame carries `data-is-storybook`. Otherwise drop, with today's warn-once (`pm/index.ts:362-369`). The fallback DOM scan runs only when the payload looks like a channel message, as the warning already tests (`pm/index.ts:374-375`).
6. **`insecureIframeMessaging`, stated exactly.** In the manager the flag disables origin pinning (step 7) and the pinned `targetOrigin` on send. Nothing else. Steps 4 and 5 run under the flag too.
   - Today the flag makes `isAllowedSender` return true (`pm/index.ts:300-303`), and the only remaining filter is that `getEventSourceUrl` must resolve a frame (`pm/index.ts:406-415`). That accidental filter keeps a cross-origin embedding page out. By reading, it lets in a same-origin window whose pathname equals a Storybook frame's, which includes a thumbnail's events attributed to the main preview (`pm/getEventSourceUrl.ts:12-14`, `:29-34`).
   - A literal "skip sender checks" on top of the registry would admit unregistered windows that are dropped today. The rule above admits fewer senders than today, which is a behaviour change to document: the docs describe the flag as one that "turns these checks off" (`docs/api/main-config/main-config-security.mdx:28`).
7. **Origin.** When `record.originPolicy === 'pin'`: require `expectedOrigin === '*'` or `rawEvent.origin === expectedOrigin` (same rule as `pm/index.ts:346-347`). The origin is stored at assignment. On a mismatch the `src` attribute is re-read once before rejecting, so a frame whose `src` was changed outside React is not locked out. The reason for the check stays: `event.source` survives navigation (`pm/index.ts:333-335`).
8. **Parse, by trust.** Host-trust records parse as today. Foreign records parse with `allowSymbol: false` at least. telejson's defaults revive `_gsymbol_x` into `Symbol.for(x)` (telejson 9.0.0, read from the package archive by the security review), which lets a ref deliver an object that React treats as an element. Prototype 2 decides whether `allowRegExp`, `allowError` and `allowDate` are also turned off for foreign records. Only envelopes with `key === KEY` count from here on.
9. **Stamp from the record:** `event.instanceId`, `event.refId` (a mismatch with the envelope's value warns once in dev), `event.source = record.sourceUrl`, `event.via = 'frame'`. `event.source` stays a URL string, so `getSourceType` (`mapi/refs.ts:72-86`) keeps working.
10. **Document tracking** (4.5). The first accepted envelope of a document sets `link = 'connected'`, flushes that record's outbox and replays page-wide state (4.4).
11. **Bus hygiene** (table below).
12. **Deliver.** `routing === 'scoped'` goes to the instance handler only. `routing === 'main'` goes to the global channel handler as today (`pm/index.ts:433`).

Bus hygiene has three parts.

**(a) Namespaces, by kind.**

| Sender | Dropped |
| --- | --- |
| main | nothing |
| ref | `UNIVERSAL_STORE:*`, `services:*`; `PREVIEW_KEYDOWN` unless the ref is the default recipient |
| instance (scoped) | nothing reaches the global channel at all |
| legacy | nothing |

**(b) Sender role, for the closed set of core events.** The dev server already drops a websocket event whose declared page is not the event's sender (`core-server/utils/get-server-channel.ts:152-169`, with `core-server/utils/event-senders.ts:8-74`). The browser transport gets the same rule for frames:

- For any event with `via: 'frame'`, a core event whose `CORE_EVENT_SENDERS` entry is `'server'` is dropped. So is a transport-local event. `CHANNEL_WS_DISCONNECT` is the one known member: the table marks it `'any'` (`event-senders.ts:9`) because the websocket transport synthesises it locally on each page (`channels/websocket/index.ts:73-79`), so the role gate alone would let a forged one through. It never legitimately crosses postMessage.
- A core event whose entry is `'manager'` is dropped from foreign-trust senders. From host-trust senders (main, legacy) it produces a dev warning in 11.x and is dropped in 12.0. UNVERIFIED: that no first-party preview code emits a manager-only core event that the manager relies on receiving. In dev the server already ignores those on the websocket leg.
- Unknown (addon) types and `'any'`/`'preview'` types pass. Third-party events are unaffected.
- The table moves out of `core-server` so the browser transport can import it.

Why this matters: manager handlers for server events have no sender check. A forged `CHANNEL_WS_DISCONNECT` with `wasOpen: true` shows "Connection lost" and starts `watchForServerRestart`, which reloads the manager when the server answers (`manager/runtime.tsx:54-75`); by reading, a ref could repeat that after every reload. `STORY_INDEX_INVALIDATED` forces index refetches (`mapi/stories.ts:1402`), `RESULT_WHATS_NEW_DATA` feeds the what's-new state (`mapi/whatsnew.tsx:87-93`), and `SAVE_STORY_RESPONSE` reaches the Controls save handler (`controls/manager.tsx:140`).

**(c) `NAVIGATE_URL`.** It is kept from refs, because docs blocks in the preview emit it for anchors and table-of-contents clicks (`code/addons/docs/src/blocks/blocks/mdx.tsx:64`, `code/addons/docs/src/blocks/components/TableOfContents.tsx:194`). But the manager handler navigates to any URL it is given, with the sender's options and no sender check (`mapi/url.ts:348-350`, `:404-406`). Only the preview-side listener restricts to `#` (`pw/PreviewWithSelection.tsx:152-159`). So for foreign-trust senders the transport accepts only a string starting with `#` and discards the options argument. The main canvas is unchanged.

The `services:*` and `UNIVERSAL_STORE:*` drop for refs is a security fix and is **not** gated on a compatibility prototype. On `next` the manager's open-service hub re-emits installed sync replies and entries on the channel (`shared/open-service/service-transport.ts:285-287`, `:311-312`), which also go out on the dev websocket, and that file has no `refId` check. If prototype 2 finds a same-version host and ref pair that depends on the exchange, it becomes a documented break.

What a ref can still do after this: send `SHARED_STATE_*-client-<id>` and overwrite a host addon's shared state (`manager-api/root.tsx:429-432`), and send `SELECT_STORY`. `SET_CONFIG` is closed by the role gate. See open question 10.

### 4.4 Outbound path (manager)

> **Prototype status.** Per-record outboxes, gates, alias resolution in the transport and the staged unknown-target rules are not built. Actual send (`pm/index.ts`):
>
> - A target that is a registered instance frame is posted to that window only, with the pinned origin in dev. If the frame has no window, or is still on the initial blank document, the message is dropped, not queued.
> - A `storybook-instance-*` target with no record is dropped silently.
> - Everything else takes the old `getFrames` path, with the shared buffer and its fallback to the active frame.
> - `api.emit` lets the instance prefix through, as this section asks, unless a ref has that very id (`mapi/channel.ts`).
> - Page-wide state: `MANAGER_INERT_ATTRIBUTE_CHANGED` is also broadcast to every live instance frame (`manager/App.tsx`, `broadcastToPreviewFrames`). The registry replays nothing at connect; the `StoryInstance` re-sends it for a frame that boots or is taken over while the manager is inert.

Three delivery classes:

| Class | Rule | Core members |
| --- | --- | --- |
| Targeted | `options.target` resolves to one record | any event a caller targets |
| Default recipient | no target: the active primary | `SET_CURRENT_STORY`, `UPDATE_QUERY_PARAMS`, `PRELOAD_ENTRIES`, `NAVIGATE_URL`, `UPDATE_GLOBALS`, `UPDATE_STORY_ARGS`, `RESET_STORY_ARGS`, `ARGTYPES_INFO_REQUEST`, `FORCE_RE_RENDER`, `FORCE_REMOUNT`, and every addon event (preview listeners: `pw/PreviewWithSelection.tsx:146-149`, `pw/Preview.tsx:158-163`) |
| Page-wide manager state | posted to every live instance and replayed to an instance when it connects | `MANAGER_INERT_ATTRIBUTE_CHANGED` |

- The page-wide class is new. `MANAGER_INERT_ATTRIBUTE_CHANGED` is emitted untargeted whenever a manager focus trap opens (`manager/App.tsx:49-72`), and each preview sets `inert` on itself from it (`preview/runtime.ts:44-73`). With default-recipient delivery only, user components in secondary live instances could take focus while a manager modal is open, and an instance that connects while the trap is open would never learn of it. The payload is one boolean, so it goes to foreign instances too (an active ref receives it today).
- Manager and `'any'` rows of `CORE_EVENT_SENDERS` with no core preview listener (`SET_CONFIG`, `SET_FILTER`, `CHANNEL_CREATED`, the sidebar, what's-new, save, ghost-stories and open-in-editor requests, `SHARED_STATE_*`) keep going to the default recipient in 11.x. Posting them to no frame is a 12.0 cleanup that needs an audit of addon preview listeners; the listener search for this document covered core preview code only.
- **Accepted limit:** an addon that syncs preview state with its own untargeted events (a dark-mode switch, highlight, a custom remount) reaches the active primary only. Inside a scope its emits reach that instance. Globals-based addons reach instances through per-instance globals. An opt-in broadcast is open question 14.

Steps:

1. **Resolve the target**: exact instance id, then alias (`storybook_internal`, bare `refId`). An exact id wins over an alias.
2. **Known record, not connected**: put `{event, options}` in that record's outbox. Never deliver to another frame. The outbox is bounded (oldest dropped with a dev warning) and keeps only the latest `SET_CURRENT_STORY`. It is flushed when that record connects, and only then. A record in `link: 'reloading'` queues the same way.
3. **Known ref without a frame.** `FramesRenderer` creates a ref frame only for `auto-inject` refs or once the ref has been selected (`mprev/FramesRenderer.tsx:61-63`, `:76-85`). Hovering a row of such a ref emits `PRELOAD_ENTRIES` with `target: storybook-ref-<id>` (`manager/components/sidebar/Tree.tsx:563-568`). Targets are therefore resolved against configured refs as well as registered frames. For a configured ref without a frame the event is dropped silently, with no warning and no fallback. Today it is misdelivered to the active frame.
4. **Unknown target**: `storybook-instance-*` is dropped with a dev warning. Any other unknown target falls back to the default recipient with a dev warning in 11.x and is dropped in 12.0.
5. **No target**: the default recipient. With only the main canvas and refs this is the frame `[data-is-storybook="true"]` selects today (`pm/index.ts:233-244`).
6. **No registered default recipient**:
   - Before any primary has registered (startup): a bounded pre-registration buffer, moved into the default recipient's outbox when it registers. This keeps the startup handshake that the buffer provides today.
   - Unregistered `iframe[data-is-storybook="true"]` present: deliver to those (legacy outbound adoption, 11.x only).
   - Neither, after `FramesRenderer` has unmounted: untargeted preview commands are dropped, with one dev warning per event type. Nothing accumulates.
7. **Bus events without a target**: `UNIVERSAL_STORE:*` is posted to no frame (previews create no stores, `preview-api/index.ts:30-38`). `services:*` goes to the default recipient only when it has host trust, never to a ref.
8. Frames on `about:blank` are covered by the outbox, because they are not connected (`pm/index.ts:41-49`, `:181-183`).
9. Origin: `record.expectedOrigin` when the record's policy is `'pin'`, `'*'` otherwise (`pm/index.ts:94-97`, `:185`).

`api.emit` rewrites a target that is neither `storybook-preview-iframe` nor prefixed `storybook-ref-`: `storybook_internal` becomes `storybook-preview-iframe`, and anything else becomes `storybook-ref-<target>` (`mapi/channel.ts:62-73`). A `storybook-instance-*` target would become `storybook-ref-storybook-instance-*`, so `api.emit` must let that prefix through. The rest of the rewrite becomes redundant once the transport resolves aliases.

On the manager side the per-record outbox replaces both flush paths of 4.1. The `setHandler` flush stays for the preview side, where it guards the single parent window.

Readiness is not "the first message". A preview registers its listeners before it initializes (`pw/Preview.tsx:127-135`), and core annotations emit an open-service sync-request from `beforeAll` before the story store exists (`pw/Preview.tsx:167-173`; the transport's own comment names it as a first message, `pm/index.ts:426-428`). The gates are therefore per event class:

| Gate | Opens on | Safe to send |
| --- | --- | --- |
| connected | first accepted channel envelope of the current document | `SET_CURRENT_STORY` (stores the selection, then awaits init, `pw/PreviewWithSelection.tsx:291-293`), `UPDATE_GLOBALS` (awaits init, `pw/Preview.tsx:331-333`), `UPDATE_QUERY_PARAMS`, page-wide state, bus events |
| story prepared | `STORY_PREPARED` for that story id from that instance in the current document | `UPDATE_STORY_ARGS`, `RESET_STORY_ARGS` (`onUpdateArgs` throws before init, `pw/Preview.tsx:364-367`; `ArgsStore.update` throws for a story never loaded, `pstore/ArgsStore.ts:75-78`) |

Core never puts args or globals in the outbox. They are sent from `pending` when the gate opens (section 5.5). The outbox carries commands only.

### 4.5 Document tracking

> **Prototype status.** Not built in the transport. Document tracking exists only above it, in `manager/components/story/frameFacts.ts` (a documents counter, and the frame's `SET_GLOBALS` announcement).

Every `Channel` has a random sender id that travels as `event.from` (`channels/main.ts:25`, `:63`). A new `from` on the same window means a new document. This costs nothing and needs no cooperation. Combined with the element's `load` event it gives one bump per navigation:

| State | Signal | Result | `link` |
| --- | --- | --- | --- |
| settled | never-seen `from` | **tentative** bump; go to expecting-load | stays `connected` |
| settled | `load` | bump; go to expecting-peer | `created` (outbox queues) |
| expecting-load | `load` | confirm the bump; settled | `connected` |
| expecting-load | another never-seen `from` | add to peers (a document with two channels); no bump | unchanged |
| expecting-load | a `from` seen before the tentative bump | roll the bump back; settled | unchanged |
| expecting-peer | first envelope | absorb; settled | `connected`; flush outbox |
| expecting-peer | `load` | bump (another navigation) | `created` |

- The counter is manager-only and is **never echoed by the preview**. No event is dropped because of it.
- A bump is not free for a baseline preview, which the first draft claimed. The story-prepared gate is per document, so a bump closes it, and a preview whose story is already prepared does not emit `STORY_PREPARED` again: the same story and implementation yields `STORY_UNCHANGED` (`pw/PreviewWithSelection.tsx:457-468`). That is why a bump caused only by a never-seen `from` is tentative: reported state and gates are kept until `load` confirms it, and it is rolled back if a previously seen `from` speaks again.
- On `next` a preview document creates exactly one browser channel (`code/builders/builder-vite/src/codegen-set-addon-channel.ts:6`, `code/builders/builder-webpack5/templates/virtualModuleModernEntry.js:20`), so the risk is limited to older refs. UNVERIFIED: older refs create one `Channel` per preview document. Prototype 1 covers the two-channel case.
- Document tracking also carries reloads that nothing announces: a frozen frame reloads on every `STORY_HOT_UPDATED` (`pw/setupStoryFreezer.ts:317-324`), and the web-components renderer forces a page reload on every webpack `built` event (`code/renderers/web-components/src/index.ts:13-26`). `reload-notice` (section 6.2) covers only the debugger's reload.

### 4.6 Instance channel

A secondary instance gets a real `Channel` on the existing `ChannelTransport` seam (`channels/types.ts:13-16`):

```ts
// core-internal, manager realm
export function createInstanceChannel(id: PreviewInstanceId): Channel;
// transport.send       -> post to that one window (same origin rules)
// transport.setHandler -> registry.setInstanceHandler(id, handler)
```

- `emit` posts to that window only. Its local echo (`channels/main.ts:69-74`) stays inside this channel. Per-instance panel logic that listens for its own `FORCE_REMOUNT` works. Two page-level listeners are not reached, which is required: the story-id-matched `FORCE_REMOUNT` listener in `ct/renderLifecycle.ts:215-225`, and `mapi/url.ts:376`, an unconditional `SET_CURRENT_STORY` listener that rewrites the route's `args` param. An instance's `SET_CURRENT_STORY` echo must not reach the latter at all.
- `on` hears only that frame. Listeners get `this` with `source`, `refId` and `instanceId` (`channels/main.ts:141`).
- Being a real `Channel`, it has `last(eventName)` with its own cache (`channels/main.ts:84-85`, `:144`). The scope exposes it (section 9.3).
- **It has one transport, postMessage.** In dev every browser `Channel` has two transports and `emit` sends on both (`channels/main.ts:69-74`, `channels/index.ts:39-48`); the instance channel does not. The websocket leg is added by the scope layer in manager-api (section 9.3), not here.

The manager's `PostMessageTransport` is a local inside `createBrowserChannel` today (`channels/index.ts:38-50`), so this needs a new internal accessor and a per-id send method, plus an accessor for the websocket transport. It is not "just the existing seam".

Prototype: `createInstanceChannel(id)` exists and returns `{ channel, dispose }` (`pm/frames.ts`). No accessor was needed: the transport installs itself as the registry's sender in its constructor (`setPreviewFrameSender`). The websocket leg and the scope layer are not built at `e516b97e4e89` (for the scope in progress, see "Prototype status" after section 0).

### 4.7 Security summary

> **Prototype status.** The "After" column below is the target. In the prototype:
>
> - Built: sender by `event.source` for registered frames; ref identity from the registry for registered ref frames; `allowSymbol: false` for instance frames; muted thumbnails, also under `insecureIframeMessaging` (tests in `pm/index.test.ts`).
> - Not built: the origin stored at assignment (it is still read from `src` per message), the server-only and manager-only event gate, the `NAVIGATE_URL` restriction, the store and service drops, the keystroke rule, per-frame queueing, the drop of unregistered windows under `insecureIframeMessaging`.
> - Ref `globalTypes` are not stored and not rendered by the host toolbar, so the sanitiser does not exist and the prototype's globals rule does not need one. There is no `features` flag.

| Rule | Today | After |
| --- | --- | --- |
| Who may send to the manager | iframe with `data-is-storybook`, by `event.source` | registered frame, by `event.source`; adoption deprecated |
| Dev origin check | origin of the `src` attribute, re-read per message | origin stored at assignment, `'*'` fallback kept, re-read once on mismatch |
| Ref identity | envelope `refId`, self-declared | registry value |
| Parsing | telejson defaults for every sender | foreign senders: `allowSymbol: false` at least |
| Server-only and local-only core events from a frame | delivered | dropped |
| Manager-only core events from a frame | delivered | dropped from foreign frames; warned, then dropped in 12.0, from host frames |
| `NAVIGATE_URL` from a ref | any URL, sender's options | `#` strings only, no options |
| Thumbnails under `insecureIframeMessaging` | accepted (by reading) | stay muted |
| Unregistered windows under `insecureIframeMessaging` | accepted when a same-origin frame URL matches (by reading) | dropped |
| Host store traffic to an active ref | posted (`pm/index.ts:233-244`) | never |
| Ref store and service traffic to the host | accepted; the manager hub relays | dropped |
| Keystrokes from a hidden ref | accepted (`mapi/shortcuts.ts:597`) | active ref only |
| Unready or unknown target | delivered to the active frame | queued per frame, or dropped (staged) |
| Ref `globalTypes` in the host toolbar | not shown | shown after sanitising (below) |
| Built Storybooks | no origin check, `'*'` on send | per-record policy; unchanged on `next`'s rules |

**The `globalTypes` sink.** With ref globals enabled, the ref's `globalTypes` are rendered by the host toolbar. This is not safe as plain "untrusted titles":

- The toolbar renders `title`, `item.title` and `item.right` as React children (`toolbar/components/ToolbarMenuSelect.tsx:75-76`, `:141`). With telejson's symbol revival a ref can deliver a forged React element with `dangerouslySetInnerHTML`. By reading, that is script execution in the manager origin, which in dev holds the websocket token. Not executed.
- `globalTypes[x].toolbar.shortcuts` are passed to `api.setAddonShortcut` (`toolbar/utils/register-shortcuts.ts:12-38`), which persists the binding (`mapi/shortcuts.ts:254-258`, `:268-283`). A ref could bind keys in the host, and when host and ref define the same global with different keys, each switch would rewrite a stored binding.

Rules, all preconditions of PR 2.1 even behind the flag:

1. Foreign envelopes are parsed with `allowSymbol: false` (PR 1.1).
2. Ref `globalTypes` are validated to plain data before they are stored: strings, numbers, booleans, and arrays and objects of those. `right`, and any title that is not a string, is discarded.
3. `toolbar.shortcuts` from a ref are ignored.
4. Both cases are tests in PR 2.1.

UNVERIFIED: whether ref-supplied `argTypes` and `parameters` from `STORY_PREPARED` reach a similar sink today. Rule 1 narrows it regardless. See open question 2.

**Integration branch `kasper/live-editing`** (branch). Its transport keys its rules on the DOM id prefix `storybook-ref-`, exported as `REF_FRAME_ID_PREFIX`:

- It pins origin for every non-ref frame in built Storybooks too; only frames whose id starts with the prefix keep `'*'`, because a ref URL may redirect. A `storybook-instance-*` frame showing a ref story would be pinned and a redirecting ref would go silent.
- It deletes the envelope `refId` and stamps `refId` only for prefixed frame ids, so a foreign instance would be stamped as local.
- Its open-service transport drops events by `refId`, which overlaps PR 1.4.
- It adds `framedPreview()`, which reaches `__STORYBOOK_PREVIEW__` through `document.getElementById('storybook-preview-iframe')` (`components/components/StoryCode/useStoryCode.ts` on that branch): a main-frame singleton outside the `Channel` that a scope cannot redirect.

The registry carries `originPolicy` and `refId` per record precisely so that these id-prefix tests can be replaced. If that branch lands first, the built-mode rule becomes "host-trust frames pinned, foreign frames `'*'`". Ordering is open question 3.

Accepted residual risk: in a built Storybook a registered frame that navigated elsewhere keeps the authority of its record, as it does today (`pm/index.ts:343-345`). The role gate and the bus drop reduce what that authority is.

Unpublished advisories touching composition exist (map). Nobody on this effort has read them. Phase 1 must be reviewed against them by the security owner before the RFC is public.

---

## 5. Manager state and the focus rule

### 5.1 The focus rule

> The focused instance is the **active primary**: the main canvas, or the ref frame of the route's `refId`. It is derived from the route, never set.

- There is no free-floating focus in this proposal. Page-level panels and the page toolbar follow the route, as today.
- A secondary instance is reached only inside a `PreviewInstanceScope` that its owner renders (section 9.3).
- When a surface replaces the canvas and no primary is mounted, the base API returns the host's last known state, which is what a settings page gets today. The surface decides whether to hide the page toolbar and panel.

Because focus always changes together with the route, an unaware addon never sees the globals of one story with the `state.storyId` of another.

**Not solved: a session that never mounts a primary.** Host `globalTypes` and globals arrive only from the main preview's `SET_GLOBALS`. If the canvas is replaced from the first load:

- `globals: 'inherit'` has nothing to snapshot, and the page toolbar has no types.
- The page-level Controls panel gates on `previewInitialized`, which only the main frame sets (`controls/components/ControlsPanel.tsx:138-146`, `mapi/stories.ts:946-952`).
- `services:*` reaches no preview, so manager-side consumers of preview-implemented queries (Controls argTypes requests, story-docs snippets) get no answer.

The sidebar checklist has a one-second fallback and is fine (`manager/components/sidebar/useChecklist.ts:232-239`). This is open question 5 and it constrains where manager-docs can be hosted.

### 5.2 Handlers

> **Prototype status.** Of the table below:
>
> - Built: the `GLOBALS_UPDATED` URL writer ignores refs (`mapi/url.ts`); `SET_GLOBALS` from a ref returns before the host re-apply (`mapi/globals.ts`).
> - Built differently: a ref's `SET_GLOBALS` and `GLOBALS_UPDATED` are kept in a module-local map, not on the ref, with no sanitising. Both "not currently supported" warnings still exist, now conditional.
> - Not built: `getEventMetadata` reading `instanceId` (`manager-api/lib/events.ts` is unchanged), sibling preload for refs, interactions matching by `instanceId` (`component-testing` is unchanged).

Reducers stay on `provider.channel`. The manager-api test suites mock `getEventMetadata` and drive every reducer by emitting on a transport-less channel (map), and that keeps working. `getEventMetadata` (`manager-api/lib/events.ts:17-50`) gains `instanceId` and resolves `ref` from it when present; events without one (tests, websocket, manager-local emits) take today's path.

Scoped routing means secondary-instance events never reach these handlers, so `STORY_SPECIFIED`, `STORY_CHANGED`, `STORY_FINISHED`, `SET_INDEX` and `SELECT_STORY` need no new guard. The changes are:

| Handler | Change |
| --- | --- |
| `GLOBALS_UPDATED` to URL (`mapi/url.ts:393-402`) | only for the main instance. Today it has no sender check, so a ref rewrites the host's `globals` param (reported with a patch on #15805, map) |
| `SET_GLOBALS` re-apply (`mapi/globals.ts:141-147`) | per sender. Today the block sits outside the `if (!ref)` branch and re-sends host globals to the host frame when a ref announces itself |
| `SET_GLOBALS`, `GLOBALS_UPDATED` (`mapi/globals.ts:110-139`) | stored on the sender's ref after sanitising; the two "not currently supported" branches go |
| Sibling preload on `STORY_FINISHED` (`mapi/stories.ts:1255-1284`) | the `sourceType !== 'local'` guard becomes "sender is the active primary", so refs get sibling preloading. Decision taken in PR 1.1; PR 0.2 only fixes the target form |
| Interactions lifecycle (`ct/renderLifecycle.ts:172-176`) and `SYNC`/`CALL` (`ct/Panel.tsx:199-203`) | matched by `this.instanceId` against the active primary, instead of self-declared `refId` plus URL story id |

### 5.3 Globals: the active-primary rule with per-key ownership

> **Prototype status.** The rule in this section (per-ref state on `refs[id]`, merged getters, `getGlobalTypes` returning the ref's types, `updateGlobals` split by declared keys, the not-writable timeout, `features.experimentalRefGlobals`) is not built. The prototype has a simpler rule, unflagged.

#### As built: the host is the single writer

Code: `mapi/globals.ts` (`refFrames`, `getChosenGlobals`, `syncShownRefFrame`, `handleRefGlobalsReport`), `mapi/url.ts`. Tests: `manager-api/tests/globals.test.ts`, `url.test.js`.

- `api.updateGlobals` is unchanged and targets `storybook-preview-iframe`. Only the host writes manager `userGlobals`, and only the host's `GLOBALS_UPDATED` writes the URL. What a shown ref adds to `globals` and `storyGlobals` is in the sixth point below.
- **What the user chose** is the set of host user globals whose value differs from the host's `initialGlobals`. Before those are known, it is the keys named in the URL `globals` param.
- **What a ref declares** is the set of keys in its `SET_GLOBALS`. The manager stores the key names and the ref's initial and reported values per ref, never its `globalTypes`.
- After the host reports globals, after a ref's `SET_GLOBALS`, and on `SET_CURRENT_STORY`, the manager sends the shown ref `UPDATE_GLOBALS` with `options.target: 'storybook-ref-<id>'`. The payload is the chosen globals, limited to keys the ref declares.
- A key that was pushed and is no longer chosen is sent back as the ref's own initial value. All other keys keep the ref's defaults.
- A ref's reports are never written to manager `userGlobals`. While a ref is shown, `state.storyGlobals` are the ref story's, and `state.globals` are the host's user globals with those on top.
- `getGlobalTypes` still returns the host's types. The toolbar does not show items only a ref declares, so #17759 is not addressed. Whether it should is an open decision.
- A ref that declares keys the host lacks still logs the old "not currently supported" warning, once.
- No flag, no memoised merge, no not-writable state, no `refs[id]` keys, no `changeRefVersion` change.

#### The design (not built)

`refs[id]` gains `globals`, `userGlobals`, `storyGlobals`, `globalTypes`. A ref **declares** a key when it appears in the `globals` or `globalTypes` of its `SET_GLOBALS`. That mirrors what the preview itself accepts (`pstore/GlobalsStore.ts:37-48`).

```ts
const activeRef = () => { const { refId, refs } = store.getState(); return refId ? refs[refId] : undefined; };
const declared = (ref) => ref?.globalTypes ? new Set([...keys(ref.globals), ...keys(ref.globalTypes)]) : undefined;

getGlobals():      no active ref, not reported yet, or not writable -> host globals
                   otherwise { ...hostGlobals without declared keys, ...ref.globals }
getUserGlobals(), getStoryGlobals(): same merge
getGlobalTypes():  ref.globalTypes once reported and writable, else host globalTypes
updateGlobals(p):  declared keys   -> UPDATE_GLOBALS to `storybook-ref-<id>`
                   remaining keys  -> UPDATE_GLOBALS to 'storybook-preview-iframe' (today's path)
```

Why per-key ownership:

- **Manager-applied tools keep working on older refs.** Viewport is applied by the manager from `useGlobals()` (`viewport/useViewport.ts:41-58`) and only uses the preview's globals store as storage. A ref that predates the viewport global (`viewport/preview.ts:6-8`) would drop the key (`pstore/GlobalsStore.ts:61-63`) and the tool would go dead. With ownership the write still goes to the host frame, as it does today.
- **A lazy ref does not blank the toolbar.** Until the ref's first `SET_GLOBALS`, everything reads as the host's, which is today's behaviour.
- **#17759, #15805, #30058, #21510** are answered: once a ref reports, the toolbar shows the ref's own items and writes reach the ref. (This is the design. In the prototype writes reach the ref for keys host and ref both declare; the toolbar still shows the host's items.)

Further rules:

- **Stable identity.** Today the getters return the object held in the store (`mapi/globals.ts:57-68`; `useGlobals` returns it directly, `manager-api/root.tsx:507-519`). A merge computed per call would return a new object on every render on ref routes, and a third-party effect with `globals` in its dependency list that calls `updateGlobals` would loop. The merged result is memoised on the identities of host globals, the ref's globals and the declared-key set. No first-party tool has that pattern (checked by grep in viewport, backgrounds, measure, outline, toolbar, themes and a11y).
- `state.globals` read through `useStorybookState` stays the host's.
- State changes only on the preview's echo, as today (`mapi/globals.ts:110-126`). A ref write with no `GLOBALS_UPDATED` within a timeout marks the ref **not writable** and surfaces one warning. A not-writable ref falls back to host ownership for **all** keys and shows the host's `globalTypes`, so manager-applied tools keep working. A dev-mode ref that rejects a non-loopback manager (`pm/index.ts:316-331`) lands here.
- **Declared is not compatible.** The host's built-in tools write the host version's value shape for a key, and an older ref that declares the same key may expect another shape. UNVERIFIED: which keys changed shape across majors. Prototype 3 decides, per key, whether core tools (backgrounds, viewport, measure, outline, a11y) are host-owned regardless of declaration.
- Older payloads without `userGlobals`/`storyGlobals` default to `userGlobals = globals`, `storyGlobals = {}`. UNVERIFIED: which release added those fields.
- `changeRefVersion` (`mapi/refs.ts:201-215`) clears the ref's globals, so a new version is not sent the previous version's keys.
- Host and ref globals are separate by default. Linking values for keys whose type definitions are equal (the 2022 middle path on #15805, map) is an opt-in follow-up. #20001 and #17759 ask for opposite things (map); this default delivers #17759.
- Ships behind `features.experimentalRefGlobals`, default off in 11.x. Three independent reviews found addon-visible changes on ref routes (theme or locale addons that use a global as manager-wide state see it change on every host/ref switch). The flag flips in 12.0.

### 5.4 Existing API and hooks

> **Prototype status.** Rows below that the prototype did not change: `updateStoryArgs` and `resetStoryArgs` still emit with a bare `refId`; `useSharedState` and `useAddonState` are not scope-aware; the globals getters are as on `next` (5.3). The panel container still caches the story. It additionally refreshes on `STORY_UNCHANGED` and when a prepared entry appears (`manager/container/Panel.tsx`).

| API | Behaviour |
| --- | --- |
| `getGlobals`, `getUserGlobals`, `getStoryGlobals`, `getGlobalTypes`, `updateGlobals` | section 5.3. Getters compute from `store.getState()` (`manager-api/store.ts:112-118`), memoised, so they are consistent with the route in the same snapshot |
| `useGlobals`, `useGlobalTypes` | thin wrappers over those getters (`manager-api/root.tsx:507-519`); unchanged |
| `getCurrentStoryData`, `useArgs`, `useArgTypes`, `getCurrentParameter` | unchanged; they already resolve the route tuple against the ref (`mapi/stories.ts:583-615`) |
| `updateStoryArgs`, `resetStoryArgs` | same signature; the target becomes the real ref frame |
| `useParameter` (`manager-api/root.tsx:372-390`) and the panel container (`manager/container/Panel.tsx:13-75`) | derive from state instead of caching on `STORY_PREPARED`. Needed for scopes; harmless otherwise |
| `api.emit`, `api.on`, `useChannel` | unchanged. Global listeners hear the main canvas, refs (minus the bus and gated events), the websocket, and manager-local emits. A handler registered at `addons.register` time never hears a scoped instance |
| `getQueryParam`, `setQueryParams` | page-level outside a scope. Inside a scope they are instance-local (section 9.3) |
| Viewport wrappers (`mprev/FramesRenderer.tsx:110-112`) | unchanged and unscoped. All primaries share the active primary's value, as today, so viewport shortcuts (`viewport/useViewport.ts:90-109`) keep one owner |
| `useSharedState`, `useAddonState` | global per state id at page level. Made scope-aware in core: inside a scope the addon-state slot and the `STORYBOOK_ADDON_STATE` cache (`manager-api/root.tsx:393-403`, `:418-425`) are keyed by instance id and tenancy |

### 5.5 Secondary instances: pending and reported

> **Prototype status.** The pending and reported model is not the mechanism in the code. As built (`manager/components/story/storyInstance.ts`, `Story.tsx`):
>
> - Each `<Story>` has a `StoryInstance`. It brings a frame to the wanted story, args and globals through convergence steps: `'globals' | 'stray-globals' | 'reset' | 'args' | 'quiet' | 'render'`.
> - It uses existing events: `SET_CURRENT_STORY`, `FORCE_REMOUNT`, `UPDATE_STORY_ARGS`, `RESET_STORY_ARGS`, `UPDATE_GLOBALS`.
> - Timeouts: `CONVERGE_STEP_TIMEOUT_MS = 2000`, `CONVERGE_TIMEOUT_MS = 5000`, `BOOT_ANSWER_TIMEOUT_MS = 10_000`, `COMPLETED_GRACE_MS = 100`, `MAX_CONVERGE_RESTARTS = 2`.
> - A composed Storybook whose preview leaves a convergence step unanswered is remembered (`refsWithoutReuse`) and gets a new document per story from then on.
> - The frame's URL is not kept current. A live frame keeps the URL it booted with; later args and globals reach it over its channel. No `UPDATE_QUERY_PARAMS` is sent to instances.
> - `PREVIEW_KEYDOWN` is forwarded for host instances only (`forwardKeydown.ts`). `SELECT_STORY` from an instance is not forwarded to the manager.

The instance layer owns one external store per instance (`useSyncExternalStore`), outside the flat manager state.

- **Reported** is written from the instance channel: `SET_GLOBALS`, `GLOBALS_UPDATED`, `STORY_PREPARED`, `DOCS_PREPARED`, `STORY_ARGS_UPDATED`, `CURRENT_STORY_WAS_SET`, `CONFIG_ERROR`, `STORY_MISSING`, render phases. The preview suppresses nothing, unlike the spike (spike:`code/core/src/preview-api/modules/preview-web/Preview.tsx`), so story-level globals overrides and in-story `useArgs` changes are visible.
- **Pending** is written only by the owner (`updateArgs`, `updateGlobals`, the state argument of `setStory`). It is a patch per key with a revision, not a target state.

The first draft reconciled "desired" against "reported" after every report. That fights the preview, for four reasons that are in the code:

- A story that calls `updateArgs` through `useArgs` emits `STORY_ARGS_UPDATED` with the full args (`pw/Preview.tsx:363-383`). A level-triggered reconcile would send the owner's older value back.
- A story-level globals override wins in `globals`, so a desired value never equals reported `globals` (`pw/Preview.tsx:325-361` reports `userGlobals`, `storyGlobals` and merged `globals` separately).
- A global whose key the preview does not declare is silently filtered, yet `GLOBALS_UPDATED` is still emitted (`pstore/GlobalsStore.ts:37-48`, `:61-69`), so each echo would trigger another send.
- Args are validated and mapped by the preview, and `undefined` deletes a key (`pstore/ArgsStore.ts:59-66`, `:75-84`), so reported args can differ from what was sent for good.

The rule instead:

1. **At most one command per (document, revision, key).** When a gate opens, send one command with every pending key that has not been sent for this document and revision.
2. **Confirmation removes a key from pending.** Globals are compared against reported `userGlobals`, never the merged `globals`.
3. **A key that does not converge after the first echo is not resent.** It leaves pending, the reported value is adopted, and `degraded` records why: `not-declared`, `story-override`, or `rejected`.
4. **A preview-originated change to a key that is not pending is adopted** into the owner-visible state and into the frame's URL. It is never reverted. That is last-writer-wins.
5. **A document change re-arms** the last adopted state as pending, sent once for the new document.

"Caused by our command" is decided by order (the first matching report after a send), not by a token. A racing in-story change can be mis-attributed; rule 1 bounds the damage to one stale value.

**The frame's own URL is kept current** with a targeted `UPDATE_QUERY_PARAMS` carrying that instance's args and globals. Old previews understand it (`pw/PreviewWithSelection.tsx:147`, `:299-301`; `pw/UrlStore.ts:120-124`), and a self-reload then boots from nearly the right state, the way the main canvas does today (`mapi/url.ts:339`).

- A param can be added or changed this way but not removed by omission: the preview merges the payload over its existing search string (`pw/UrlStore.ts:31-46`), and `api.setQueryParams` deletes null keys before emitting (`mapi/url.ts:327-340`). The instance layer therefore builds its own payload and sends an explicit empty value (`args: ''`) for a cleared param. UNVERIFIED: that every preview version treats an empty `args` or `globals` param as "none". If not, the re-arm after the reload corrects it.

**A debugger reload inside a scoped instance.** After the instrumenter's self-reload the manager sees a new document and re-arms. Two cases need rules, and both are in prototypes 4 and 9:

- Non-URL-safe args are re-sent while the debugger is paused. The send waits for the story-prepared gate as usual; whether it disturbs a paused play is not known.
- A frame created with `previewState=await` still has that param in its URL and will hold its first render again. The manager resends the state message at `connected` for every document of such an instance, not only the first.

Events core handles for every live instance, so an owner does not have to wire them:

| Event | Default | Owner can turn off |
| --- | --- | --- |
| `PREVIEW_KEYDOWN` | forwarded to `api.handleKeydownEvent` for host-trust instances. `F6` is replayed on the landmark that contains the sending iframe, falling back to today's `previewRegion` (`mapi/shortcuts.ts:613-625`). Needed because an embedded preview calls `preventDefault` on F6 and relies on the manager's replay (`pw/PreviewWithSelection.tsx:266-271`) | yes |
| `SELECT_STORY` | navigates the manager, so story links work | yes |
| `NAVIGATE_URL` | ignored (hash navigation belongs to primaries) | n/a |
| play and render errors | delivered to the instance channel and recorded in `reported` | n/a |

Shortcut actions that target "the preview" (remount, viewport cycling, `focusIframe`) keep acting on the active primary. Inside a scope `setAddonShortcut` is a no-op, as in the spike (spike:`code/addons/manager-docs/src/runtime/instance-manager-api.ts:47`).

---

## 6. Preview-side changes

### 6.1 Required

None for hosting and addressing. The preview has no notion of identity and applies whatever reaches its window (`pw/Preview.tsx:156-165`, `pw/PreviewWithSelection.tsx:146-149`). Isolation comes from which window the manager posts to; attribution comes from `event.source`.

The prototype adds five preview-side changes. None is needed to be hosted; an older preview simply lacks them.

1. **Play turns** (`pw/playTurn.ts`, the `takePlayTurn` render option in `types/modules/docs.ts`, used in `pw/render/StoryRender.ts` and `pw/PreviewWithSelection.tsx`). Section 18.0.
2. **`UNSELECT_STORY`** (`'previewInstanceUnselectStory'`, `shared/constants/preview-instance.ts`). Handled only in a preview instance window with no pending render (`onUnselectStory`). It tears down the mounted render as well as the current one, so a parked frame runs no story.
3. **Remounts that share a teardown share one render** (`remountPromise` in `StoryRender.ts`).
4. **A cycle that a remount replaces while it completes reports `aborted`** (`checkIfAborted` after `cancelRender()` in `render()`, before the new `AbortController`). Without it the manager keeps that render counted as open.
5. **Instrumenter isolation for instance frames** (section 7).

An older preview is hosted and addressed. It takes no play turns and ignores `UNSELECT_STORY`.

What an unmodified older ref gets, with the manager changes alone:

| | Old or cross-origin ref |
| --- | --- |
| Addressed and attributed | yes |
| Index, navigation, controls | yes, now really addressed |
| Own toolbar and globals (flag) | yes, if it echoes writes; otherwise not writable, and the host's toolbar and ownership apply |
| Actions, interaction log | yes |
| Debugger controls | no change until it ships the new instrumenter and says so (section 7.3) |
| Retarget without reload, autoplay control, `await-state` | no |
| Host store and service traffic | no longer exchanged |
| Server-only and manager-only core events it sends | dropped |

### 6.2 Additive, each separately shippable

> **Prototype status.** None of the changes in this table exists in the prototype: no `autoplay=false` param, no content size for non-embed frames, no handshake, no reload notice, no `state-replace`, no `await-state`. A live `<Story>` boots without `embed` and autoplays, one at a time through play turns. A static one (`embed=true&freeze=true`, `storySrc.ts`) does not play.

| Change | Detail | With an old manager |
| --- | --- | --- |
| `autoplay=false` URL param | `shouldAutoplay` is welded to `embed=true` today: defined at `pw/embedMode.ts:6`, called once at `pw/PreviewWithSelection.tsx:411`, consumed as `renderOptions.autoplay` at `pw/render/StoryRender.ts:333`. PR #36893 adds such a param but is merged into `kasper/nextjs-vite-rsc-core-canary`, not `next` (gh) | param never set |
| Content size for non-embed frames | the resize broadcast returns unless `embed=true` (`pw/setupContentResizeBroadcast.ts:428`). A URL contract lets a non-embed instance opt in | param never set |
| Parent-only acceptance | **Not a new implementation, and not minor-safe.** See below | — |
| Handshake | `PREVIEW_HELLO { protocol, capabilities }` from the preview, `MANAGER_HELLO { protocol, granted }` to that sender, `PREVIEW_HELLO_ACK { granted }` back. A capability is effective only after the ack | hello has no listener; ignored |
| `reload-notice` | `StoryRender.teardown` emits `PREVIEW_RELOADING` right before its `location.reload()` (`pw/render/StoryRender.ts:504-508`). The manager marks the record `reloading` and queues instead of posting into a dying document. The instrumenter uses the same local event (section 7). The freezer reload and the web-components reload do **not** get this event; document tracking carries them | ignored |
| `state-replace` | `SET_CURRENT_STORY` gains optional `state: { args?, globals? }` and `token`. A cooperating preview replaces both stores, awaits teardown of the previous render, emits `PREVIEW_STATE_SET { token }`, then renders once. Needs `ArgsStore.replace/resetToInitial` and `GlobalsStore.replace/resetToInitial` (spike:`code/core/src/preview-api/modules/store/ArgsStore.ts`, `GlobalsStore.ts`). Existing in-preview listeners of `SET_CURRENT_STORY` (the instrumenter's cleanup, `instrumenter/instrumenter.ts:269-275`) fire as before | fields never sent |
| `await-state` | URL param `previewState=await`: hold the first render until one `SET_CURRENT_STORY` with `state` arrives, with a timeout that falls back to URL state. The manager sets it only when the initial args or globals are not URL-safe (`router/utils.ts:80`, `pw/parseArgsParam.ts:9`) | param never set |

**Handshake timing.** "If the first envelope is not a hello, the instance is baseline" would silently downgrade a current preview. The transport's own comment says the first message can be the open-service sync-request from `beforeAll` (`pm/index.ts:426-428`), and the addon channel is created in the entry before preview annotations load (`code/builders/builder-vite/src/codegen-set-addon-channel.ts:3-6`), so a third-party preview entry that emits at import time would also come first. Two rules:

- The preview emits the hello from `createBrowserChannel` on the preview side, before the channel is handed to addons.
- The manager accepts a hello at any point in a document and upgrades then. No timer is involved.

**Parent-only acceptance.** On `next` the preview checks origin only in dev, and nothing when built (`pm/index.ts:316-331`). `kasper/live-editing` already implements "a preview hears only the window that frames it", with an exception for the preview's own same-origin child frames, and its `MIGRATION.md` section "A preview only hears the window that frames it" lists what stops working (branch):

- tooling that posts to a top-level `iframe.html`, for example after `window.open`;
- a page that embeds the whole Storybook and posts into the nested preview, for example a theme sync via `UPDATE_GLOBALS`;
- a built Storybook in a sandbox without `allow-same-origin`;
- a built `iframe.html` that redirects to another origin.

Without the child-frame exception, docs stories with `inline: false` stop reaching the docs page's preview and its Controls block; PR #38139 exists to restore exactly that (gh). So this proposal does not write a second implementation. PR 5.2 is either a dependency on that branch landing or a cherry-pick of its rule, including the own-frame exception and the top-level rule. It is a breaking change with a `MIGRATION.md` entry: 12.0, or 11.x only if that branch ships there.

**Hosts that are not the manager.** Each change needs a defined outcome when the parent is another page, another preview, or absent:

| Change | Non-manager parent (MCP app, embedding page) | Docs preview as parent of a story frame | Top level (test-runner, Chromatic, new tab) |
| --- | --- | --- | --- |
| Hello | unanswered; baseline; no render delay | unanswered | not sent (no parent) |
| `previewState=await` | only present if a URL was copied; render is delayed by the timeout, then URL state | same | ignored immediately |
| `autoplay=false`, content size | work; they are URL contracts | work | work |
| Parent-only acceptance | the integration branch's rules | needs its own-frame exception | the integration branch's top-level rule |

Every new core event needs an entry in `CORE_EVENT_SENDERS`, which is a total `Record` (`core-server/utils/event-senders.ts:8`). None of `PREVIEW_HELLO`, `MANAGER_HELLO`, `PREVIEW_HELLO_ACK`, `PREVIEW_RELOADING`, `PREVIEW_STATE_SET` exists in core-events today. In dev the preview-sent ones also arrive at the server over the websocket leg, where the table lets them pass as `'preview'`. The prototype's four events (`PLAY_TURN_REQUESTED`, `PLAY_TURN_GRANTED`, `PLAY_TURN_ENDED`, `UNSELECT_STORY`) are not core events: they live in `shared/constants/preview-instance.ts` and have no `CORE_EVENT_SENDERS` entry.

### 6.3 Retarget and stale events

> **Prototype status.** The barrier below is not built. Retarget in the prototype is `SET_CURRENT_STORY` to the same document, followed by convergence (5.5). `src` changes only when the pool creates a new frame.

Counting `CURRENT_STORY_WAS_SET` acknowledgements does not work, for reasons in the code:

- The acknowledgement is only sent after store init succeeds (`pw/PreviewWithSelection.tsx:293-295`); a rejected init promise is never recreated (`pw/Preview.tsx:92-95`, `:139-141`).
- Boot emits one nobody asked for (`pw/PreviewWithSelection.tsx:222-223`).
- It is emitted **before** the previous render is torn down (`pw/PreviewWithSelection.tsx:295-296`), and that render keeps emitting afterwards, including an `aborted` phase (`pw/render/StoryRender.ts:119-131`).

The rule instead:

- **Baseline preview:** `setStory` changes `src`. A new document is a clean cut, detected by `event.from`.
- **Preview with `state-replace`:** the manager sends a token and drops everything from that instance until `PREVIEW_STATE_SET` with the same token. The preview emits it only after teardown, and teardown either completes or reloads the page (`pw/render/StoryRender.ts:487-508`). A timeout falls back to a `src` change.
- **Main canvas and refs:** no quarantine of any kind. Behaviour is unchanged.

A frozen document (`freeze=finished`) is terminal; `setStory` on it always reloads (map). It also reloads itself on every `STORY_HOT_UPDATED` (section 8).

### 6.4 Removed relative to the spike

All preview-held identity, by where it lives in the spike:

- spike:`code/core/src/preview-api/modules/store/addressed-preview.ts`: the `managerDocsInstance` param and parser, `acceptsAddressedUpdate`, the generation logic.
- spike:`code/core/src/preview-api/modules/preview-web/Preview.tsx`: `managerDocsInstanceId`, `addressedStoryId`, `managerDocsGeneration`, the `instanceId` payload field, and the suppression of `GLOBALS_UPDATED` and `STORY_ARGS_UPDATED`.
- spike:`code/core/src/instrumenter/instrumenter.ts`: the import of `managerDocsInstanceFromSearch` from preview-api.
- spike:`code/addons/manager-docs/src/preview.ts` (line 82): the addon's access to `__STORYBOOK_PREVIEW__`.

Addon preview code still needs a way to know it runs in an instance frame; the spike keyed its participant on the removed param. `PreviewInstanceOptions.queryParams` (section 9.1) replaces it.

---

## 7. Instrumenter

### 7.1 What the parent-window state is for

- One object, `Record<StoryId, State>`, is read in the constructor and assigned by reference on every `setState` (`instrumenter/instrumenter.ts:101-103`, `:286-303`, `:309-316`). Cross-origin the access throws and sets `detached` (`:290-293`, `:299-302`).
- **All same-origin frames under one parent overwrite one parent property with their whole state object on every `setState`; the last writer wins for all stories.** This is worse than "two frames of one story share a slot". By reading, it includes review thumbnails today, because the phase listener calls `setState` regardless of autoplay (`:215-255`, `:266`).
- Its only purpose is surviving a reload, and that reload is the **normal** path for stepping back, not an edge. By reading: `start` emits `FORCE_REMOUNT` (`:131-160`); the listener resets state to the initial resolvers map without resolving the pending ones (`:106-129`, `:263`), so the play stays suspended in `intercept` (`:463-489`); remount awaits teardown (`pw/Preview.tsx:438-440`, `pw/render/StoryRender.ts:457-460`); the pending check holds for three ticks and the frame reloads (`pw/render/StoryRender.ts:160-164`, `:490-508`). Every Back, go-to-earlier and Restart while paused therefore serialises the debug state and reloads. Not executed. (Line numbers predate #37871: `remount` is now `remountPromise` plus `joinTeardown`, and the three-tick wait and the reload are in `runTeardown`. The behaviour described is unchanged.)
- The instrumenter also runs where the parent is not a manager. In Vitest browser mode the tester iframe's parent is the Vitest orchestrator page, same-origin, so today the state object is stored on Vitest's page and shared by every tester iframe (`code/addons/vitest/src/vitest-plugin/setup-file.browser.4.ts:10`). In a nested docs story frame the parent is the docs preview.

### 7.2 Design: state stays in the frame

> **Prototype status.** The envelope design below is not built. Built instead (`instrumenter/instrumenter.ts`, `isPreviewInstanceFrame`):
>
> - A frame whose iframe element id starts with `storybook-instance-` neither loads nor writes the parent-window state. That covers pooled frames, inline `<Story>` frames and review thumbnails, so thumbnails no longer overwrite the parent slot.
> - The state of such a frame does not survive the debugger's reload. A debugger reload inside an instance loses the session.
> - Main, ref and all other frames are unchanged, so the cross-origin ref failure remains. A cross-origin instance frame cannot read `frameElement` and stays on the old path (detached).
> - `window.name` is now taken: for a live instance frame it carries the instance id, the preview reads it (`isPreviewInstanceWindow`), and the canvas seat clears it on adoption and sets it again on parking. An envelope in `window.name` would have to keep that prefix, or the marker must move.

- State lives in module memory. `window.parent` is neither read nor written.
- On the local `PREVIEW_RELOADING` event the instrumenter writes an envelope into `window.name`. `Channel.emit` runs local listeners synchronously (`channels/main.ts:69-74`), so the write happens before the reload.
- The constructor reads the envelope and restores only if the document's initial `id` param equals the stored story id. The read is synchronous, as today.

Because step-back always reloads, this is a hard gate for Phase 3, not a detail. And `window.name` is writable by parties the PR #36726 origin checks were built to exclude, so the envelope is treated like URL args (the precedent is `pw/UrlStore.ts:86-87`, which runs frame-borne input through `parseArgsParam`):

- **Format.** A namespaced prefix, then plain JSON: `{ v, storyId, isDebugging, playUntil, callIds?, prev? }`. Written with `JSON.stringify`, read with `JSON.parse`, never telejson. `State` holds a `Set`, a `Map`, functions and an `Error` (`instrumenter/types.ts:74-89`), none of which go in.
- **Minimal content.** Only what the debugger needs to stop at the same call after the rerun. Whether the stepping UI also needs `shadowCalls` in the frame is UNVERIFIED and is a question for prototype 4. They hold serialised call args, and `serializeValues` passes primitives through unchanged (`instrumenter/instrumenter.ts:498-551`), so a BigInt arg would break `JSON.stringify`. If they are needed they are included under a size cap, and the leak described below applies to them.
- **Validation on read.** Strict schema, size cap, and every call id must be prefixed by the document's own story id (ids are `${storyId} [cursor] method`, `:454`). Anything else is ignored.
- **A foreign `window.name` is preserved.** An iframe's `window.name` starts as the embedder's `name` attribute. The instrumenter reads only a value with its own prefix and never clears another one. At write time an existing foreign value is wrapped in `prev` and put back on read. Going `detached` for a named iframe, as the first draft proposed, would be a regression for embedders that name their frame: a same-origin parent always works today. On `next`, core's own frames set no `name` (`mprev/Iframe.tsx:34-44`). In the prototype instance frames do (see the note above).

Threats that remain, stated plainly:

- A composed ref's page can set `window.name` and then navigate its own frame to the host's `iframe.html?id=…`. The host preview then reads a hostile envelope. With the schema above, the most it can do is make that story's play pause at a call id of that story. This is not a channel message, so the dev origin validator does not see it.
- The value is written just before `location.reload()`. If the reload is answered by a cross-origin redirect (expired auth on a ref), that origin can read the envelope. With minimal content that is a story id and call ids.
- UNVERIFIED: both points assume `window.name` survives a cross-origin navigation in a child frame, which is standard browser behaviour and was not tested.

Why this shape:

- It works when a new preview is composed by an old manager, and when an old preview sits in a new manager (it keeps using `window.parent`).
- Each frame has its own slot, so frames stop overwriting each other.
- It needs no storage permission, which `sessionStorage` does in a cross-site iframe with third-party storage blocked.
- There is nothing to garbage-collect: the write happens only at the debugger's own reload.
- Debug intent cannot go stale. A manager-held snapshot would: `playUntil` is cleared inside `intercept` (`:471`), `isDebugging` is cleared at `played` (`:229-235`), and `FORCE_REMOUNT` resets state (`:263`, `:106-129`).
- Nothing is written at `pagehide`, so a story that navigates its frame elsewhere leaks nothing.

Accepted cost: a full reload that is not the debugger's own ends the debug session. That includes an HMR full reload while paused, and the frozen-frame reload on a hot update (`pw/setupStoryFreezer.ts:319-324`); nobody should add `PREVIEW_RELOADING` there by analogy. Today the parent slot survives those.

UNVERIFIED: `window.name` survives `location.reload()` in an iframe in all supported browsers, including cross-origin iframes. **Fallback if prototype 4 fails:** same-origin frames use a parent-side `WeakMap` keyed by the child's `WindowProxy`, which is stable across reload and needs no nonce; cross-origin frames report detached, as today. The first draft's fallback was circular (a per-frame nonce has nowhere to live across a reload if `window.name` does not survive, and manager-held state for cross-origin frames is the async restore that section 14 rejects).

### 7.3 Manager side

> **Prototype status.** Not built. `component-testing/components` is untouched.

- `detached: !!refId || detached` (`ct/Panel.tsx:277`) cannot simply become "what the preview reports". An old instrumenter in a same-origin ref reads and writes `window.parent` without throwing, so it reports `detached: false` (`instrumenter/instrumenter.ts:286-294`), and the panel would enable debugger controls on a path that has been off for all refs. The rule: controls are enabled for a ref only when the ref shows it runs the frame-local instrumenter, through a field in the `SYNC` payload's control states (for example `persistence: 'frame'`) or the Phase 5 hello. Otherwise `detached` stays forced.
- Why refs were forced detached is not recorded: commit bdad370adf3, "Show warning in interactions panel when viewing composed story interactions" (2025-06-06), has no body (gh). Open question 13 must be answered before PR 3.2.
- Debugger events and rerun (`ct/Panel.tsx:254-266`) are sent with the active primary as target. Today they are untargeted.
- `panelStore`, `renderTracker`, `log` and the `calls` map (`ct/renderLifecycle.ts:127-150`, `ct/panelStore.ts:96-100`) become a session factory: one global session for the page panel, one per scope. `CALL` is recorded unfiltered today (`ct/Panel.tsx:199`), and call ids collide across frames. A session per instance removes the need to change ids. The factory has no second caller until the scope exists, so it ships with PR 4.3, not PR 3.2.
- Scoped panels skip the stored-status comparison, as refs already do (`ct/Panel.tsx:147-148`). An instance with different args would otherwise report a spurious mismatch.
- Separate fix: `track()` takes the story id from the frame's selection (`instrumenter/instrumenter.ts:449-451`), which is wrong when a docs frame renders several stories. It should come from the story context. `__storyId__` has no setter anywhere under `code/` (the only occurrence is the read at `:450`), so `track()` always falls through to the selection today.

---

## 8. Other cross-frame stores

> **Prototype status.** The `UNIVERSAL_STORE:*` and `services:*` drops and the `via` stamp are not built. A budget exists, see the last cost below.

| Mechanism | Rule with N instances |
| --- | --- |
| **UniversalStore** | Previews stay non-participants (`preview-api/index.ts:30-38`). `UNIVERSAL_STORE:*` is posted to no frame and dropped from refs. No second leader can appear. UNVERIFIED: whether older releases emitted store events from a preview |
| **Status, test-provider, checklist** | Unchanged. A status describes a story, not a rendering of it. Previews create no stores, so correctness is unaffected; server broadcasts reach N extra sockets |
| **Open-service** | Refs are cut off in both directions. The main canvas is unchanged. A scoped instance does **not** exchange `services:*` with the manager hub in the first release: in dev it syncs over its own websocket (`channels/index.ts:41-48`), in a static build it has no hub. That is the situation thumbnails are in today. See the cost below |
| **Dev websocket** | Every preview document is a client and gets every broadcast. Everything per-instance is routed through the manager. Inbound websocket events are stamped `via: 'websocket'` in the transport's handler (`channels/websocket/index.ts:56-67`) so a scope can tell them from frame events |
| **Shared addon state** | Section 5.4 |
| **Manager reload on server restart** (`manager/runtime.tsx:54-75`) | Instance state is memory-only and lost. Owners recreate instances from their own content |

**"Muted" mutes the postMessage leg only.** In dev a muted thumbnail still opens its own websocket to the dev server with role `preview` (`channels/index.ts:41-48`), and server-side listeners hear all N instances with no instance identity:

- `TELEMETRY_ERROR` is sent by every preview (`preview/runtime.ts:36-43`) and forwarded to telemetry with no de-duplication (`core-server/utils/whats-new.ts:105-115`), so one broken `preview.ts` yields N error reports.
- `save-story` resolves on the first `STORY_RENDERED` from any client, thumbnails included (`core-server/utils/save-story/save-story.ts:92-97`).
- `preview-first-load` telemetry is de-duplicated and fine (`core-server/server-channel/telemetry-channel.ts:43-47`).

Proposed: de-duplicate browser `TELEMETRY_ERROR` server-side by error hash per session, and make `save-story` wait for the render of the story it saved. Suppressing websocket traffic for embed or secondary previews is the alternative. Open question 12.

Costs stated plainly:

- N instances are N websocket clients and N index refetches per `STORY_INDEX_INVALIDATED` (`pw/Preview.tsx:157`).
- **Open-service sync is quadratic in dev.** Each preview that registers a service emits a sync-request at registration (`shared/open-service/service-transport.ts:198-219`). The server is a relay hub (`shared/open-service/server.ts:41-53`) and answers with the full snapshot through `channel.emit` (`service-transport.ts:231-251`), and the server transport sends every emit to every connected client (`core-server/utils/get-server-channel.ts:171-177`). So N booting instances produce N full-snapshot replies, each delivered to N+1 clients, and the manager hub re-emits each reply it installs (`service-transport.ts:285-288`). This applies when previews register services: `core/story-docs` when the snippet runtime is `'server'`, `core/docgen` under `FEATURES.docgenServer` (`shared/open-service/services/story-docs/preview.ts:14-23`, `services/docgen/preview.ts:10-16`). Review thumbnails pay this today. A mitigation must be chosen before Phase 4: skip preview service registration for muted or embed frames, an opt-out URL contract, or sync replies addressed to the requesting runtime.
- **Reload storms.** The shared boot scheduler bounds concurrent **creation**. It does not bound frames reloading themselves, and that is not only a Vite full reload: a frozen preview reloads on every `STORY_HOT_UPDATED`, which the Vite builder emits on every `vite:afterUpdate` (`code/builders/builder-vite/src/codegen-modern-iframe-script.ts:34-37`). Every frozen instance, which is all thumbnails today, reboots on each file save, outside the scheduler. The scheduler exists because booting many embeds at once can fail with `net::ERR_INSUFFICIENT_RESOURCES` (`review/previewScheduler.ts:1-9`). Two options: accept it with a ceiling measured in prototype 6, or have core own the re-boot (the manager hears the hot update once and re-queues frozen frames through the scheduler by changing `src`). Open question 11.
- **A budget exists in the prototype, with unmeasured numbers.** Per `PreviewFrameSurface`: `maxFrames` (default 8) documents, of which at most `maxParked` (default 3) idle ones stay warm; a busy frame is waited for up to `BUSY_RELEASE_TIMEOUT_MS = 2000`; at most 2 frames wait for the canvas; boots go through the review scheduler (3 at a time), which gained `prioritizePreview`. A `<Story>` over the cap waits; it is not marked degraded. With `slot` placement parked frames sit in a zero-size parking element on `document.body`; with `layer` placement they stay in the layer. In both they are `visibility: hidden`, `inert` and `aria-hidden`, not `display: none`. The original text follows. The proposal sets a mechanism and leaves the number to prototype 6: a cap on live instances per owner, with instances over the cap held in `created` and marked `degraded: 'resource-limit'`. Memory per preview runtime is unmeasured. UNVERIFIED: timers and `requestAnimationFrame` throttling in frames hidden with `display: none` (the mechanism `FramesRenderer` uses, `mprev/FramesRenderer.tsx:44-51`) could stall the retarget barrier and gate timeouts.
- Preview code must not implement side-effecting service commands, because every implementer runs an invoke (map).

---

## 9. Addon API

> **Prototype status.** The API in this section (`experimental_createPreviewInstance`, `experimental_usePreviewInstance`, `experimental_PreviewInstanceFrame`, `experimental_PreviewInstanceScope`, `PreviewInstanceOptions`, `PreviewInstance`) does not exist. What exists, none of it exported from `storybook/manager-api`:
>
> - `<Story>` with props `id`, `args`, `globals`, `refId`, `mode` (`'live' | 'static'`), `height`, `title`, `onStateChange`, `experimental_openInCanvas`, and `StoryHandle.experimental_openInCanvas` (`manager/components/story/Story.tsx`).
> - `<PreviewFrameSurface maxFrames maxParked placement>` and `useFrameSurface` (`PreviewFrameSurface.tsx`). Viewport-based acquire and release (root margins `100% 0px` and `200% 0px`) and the boot limit apply only inside a surface.
> - `usePreviewFrame(mode, id?, refId?)`, `createStoryInstance`, and `getStorySrc`, which builds on `api.getStoryHrefs`.
> - No scope, no per-instance channel handed to addons, no autoplay option, no content size. This is the state at `e516b97e4e89`; a scope and a per-instance channel are in progress and not committed ("Prototype status" after section 0).

All exports are `experimental_`, from `storybook/manager-api`. No addon type is added. Where an addon's UI is mounted belongs to discussion #38251, which is an open RFC (gh).

### 9.1 Instances

```ts
interface PreviewInstanceOptions {
  /** Addon id. With `key` it forms the instance id. */
  ownerId: string;
  /** Names the seat, not the content. Caller-stable, so an owner can reconcile across HMR. */
  key: string;
  storyId: StoryId;
  refId?: string;
  viewMode?: 'story' | 'docs';
  mode?: InstanceMode;                              // default 'live'
  args?: Args;                                      // initial
  globals?: Globals | 'inherit';                    // 'inherit' (default): what getStoryHrefs inherits today
  autoplay?: boolean;                               // false needs 'autoplay-off'
  embed?: boolean;
  freeze?: boolean;                                 // as getStoryHrefs (mapi/url.ts:261-262, :304-305)
  /** Extra params for the frame URL, so addon preview code can tell it runs in an instance. Core keys are refused. */
  queryParams?: Record<string, string>;
  forward?: { shortcuts?: boolean; navigation?: boolean };   // both default true
  priority?: 'visible' | 'idle';                    // boot scheduler hint
}

interface PreviewInstance {
  readonly id: PreviewInstanceId;
  getSnapshot(): PreviewInstanceSnapshot;
  subscribe(listener: () => void): () => void;
  has(capability: PreviewCapability): boolean;
  /** Events to and from this instance only. A full ChannelLike, including last(). Absent for muted instances. */
  readonly channel?: ChannelLike;
  /** Retarget. Resolves with how it was done; never hangs (barrier timeout falls back to reload). Increments tenancy. */
  setStory(
    next: { storyId: StoryId; viewMode?: 'story' | 'docs' },
    state?: { args?: Args; globals?: Globals }
  ): Promise<'retargeted' | 'reloaded'>;
  updateArgs(patch: Args, storyId?: StoryId): void;
  resetArgs(argNames?: string[], storyId?: StoryId): void;
  updateGlobals(patch: Globals): void;
  remount(storyId?: StoryId): void;
  setMode(mode: InstanceMode): void;
  /** Boot scheduler handle: start now (hover), or give the slot back. */
  readonly boot: { forceStart(): void; release(): void };
  /** Ask the frame to measure again. Result arrives in reported.contentSize. */
  requestContentSize(): void;
  /** Unregisters the frame and clears all per-instance manager state. The handle is inert afterwards. */
  destroy(): void;
}

interface SubAPI {
  /** Imperative. A duplicate live (ownerId, key) pair throws. */
  experimental_createPreviewInstance(options: PreviewInstanceOptions): PreviewInstance;
  experimental_getPreviewInstance(id: PreviewInstanceId): PreviewInstance | undefined;
}

/** Get-or-create by (ownerId, key), reference counted. Never throws for a duplicate. */
declare function experimental_usePreviewInstance(options: PreviewInstanceOptions): PreviewInstance;
```

Hook lifecycle:

- Get-or-create with a reference count per `(ownerId, key)`. The instance is destroyed when the last holder unmounts, deferred by one tick so that a double-invoked effect or an HMR remount reuses it.
- A changed `storyId` or `viewMode` calls `setStory`. Changed `args` and `globals` options are ignored after creation; they are initial values.
- A changed `refId`, `embed`, `freeze`, `autoplay` or `queryParams` recreates the instance, because those are in the URL. A changed `mode` calls `setMode`.

**The first release is baseline only.** Phase 4 ships before the cooperative protocol:

- `setStory` always resolves `'reloaded'`.
- Initial args go in the URL when they are URL-safe; otherwise they are sent after the first render, which runs once with defaults.
- `has()` reports only baseline and URL-contract capabilities.
- `autoplay: false` works because PR 5.1 ships before PR 4.1.

**Foreign instances and URL contracts.** `embed`, `freeze`, `autoplay: false` and `previewState=await` must be in the URL at creation, but a capability is only known after the preview has booted and said hello. An older ref has already autoplayed by then. So for `trust: 'foreign'` the first release refuses `autoplay: false`, `freeze` and `await-state`, and lists them in `degraded` as `'legacy-preview'`. Deciding from a ref's known version before boot is a follow-up. UNVERIFIED: that the manager has a usable version for every ref.

### 9.2 Frame

```tsx
/** The only way to get a registered frame. Core computes src, registers the element, schedules the boot. */
declare function experimental_PreviewInstanceFrame(
  props: { instance: PreviewInstance; title: string } &
    Pick<IframeHTMLAttributes<HTMLIFrameElement>,
      'className' | 'style' | 'tabIndex' | 'scrolling' | 'loading' | 'onLoad' | 'onError'> &
    { [key: `data-${string}`]: string | undefined; [key: `aria-${string}`]: string | undefined }
): ReactElement;
```

The first draft's contract (`title`, `className`, `style`) could not carry the named second consumer. The review thumbnail sets `tabIndex={-1}`, `scrolling="no"`, `onLoad`/`onError` (which release the scheduler slot), `data-content-width/height`, and holds a ref to the iframe so its raw `iframe.resize` protocol can compare `event.source` with `iframe.contentWindow` and post a remeasure request back (`review/CollectionGrid.tsx:251-264`, `review/usePreviewThumbnail.ts:184-206`). It also force-starts a boot on hover (`review/previewScheduler.ts:11-17`). So:

- Those attributes and `onLoad`/`onError` are forwarded. `title` is required.
- **Content size becomes a core instance signal.** The registry already knows the window, so it matches the raw resize message itself (section 4.3 step 3) and exposes `reported.contentSize` and `requestContentSize()`. No consumer needs the element. Manager-docs built its own height protocol in addon preview code for the same need, because the core broadcast is embed-only (spike:`code/addons/manager-docs/src/preview.ts`, `watchContentHeight`).
- `instance.boot` replaces the hover bypass.
- Defaults match the main canvas: `allow="clipboard-write;"` and `allowFullScreen`, no `sandbox` (`mprev/Iframe.tsx:33-44`). Not configurable in the first release.

Other rules:

- **One URL builder.** There are three builders already: `getStoryHrefs` in the manager, `getStoryHref` in docs blocks (`code/addons/docs/src/blocks/getStoryHref.ts:5-14`), and the agent toolset, which builds a manager URL that the MCP app rewrites into an `iframe.html` URL by string replace (`shared/open-service/toolsets/stories/preview-stories.ts:37-46`; `code/addons/mcp/src/tools/preview-stories/preview-stories-app-script.ts:214-218`). The instance frame must not be a fourth. One internal builder in manager-api serves both `getStoryHrefs` and the instance frame. Agent deep links keep meaning "main canvas with host globals"; per-instance state is deliberately not URL-addressable.
- **`globals: 'inherit'` must equal today's thumbnails.** Thumbnails are built with `api.getStoryHrefs(storyId, { embed: true, freeze: true })` (`manager/components/review/screens/ReviewSummaryHost.tsx:29`) and so inherit the manager URL's `globals` (`inheritGlobals = true`, `mapi/url.ts:257`, `:284-286`). `'inherit'` uses the same source, and PR 4.1 has a test that a thumbnail URL is unchanged. `getStoryHrefs` drops globals for refs (`mapi/url.ts:309`); a foreign instance inherits nothing.
- The review grid's scheduler (cap of 3, slot deadline, hover bypass, `review/previewScheduler.ts:1-9`) becomes shared, so two consumers cannot exhaust connections together. Eviction policy stays with the owner.
- **Pooling needs a layout the prototype never had.** The spike creates iframes with `document.createElement` and re-parents them into per-occurrence placeholders (spike:`code/addons/manager-docs/src/manager/ManagerDocsCanvas.tsx`). A React-rendered frame cannot move between placeholders without a remount, and a remount reloads. UNVERIFIED: that re-parenting an iframe reloads it (standard browser behaviour, not executed; the spike's own reuse path re-parents after emitting `SET_CURRENT_STORY`, which suggests reload-free reuse was never real there). So seats must live in one stable overlay layer and be positioned over placeholders, tracking scroll, clipping and resize. Whether core ships that (a `PreviewInstanceSlot` placeholder plus one core-owned layer) or leaves it to each owner is decided by prototype 10. **Settled in the prototype built for this proposal.** Pool iframes are created with `document.createElement` (`frameHost.ts`). Where `Element.prototype.moveBefore` exists, placement defaults to `slot`: the iframe is moved into its story's element without loading again. Elsewhere placement is `layer`: frames stay in one absolutely positioned layer and are placed over their slots with a `clip-path` (`framePositioner.ts`). Core ships both. Any other re-parenting is treated as a reload.

### 9.3 Scope

```tsx
type PreviewScopeSource =
  | PreviewInstance
  /** For an occurrence that has no seat. The owner holds the state. */
  | { storyId: StoryId; refId?: string; viewMode?: 'story' | 'docs';
      globals: Globals; globalTypes: GlobalTypes; onGlobalsChange(patch: Globals): void };

declare function experimental_PreviewInstanceScope(props: {
  source: PreviewScopeSource;
  children: ReactNode;
}): ReactElement;
```

It re-provides `ManagerContext`, which is exported and read by every hook (`manager-api/root.tsx:320-327`). The spike proved this for toolbar tools (spike:`code/addons/manager-docs/src/runtime/instance-manager-api.ts:33`, `:51`). Overrides are closures, because hooks destructure API methods. A frameless source gives a toolbar and nothing else: no channel, no args, no panels.

- **state:** `storyId`, `refId`, `viewMode`, `globals`, `userGlobals`, `storyGlobals`, `globalTypes`, `previewInitialized`.
- **api:** globals getters and `updateGlobals`; `getCurrentStoryData`, `getCurrentParameter`, `getData`, `getParameters`, `isPrepared` (index entry overlaid with `reported.stories`); `updateStoryArgs`, `resetStoryArgs`; `getUrlState` (story, view mode, and `queryParams.args/globals` all from the instance); `getQueryParam`/`setQueryParams` (an in-memory map per instance, pushed to the frame URL, never to the manager URL); `getAddonState`/`setAddonState` (instance-local, reset with tenancy); `setAddonShortcut` (no-op).
- **channel:** `on`/`off`/`once` hear the instance plus events with `via === 'websocket'`. `last(eventName)` reads the instance channel's cache. `emit` posts to the instance, sends on the websocket leg, and echoes to listeners of the same scope. Manager-local emits from outside the scope are not delivered, so a page-level remount does not touch a scoped panel.
- **The websocket leg is added here**, in manager-api: the scope's `emit` calls the instance channel and then the global channel's websocket transport directly, bypassing its postMessage transport and its local listeners. That is how a scoped `SAVE_STORY_REQUEST` or open-in-editor request reaches the server.

Known limits, stated in the docs:

- **An addon that captured `api` in `addons.register`, or calls `addons.getChannel()`, bypasses the scope.** Eight first-party manager entries capture `api` at registration: component-testing, controls, actions, a11y, docs, links, onboarding and vitest (`component-testing/manager.tsx:13`, `controls/manager.tsx:24`, `actions/manager.tsx:9`, `code/addons/a11y/src/manager.tsx:36`, `code/addons/docs/src/manager.tsx:56`, `code/addons/links/src/manager.ts:5`, `code/addons/onboarding/src/manager.tsx:28`, `code/addons/vitest/src/manager.tsx:21`). Of 20 `addons.register` call sites under `code/core/src` and `code/addons/*/src`, the other 12 take no argument. Uses of `addons.getChannel()` were not counted.
- **Controls.** `saveStory`, `createStory` and the `SAVE_STORY_RESPONSE` handler read the captured `api.getCurrentStoryData()` (`controls/manager.tsx:24-32`, `:85`, `:140-150`). Inside a scope that would write the route story's args to disk. **Save and Create are disabled inside a scope** until Controls reads the API from context (PR 4.3). The Actions panel has the same pattern (`actions/containers/ActionLogger/index.tsx:63-64`).
- **Themes.** The switcher seeds its list from `addons.getChannel().last(REGISTER_THEMES)` (`code/addons/themes/src/theme-switcher.tsx:31-36`, `:45-53`). An instance's `REGISTER_THEMES` never reaches the global channel, so a scoped switcher would start from the main canvas's themes, or from nothing. It must read the scope's channel.
- **Docs Code panel.** It reads `api.getChannel().last(SNIPPET_RENDERED)` and `api.getCurrentStoryData()` from the captured `api` (`code/addons/docs/src/manager.tsx:56-70`).
- **a11y.** The panel reads and clears a page-level query param (`code/addons/a11y/src/components/A11yContext.tsx:119-128`, `:137-153`); inside a scope that is instance-local.
- **Story-code editing.** If `kasper/live-editing` lands, `framedPreview()` reads the main frame by id. Disabled inside a scope until it reads the frame from context.
- **Links.** `code/addons/links/src/manager.ts:5-10` registers `api.on` at registration time and never hears a scoped instance. Core's `SELECT_STORY` forwarding (section 5.5) covers story links.

### 9.4 Accessibility and keyboard

Not decided anywhere before this revision; these are proposed defaults, to be confirmed in prototype 8.

- **Names.** Every frame needs a distinct accessible name, so `title` is required. The main frames use their DOM id as title today (`mprev/Viewport.tsx:365`); thumbnails set a readable one (`review/CollectionGrid.tsx:255-259`).
- **Tab stops.** A live instance is a tab stop by default; a muted one is not (`tabIndex={-1}`, as thumbnails do). The owner can override.
- **Off-screen and pooled frames.** A frame that is not seated or not visible gets `inert` and `aria-hidden` from the owner or from the core overlay, if core ships one.
- **Landmarks.** The `focusIframe` shortcut and the F6 replay address one preview landmark by id (`mapi/shortcuts.ts:380-382`, `:613-625`). They keep addressing the active primary. With no primary mounted the shortcut does nothing. An instance's F6 is replayed on the landmark that contains it.
- **Shortcuts inside frames can be intermittently dead.** A preview stops forwarding keys while any of its renders is playing (`disableKeyListeners`, `pw/PreviewWithSelection.tsx:261-264`, `pw/render/StoryRender.ts:336`, `:377`). With many autoplaying instances this is noticeable. `autoplay: false` avoids it; otherwise it is accepted and documented. With play turns only one instance plays at a time, so this case is bounded.

---

## 10. Consumer mapping

| Consumer | Instance | Capabilities | What changes |
| --- | --- | --- | --- |
| **Main canvas** | `storybook-preview-iframe`; main, host, live, routing main | all | Nothing observable. Untargeted sends before the first envelope are queued in order instead of posted immediately. Prototype: registered as kind `main`; nothing is queued per record; the element in the seat can be replaced by an adopted pooled frame (19.14) |
| **Ref, same origin, current version** | `storybook-ref-<id>`; ref, foreign, live, routing main | baseline, plus what it acknowledges | Attributed by window, so the bug class of #26304, #34100, #34105 (map) cannot recur. Args really addressed. Own toolbar and globals (flag). Debugger controls once it runs the frame-local instrumenter |
| **Ref, cross origin or older version** | same | baseline only | Attribution, addressing and globals work without cooperation. Debugger stays detached. No reload-free retarget, no autoplay control. A dev-mode ref composed by a manager that is not on a loopback host, and not on the ref's own origin, still needs `security.insecureIframeMessaging` in the ref's config (`pm/index.ts:54-69`, `:316-331`; `shared/utils/local-hosts.ts:2`) |
| **Review thumbnail** | `storybook-instance-…`; instance, host, **muted**, scoped | `embed`, `freeze`, `content-size` (URL contracts only; a muted frame cannot negotiate) | `data-is-storybook-thumbnail` and its transport branch go. The scheduler becomes shared; the raw resize matching moves into the registry; observers, eviction and freeze stay. Ref stories as thumbnails stay out of scope. Prototype: the attribute and the branch are gone and the frame is a muted instance; the pool boots through the same scheduler; the raw resize matching did not move into the registry; the grid is not pooled |
| **Manager-docs** | one live scoped instance per **seat**; occurrences are the addon's (`storyId#occurrence`, spike:`runtime/page-model.ts:179-182`) | all, on a current preview | Stock toolbar tools in a scope (frameless for unseated occurrences); actions and interactions from `instance.channel`. Keeps its page model and play scheduler. The overlay layout is new work (prototype 10). See the milestones in section 12 for what is and is not reachable |
| **Many-story canvas** | N live scoped instances; local and ref stories mixed | per source | Per-tile toolbar and panels through a scope. Page-level panels follow the route, not the clicked tile. That limit is deliberate (section 14) |
| **Frame pool** (the prototype's own; draft #36971 is prior work) | pool frames are registered frames of kind `instance`, mode `live`. There is no `held` mode: a parked frame is hidden, inert and told `UNSELECT_STORY` | — | Built in `manager/components/story/`. For #36971: its private attributes, URL param and pool-only `event.source` lookup should reduce to the registry |
| **`kasper/live-editing`** | not a consumer; a parallel rewrite of the same transport code | — | Section 4.7. Must be ordered against PR 1.1 |

Hosts that are not the manager (section 6.2 gives the per-change outcome):

| Host | Today | Effect of this proposal |
| --- | --- | --- |
| **MCP "preview stories" app** | one `iframe.html?id=` per story in its own page; size messages matched by `event.source` (`code/addons/mcp/src/tools/preview-stories/preview-stories-app-script.ts:141-160`) | None from the manager changes. Preview-side changes must stay inert under a non-manager parent. No toolset can address or inspect a preview instance; whether one should is open question 16 |
| **Docs preview with nested story frames** | each nested preview posts to `window.parent`, the docs preview, which accepts on origin alone (`pm/index.ts:225-228`, `:316-331`) | Affected only by parent-only acceptance, which needs the own-frame exception |
| **Top-level preview** (test-runner, Chromatic, new tab) | no parent | Hello not sent; `await` ignored; instrumenter stores nothing outside the frame |
| **Vitest browser mode** | parent is the orchestrator; instrumenter state leaks onto it | State stays in the tester frame. A non-empty `window.name` must not change `detached` or control states. UNVERIFIED: whether Vitest or Playwright name tester frames |
| **Review open service and MCP review** | drive the thumbnail grid (`core-server/server-channel/telemetry-channel.ts:59-63`) | PR 1.3 and 4.1 migrate that grid; its telemetry must keep working |
| **React Native and custom providers** | `Provider.renderPreview` is the only hook in this repo; the on-device packages are external (`common/satellite-addons.ts:12-16`) | UNVERIFIED: an on-device preview reaches the manager over a websocket only, so there is no `event.source` and several devices are several previews with no instance identity. The stamp is named `via: 'websocket'`, not `'server'`, so it does not mislabel such preview events. Someone who knows that integration must confirm the registry and default-recipient changes are inert when no postMessage frame exists |

---

## 11. URL persistence

> **Prototype status.** Built: the `globals` writer ignores a ref's `GLOBALS_UPDATED`. Not built: `UPDATE_QUERY_PARAMS` is still untargeted, and no `refGlobals` param exists. Core does not keep an instance frame's own URL current (5.5).

- **Main instance.** One `args` and one `globals` param, same serialisation and inheritance (`mapi/url.ts:249-311`, `:357-402`). The `globals` writer is guarded to the main instance.
- **Refs.** `args` already describes the route's story (`mapi/url.ts:357-374`). Ref globals are **not** persisted in the first release: URLs are permanent, and the inheritance question is open. Planned follow-up: one `refGlobals` param that is present only on a ref route and holds that ref's user globals. No keying by ref id, so a ref id with a dot cannot be split by the `js` nesting syntax (`mapi/url.ts:290-297`).
- **`UPDATE_QUERY_PARAMS`.** Today it is sent untargeted with all custom params (`mapi/url.ts:337-340`), so an active ref receives the host's `globals` string and would boot from it after a self-reload. It becomes addressed. The main frame gets everything, as today. An active ref gets everything **except** the host's `globals`; `args` (which describes the ref's story on a ref route) and addon custom params still reach it, as today. UNVERIFIED: the reload consequence was read, not reproduced.
- **Clearing a param.** Omitting a key does not clear it in the preview URL (section 5.5). Addressed sends for refs and instances carry an explicit empty value for a cleared param.
- **Secondary instances.** Core persists nothing in the manager URL. It keeps each frame's own URL current. An owner that wants shareable state writes its own param; `api.setQueryParams` leaks such params into the main preview's URL (`mapi/url.ts:339`, `mprev/FramesRenderer.tsx:75-79`), which is accepted as cosmetic.
- `<refId>_<storyId>` paths, the `refId` preview param and lowercase ref ids are untouched.

---

## 12. Phased delivery plan

> **Prototype status.** The plan below stands as a plan. The prototype is not this PR sequence, but it covers parts of it:
>
> - PR 0.1: not built. There is no characterisation suite and no composition spec in `code/e2e-internal`.
> - PR 0.2: the sender guard on the `GLOBALS_UPDATED` URL writer and the local-only `SET_GLOBALS` re-apply are built. The bare-`refId` call sites in `mapi/stories.ts` are unchanged.
> - PR 1.1: in part. `pm/frames.ts`, sender resolution by window, the `instanceId` stamp, `refId` from the record, idempotence per event.
> - PR 1.3: in full. Thumbnails are muted registered frames; the attribute and the transport branch are deleted (tests in `pm/index.test.ts`).
> - PR 1.2, 1.4, 2.1 as written, 3.1 and 3.2: not built. Globals for refs follow the rule in 5.3 ("As built"). The instrumenter change is the one in the note of 7.2.
> - Phase 4: PR 4.1 is built under other names and without a public export (note there). PR 4.2 and 4.3 are not built at `e516b97e4e89`; a scope is in progress and not committed ("Prototype status" after section 0).
> - Phase 5: not built. Play turns were built instead (18.0).
> - Phase 6: the pool exists as the prototype's own (section 9, 19.14). Manager-docs is not rebuilt.
> - Phase 7: canvas and ref frames are registered. The seat components are not built.
> - Phase 8: promotion by state and a re-seat are built in simpler forms (20.6 notes, 19.14), plus three small items (note there). Sessions and the route binding are not built.
>
> Tests that exist for the prototype's modules: `pm/frames.test.ts`, `mprev/utils/canvasSeat.test.ts`, `pw/playTurn.test.ts`, `manager-api/tests/{globals,channel}.test.ts`, `manager-api/tests/url.test.js`, and in `manager/components/story/`: `framePool.test.ts`, `storyInstance.test.ts`, `frameFacts.test.ts`, `frameHost.test.ts`, `framePositioner.test.ts`, `openInCanvas.test.ts`, `storySrc.test.ts`, `forwardKeydown.test.ts`.

Each PR is shippable alone. "Minor" means safe for 11.x. Phase numbers are kept from the first draft; the dependency list at the end gives the real order.

### Phase 0: safety net

**PR 0.1 Characterisation tests**
- Scope: pin current behaviour. No source change.
- Files: new `pm/getEventSourceUrl.test.ts`; additions to `pm/index.test.ts` and `manager-api/tests/{refs,events,stories}.test.ts`; a `FramesRenderer` story; a composition spec in `code/e2e-internal` against the internal Storybook's ref (`code/.storybook/main.ts:151-157`). No e2e spec covers composition today.
- Tests:
  - same-origin host and ref, root vs subpath refs (#34100), refId tiebreak (#34105), cross-origin (location throws);
  - every in-core `options.target` caller. There are seven: the three raw emits with a bare `refId` (`mapi/stories.ts:798-813`, `:1271-1275`), three through `api.emit` (`mprev/Preview.tsx:71-75`, `manager/components/sidebar/Tree.tsx:564-568`, `manager/components/sidebar/SearchResults.tsx:169`), and the hard-coded `storybook-preview-iframe` in `mapi/globals.ts:70-75`;
  - a `renderPreview` canvas with its own connected iframe, both directions;
  - `PRELOAD_ENTRIES` for a configured ref whose frame is not rendered;
  - a record of which manager-only core events the manager receives from the main preview in a normal session (input for the role gate).
- Minor: yes.

**PR 0.2 Standalone fixes**
- Scope: sender guard on the `GLOBALS_UPDATED` URL writer; `SET_GLOBALS` re-apply only for local senders; the bare-`refId` call sites use the `storybook-ref-<id>` form, **guarding the undefined `refId`** of local stories (fallback untouched). For the `PRELOAD_ENTRIES` site this alone does not give refs sibling preloading, because of the `sourceType !== 'local'` return (`mapi/stories.ts:1258-1260`).
- Files: `mapi/url.ts`, `mapi/globals.ts`, `mapi/stories.ts`.
- Tests: `url.test.js`, `globals.test.ts`, `stories.test.ts` (emitted target).
- Minor: yes.

### Phase 1: identity and transport

Precondition for the whole phase: the ordering against `kasper/live-editing` and #36971 is settled (open question 3), and the security owner has reviewed against the unpublished advisories.

**PR 1.1 Registry and sender resolution**
- Scope: `frames.ts` behind a non-globalised entry; identity-first resolution; per-`MessageEvent` idempotence; `instanceId`, `via` and record-derived `refId` stamps, including the websocket stamp; typed `ChannelEvent`; foreign parse options; the exact `insecureIframeMessaging` semantics; legacy adoption inbound; `getEventMetadata` prefers the record; sibling-preload guard becomes "sender is the active primary".
- Files: `pm/{index.ts,frames.ts,getEventSourceUrl.ts}`, `channels/types.ts`, `channels/index.ts`, `channels/websocket/index.ts`, `mprev/{Iframe.tsx,FramesRenderer.tsx}`, `manager-api/lib/events.ts`, `mapi/stories.ts`, `docs/api/main-config/main-config-security.mdx`.
- Blast radius: every inbound manager message.
- Tests:
  - PR 0.1 suite stays green;
  - `code/e2e-internal/iframe-messaging.spec.ts` is a must-stay-green gate (it pins a foreign window, a navigated frame inbound and a navigated frame outbound, `:36`, `:45`, `:83`, `:116`), extended with two same-origin frames and a registered frame after reload;
  - new unit cases: spoofed envelope `refId`, navigated frame in dev, unregistered frame adopted, a symbol-bearing payload from a foreign frame;
  - under `insecureIframeMessaging`: parent window, same-origin non-frame window, muted frame;
  - the two spike test scenarios (an addressed send reaches one of several same-URL frames; a message from one of several same-URL frames is accepted and attributed) are **re-expressed against the registry**. They cannot be ported: `pm/index.ts` and `pm/getEventSourceUrl.ts` are unchanged since the spike base, but `pm/index.test.ts` has changed, and both tests assert on `data-manager-docs-instance` selectors that this proposal removes.
- Minor: yes, after security review.

**PR 1.2 Addressing**
- Scope: alias resolution in the transport; per-record outbox with options, replacing both manager-side flush paths; bounded pre-registration buffer; flush only on the target's connect; document tracking with tentative bumps; the three delivery classes with page-wide replay; known-ref-without-frame rule; staged unknown-target rule; legacy outbound adoption; manager-side handling of `PREVIEW_RELOADING` (mark `reloading`, queue). The event constant lands with whichever of PR 1.2 and PR 3.1 merges first.
- Kill switch: a temporary `features` flag (name to be decided) restores DOM-attribute addressing and the shared buffer for one minor. This PR changes startup ordering and targeted delivery for every user.
- Files: `pm/{index.ts,frames.ts}`, `channels/types.ts`, `mprev/FramesRenderer.tsx`, `core-events/index.ts`, `MIGRATION.md`.
- Blast radius: every targeted send and startup ordering.
- Tests: each caller from PR 0.1 asserted against the exact window; deep link to a ref story; target before load; reload detection including hello-then-load order and the rollback case; `MANAGER_INERT_ATTRIBUTE_CHANGED` reaching two live frames and replayed to a late one; the e2e gate from PR 1.1.
- Minor: yes. The drop of unknown legacy targets waits for 12.0.

**PR 1.3 Muted mode, thumbnails**
- Scope: thumbnails register as muted; delete the thumbnail attribute and branch.
- Files: `pm/index.ts`, `review/{CollectionGrid.tsx,usePreviewThumbnail.ts}`.
- Tests: existing thumbnail test (`pm/index.test.ts:320`, map); muted under `insecureIframeMessaging`.
- Minor: yes.

**PR 1.4 Bus hygiene**
- Scope: section 4.3 step 11 (namespaces, sender-role gate, `NAVIGATE_URL` guard) and 4.4 step 7. The sender table moves out of `core-server`.
- Files: `pm/index.ts`, `core-server/utils/event-senders.ts` (moved), `core-server/utils/get-server-channel.ts`, `MIGRATION.md`, `docs/sharing/storybook-composition.mdx`.
- Blast radius: composition; security-sensitive.
- Tests: one per dropped namespace; forged `CHANNEL_WS_DISCONNECT`, `STORY_INDEX_INVALIDATED` and `SAVE_STORY_RESPONSE` from a ref; a non-hash `NAVIGATE_URL` and one with options from a ref; a third-party addon event and a `#hash` `NAVIGATE_URL` from a ref still delivered.
- Minor: yes. The namespace drop and the server-only gate are security fixes and are not gated on prototype 2; prototype 2 informs the MIGRATION text and the 12.0 step for host frames.

### Phase 2: globals for refs

**PR 2.1 Per-ref globals**
- Scope: section 5.3 behind `features.experimentalRefGlobals`; `globalTypes` sanitiser; ref `toolbar.shortcuts` ignored; not-writable fallback; memoised getters; addressed `UPDATE_QUERY_PARAMS`.
- Files: `mapi/{globals.ts,refs.ts,url.ts}`, `types/modules/{api.ts,core-common.ts}`, `toolbar/utils/register-shortcuts.ts`, docs for the flag.
- Blast radius: opt-in; then every toolbar addon on ref routes.
- Tests: `globals.test.ts`, `refs.test.ts`; host and ref with equal, different and missing `globalTypes`; old payload shapes; lazy ref before its first `SET_GLOBALS`; a React-element-shaped title and `right`; a ref that declares shortcuts; a ref that never echoes; getter identity across renders; composition e2e.
- Minor: yes with the flag off. Default on in 12.0. Must not be enabled by default before PR 1.1's foreign parse rule exists.

**PR 2.2 (needs decisions)** `refGlobals` URL param; opt-in linking for matching types.

### Phase 3: instrumenter

**PR 3.1 Frame-local state**
- Scope: section 7.2, plus `PREVIEW_RELOADING` at the debugger's reload site.
- Files: `instrumenter/{instrumenter.ts,typings.d.ts}`, `typings.d.ts`, `pw/render/StoryRender.ts`, `core-events/index.ts`, the sender table.
- Blast radius: every project that debugs play functions; addon-vitest browser mode.
- Tests: `instrumenter.test.ts`: restore across the forced reload; two frames of one story; a foreign `window.name` preserved and not treated as detached; hostile envelope (wrong story id, oversize, wrong shape) ignored; stale story id not restored; addon-vitest browser mode (nothing written to the orchestrator); a nested docs story frame; a top-level `iframe.html`.
- Minor: yes. **Prototype 4 is a merge gate**, including a size and timing measurement on a long play.
- Can ship early: it depends on nothing, and by reading it fixes an overwrite that exists today between thumbnails and the main canvas.

**PR 3.2 Panel**
- Scope: section 7.3 without the session factory: controls gated on the ref's persistence marker, addressed debugger events, match by `instanceId`.
- Files: `ct/{Panel.tsx,renderLifecycle.ts}`, `component-testing/manager.tsx`.
- Tests: panel stories with a ref; a background frame with the same story id does not overwrite control states; an old same-origin ref stays detached.
- Minor: yes. Needs PR 1.1 and an answer to open question 13. It takes effect for a ref only once that ref is built with PR 3.1.

### Phase 4: experimental instance API

> **Prototype status.** PR 4.1 is built under other names and without a public export. There is no `experimental_createPreviewInstance`, no `mapi/instances.ts` and no `mprev/PreviewInstanceFrame.tsx`.
>
> - The registry and `createInstanceChannel` are in `pm/frames.ts`.
> - The component is `Story` in `manager/components/story/Story.tsx`, with `storyInstance.ts` (`createStoryInstance`), `usePreviewFrame.ts`, `storySrc.ts`, `frameFacts.ts` and `forwardKeydown.ts`.
> - `api.emit` passes `storybook-instance-*` targets through (`mapi/channel.ts`).
> - The scheduler was not moved. It stays at `review/previewScheduler.ts` and gained `prioritizePreview`; the pool boots through it.
> - Thumbnails did not move onto the component. They are registered as muted instance frames and get `id={frameId}` (`review/CollectionGrid.tsx`).
> - The "live-instance ceiling" is the pool cap per surface (`DEFAULT_MAX_FRAMES = 8`, `DEFAULT_MAX_PARKED = 3`).

**PR 4.1 Instances (baseline only)**
- Scope: scoped routing, `createInstanceChannel`, instance store with pending/reported, `experimental_createPreviewInstance` and the hook, `PreviewInstanceFrame` with the extended contract, content size in the registry, shared scheduler with `boot`, one URL builder, keyboard and navigation forwarding, `api.emit` passes `storybook-instance-*` through, the live-instance ceiling. Thumbnails move onto the component.
- Files: `pm/*`, `mapi/channel.ts`, new `mapi/instances.ts`, new `mprev/PreviewInstanceFrame.tsx`, `review/previewScheduler.ts` (moved), `review/{CollectionGrid.tsx,usePreviewThumbnail.ts}`, `mapi/{shortcuts.ts,url.ts}`, API docs.
- Blast radius: opt-in, plus the review grid.
- Tests: store unit tests including the four non-convergence cases of section 5.5; a story with two instances of one story and different args; "no thumbnail event reaches manager state"; a thumbnail's URL is unchanged; hook under StrictMode double-invoke.
- Minor: yes (experimental). Needs PR 5.1, PR 1.2 and a chosen open-service mitigation (section 8).

**PR 4.2 Scope**
- Scope: `PreviewInstanceScope` with both source kinds; scope channel with `last()` and the websocket leg; scope-aware `useSharedState`; instance-local query params; `useParameter` and the panel container derive from state.
- Files: `manager-api/root.tsx`, `manager/container/Panel.tsx`, `channels/index.ts`.
- Blast radius: the hook change touches every addon using `useParameter`.
- Tests: stories with `play` (component tests are stories): two instances with different globals and stock toolbar tools; a frameless source.
- Minor: yes.

**PR 4.3 First-party scope safety**
- Scope: Controls, Actions and Interactions read the API from context; the interactions session factory; themes, the docs Code panel and a11y read the scope's channel and params; Save/Create re-enabled in a scope.
- Files: `controls/manager.tsx`, `controls/components/ControlsPanel.tsx`, `actions/containers/ActionLogger/index.tsx`, `component-testing/*`, `ct/{panelStore.ts,renderLifecycle.ts}`, `code/addons/themes/src/theme-switcher.tsx`, `code/addons/docs/src/manager.tsx`, `code/addons/a11y/src/components/A11yContext.tsx`.
- Tests: existing panel stories plus scoped ones; Save in a scope serialises the instance's args; a scoped theme switcher lists the instance's themes.
- Minor: yes.

### Phase 5: cooperative preview protocol

> **Prototype status.** Not built. There is no `autoplay` param; `pw/embedMode.ts` is unchanged. A live instance boots without `embed` and plays, one at a time through play turns (18.0). A static instance (`embed=true&freeze=true`) does not play.

**PR 5.1** `autoplay=false` param, and the content-size opt-in for non-embed frames. Files: `pw/embedMode.ts`, `pw/PreviewWithSelection.tsx`, `pw/setupContentResizeBroadcast.ts`. Minor: yes. **Ships before PR 4.1.** Reconcile with PR #36893 on its integration branch.

**PR 5.2** Parent-only acceptance. Not a new implementation: depends on `kasper/live-editing` landing, or cherry-picks its rule with the own-frame exception and the top-level rule. Breaking, with a `MIGRATION.md` entry. Minor: **no** (12.0, or 11.x only if that branch ships there).

**PR 5.3** Handshake (emitted from `createBrowserChannel`, late upgrade accepted), `state-replace` with barrier, `await-state`, store `replace` methods. Files: `pw/{Preview.tsx,PreviewWithSelection.tsx}`, `pstore/{ArgsStore.ts,GlobalsStore.ts}`, `channels/index.ts`, `core-events`, the sender table. Tests: `PreviewWeb.test.ts` (single render, barrier after teardown with a long play), store unit tests, new preview against a stubbed old manager and the reverse, the non-manager hosts of section 6.2. Minor: yes (additive). Needs PR 1.2, PR 4.1 and PR 5.2.

PR 5.4 is split into six PRs. The design behind them is section 18.

**PR 5.4a Play characterisation tests**
- Scope: pin today's play behaviour. No source change.
- Files: `pw/render/StoryRender.test.ts`, `pw/PreviewWeb.test.ts`.
- Tests: items 1-16 of section 18.8. Besides the held and autoplay logs: the mount-in-play log and its two error variants, the renderer-reported error path, key listeners and window listeners, a rerender during play, a pass aborted before its gate, the remount-then-reselect race, and the logs of an embed frame and an inline docs render of a mount-in-play story.
- Minor: yes. Depends on nothing; can merge today. **PR 5.4b is not opened before this is merged**: these logs are the only proof of "autoplay unchanged".

**PR 5.3a Handshake only (split out of PR 5.3)**
- Scope: `PREVIEW_HELLO`, `MANAGER_HELLO`, `PREVIEW_HELLO_ACK`; emitted from `createBrowserChannel` on the preview side; late upgrade accepted; the granted set readable as a level by preview code, per document. No `state-replace`, no `await-state`.
- Files: `channels/index.ts`, `pm/{index.ts,frames.ts}`, `core-events/index.ts`, `manager/globals/exports.ts` (generated), the sender table.
- Blast radius: one extra envelope per preview document; ignored by old managers and non-manager parents (`prop:587-594`).
- Tests: new preview against a stubbed old manager and the reverse; hello after another first envelope; a grant that arrives before `Preview.setupListeners` is still seen; a reloaded document says hello again; the non-manager hosts of section 6.2.
- Minor: yes, if the security owner confirms it does not need PR 5.2 (open question 5 of section 18). Otherwise it stays inside PR 5.3 and PR 5.4c moves to 12.0 with it. Needs PR 1.2. PR 5.3 shrinks to `state-replace`, `await-state` and the store `replace` methods, and depends on this PR.

**PR 5.4b Play control in the preview**
- Scope: section 18.3. The mount-cycle record and play state in `StoryRender`; the gate reads a release; `play()`, `cancelPlay()`, `restart()`, the `disposed` report; `PLAY_STORY`, `CANCEL_STORY_PLAY` and `STORY_PLAY_STATE_CHANGED` handled in base `Preview`, observed where a render joins `storyRenders`; `FORCE_REMOUNT { isDebugging }` plays; an args update on a played mount-in-play story replays; the instrumenter's two listeners (section 18.6). Reporting stays off until a grant or a tokened command. The spike's stored closure and its `torndown` reset are **not** ported.
- Commits, in order: (1) `reloadDocument()` extracted from `SR:507-508`, no behaviour change; (2) the cycle record, gate and reports; (3) `remount()` does not render after its owner disposed the render; (4) a debugging remount plays on a held render; (5) Hunk H, a held non-errored mount-in-play story calls `showMain` at its gate. Commits 3 to 5 are the behaviour changes on existing paths, each with its test. **Commit 5 merges together with PR 5.4e or is held back until then**, because it changes what a review thumbnail of such a story measures.
- Files: `pw/render/StoryRender.ts`, `pw/Preview.tsx`, `pw/PreviewWithSelection.tsx` (one line), `core-events/index.ts`, new `core-events/data/play.ts` for the payload types, `core-server/utils/event-senders.ts` (or its moved location after PR 1.4), `manager/globals/exports.ts` (generated list of core-events exports; the three new names are a required change, not an incidental one), `instrumenter/instrumenter.ts`.
- Blast radius: every story render passes the new gate lines, the two wrapper lines, the `finally` and the `runPhase` hook; by reading they are synchronous private writes with no new await and no new emit (section 18.3). The play block `SR:334-383` is unchanged. Commits 3 to 5 reach the held renders that exist on `next` (embed frames, which is every review thumbnail, and inline docs stories with the default `autoplay: false`) as soon as this PR merges.
- Tests: items 17-53 of section 18.8. No existing assertion is expected to change; an edited one is a red flag for review.
- Minor: yes (additive), after PR 5.4a is merged. Needs PR 5.4a. It does not depend on PR 5.1's code.

**PR 5.4c `play-control` capability and instance API**
- Scope: sections 18.4 and 18.5. The preview offers `play-control` unless `shouldFreeze`; the manager grants it to live scoped instances and calls `enablePlayReporting()`; `reported.play` with its lifetime rules; `instance.play()` and `instance.cancelPlay()` with the settlement rules, the one re-send and the args hold; foreign-report validation; `onPlayRequest` on `PreviewInstanceScope`; the scoped interactions session resets on `queued`, `idle` and `aborted`, shows "not run" on `idle`, derives Next and End from the play state, and maps Rerun to `onPlayRequest`.
- **The scoped debugger stays off for held instances in this PR.** PR 5.4d turns it on.
- Files: `pw/Preview.tsx` (grant wiring), `mapi/instances.ts`, `manager-api/root.tsx`, `ct/{Panel.tsx,renderLifecycle.ts}`, API docs for the experimental exports.
- Blast radius: opt-in; instances only. The main canvas and refs are not granted.
- Tests: the PR 5.4c list in section 18.8; the two e2e scenarios in `code/e2e-internal`.
- Minor: yes (experimental). Needs PR 5.4b, PR 5.3a, PR 4.1 and PR 5.1; the scope and panel parts need PR 4.2 and PR 4.3 and can follow separately.

**PR 5.4d Debugger in held instances**
- Scope: after its own reload, an instrumenter that restored a session from the frame-local envelope emits one local `PLAY_STORY { isDebugging: true }` at the story's first `loading`. The scoped panel enables debugger controls for a held instance that shows the frame-local marker (`prop:670`).
- Files: `instrumenter/instrumenter.ts`, `ct/Panel.tsx`.
- Blast radius: debug sessions in held frames. Inert on an autoplaying preview, where the gate plays anyway and a tokenless command reports nothing.
- Tests: `instrumenter.test.ts` (one emit after a restored session, none for a stale or foreign envelope); the debugger-reload scenario of prototype 4 in a held scoped instance.
- Minor: yes. Needs PR 3.1 and PR 5.4b; the panel part needs PR 4.3. **Prototype 4 is a merge gate.** Without this PR the debugger is not offered in a held instance.

**PR 5.4e "Nothing mounted" for thumbnails**
- Scope: a new raw message `iframe.play` with `{ storyId, state, mounted }`, posted by an embed document at freeze time; a validating parser; the manager stores it in `reported.play` for the frame; the review grid settles the cell and draws a placeholder for `mounted: false`. The `iframe.resize` payload is **not** changed. Played thumbnails are **not** enabled here.
- Files: `shared/constants/iframe-resize.ts` (or a sibling file), `pw/setupContentResizeBroadcast.ts`, `pw/PreviewWithSelection.tsx`, `review/{usePreviewThumbnail.ts,previewThumbnailState.ts,CollectionGrid.tsx}`; after PR 4.1 the matching moves to `pm/frames.ts`.
- Blast radius: review thumbnails only. The MCP preview app reads its own size message and is not affected.
- Tests: the PR 5.4e list in section 18.8.
- Minor: yes. Needs PR 5.4b. It reads the message in the grid's hook if PR 4.1 has not merged and in the registry otherwise.
- Follow-up, not in this plan: played thumbnails. It needs the tri-state `autoplay` param, slot release and the spinner fallback moved to the frozen message, `inert` and the pre-freeze styles delayed until the freeze, a prototype, and a decision by the review owners.

**PR 5.4f (optional follow-ups, independent of each other)**
- `remount()` does not leave the render marked torn down, so a remounted render is reusable by the `STORY_UNCHANGED` shortcut (`pw/PreviewWithSelection.tsx:458-469`). Changes that decision for all users after any Rerun; own `PreviewWeb` tests; stops hot updates from resetting played seats. Minor: to be decided with the test evidence.
- `runPhase` ignores a superseded cycle, so a cut-off play that ends late can no longer write the phase or emit into the next cycle. Changes the phase events of every remount during play. Minor: to be decided with the test evidence.
- Release `disableKeyListeners` and the window listeners when a play error is rethrown (`SR:366-379`). Touches the play block, so it ships alone with PR 5.4a's logs as its gate. Minor: yes.
- Serve a run that arrives during `completing` at once (section 18.9). Minor: yes.

**Changes to the rest of section 12:**

- **The consumer list of PR 5.4 changes.** Play control serves manager-docs and manager-owned docs frames. Review thumbnails get the placeholder signal of PR 5.4e only; "a story whose play opens a dialog shows the closed state" stays true for them until the played-thumbnail follow-up.
- PR 5.1 gains: `autoplay` read once at construction (from PR #36893); the decision on tri-state `autoplay=true` with `embed=true`; `autoplay` as a core URL key (omitted by `getStoryHrefs`, left out of `UPDATE_QUERY_PARAMS` for primaries, refused in `PreviewInstanceOptions.queryParams`); the decision on PR #36893's docs behaviour change and the wording of its `MIGRATION.md` entry.
- PR 3.1 and PR 5.4b share `reloadDocument()`: whichever merges second puts the `PREVIEW_RELOADING` emit inside it, so the debugger's reload and the restart reload are both announced.
- PR 4.3 gains the scoped-session rules of section 18.6.
- Dependencies, replacing the 5.x lines:
  - 5.4a: independent
  - 5.4a → 5.4b
  - 1.2 → 5.3a → 5.3 (5.3 also needs 4.1 and 5.2)
  - {5.4b, 5.3a, 4.1, 5.1} → 5.4c
  - {3.1, 5.4b} → 5.4d, gated on prototype 4; its panel part needs 4.3
  - 5.4b → 5.4e; 5.4b's Hunk H commit merges with 5.4e
- Milestone table: the row "+ PR 5.4 or the play-control proposal" becomes two rows. "+ PR 5.4c": play scheduling with one extra render per scheduled play and reload-on-cancel; no debugger in held seats. "+ PR 5.4d": debugger stepping in held seats, continuing by itself after its reload.
- Section 13, last row: "`StoryRender` deferred play, `runInstancePlay`/`cancelInstancePlay`/`hasDeferredPlay`, the `torndown` reset" are dropped from the spike's core diff at PR 5.4b and not replaced one for one; the addon drops the pause latch and its play transport at PR 5.4c, and `runDebuggedPlay` at PR 5.4d.
- Documentation: API docs for `play()`, `cancelPlay()`, `reported.play` and `onPlayRequest`, including that a play which never returns keeps the promise open (PR 5.4c); a `MIGRATION.md` note for the three visible preview changes of PR 5.4b (a remount no longer renders a story its owner already tore down; a debugging remount plays on a held render; a held mount-in-play story no longer shows the preparing spinner). (The first of those three is already on `next` through #37871.)

### Phase 6: consumers and removals

> **Prototype status.** The first bullet is overtaken. The prototype has its own pool on the registry (section 9, 19.14), not a rebuild of #36971, and no `held` mode. Manager-docs is not rebuilt on it.

- Frame pool (#36971) rebuilt on the registry; `held` mode added only if it needs it.
- **Manager-docs transport, state, toolbar and panels rebuilt on the public API.** Not "manager-docs as a labs package": that needs two things outside this plan (below).
- 12.0: drop unknown legacy targets; remove legacy adoption in both directions; reject reserved ref ids; drop manager-only core events from host frames; ref globals on by default.

**What manager-docs can do at each milestone:**

| After | Reachable | Not reachable |
| --- | --- | --- |
| Phase 4 (with 5.1) | isolated frames, per-seat args and globals, stock toolbar in a scope, plays off | every seat reuse reloads; plays cannot be run on demand (remount does not play when autoplay is off, and the option is fixed in the URL at creation), so it is all plays or none; no mount point |
| + PR 5.3 | reload-free reuse on current previews; non-URL-safe initial state | play scheduling; mount point |
| + PR 5.4 or the play-control proposal | play scheduling | mount point |
| + hosting (#38251, or an interim core-internal mount behind a feature flag) | parity with the spike | — |

Prototype: "every seat reuse reloads" in the first row did not hold. A pooled frame is re-used without a reload on a baseline preview, with existing events plus `UNSELECT_STORY` (5.5, 6.1). The limits: a preview without the `UNSELECT_STORY` handler cannot be parked idle; a composed Storybook whose preview leaves a convergence step unanswered gets no warm frames; args that are not URL-safe arrive after the first render. And plays are not "all or none": live instances play one at a time.

The spike's play scheduler drives `hasDeferredPlay`, `runInstancePlay` and `cancelInstancePlay` on `__STORYBOOK_PREVIEW__`, backed by a `deferredPlay` hunk in `StoryRender` (spike:`code/addons/manager-docs/src/preview.ts`, `runtime/iframe-plays.ts`). It mounts through `types.experimental_MANAGER_DOCS` plus a manager `Preview.tsx` hunk (spike:`code/addons/manager-docs/src/manager.tsx`). On `next`, `types/modules/addons.ts:496` has only `experimental_PAGE`, and the only canvas replacement is `provider.renderPreview`, which an addon cannot set.

**Dependencies:**

- `kasper/live-editing` and #36971 ordering → 1.1
- 0.1 → 1.1 → {1.2, 1.3, 1.4}
- 0.2 → 2.1 (default-on also needs 1.1)
- 3.1: independent, gated on prototype 4
- 3.2: needs 1.1 and open question 13
- 5.1 → 4.1 → 4.2 → 4.3; 4.1 also needs 1.2
- 5.2 → 5.3; 5.3 also needs 1.2 and 4.1

Phases 0, 2.1 and 3 close the composition issues without any new public API.

**Documentation deliverables**, attached to the PRs above:

- `docs/api/main-config/main-config-security.mdx`: `insecureIframeMessaging` semantics (PR 1.1).
- `docs/sharing/storybook-composition.mdx:29` ("Addons in composed Storybooks will not work as they normally do") and `:71` (security flags) (PR 1.4, PR 2.1).
- API docs for the `experimental_` exports and the flags (PR 2.1, PR 4.x).
- `MIGRATION.md`, for behaviour that changes without opt-in:
  - refs no longer exchange `UNIVERSAL_STORE:*` and `services:*` with the host;
  - `PREVIEW_KEYDOWN` from a non-active ref is ignored;
  - server-only core events from any frame, and manager-only ones from refs, are dropped;
  - `NAVIGATE_URL` from a ref is hash-only;
  - `UPDATE_QUERY_PARAMS` is addressed; a ref no longer receives the host's `globals`;
  - the outbound buffer is bounded;
  - `insecureIframeMessaging` no longer admits unregistered windows or muted frames;
  - a debug session does not survive a reload the debugger did not cause;
  - 12.0: unknown-target drop, legacy adoption removal, reserved ref ids, ref globals default, parent-only acceptance.

### Phase 7: refs and the main canvas through the component

> **Prototype status.** `useCanvasSeatSet`, `CanvasChrome`, `useCanvasSelection`, `CanvasStory`, `CanvasSeats`, `claimHostPrimary`, the `Viewport` `frame` slot and a `<Story>` core shared with the canvas do not exist. The canvas and ref frames are still rendered by `FramesRenderer` and `IFrame`.
>
> - Built, under other names: `IFrame` registers every canvas frame in a layout effect (`registerPreviewFrame` through `getCanvasFrameInit` for refs, `mountCanvasSeat` for the main id). `FramesRenderer` provides `CanvasSeatContext`. A registered canvas or ref frame is recognised by its window, and a ref's `refId` comes from its record.
> - Not built: role claims and claim stacks, the bounded addressed buffer, removal of the DOM scans (`isAllowedSender` and `getFrames` remain for unregistered senders).
> - PR 7.3a and 7.3b (`pendingHostGlobals`, the `globalTypes` seed, per-key ownership): not built. The globals rule that is built is in 5.3.
> - So "one `<Story>` for every preview" is not yet true. What is true: one registry and one pool for every preview, and a canvas that can adopt a `<Story>` frame.

The design behind these PRs is section 19.

Refs and the main canvas through the component. The design is section 19.

**Flags.** Two booleans, because every `features` key is a boolean today: `features.experimentalStoryCanvasRefs` (step 3) and `features.experimentalStoryCanvas` (step 4, implies the first). After the default flips, `features.legacyFramesRenderer` is the kill switch and wins over both. Names to be confirmed. None of these flags exists in the prototype, which is switched by module constants (Prototype status). The names stay as the proposed shipping form.

- The value is read once into a module constant in `mprev/`, so a session never mixes paths. That is safe in the manager: the template sets `FEATURES` before the module script (review). It is also required: nothing passed to `Canvas` as a prop can select the renderer after first mount (19.3).
- A story-only override (a module-level setter read at call time inside `Canvas`'s render function) lets one Storybook run the ledgers on both paths. In a story `globalThis.FEATURES` is the internal Storybook preview's value and a constant cannot differ between stories.

**What Phase 7 does not deliver** (19.12, items A and B): a role move between booted records, and a host preview for no-canvas surfaces. The prototype does deliver a role move between two booted host documents, where `moveBefore` exists (19.14).

**PR 7.0 Canvas characterisation**
- Scope: the four ledgers of section 19.10 against `next`, scenarios 1 to 30 where a baseline exists. No source change. Split in two:
  - 7.0a: the stories, the unit ledgers and the delivery ledger in `pm/index.test.ts`. Scenario 17 is recorded here, against today's transport, because PR 7.2 changes how those sends resolve.
  - 7.0b: the e2e delivery ledger and the additions to the composition specs.
- Files: new `mprev/CanvasContract.stories.tsx`; additions to `pm/index.test.ts` and `manager-api/tests/{globals,url,stories}.test.*`; 7.0b adds to `test-storybooks/portable-stories-kitchen-sink/react/e2e-tests/composition.spec.ts` and to the `code/e2e-internal` composition spec of PR 0.1.
- Blast radius: none.
- Tests: itself.
- Minor: yes. 7.0a depends on nothing and can merge today. 7.0b needs PR 0.1 for the `code/e2e-internal` part. **PR 7.1 is not opened before 7.0a is merged.**
- Flag: none.

**PR 7.1 Seam extraction**
- Scope: `useCanvasSeatSet` (the body of `mprev/FramesRenderer.tsx:62-91` and the defaults at `:57-60`), `CanvasChrome` (CSS and skip link), the `frame` slot on `Viewport`, `useCanvasSelection` (the effect at `mprev/Preview.tsx:60-78`, called at the same place). `FramesRenderer` is rebuilt from the pieces. No behaviour change.
- Files: `mprev/{FramesRenderer.tsx,Preview.tsx,Viewport.tsx}`, new `mprev/{useCanvasSeatSet.ts,CanvasChrome.tsx,useCanvasSelection.ts}`.
- Blast radius: every canvas render, as a pure refactor.
- Tests: PR 7.0a green with no golden change, scenario 21 included; existing `FramesRenderer` and `Viewport` stories.
- Minor: yes. Needs PR 7.0a. Does not need the registry.
- Flag: none.

**PR 7.3a Host globals intent**
- Scope: `pendingHostGlobals` as section 19.2 specifies it: merge of host-addressed keys, the sent mark, per-key clear on a `!ref` `GLOBALS_UPDATED`, one merged re-push on a `!ref` `SET_GLOBALS`, module-scope storage.
- Files: `mapi/globals.ts`, `MIGRATION.md` (difference 5).
- Blast radius: every `updateGlobals` call (bookkeeping only); the re-push after a preview boot or a preview-config HMR.
- Tests: the `mapi/globals.ts` list of section 19.10. This PR changes PR 7.0's emit ledger for scenario 15 (page, then canvas: one extra merged emit); the golden change is declared here.
- Minor: yes.
- Depends on: PR 0.2 (the re-apply runs for local senders only). **Merges before PR 7.2.** If PR 1.2 merges first, it must ship the bounded buffer of the edited `prop §4.4` step 6, not the drop rule, or a global written on a page is lost.
- Interval: between this PR and PR 7.2, a write made while the host preview boots can be sent twice with the same value (today's buffer replay, then the re-push). PR 7.2 removes the buffer leg.
- Interaction: with PR 2.1 only the host-owned remainder of a patch enters the pending patch; whichever of the two merges second adds that test.
- Flag: none.

**PR 7.2 Host role in the registry**
- Scope: `claimHostPrimary`; address resolution with its two legacy rules, for role and ref addresses; routing by kind; element-keyed registration with restore of document state, trust and `refId`; foreign-trust adoption of ref-id frames; claim stacks (R8); `claimDefaultRecipient`; the no-recipient table (bounded addressed buffer, exclusions, move rule); the boot-selection rule; a role-addressed `UPDATE_GLOBALS` is never queued. The legacy `IFrame` registers for canvas seat ids and claims the role for the main id, so both paths use the same registry code from this PR on.
- Files: `pm/{index.ts,frames.ts}`, `channels/types.ts`, `mprev/{Iframe.tsx,FramesRenderer.tsx}`, `MIGRATION.md` (differences 3, 4 and 10).
- Blast radius: every user, on both canvas paths: every send addressed to the host, every send with no canvas mounted, selections made while a seat boots.
- Tests: registry unit tests of section 19.10; scenarios 15, 17, 18, 19, 22 to 25, 27 and 28 against PR 7.0's delivery ledger; `code/e2e-internal/iframe-messaging.spec.ts`; the `test-storybooks` composition spec.
- Minor: yes, after the security review Phase 1 requires.
- Depends on: PR 1.2 and PR 7.3a. Through PR 1.2 it inherits 0.1 → 1.1 → 1.2 and Phase 1's precondition. It can be folded into PR 1.2 if that has not merged.
- Kill switch: PR 1.2's flag, extended to role resolution, the no-recipient buffer and `services:*` addressing, and removed one minor after this PR ships. `features.legacyFramesRenderer` does not restore any of this, because the legacy `IFrame` also claims the role. Inbound routing needs no switch: it follows the kind, so a canvas host seat is heard whether or not its claim succeeded.

**PR 7.2b Services follow the host role**
- Scope: `services:*` from the manager resolved as a role-addressed send (the edited `prop §4.4` step 7).
- Files: `pm/index.ts`, `MIGRATION.md` (difference 6), `docs/sharing/storybook-composition.mdx`.
- Blast radius: composition; security-sensitive.
- Tests: services cases of scenario 17; a new ref-route case for `open-service-sync` in the PR 0.1 composition spec (no such test exists today).
- Minor: yes. **Prototype 13 is a merge gate.**
- Depends on: PR 7.2 and PR 1.4. In the interval after PR 1.4 alone, `services:*` reach no frame on a ref route; after PR 7.2 alone, they reach the active ref, as today.
- Not on the path to PR 7.9.

**PR 7.3b `globalTypes` seed**
- Scope: the seed rule of section 19.2, with its validation, and the module-scope "host `SET_GLOBALS` processed" boolean.
- Files: `mapi/globals.ts`, `mapi/instances.ts`.
- Blast radius: experimental instance consumers in a session with no host preview.
- Tests: a story with a live host-trust instance and no canvas; an instance with its own globals does not change host `globals` or `userGlobals`; a muted instance does not seed; a React-element-shaped title and `toolbar.shortcuts` in a seed are discarded; an HMR re-emit updates the seed; the real host overwrites.
- Minor: yes (experimental surface).
- Depends on: PR 4.1, which needs PR 5.1, PR 1.2 and a chosen open-service mitigation.
- Not on the path to PR 7.9.

**PR 7.4** is merged into PR 7.5. A primary preset with no consumer would break design principle 8 (no core path without a monorepo caller).

**PR 7.5 Step 3: refs through the component**
- Scope: `CanvasStory` (the primary preset: registration and role claim in layout effects, `updatePreviewFrame` on a `src` change, kind and trust from the `seat` prop, scheduler and ceiling exemption) and the shared element module in `mprev/Iframe.tsx`; `CanvasSeats`; ref seats through `CanvasStory`; the host seat still core's `IFrame` in the same seat set. The selection effect is untouched, so nothing is emitted twice. The story-only renderer override. The CI job that runs the internal Storybook with the flag on.
- Files: new `mprev/{CanvasStory.tsx,CanvasSeats.tsx}`, `mprev/{Iframe.tsx,Preview.tsx}` (branch on the constant), `types/modules/core-common.ts`, docs for the flag, the `test-storybooks` kitchen-sink `main.ts`, CI config. If PR 4.1 has merged, `mprev/PreviewInstanceFrame.tsx` moves onto the shared module here; otherwise PR 4.1 does it.
- Blast radius: users of composition who opt in.
- Tests: the PR 7.0 suite on both paths; scenario 19; the DOM ledger of one seat equals the legacy frame's; both composition specs on both flag values.
- Minor: yes, flag off.
- Depends on: PR 7.1 and PR 7.2. It does not depend on PR 4.1: `CanvasStory` uses no instance machinery (19.3).
- Flag: `experimentalStoryCanvasRefs`.

**PR 7.6 Step 4: the host canvas**
- Scope: the host seat through `CanvasStory`.
- Files: `mprev/CanvasSeats.tsx`.
- Blast radius: everyone who opts in.
- Tests: the full matrix of section 19.10 on both paths; the e2e specs that use `previewIframe()`; the focus and F6 stories of `manager/index.stories.tsx`; scenario 17. The e2e gaps listed in 19.10 are closed here or before.
- Minor: yes, flag off.
- Depends on: PR 7.5.
- Flag: `experimentalStoryCanvas`.

**PR 7.7 Dogfood**
- Scope: the flag on in the internal Storybook; two or three sandbox templates on the daily pipeline; the external consumer check of open question 2.
- Files: `code/.storybook/main.ts`, `code/lib/cli-storybook/src/sandbox-templates.ts`.
- Blast radius: this repo.
- Tests: CI on both values.
- Minor: yes.
- Depends on: PR 7.6.

**PR 7.8 Default flip**
- Scope: the new path by default; `features.legacyFramesRenderer` restores the old one.
- Files: `mprev/Preview.tsx`, `types/modules/core-common.ts`, `MIGRATION.md`.
- Blast radius: every user.
- Tests: section 19.10 on both paths.
- Minor: **decision needed** (open question 7). In a minor only if the release owners accept a code-path change for every user with a kill switch; otherwise 12.0.
- Depends on: PR 7.7 having run for one release cycle with no bug that reproduces only on the new path, and the external consumer check done.
- Kill switch: `features.legacyFramesRenderer`.

**PR 7.9 Deletion**
- Scope: remove `FramesRenderer.tsx`, the legacy branch, the `IFrame` export and the `frame ?? <IFrame/>` fallback in `Viewport`. `mprev/Iframe.tsx` stays as the shared element module. The three `features` keys stay as deprecated no-ops until 12.0, so a `main.ts` that still sets one keeps type-checking. `Zoom.IFrame` stays exported.
- Stories: `FramesRenderer.stories.tsx` is ported to `CanvasSeats`; `Viewport.stories.tsx` passes `frame` (it relies on the fallback today, `:51-58`); `Iframe.stories.tsx` renders the shared element.
- Files: `mprev/{FramesRenderer.tsx,FramesRenderer.stories.tsx,Viewport.stories.tsx,Iframe.stories.tsx,Iframe.tsx,Preview.tsx,Viewport.tsx,utils/types.tsx}`.
- Blast radius: users still on the kill switch.
- Tests: section 19.10 on the single path.
- Minor: yes, in the minor after PR 7.8 at the earliest, when the conditions below hold; otherwise 12.0. No public API or DOM contract changes: `FramesRenderer` is imported only by `mprev/Preview.tsx:15` and its own stories.
- Depends on: PR 7.8.

**Follow-ups, not in this phase and independent of each other:**
- the host-role move (19.12, item A), then the pool on the registry (Phase 6) (both prototyped, 19.14);
- a surface beside a mounted `CanvasSeats` (19.12, item B);
- a readiness-driven canvas loader;
- one `Viewport` owner for all seats;
- a selection tracker keyed on `(refId, storyId)` (built in the prototype, `mprev/Preview.tsx`);
- a kept-alive canvas under pages (exists behind `CANVAS_KEEPS_ITS_FRAME`, off);
- a supported way for a custom canvas to render a core seat, or the deprecation of `renderPreview`.

**Dependencies:**

- 7.0a: independent. 7.0b needs 0.1
- 7.0a → 7.1
- 0.2 → 7.3a
- {1.2, 7.3a} → 7.2; 1.2 carries 0.1 → 1.1 → 1.2 and Phase 1's precondition
- {7.2, 1.4} → 7.2b
- 4.1 → 7.3b; 4.1 needs 5.1 and 1.2
- {7.1, 7.2} → 7.5 → 7.6 → 7.7 → 7.8 → 7.9; 7.0b gates the e2e of 7.5
- On the path to 7.9: 7.0a, 7.0b, 7.1, 7.3a, 7.2, 7.5 to 7.8. Not on it: 7.2b and 7.3b
- Nothing on that path depends on Phase 2, Phase 3, Phase 4 or Phase 5. Only 7.3b does, through 4.1 → 5.1

**`FramesRenderer` and the old path are deleted when all of these hold:**

1. The new path has been the default in at least one released version for a full release cycle, with the kill switch available throughout.
2. The parity suite has been green on both paths on `next` for that period, and every shipped entry of the expected-differences table of section 19.7 is in `MIGRATION.md`.
3. No open bug reproduces only on the new path.
4. Every reported use of the kill switch has been triaged; `features` is already in telemetry metadata (map), so use is measurable.
5. The external consumers have been checked for selectors on the id, the title, the attributes, or a `types.PREVIEW` wrapper (done in PR 7.7).

If 3 or 4 cannot be met, the legacy path stays for another cycle. It costs one file and one branch.

### Phase 8: a state-owning story and the route binding

> **Prototype status.** Sessions, the route binding and W1 to W5 are not built; `mapi/stories.ts` and `mapi/refs.ts` are untouched. Built from this phase:
>
> - Promotion by state (PR 8.8), as `StoryHandle.experimental_openInCanvas` and `openStoryInCanvas`, with other rules (20.6 note).
> - A re-seat between two booted host documents (PR 8.9), without the view lease of #36971 and without `state-replace` (19.14). It depends on the `channel.receive` replay that PR 8.10 plans to remove.
> - From PR 8.1: Save and Create throw for a ref story (`controls/manager.tsx`) and the Save bar is hidden; the docgen gate is tracked per ref (`trackDocgenGate` in `controls/components/ControlsPanel.tsx`); the panel refreshes on `STORY_UNCHANGED` and when a ref story was prepared before its index entry (`manager/container/Panel.tsx`).
> - From PR 8.2: the selection effect compares `{ storyId, refId }`, so a switch between a host story and a ref story with the same id selects the story.
>
> The other PR 8.1 items (the `STORY_ARGS_UPDATED` sender guard, `changeRefVersion`, `STORY_SPECIFIED`, the settings `refId`, `parseSerializedParam`) are not built.

The design behind these PRs is section 20.

Phase 8: the route binding, sessions, and moving the main role. The design is section 20.

**Flags.** Booleans, as every `features` key is today. None of the flags below exists in the prototype.
- `features.experimentalRouteBinding` gates PR 8.2 and PR 8.4. `experimental_promoteToCanvas` (PR 8.8) resolves `unsupported` without it.
- PR 8.5 uses Phase 7's `experimentalStoryCanvasRefs` and `experimentalStoryCanvas` if it merges before PR 7.7; otherwise it needs its own flag and kill switch (below).
- `features.experimentalMovableCanvas` gates PR 8.9 and PR 8.10. It implies `experimentalRouteBinding` and `experimentalStoryCanvas`, or their flipped defaults.
- Names to be confirmed.

**What Phase 8 does not deliver** (20.13, items A to F): re-seating without the pool as its caller, or on a preview without `state-replace`; in-frame state and addon-pushed state across a re-seat; re-seating for frames outside the canvas frame layer, for frames with another boot contract, for records that seat an instance session and for ref seats; liveness with nothing bound; state beyond the URL across a new document on a baseline preview. Prototype: a re-seat without `state-replace` is built, and its caller is the canvas, not the pool (19.14). Ref seats and browsers without `moveBefore` stay excluded.

**PR 8.0 Binding characterisation**
- Scope: the URL ledger and the provider ledger, and the eighteen cases of section 20.11, against `next`. No source change. Split in two:
  - 8.0a: the unit cases and the stories on a fake provider channel.
  - 8.0b: the e2e cases (seat `src` at mount, lazy-ref boot, self-reload and the frame's own URL, hash, encoding and Date args, HMR of `initialGlobals` and of a story file, panels after host to ref to host, settings round trips).
- Files: additions to `manager-api/tests/{url.test.js,stories.test.ts,globals.test.ts}`; additions to `mprev/CanvasContract.stories.tsx` (PR 7.0a); 8.0b adds to `code/e2e-internal` and to the PR 0.1 composition spec.
- Blast radius: none.
- Tests: itself. Several pins settle UNVERIFIED items of section 20 and decide the contents of PR 8.1.
- Minor: yes. 8.0a needs PR 7.0a for the story file only. 8.0b needs PR 0.1.
- Flag: none.

**PR 8.1 Standalone fixes**
- Scope, each independent of the owner model and each a visible change with a `MIGRATION.md` entry (differences 23 to 30):
  - the `STORY_ARGS_UPDATED` URL writer stores its fallback timer (`mapi/url.ts:385-390`) and ignores a sender that is not the route's origin; a sender with no source is accepted;
  - `changeRefVersion` clears `storyUpdates` (B9; readiness is kept);
  - Save from UI and the docgen service query are off for a ref story, keyed on the route's `refId`;
  - a host `STORY_SPECIFIED` is ignored while the route's origin is a ref;
  - `settings` remembers the `refId` of the last tracked story;
  - `parseSerializedParam` splits each pair on the first `:` only;
  - only if PR 8.0 confirms them: params before the hash at the four sites; the raw frame-URL path goes through the fixed encoder.
- Files: `mapi/{url.ts,refs.ts,stories.ts,settings.ts}`, `manager-api/lib/url.ts`, `controls/manager.tsx`, `controls/components/ControlsPanel.tsx`, `MIGRATION.md`.
- Blast radius: composition users; every share link and frame URL with a colon in a value; every URL write with a non-empty hash, if that item ships.
- Tests: `url.test.js` (a Date value added to the special-values case, on both paths), `refs.test.ts`, `stories.test.ts`; a Controls story on a ref entry; the PR 8.0 pins change where a bug is fixed, declared per item.
- Minor: yes.
- Depends on: PR 0.2 (the sender guards share its helper), PR 8.0 for the two conditional items. Before PR 1.1 the guards are advisory between refs.
- Flag: none.

**PR 8.2 Route binding: one URL writer**
- Scope: the writer with triggers W1 to W5 and the complete-target skip; W1's `globals` re-attach; the B6 guard; `binding.sync` called from `useCanvasSelection`; the tracker key (origin, storyId), recorded only while the entry is resolved; `args` removed on docs routes; the frame-URL job (B11), with explicit empties to host-trust seats only; non-bound route seats boot without `args` (in `useCanvasSeatSet`); `designated`, `bound` and `paramsFor` as plain functions over the store, sharing the layout's predicates.
- Files: `mapi/{url.ts,stories.ts}`, `mprev/{useCanvasSelection.ts,useCanvasSeatSet.ts,Preview.tsx}`, `types/modules/core-common.ts`, `MIGRATION.md` (differences 11 to 15 and 18 to 22), docs for the flag.
- Blast radius: with the flag on, every navigation, every URL assertion and every frame URL.
- Tests: the `mapi/url.ts` and `mapi/stories.ts` lists of section 20.11 on both flag values; `url.test.js:302-333` changes, declared; the URL ledger with the declared differences; scenarios 3, 6, 7, 13, 14, 22 and 29 of section 19.10 unchanged; `code/e2e-sandbox/addon-controls.spec.ts:68-78`; `code/e2e-internal/navigation.spec.ts:9-36`.
- Note, the window before PR 8.4: W1 reads slots that may be stale after a preview reload. In-session that is harmless: the preview ignores URL args on `SET_CURRENT_STORY` and W4 corrects the text. The first-opened-story effect of difference 14 exists from this PR.
- Minor: yes, flag off.
- Depends on: PR 8.0a, PR 8.1, PR 7.1 (for the hook files; without it the same edits are made in `mprev/Preview.tsx:60-78` and `mprev/FramesRenderer.tsx`), PR 0.2. The send to a seat that lost the binding needs PR 1.2 and is added when it has merged. **Prototype 14 is a merge gate.** Explicit empties to foreign seats are added only after prototype 2 (amended).
- Flag: `experimentalRouteBinding`. It is turned on in the internal Storybook with PR 7.7's dogfood and flips with PR 7.8 or later, on the same criteria.

**PR 8.3** is merged into PR 8.4. A session interface whose only caller is a dev assertion would break design principle 8, as PR 7.4 did.

**PR 8.4 Sessions, document-aware**
- Scope:
  - the types of section 20.2; route sessions as a core-internal facade over module-owned parts (B2, B3, B10), with `deltaOf` in both forms; `RouteBinding` returns sessions; a dev-only assertion that a route session's snapshot equals the store slot;
  - the `documentSeq` stamp on events, with the attribution rule for tentative bumps;
  - B5: at a confirmed document change of an origin's seat, reset the args of that origin's other stories in place, in the slot and in `storyUpdates`; `pendingHostGlobals` answers a repeated `SET_GLOBALS` with pending keys only, and its sent mark is per (key, document);
  - args writes with no connected document are not posted and not buffered;
  - record facts `documentSeq`, `shows`, `preparedHere` and `delivered` kept by the registry.
- Files: new `mapi/sessions.ts` (not a module with an `api`); `mapi/{stories.ts,globals.ts,url.ts}`; `pm/{index.ts,frames.ts}`; `MIGRATION.md` (differences 16, 17 and 31); this proposal's `prop §19.2` and `§19.6` sentences as section 20.10 lists.
- Blast radius: every preview reload, canvas remount and preview-config HMR, with the flag on; every args write made while no document is connected.
- Tests: the lists of section 20.11; scenarios 11 and 25 of section 19.10 with the declared differences; the PR 7.3a list re-run; the manager-api suites green with no stamp; unit tests for `deltaOf` (equal to `buildArgsParam` for URL-safe values; whole top-level values in `patch`, with a nested object and an array; no delta without `initialArgs`; a changed default is not a delta).
- Minor: yes, flag off.
- Depends on: PR 8.2, PR 1.2 (document tracking), PR 7.2, PR 7.3a. Type-only: `PreviewCapability` and `DegradedReason` are declared by whichever of this PR and PR 4.1 merges first. A ref session's `globals` is absent until PR 2.1 and reads fall back to the host as `prop §5.3` says. If PR 4.1 has merged, its instance store implements `PreviewSession` here; otherwise PR 4.1 does it.
- Flag: `experimentalRouteBinding`.

**PR 8.5 One component**
- Scope: `CanvasStory` and `PreviewInstanceFrame` become one `<Story>` core that takes a `PreviewSession`. The preset comes from the record kind: a route session's view writes the DOM contract through `Zoom.IFrame` as today and is exempt from the scheduler and the ceiling; an instance session's view does neither. `CanvasSeats` passes `binding.designated(origin)`. The public hook and frame refuse a route session; a trust mismatch is refused in the registry module (B10). Routing is still by kind (R4).
- Files: `mprev/{CanvasStory.tsx,CanvasSeats.tsx,PreviewInstanceFrame.tsx,Iframe.tsx}`, `mapi/{instances.ts,sessions.ts}`, `pm/frames.ts`.
- Blast radius: the review grid, and whoever runs the canvas path it replaces.
- Tests: the four ledgers of section 19.10 on both paths with no golden change; PR 4.1's instance stories; "no thumbnail event reaches manager state"; the session list of section 20.11.
- Minor: yes.
- Depends on: PR 7.6, PR 4.1, PR 8.4.
- Timing and flag, one of two:
  - merged before PR 7.7: Phase 7's flags cover it, and the dogfood and the default flip validate the merged component;
  - merged later: after PR 7.9 those flags are no-ops and the legacy path is deleted, so it would be an unflagged change of the canvas element code for every user. It then carries its own flag and kill switch, its own dogfood cycle and deletion criteria.
  - It does not gate PR 7.7 to PR 7.9 either way: PR 4.1 is not on Phase 7's path, and Phase 7 must not start to depend on Phases 2 to 5.

**PR 8.6 Foreign facts**
- Scope: B8. From a foreign sender, `updateStory`, `storyUpdates` and the instance store keep the keys of `SessionStory` only, and `argTypes` and `parameters` pass the plain-data validation. Ref globals (PR 2.1) are documented as the ref session's projection.
- Files: `mapi/{stories.ts,refs.ts,instances.ts}`, the validator, `docs/sharing/storybook-composition.mdx`, `MIGRATION.md` (difference 32); `prop §4.7` and `§15` question 2(b).
- Blast radius: composition; security-sensitive. A ref that sends non-plain `argTypes` loses those fields; a ref that relied on overwriting other entry fields loses that.
- Tests: a React-element-shaped `name`, a function, a symbol-bearing payload and a deep object from a ref; a ref payload carrying `refId`, `importPath`, `type`, `title` and `tags`; a host `STORY_PREPARED` is untouched; Controls stories on a ref entry and a scoped Controls panel on a foreign instance.
- Minor: yes, after the security review Phase 1 requires.
- Depends on: the plain-data validator, which is PR 2.1's `globalTypes` sanitiser (PR 1.1 ships only the foreign parse options). Either PR 2.1 merges first, or the validator moves into a small PR of its own that PR 2.1, PR 7.3b and this PR all use. The instance-store part needs PR 4.1. Independent of the rest of Phase 8. **Prototype 2 (amended) is a merge gate.**
- Flag: none.

**PR 8.7 Hook subscription (conditional)**
- Scope: only if PR 8.0 confirms that a change of the bound session's args or globals can leave a hook consumer stale (by reading it can, after a non-URL-safe edit). `useArgs`, `useArgTypes`, `useStoryPrepared`, `useGlobals` and `useGlobalTypes` subscribe with `useSyncExternalStore` to a per-origin revision, one for args and facts and one for globals, kept in the owning module's closure. Getter identities stay stable.
- Files: `manager-api/root.tsx`, `mapi/{stories.ts,globals.ts}`.
- Blast radius: every addon that uses those hooks.
- Tests: stories with `play`: an unfocused Controls row and the Save bar after a non-URL-safe edit and after a Reset that only undoes one; a globals tool does not re-render on an args echo; `useViewport`'s effect does not loop; render counts for Controls on a host and a ref story.
- Minor: yes.
- Depends on: PR 8.0. It needs nothing else of Phase 8.
- Flag: none if it is a bug fix; otherwise `experimentalRouteBinding`.

**PR 8.8 Promotion by state**
- Scope: `experimental_promoteToCanvas(instance, { globals? })` as section 20.6 specifies: the navigation with the instance's URL-safe delta, the three paths, B7's gate, filter, bound and once-only rule, the patch computed against the canvas document's report, W2 and W4 keeping an outstanding delivery, refusal of `{ globals: true }` for a foreign instance, `unsupported` without `experimentalRouteBinding`.
- Files: `mapi/{instances.ts,sessions.ts,stories.ts,url.ts}`, `pm/frames.ts` (phases for the idle gate), API docs.
- Blast radius: opt-in.
- Tests: the promotion list of section 20.11.
- Minor: yes (experimental).
- Depends on: PR 8.4, PR 8.5, PR 4.1. PR 5.3 for the `state-replace` and `await-state` paths; without it the baseline path ships alone. **Prototypes 15 and 16 are merge gates.**
- Flag: the `experimental_` name, and `experimentalRouteBinding` on.

**PR 8.9 Re-seating, with the pool's view lease as its caller**
- Scope: section 20.6. It cannot be split from its caller (design principle 8), so it rebuilds the view-lease half of #36971 and is not a small PR.
  - The `canvas-layer` preset; `logged` routing; record facts and the pinned log; the role-id stamp and `via: 'replay'`.
  - The frame layer in the `frame` slot of the host seat's `Viewport`, in place of the host iframe, with the flag on; append-only frames outside `Zoom.IFrame`; the writer in a layout effect; unbound frames hidden with layout.
  - The intent copy; bindability; convergence with `state` in the selection; the ten-step procedure; the listener-only selection; the losing-seat rules; the outbox rule; the service hand-over and the bounded pass-through of in-flight results; the `STORY_SPECIFIED` rule.
  - The allocation and warming rule is #36971's and is not redesigned here (not read). The PR 8.9 scope is the no-send bind only: with no bindable seat, the bound seat is retargeted as today.
  - `scripts/bench/utils.ts` selects `#storybook-preview-iframe`. The grant rule of `prop §18.4`. R4 and R5 as amended.
- Files: `mprev/{CanvasSeats.tsx,Viewport.tsx,Iframe.tsx}`, new `mprev/CanvasFrameLayer.tsx`, the pool's view-lease code from #36971, `pm/{index.ts,frames.ts}`, `mapi/{sessions.ts,stories.ts,globals.ts,url.ts}`, `scripts/bench/utils.ts`, `types/modules/core-common.ts`, `MIGRATION.md` (differences 33 and 34).
- Blast radius: with the flag on, everyone; the DOM ledger and external selectors.
- Tests: the re-seating list of section 20.11.
- Minor: yes, flag off.
- Depends on: PR 8.5, PR 8.8, PR 1.1 (sender by window), PR 3.1 (instrumenter state in the frame), PR 5.3 (`state` in the selection), PR 7.2b (services follow the host role; with prototype 13), and PR 7.9 or the legacy path excluded by the flag. **Prototype 12 (amended) is a merge gate.** The external-consumer check of 19.12, question 2, is repeated for a moving id, a first-iframe assumption and frames found by URL or name.
- Flag: `experimentalMovableCanvas`.

**PR 8.10 The rest of the frame pool**
- Scope: slot leases as instance sessions on instance records; re-seat with a retarget, under the rule that the old seat keeps the contract until the new one has acknowledged; whether a frame can serve a slot and the view in turn (20.13, question 12); `SET_CURRENT_STORY { autoplay, globals, args }` reconciled with `state-replace`; `isHiddenPoolFrame` and the remaining `channel.receive` re-injection removed.
- Files: the pool's remaining files from #36971, `mprev/CanvasFrameLayer.tsx`, `pw/PreviewWithSelection.tsx`.
- Blast radius: opt-in.
- Tests: #36971's own suite re-expressed against registered records (its "never moves a frame in the document or changes its src" test, PR, map, is kept verbatim); prototype 6 for the ceiling.
- Minor: yes, flag off.
- Depends on: PR 8.9, and the ordering against #36971 of Phase 1's precondition.
- Flag: `experimentalMovableCanvas`, or the pool's own.

**PR 8.11 Storage swap (optional, 12.0 at the earliest)**
- Scope: move route sessions' reported state to the per-session external store; delete the args, facts and globals reducers and `storyUpdates`; keep the slots as deprecated mirrors for one major.
- Blast radius: every reader of route state.
- Minor: no.
- Depends on, all three: PR 8.7 shipped and stable; a survey showing no meaningful third-party reads of `state.globals` or `index[id].args` (20.13, question 17); a concrete defect that the single-copy design cannot fix. Because `<Story>` and the binding only see `PreviewSession`, this is a contained swap.

**Dependencies:**

- 7.0a → 8.0a; 0.1 → 8.0b
- {0.2, 8.0} → 8.1
- {8.0a, 8.1, 7.1, 0.2} → 8.2; prototype 14 gates it; prototype 2 gates its explicit empties to foreign seats
- {8.2, 1.2, 7.2, 7.3a} → 8.4 (8.3 is folded in)
- {7.6, 4.1, 8.4} → 8.5
- the validator (2.1, or its own PR) → 8.6; 4.1 for the instance store; prototype 2 gates it; independent of the rest
- 8.0 → 8.7; conditional
- {8.4, 8.5, 4.1} → 8.8; 5.3 for the pre-render paths; prototypes 15 and 16 gate it
- {8.5, 8.8, 1.1, 3.1, 5.3, 7.2b} → 8.9; prototypes 12 and 13 gate it
- 8.9 → 8.10
- 8.0, 8.1 and 8.2 depend on nothing in Phases 1 to 5; they need Phase 0 and PR 7.0a and PR 7.1. They can start beside Phase 7. PR 8.1, PR 8.2 and PR 8.4 fix defects that exist on `next` and are worth shipping even if the canvas never becomes a `<Story>`.

**Effect on Phase 7.**

| Phase 7 PR | Effect |
| --- | --- |
| 7.0a, 7.0b | unchanged. PR 8.0 adds two ledgers beside the four |
| 7.1 | unchanged. PR 8.2 later edits `useCanvasSelection` (the key, the call to `binding.sync`) and `useCanvasSeatSet` (no `args` for non-bound seats) |
| 7.3a | unchanged in scope. It is the globals half of the host session. PR 8.4 amends it: a repeated `SET_GLOBALS` in one document, and the sent mark per (key, document) |
| 7.2 | unchanged in scope. PR 8.4 adds two rows to its no-recipient table and the document stamp. From PR 8.9, R4 and R5 are amended and the layer makes the claims. R9's bullet list is replaced by a pointer to 20.6 |
| 7.2b | unchanged, but now on the path to PR 8.9 |
| 7.3b | unchanged. It can share the validator PR with PR 8.6 |
| 7.5, 7.6 | unchanged in scope: "`CanvasStory` uses no instance machinery" stays true for them. Changed afterwards by PR 8.5, which merges `CanvasStory` and `PreviewInstanceFrame` into one core. They are not built as PR 8.5: that would pull PR 4.1 onto Phase 7's path |
| 7.7, 7.8, 7.9 | unchanged. PR 7.7's dogfood also turns on `experimentalRouteBinding` once PR 8.2 has merged, and covers PR 8.5 only if that has merged by then |

**Superseded:** no Phase 7 PR is dropped. Three of Phase 7's follow-up bullets are: "the host-role move (19.12, item A), then the pool on the registry (Phase 6)" is PR 8.8, PR 8.9 and PR 8.10; "a selection tracker keyed on `(refId, storyId)`" is part of PR 8.2. The Phase 6 bullet "Frame pool (#36971) rebuilt on the registry; `held` mode added only if it needs it" becomes PR 8.9 and PR 8.10, and `held` is not added. The other follow-ups (a surface beside a mounted `CanvasSeats`, a readiness-driven loader, one `Viewport` owner, a kept-alive canvas, `renderPreview`) stay as they are. (In the prototype the pool was built new on the registry, not from #36971; see 19.14.)

---

## 13. What the manager-docs addon can drop from its core diff

> **Prototype status.** Two rows changed meaning. Phase 3: an instance frame does not use the parent global at all, and there is no envelope (7.2 note), so a debugger reload inside an instance loses the session. Last row: the pool is core code with `slot` or `layer` placement (section 9), not an addon-side overlay.

The spike's core diff is 908 insertions over 23 files.

| After | Dropped from the spike's core diff | Dropped from the addon |
| --- | --- | --- |
| Already gone on `next` | The three exports from `ct/Panel.tsx`. That file was refactored after the spike base and the symbols now live at `ct/panelStore.ts:42` (`INITIAL_CONTROL_STATES`) and `ct/renderLifecycle.ts:108`, `:121` (`getInternalRenderCall`, `getInternalRenderLogItem`). The hunk disappears on rebase | — |
| Phase 1 | The whole `channels/postmessage` diff: `addressedManagerDocsFrame`, the widened allow-list, the `getEventSourceUrl` selector and `exact` hunk | — |
| Phase 3 | The second parent global keyed by instance id (`__STORYBOOK_ADDON_INTERACTIONS_INSTRUMENTER_INSTANCE_STATE__`), the instrumenter's `instanceId` field and its import from preview-api, the typings | `runDebuggedPlay` special case only once play control exists |
| Phase 4.1 | `managerDocsInstance` param and parser; `managerDocsInstanceId`/`addressedStoryId`; `acceptsAddressedUpdate` guards; the `instanceId` payload field; suppression of `GLOBALS_UPDATED`/`STORY_ARGS_UPDATED`; `updateInstanceStoryArgs`/`updateInstanceGlobals` | channel router, the envelope event (`experimental-manager-docs/instance`), `forwardInstanceInteractions`/`forwardInstanceActions`, `deliverDebuggerEvent`, the `load` re-push, all use of `__STORYBOOK_PREVIEW__` for state, the height protocol for embed frames |
| Phase 4.2 | — | `scopeManagerApi`/`scopeManagerState`, including for unseated occurrences through the frameless source |
| Phase 4.3 | — | the copied interactions reducer and actions registry |
| Phase 5.1 | The `shouldAutoplay` param check | the height protocol for non-embed frames |
| Phase 5.3 | `reuseAddressedPreview`, `updateStory`, the generation counter, the `SET_CURRENT_STORY` overload. The store `replace` methods move into core proper | the unwired session generation |
| Not covered here | `StoryRender` deferred play, `runInstancePlay`/`cancelInstancePlay`/`hasDeferredPlay`, the `torndown` reset (PR 5.4 or the play-control proposal). `experimental_MANAGER_DOCS`, `docs-canvas.ts` and the manager `Preview.tsx` hunks (hosting, #38251) | play scheduler stays addon code. The iframe pool changes shape: `document.createElement` plus re-parenting becomes seats in an overlay (prototype 10), so it is rewritten, not kept |

---

## 14. Decisions and rejected alternatives

> **Prototype status.** Four rows below were decided differently in the prototype, or only in part:
>
> - **Registry not exported to addons.** The registry exists and is not a package export, but it is reachable through a `globalThis` symbol. The DOM scans and the `data-is-storybook` admission remain for unregistered senders. It stores no origin, outbox or document state.
> - **Foreign envelopes parsed with stricter options.** Implemented by frame kind, not by trust: every instance frame, same-origin included, is parsed with `allowSymbol: false`; main and ref frames still use `CHANNEL_OPTIONS`.
> - **Instrumenter state in a `window.name` envelope.** Not built. `window.name` is the instance marker now (7.2 note), so the two designs collide.
> - **Owner owns eviction; core-owned pool rejected.** The prototype chose the rejected alternative: the pool is core code, one per `PreviewFrameSurface`, with eviction in `framePool.ts`, caps of 8 frames and 3 parked, and boot slots from the review scheduler. Core ships both placements (`slot` and `layer`).

| Decision | Rejected alternative | Reason |
| --- | --- | --- |
| Registry of elements in the channel module, not exported to addons | DOM attribute as the registry (third attribute value) | The registry stores the assigned origin, the origin policy and the manager's `refId`, enables per-frame outboxes and document tracking, and removes both DOM scans. Markup alone can no longer become a channel peer once adoption is removed |
| Existing DOM ids are instance ids; new ids are prefixed; prefixes reserved for ref ids | New namespace (`main`, `ref:<id>`) | Nothing existing has to be renamed. Collisions with user-chosen ref ids are possible today (ref ids are unchecked config keys), so they are warned on and resolved by "exact id wins" until 12.0 rejects them |
| An instance is a seat (one frame); frameless scope source for unseated content | Instance = occurrence with attach/detach | Keeps records one-to-one with elements and keeps core from holding state for content without a frame (section 3) |
| Scoped routing for secondary instances | Guards in every global handler | The two "local" tests in use disagree (`sourceType === 'local'` vs `!ref`) and treat any same-origin frame as the main preview. Not delivering is the only rule an arrow-function listener cannot get wrong |
| Reducers stay on the Channel | Move reducers to a registry tap | The manager-api suites drive reducers through a transport-less channel (map) |
| Focus is derived from the route | Free `focusedPreviewId` with a scope around page chrome | Addons that captured `api` (core Controls among them) would show one instance and write another's data to disk; keyboard focus and the URL would disagree with the panels |
| Getters compute the active primary, memoised | Projecting the focused instance into top-level state | Route fields are set in `getDerivedStateFromProps`, not through `setState`, so a projection lags by a commit |
| Per-key globals ownership with host fallback, also for not-writable refs | Send all globals to the active ref | Manager-applied tools (viewport) go dead on refs that do not declare the key or do not echo |
| Ref globals behind a flag in 11.x | Ship unflagged | Addon-visible change on ref routes; a script-execution sink until the sanitiser exists |
| Sanitise ref `globalTypes` to plain data and ignore ref shortcuts | "Treat titles as untrusted" | The toolbar renders them as React children and persists shortcuts (section 4.7) |
| Foreign envelopes parsed with stricter telejson options | One parse for all senders | Trust is known before the parse step; symbol revival is what makes a forged element possible |
| Instance state outside the manager store | `state.instances[id]` via `setState` | A deep compare of the whole state and a re-render of every consumer per instance event (`manager-api/root.tsx:240-244`, `:308-317`) |
| Pending patches, sent once per document and revision; preview-originated changes adopted | Level-triggered reconcile of desired vs reported | Loops on undeclared globals and story overrides, and reverts in-story `useArgs` changes (section 5.5) |
| Pending state with gates | Queue state events and flush on first message | The first message precedes store init, and `UPDATE_STORY_ARGS` throws there; patch events cannot be coalesced without losing keys |
| Token barrier after teardown, or a reload | Counting `CURRENT_STORY_WAS_SET` | Section 6.3 |
| Manager-only document counter, tentative on a new `from` alone | Epoch echoed in the envelope | A preview accepts messages from any window that passes the origin check, so a hostile ref could feed a sibling a low epoch and make the manager drop the host's events |
| Deny list for the open bus namespaces, plus a sender-role gate over the closed set of core events | An allow-list over all event types | The table covers core events only and is consumed by the dev server's websocket filter, where an unknown type passes (`core-server/utils/get-server-channel.ts:158`); an open addon namespace cannot be allow-listed. A role gate over the closed set does not have that problem, and it is the rule the dev server already applies |
| Keep `NAVIGATE_URL` from refs, hash-only and without options | Drop it; or keep it as is | Docs blocks emit it for anchors. The manager handler has no hash check, so keeping it unguarded keeps arbitrary in-app navigation for a ref |
| Page-wide delivery class for manager state | Default recipient for everything untargeted | `MANAGER_INERT_ATTRIBUTE_CHANGED` must reach every live frame, or a focus trap leaks |
| Instrumenter state in the frame, written at the reload site | Manager-held snapshot with a restore round trip | Snapshot goes stale; an async restore lands after `preparing`; a marker in the URL outlives the session; an old manager never answers |
| `window.name` with a strict plain-JSON envelope that preserves a foreign name | `sessionStorage` keyed by a nonce; or telejson in `window.name` | Storage is blocked in cross-site iframes when third-party storage is off, which is the cross-origin ref case. telejson revival on a value an embedder or a ref can seed is the risk the envelope rules exist to remove |
| Debugger controls for a ref only when it declares frame-local persistence | Trust the reported `detached` | An old same-origin ref reports `detached: false` |
| Capability effective after `PREVIEW_HELLO_ACK`; hello sent from channel creation, late upgrade accepted | Trust the hello; or "first envelope decides" | A dev-mode ref can talk to the manager while rejecting everything from it; and something else often speaks first |
| Parent-only acceptance comes from the integration branch | A second implementation here | That branch already has the rule, its exceptions and its migration text |
| Muted capabilities are URL contracts | Negotiate `embed`/`freeze` | A muted frame is dropped before parsing; it cannot say hello |
| No relay of `services:*` to scoped instances yet | Fan out to every live host instance | N sync requests times N recipients at boot, and preview-implemented commands would run N times. The websocket path already has that cost (section 8) |
| Content size is a core instance signal | Expose the iframe element to consumers | Two consumers need it; the registry already knows the window |
| Owner owns eviction; core owns the boot scheduler; overlay ownership decided by prototype 10 | Core-owned pool | Policy is consumer-specific (article visibility vs grid geometry); connection exhaustion is shared |
| No canvas-replacement addon type | `experimental_MANAGER_DOCS` | Names one addon in core; `persistentRender` and `TOOLBAR_HEADER`, which no longer occur under `code/core/src` or `code/addons`, were removed for the same reason (#35232, map) |
| Adopted legacy frames keep today's full delivery, both directions, until 12.0 | Demote them to isolated; or adopt inbound only | Either silences a custom manager UI that mounts its own connected iframe |

Reviewer findings that are accepted rather than solved:

- Page-level Controls, Actions and Interactions never follow a secondary instance.
- An unaware addon's untargeted events do not reach secondary instances.
- A baseline preview whose initial args are not URL-safe renders once with defaults, and its play runs on them, before the pending send corrects it.
- A baseline preview retargets by reload. (Not so in the prototype: a pooled frame is given another story with `SET_CURRENT_STORY` and convergence, see 5.5.)
- Scoped instances have no service hub in static builds.
- A debug session does not survive a reload the debugger did not cause.
- A ref can still write host shared addon state and select a story.
- Per-instance state is not in the manager URL.
- Shortcuts pressed inside a frame are dead while that frame plays.
- In a built Storybook a navigated registered frame keeps its record's (reduced) authority.

---

## 15. Open questions, ranked by risk

> **Prototype status.** Question 3: the main role is assignable to a record in the prototype (19.14). Question 4: `window.name` is also the instance marker now (7.2 note). Question 6: the prototype's answer is no flag, with the host pushing the user's picks for keys the ref declares (5.3); whether ref-only globals appear in the toolbar stays open. New open decisions are listed in Prototype status near the top.

**Blockers that this proposal does not design away:**

1. **Manager-docs still needs a place to render.** Play control is now in scope (PRs 5.4a to 5.4f) and designed in section 18. Hosting belongs to discussion #38251. Decision needed: name the interim host, or make Phase 6 conditional on #38251. The plan says what is reachable at each milestone instead of promising the labs package.
2. **Security review, with three specific items.** (a) Unpublished advisories touching composition exist and were not read. (b) The `globalTypes` sink is closed by the rules in section 4.7, but whether ref-supplied `argTypes` and `parameters` reach a similar sink **today** was not checked. (c) PR #36726 is merged with an empty description (gh), so the rationale for the hardened sender path lives only in code comments and `MIGRATION.md`. Who reviews Phase 1?
3. **`kasper/live-editing` and draft PR #36971.** The integration branch rewrites the code Phase 1 targets, keyed on a DOM id prefix, and changes built-mode origin rules. #36971 states that every pool frame is equal, while this proposal pins the main role to `storybook-preview-iframe`: either the main role becomes assignable to a record, or the pool keeps one designated main frame. Which lands first, and who rebases? Must be settled before PR 1.1.
4. **`window.name` viability** across browsers and cross-origin iframes, whether the stepping UI needs call data in the frame, and whether losing the session on an unrelated reload is acceptable. PR 3.1 is gated on prototype 4.
5. **A session with no primary mounted.** Host `globalTypes`, `previewInitialized`, `'inherit'` and preview-implemented services all depend on the main frame (section 5.1). Options: keep a hidden main frame, or let a host-trust instance seed host state. Undecided; it determines where manager-docs can render.

**Design questions:**

6. **Ref globals semantics.** Flag or no flag; separate or linked for matching types; which core tool keys are host-owned regardless of declaration; what an addon that treats a global as manager-wide state should do. #20001 and #17759 conflict.
7. **Does anything depend on today's accidents?** The unknown-target fallback; a same-version host and ref exchanging `services:*`; store events from older previews; first-party preview code emitting manager-only core events; anything relying on `insecureIframeMessaging` admitting a non-frame window.
8. **Open-service with N instances.** The quadratic sync in dev needs a mitigation before Phase 4. And is "no hub" acceptable for manager-docs in static builds? UNVERIFIED: what `storyDocs.loaded()` does without a peer.
9. **Barrier soundness.** That nothing from the previous render can be emitted after teardown resolves; that `await-state` cannot deadlock the first render, including after a debugger reload; that hidden frames are not throttled into timeouts.
10. **Ref authority that remains.** `SHARED_STATE_*-client` writes and `SELECT_STORY`. Is a stricter gate wanted in 12.0?
11. **Reload storms for frozen instances.** Accept with a measured ceiling, or have core own the re-boot?
12. **Dev server with N preview clients.** N `TELEMETRY_ERROR` reports; `save-story` resolving on any client's `STORY_RENDERED`. What may muted and scoped instances send to the server? Should instance API usage get a telemetry event?
13. **Why refs are forced `detached`** (commit bdad370adf3, no body), before PR 3.2 changes it.
14. **Outbound reach for unaware addons.** Is an opt-in broadcast to all live host instances wanted?
15. **Free focus.** A many-story canvas eventually wants page panels to follow a tile. Preconditions: no first-party addon captures `api` (eight do today), a keyboard-focus rule, a URL rule.
16. **Agent tooling.** Should a toolset be able to list live instances and their readiness?
17. **React Native and websocket-only previews.** Confirm the registry is inert there (section 10).
18. **Documents with more than one channel** in older refs (document tracking).
19. **Statuses** when two instances of one story pass and fail.
20. **Envelope tolerance.** UNVERIFIED but not load-bearing, since the envelope does not change.

---

## 16. Prototypes worth building next

> **Prototype status.** Prototype 10 is answered by the build: frames are moved only with `Element.prototype.moveBefore` (`slot` placement), and stay in one positioned layer where it is missing; core ships both. Prototype 4 is not built and now has to share `window.name` with the instance marker. Prototype 6 was not run; the pool caps are defaults, not measurements. The others are open.

1. **Transport registry in a real browser.** Two same-origin frames, a cross-origin ref, a navigated frame, `insecureIframeMessaging` with a parent window and a same-origin non-frame window, and the document-tracking table including hello-before-load, the rollback case and a two-channel document. Re-express the spike's two transport scenarios. De-risks Phase 1.
2. **Composition matrix sandbox.** Host on `next` with a same-origin ref, a cross-origin ref, and static builds of 8.6, 9.1 and 10.x as refs. Run PR 0.1's cases, then bus hygiene and the role gate. Record what telejson revives from a ref and decide the foreign parse options. Answers open question 7.
3. **Ref globals with real addons.** Themes, viewport, backgrounds, measure, outline and a11y on a host and ref with equal, different and missing `globalTypes`, including a lazy ref and a ref that rejects the manager's origin. Repeat with the 8.6, 9.1 and 10.x refs from prototype 2 for version-skewed value shapes. Include a ref with a React-element-shaped title and with shortcuts.
4. **Instrumenter persistence (merge gate for PR 3.1).** `window.name` across `location.reload()` in Chrome, Firefox and Safari, same-origin and cross-origin, with third-party storage blocked; step back and go-to across the forced reload; envelope size and write time on a long play; whether stepping needs call data in the frame; hostile seeding; a named iframe; reload into a cross-origin redirect; a new preview under an old manager; addon-vitest browser mode; a debugger reload inside a scoped instance with non-URL-safe args.
5. **Retarget barrier and convergence.** `SET_CURRENT_STORY { state, token }` against a story with a long-running play and against the same story with different args; nothing from the old render arrives after the barrier; rejected store init falls back to reload. Then the four non-convergence cases: an undeclared global, a story-level globals override, args the preview rewrites, and a controlled input using `useArgs`.
6. **Fifty instances.** Dev and static: boot time, websocket count, service sync traffic with both `story-docs` and `docgen` services enabled and a large state, manager render cost with the external store, a Vite full reload, a hot update with N frozen instances, memory per frame, hidden-frame throttling. Sets the ceiling.
7. **Scope with stock panels.** Controls, Actions, Interactions, a11y, themes and the docs Code panel inside `PreviewInstanceScope` for two instances of one story; start from the eight entries that capture `api`; count uses of `addons.getChannel()`.
8. **Keyboard and accessibility.** `PREVIEW_KEYDOWN` and F6 from an instance frame with the replay on the containing landmark; `focusIframe` with several frames and with none; tab order and `inert` for off-screen frames; a manager focus trap with two live instances.
9. **`await-state`.** First-render gating with non-URL-safe args, including the timeout path, a preview opened standalone with the param present, a non-manager parent, and a self-reload of a frame whose URL still carries the param.
10. **Pool on the frame component.** Three seats serving ten placeholders in a scrolling article, frames kept in an overlay inside `#storybook-preview-wrapper`, positions driven by placeholder rects. Decides whether core ships the overlay, and confirms whether re-parenting reloads.

---

## 17. Verification notes

> **After the prototype.** The notes below describe a read-only review of `next` and predate the prototype, #37871 and the removal of the thumbnail attribute. What the prototype measured, and what it did not, is in "Prototype status" near the top. This pass over the document was itself read-only: the measured figures there are reported by the prototype work and were not re-run.
>
> Anchors that moved, old line (as cited in this document) to line in this tree:
>
> | File | Anchor | Cited | Now |
> | --- | --- | --- | --- |
> | `pw/render/StoryRender.ts` | `renderId` | 94 | 102 |
> | | `runPhase` | 106 | 114 |
> | | `isPending` | 160 | 167 |
> | | autoplay gate | 333 | 342 |
> | | `disableKeyListeners` set and cleared | 336, 377 | 351, 394 |
> | | `rerender` | 449 | 466 |
> | | `remount` | 457 | 474 |
> | | three-tick wait and reload | in `teardown`, 479-508 | in `runTeardown`, from 525 |
> | `pw/PreviewWithSelection.tsx` | channel listeners | 146-149 | 162-166 |
> | | `onStoriesChanged` | 244 | 261 |
> | | `onKeydown` | 261 | 278 |
> | | `onSetCurrentStory` | 291 | 302 |
> | | `new StoryRender` | 404 | 446 |
> | | `STORY_UNCHANGED` emit | 458-469 | 516 |
> | | `storyRenders.push` | 547 | 607 |
> | `pm/index.ts` | `getFrames` | 205 | 241 |
> | | `getCurrentFrames` | 233 | 272 |
> | | `isAllowedSender` | 333 | 339 |
> | | envelope parse in `handleEvent` | 389-390 | 474 |
> | | handler call | 433 | 530 |
> | | thumbnail branch | 360-362 | removed |
> | `mprev/FramesRenderer.tsx` | `getActive` | 13 | 14 |
> | `mprev/Preview.tsx` | selection effect | 58-78 | from 60; compares `{ storyId, refId }` |
> | `instrumenter/instrumenter.ts` | `loadParentWindowState`, `updateParentWindowState` | 286-303 | 299, 312 |
> | `code/.storybook/main.ts` | `refs` | 151 | 158 |

**Re-read on `next` for this revision** (and the proposal changed to match):

- `mapi/url.ts:327-350`, `:357-406`: `setQueryParams` deletes null keys; `navigateUrl` passes any URL and options; `:376` is an unconditional listener; the `NAVIGATE_URL` handler has no check.
- `mapi/channel.ts:62-73`: both branches of the `api.emit` rewrite.
- `mapi/stories.ts:946-952`, `:1220-1223`, `:1255-1284`, `:1333-1341`: `previewInitialized` sources; the sibling-preload guard.
- `pm/index.ts:90-438`: constructor, `setHandler` flush, `send`, buffer, `getFrames`, `getCurrentFrames`, `getIframeTargetOrigin`, `getLocalFrame`, the `insecureIframeMessaging` bypass, both allow rules, `handleEvent`.
- `core-server/utils/event-senders.ts:1-74` in full, and `core-server/utils/get-server-channel.ts:152-165` by grep.
- `manager/runtime.tsx:28-77`; `channels/websocket/index.ts:50-82`.
- `components/components/Zoom/ZoomIFrame.tsx:18-36`.
- `pw/embedMode.ts:1-6`; `shouldAutoplay` call sites by grep.
- By grep: the `addons.register` call sites (20; 8 take `api`); core preview-side listeners of manager-sent events; `MANAGER_INERT_ATTRIBUTE_CHANGED` emit and listen sites; reload sites in the freezer and the web-components renderer; thumbnail attributes in `review/CollectionGrid.tsx:254-262` (removed in the prototype); toolbar render sites; ref id lowercasing; `last()` uses in themes and docs; the three symbols formerly exported from `ct/Panel.tsx`; `renderPreview` wiring; `ReviewSummaryHost.tsx:29`; the contents of `code/e2e-internal`.
- On `origin/kasper/live-editing` by grep: `REF_FRAME_ID_PREFIX` (line 64), the built-mode prefix test (line 275), the parent-only check in `isAllowedToContactPreview` (line 356), frame-derived `refId` (lines 443-447), `framedPreview` (test file), and the two `MIGRATION.md` lines (684, 689).

**One place where the code and a review disagreed, resolved for the code.** The security review asked for a sender-role gate that drops `'server'` and `'manager'` rows, and named a forged `CHANNEL_WS_DISCONNECT` as the motivating case. The table marks that event `'any'` (`event-senders.ts:9`), because the websocket transport synthesises it locally. The gate as proposed would not have dropped it, so section 4.3 adds an explicit local-only set.

**Design choices made in this revision where reviews offered alternatives:** instance = seat (not occurrence); content size in core (not element exposure); `via: 'websocket'` (not `'server'`); manager-only events from host frames warned in 11.x rather than dropped at once; the bus drop for refs not gated on prototype 2; `MANAGER_INERT_ATTRIBUTE_CHANGED` sent to foreign live instances too, because an active ref receives it today; plain JSON, not telejson, for the instrumenter envelope.

**Taken from the verification reviews, not re-opened here:**

- All other `path:line` citations on `next`; the code-claims review opened each and reported them correct, including the seven `options.target` callers.
- All `spike:` claims (commit c9452b3ded7), including the 908-insertion figure and the per-item locations in section 6.4.
- GitHub facts marked (gh): #36726, #36971, #38132/#38139, #36893, #38251, commit bdad370adf3.
- telejson 9.0.0 symbol revival, read from the package archive by the security review.
- The instrumenter step-back reload chain, the open-service quadratic sync, the reconcile non-convergence cases, the Vitest parent, and the MCP app host: each read by a reviewer, none executed.

**Still UNVERIFIED:**

- Browser behaviour: `window.name` across `location.reload()` and across cross-origin navigation in a child frame; iframe reload on re-parenting (still not measured; the prototype moves frames only with `moveBefore`); timer and rAF throttling in `display: none` frames.
- Neither exploit path (forged React element in `globalTypes`; forged `CHANNEL_WS_DISCONNECT` reload loop) was executed.
- Whether ref-supplied `argTypes`/`parameters` reach a React or persistence sink today.
- Whether any first-party preview code emits manager-only core events the manager depends on; the preview-listener search covered core preview code, not `code/addons`.
- Whether the stepping UI needs `shadowCalls` restored in the frame.
- Whether every preview version treats an empty `args`/`globals` param as "none".
- Older refs: one `Channel` per document; store events from previews; which release added `userGlobals`/`storyGlobals`; value-shape changes of built-in globals across majors.
- Whether core manager code and the globals runtime share one copy of the channels module in the built bundle. (No longer matters for the registry, which is one object on `globalThis`.)
- Whether the manager has a usable version for every ref.
- Whether Vitest or Playwright name tester frames.
- React Native and on-device channel wiring (external packages).
- Draft PR #36971's code, and the unpublished composition advisories: not read.
- Uses of `addons.getChannel()` in first-party manager code: not counted.
- Claims marked (map): #33416, #26304, #34100, #34105, #15805 history, #18569/#25350/#30454, #35232, the manager-api test-suite structure, `pm/index.test.ts:320`, the freeze-is-terminal statement.
- What `storyDocs.loaded()` does without a peer; the reload consequence of an untargeted `UPDATE_QUERY_PARAMS` on a ref.

---

## 18. Play control

Subsection 18.0 specifies what was built: play turns. Subsections 18.1 to 18.11 are the earlier design for play on demand; none of it is built, and for it nothing was executed. Every behavioural statement there is from reading `next`, the spike diff `0094cfda49f..c9452b3ded7`, and the diff of PR #36893. "(map)" marks a fact taken from the research maps that I did not re-read; "(review)" marks a fact one of the three verification reviews read and I did not. Paths follow the proposal's conventions (relative to `code/core/src`, with `pw/`, `pstore/`, `mapi/`, `mprev/`, `ct/`, `review/`, `pm/`). Short forms: `SR` = `pw/render/StoryRender.ts`, `instr` = `instrumenter/instrumenter.ts`, `prop` = `technical-proposal-preview-instances.md`.

### 18.0 What was built: play turns

The on-demand play control of 18.1 to 18.11 is not built. None of `PLAY_STORY`, `CANCEL_STORY_PLAY`, `STORY_PLAY_STATE_CHANGED`, `MountCycle`, the `play-control` capability, `iframe.play` or `core-events/data/play.ts` exists. The prototype built a smaller mechanism that answers a different question: not "run this play now", but "which instance may play now". This subsection is its specification.

**Rule.** One preview instance on a manager page plays at a time. The main canvas is exempt.

**Events** (`shared/constants/preview-instance.ts`). They are not core events and have no `CORE_EVENT_SENDERS` entry.

| Constant | Value | Direction | Payload |
| --- | --- | --- | --- |
| `PLAY_TURN_REQUESTED` | `'previewInstancePlayTurnRequested'` | preview to manager | `{ storyId, token }` |
| `PLAY_TURN_GRANTED` | `'previewInstancePlayTurnGranted'` | manager to preview | `{ token }` |
| `PLAY_TURN_ENDED` | `'previewInstancePlayTurnEnded'` | preview to manager | `{ storyId, token }` when a request's play ends; `{ token }` when a document gives back a grant it does not wait for |

**Token.** `PlayTurnToken = string | number`. The preview builds it as `<documentKey>-<n>`: a random key per document and a counter per request (`pw/playTurn.ts`). The manager accepts a non-empty string of at most 64 characters or a safe integer (`getPlayTurnToken`), and drops a turn event without one. A turn is matched by frame id and token. The reason for tokens: a late `PLAY_TURN_ENDED` from an earlier document, or from an earlier request of the same frame, must not release a turn that now belongs to another request.

**Preview side** (`takePlayTurn` and `listenForPlayTurns` in `pw/playTurn.ts`).

- Who asks: a window that is framed and whose name starts with `storybook-instance-` (`isPreviewInstanceWindow`), on any origin. A pooled frame of a composed Storybook also asks, if its preview has this code. A preview without it never asks and plays at once.
- Where: `StoryRender` awaits the render option `takePlayTurn` right before the play step, for every pass that plays (`autoplay && forceRemount && playFunction`), debugger remounts included. It ends the turn when the play throws and when it finishes. If the render was aborted while it waited, it gives the turn back and returns.
- `PreviewWithSelection` always passes the option. Outside an instance window it resolves to `undefined` at once. So every playing story render of a selection preview, the main canvas included, has one extra `await` before its play. Renders created without the option (docs renders through `Preview.renderStoryToElement`) are unchanged.
- A grant for a token nobody waits for is answered with `PLAY_TURN_ENDED { token }`.

**Manager side** (`createPlayTurns` in `pm/frames.ts`).

- Requests are granted in order, one at a time per manager page.
- A turn ends on `PLAY_TURN_ENDED` with the same frame id and token, when the frame is unregistered, or `PLAY_TURN_LIMIT_MS = 10_000` after the grant. The timer passes the turn on. It does not stop the play that is running.
- One frame can have `PLAY_TURN_WAITING_LIMIT = 8` requests waiting. One more drops that frame's oldest waiting request.
- A frame that is re-registered under another id keeps what it plays and waits for (`move`). A different element under the same id releases them.
- `SET_GLOBALS` from the holder re-sends its grant, and so does a new request from it. A new document in that frame then gives the turn back, because it does not wait for that token.
- Turn events from an instance frame or from the main frame never reach the global channel. The transport does not filter them from ref canvas frames, which do not send them unless the ref's page forges one.

**The canvas.** It is exempt by window name. The canvas seat clears the name of a frame it adopts and sets the instance id again on a frame it parks (`mprev/utils/canvasSeat.ts`). A frame that becomes the canvas keeps a turn it already holds and asks for no further ones.

**The component.** The manager side of `<Story>` only observes turns. It reveals a story that waits for its turn (`storyInstance.ts`), and a frame that is playing when its `<Story>` leaves is not kept warm, because a play function takes the focus of the page (`Story.tsx`).

**Tests.** `pw/playTurn.test.ts`, `pm/frames.test.ts`, and the story `PlaysOneAtATime` in `manager/components/story/PreviewFrameSurface.stories.tsx`.

**Open.** The 10 second limit and whether it should stop the play; whether the canvas stays exempt; older published previews, which play without a turn. Any later `PLAY_STORY` design has to say how a commanded play passes the turn gate.

### 18.1 Decision in one paragraph

**Run is a fresh mount cycle that plays; rest is today's `autoplay: false` cycle; play state is reported beside render phases, not as a new phase.** The spine is the "play as remount" design: the play block at `SR:334-383` keeps every line, the gate gains one term, and a play only ever starts on a forced remount, which is today's invariant (`SR:333`). Grafted onto it: the release is read at the gate, the outcome is derived from state and not from a promise, the handlers live on base `Preview`, the abort signal is the identity of a mount cycle (as `SR:123` already uses it), cancel is honest ("discard and restore, reload if the play will not return"), reporting is inert until granted, and characterisation tests land first. Rejected: (1) the spike's stored closure, because it runs after `afterEach` and `STORY_FINISHED`, escapes `render()`'s catch, restructures the block every story runs through, and needs the `torndown` reset (spike `StoryRender.ts` hunks `@@ -220`, `@@ -332`, `@@ -466`); (2) an in-place play pass, because loaders would reset mocks after the mount (`code/core/src/test/preview.ts:15-26`, `:160-163`, review), so a play asserting on mount-time calls passes in the canvas and fails on demand; (3) a sticky release, because Rerun would then bypass the consumer's scheduler; (4) soft cancel through `cancelPlayFunction`, because the play keeps running and `runPhase` has no superseded-cycle check (`SR:106-117`); (5) holding the first cycle at the gate, because a pending phase makes every teardown reload (`SR:160-164`, `:490-508`). The price is one extra render cycle per scheduled play and no cheap cancel. Four things could not be designed away and are listed first in 18.10: thumbnails get no run or cancel, a stale `errored` phase from a superseded cycle can still skip a play, the debugger cannot step in a held frame until PR 5.4d, and the instrumenter learns of a command only by listening to it.

### 18.2 Semantics and state machine

**Terms.**

- A *pass* is one call of `render()`. A *mount cycle* starts at a forced render (`forceRemount: true`) and owns one `AbortSignal`; plain rerenders are further passes of the same cycle and never play (`SR:333`, `:449-455`).
- A render is *held* when `renderOptions.autoplay` is false. Held renders exist on `next` today: every `embed=true` frame (`pw/embedMode.ts:5-6`, `pw/PreviewWithSelection.tsx:411`) and every inline docs story with the default `autoplay: false` (`code/addons/docs/src/blocks/blocks/Story.tsx:96`).
- A render *joins* when it is pushed into `storyRenders` (`pw/PreviewWithSelection.tsx:547`, `pw/Preview.tsx:475`). Only a joined render can be commanded or reported.
- A render is *disposed* when its owner tears it down (any `teardown()` that is not part of a remount).

**Play state**, one per `StoryRender`, reported in `STORY_PLAY_STATE_CHANGED`. Derived in this order:

| State | Condition | Meaning |
| --- | --- | --- |
| `none` | no play function | never changes for this render |
| `queued` | a run is accepted and not yet consumed | `run` names it |
| `pending` | no cycle yet, or the current mount has not reached its gate | appears in the join report and in acknowledgements |
| `idle` | the mount passed its gate without playing | `mounted: false` for a resting mount-in-play story; `renderFailed: true` when this mount's own render errored before the gate |
| `playing` | the gate called the play function and it has not ended | set before the `playing` phase, which a mount-in-play story emits only after `mount()` (`SR:261-264`, `:345`) |
| `played` / `errored` | the play step ended | `errored` = it threw, or unhandled errors were collected, including when `throwPlayFunctionExceptions` is `false` (`SR:353-369`) |
| `aborted` | the play step was cut off | cancel, restart, remount, teardown, or a hot update that found the phase `playing` |

**Transitions.** Phases are `STORY_RENDER_PHASE_CHANGED` values; no new phase exists. "Reports" assumes a grant; without one only tokened answers are sent (18.4).

| Trigger | From | What runs | Phases and existing events | Play reports |
| --- | --- | --- | --- | --- |
| Join, held, ordinary story | — | today's cycle (`SR:292-309`, `:386-422`) | `loading, rendering, completing, completed (+STORY_RENDERED), afterEach, finished (+STORY_FINISHED success)` | `pending` at join, `idle` at the gate |
| Join, held, mount-in-play | — | today's cycle; nothing mounts (`SR:307-309`) | `loading, completing, completed, afterEach, finished` | `pending`, then `idle, mounted: false` |
| Join, autoplay | — | today's cycle | today's sequence. It is **not pinned on `next`**: only the tail after a remount is (`pw/render/StoryRender.test.ts:501-512`). PR 5.4a pins it | `pending`, `playing`, then `played` or `errored` |
| `PLAY_STORY`, no pass running | `idle`, `played`, `errored`, `aborted` | teardown keeping the DOM, then one forced cycle | the autoplay sequence; a throw gives `errored, PLAY_FUNCTION_THREW_EXCEPTION`, `showException`, `STORY_FINISHED error` (`SR:358-368`, `:423-434`) | `queued` (ack), `playing`, `played` or `errored` |
| `PLAY_STORY`, no cycle yet or forced pass before its gate | `pending` | nothing new; that gate plays | autoplay sequence, one `STORY_FINISHED` | `queued` (ack), `playing`, … |
| `PLAY_STORY`, a pass running after the gate | `idle`, `played`, `errored` | parked; served when the mount's last pass ends, then as row 4 | the running pass completes first, `afterEach` and `STORY_FINISHED` included | `queued` (ack), then as row 4 |
| `PLAY_STORY` while a play runs | `playing` | refused `busy`. With `restart: true` in story view mode: cut, teardown (three ticks, else reload, `SR:487-508`), then row 4 | — | `aborted` closes the old run, then `queued` with `cut: true` (ack) for the new one |
| `PLAY_STORY`, no play function / no joined render / frozen document | any | refused | none | one report with `refused` |
| Run's cycle **throws** before the gate (loader, `beforeEach`, a renderer that rejects) | `queued` | the cycle ends through the catch (`SR:423-434`); **no retry** | `finished (+STORY_FINISHED error)` | `idle, renderFailed, closed: 'render-failed'` |
| Run's cycle: the renderer **reports** through `showError` / `showException` | `queued` | no throw. The wrappers only set the phase (`SR:279-286`); the gate is skipped (`SR:333`); the pass continues | `completing, completed (+STORY_RENDERED), afterEach, finished (+STORY_FINISHED success)`. `completing` overwrites the errored phase (`SR:386`), so the check at `SR:402` passes and `afterEach` runs, by reading | `idle, renderFailed, closed: 'render-failed'`, from the gate |
| Run's gate sees `errored` written by a superseded cycle | `queued` | the gate is skipped, as it is for autoplay today (`SR:332-333`) | held sequence | `idle` (no `renderFailed`), `closed: 'stale-error'` |
| `CANCEL_STORY_PLAY`, run queued | `queued` | the run is dropped; a cycle already under way rests | held sequence | `closed: 'cancelled'`, then the ack |
| `CANCEL_STORY_PLAY`, play running, story view mode | `playing` | cut, ack, then teardown (three ticks, else reload) and one forced cycle that rests | held sequence, or a new document | `aborted`, then the ack with `cut: true`, later `idle` |
| `CANCEL_STORY_PLAY`, anything else | any | nothing. Refused `autoplay` on a render that is not held, `not-cancellable` for a running play in a docs document | none | ack with the unchanged state |
| `FORCE_REMOUNT`, held | any | remount, rests (as `next`) | held sequence | `idle`; a queued run is served by this cycle's gate |
| `FORCE_REMOUNT { isDebugging: true }` | any | remount that plays | autoplay sequence | `playing`, … (no `run`) |
| Args update, mount-in-play story, play ended on this mount | `played`, `errored`, `aborted` | remount that plays (today it remounts, `pw/Preview.tsx:370-378`; held, that would blank the story) | autoplay sequence | `playing`, … (no `run`) |
| Args update, mount-in-play story, play running | `playing` | the same remount. Its teardown reloads when the play does not return in three ticks (`SR:487-508`). In a held frame the new document rests | autoplay sequence, or a new document | `aborted`; a commanded run ends as `document-replaced` |
| Args or globals rerender, otherwise | any | today's rerender | unchanged | none |
| Hot update, phase is `playing` | `playing` | today's `cancelPlayFunction` (`SR:471-476`) | `aborted` phase | `aborted`; a later `PLAY_STORY` restarts |
| Hot update, play running but phase is not `playing` | `playing` | nothing: `cancelPlayFunction` is a no-op. Two cases: a mount-in-play story before `mount()` returns, and after a plain rerender during play overwrote the phase (`SR:449-455`) | none | none; the state stays `playing` |
| `renderSelection` keeps the render (`STORY_UNCHANGED`) | any | a new `StoryRender` is constructed and prepared, then dropped without joining; the old one stays (`pw/PreviewWithSelection.tsx:458-469`) | `STORY_UNCHANGED` | none |
| `renderSelection` replaces the render (the old one is torn down, or the story id, implementation or view mode changed) | any | the old render is disposed; the new one joins | as today | old: a cut play's `aborted`, then one report with `disposed: true` (and `closed: 'superseded'` for a queued run). New `renderId`: `pending`, then its gate state |

Rules that make the table hold:

- **A play only starts at the gate of a forced pass.** A run is never served by tearing down a running pass, so "remount during loading reloads" (`pw/render/StoryRender.test.ts:612`) and "teardown during `afterEach` reloads" (`SR:160-164`) cannot be triggered by a run.
- **A queued run is consumed exactly once**: by the next gate, by the catch of a live forced pass that never reached its gate, by cancel, or by disposal. It never starts a cycle by merely existing. An aborted cycle consumes nothing; its successor's gate or disposal does.
- **One run per render.** A second `PLAY_STORY` while one is queued is refused `busy`.
- **No play function**: state `none`, run refused `no-play`. For "is this story in its final visual state", `none` and `played` both count.
- **Mount-in-play**: `idle, mounted: false` means "nothing on screen until run". Run is the first mount. Cancel and plain remount unmount it again.

### 18.3 Preview changes

#### `SR` (about 130 added lines, 4 changed)

```diff
+/** One per forced render. Its abort signal is its identity, as in checkIfAborted (SR:123). */
+interface MountCycle {
+  signal: AbortSignal;
+  passes: number;        // passes of render() running on this mount
+  release: boolean;      // a tokenless play request for this mount: debugger remount, args remount
+  play: 'before' | 'skipped' | 'started';
+  outcome?: 'played' | 'errored' | 'aborted';
+  settled: boolean;      // the play function returned or threw
+  mounted: boolean;      // the renderer ran on this mount
+  failed: boolean;       // this mount's own render threw or reported an error before the gate
+  run?: string;          // token of the PLAY_STORY this play step serves
+}

   public torndown = false;
+  private cycle?: MountCycle;
+  private cycles = new WeakMap<AbortSignal, MountCycle>();
+  private pendingRun?: { token?: string };
+  private disposed = false;
+  /** Set by Preview when the render joins. StoryRender owns the facts; Preview owns the protocol. */
+  public onPlayState?: (report: StoryPlayReport) => void;

   private async runPhase(signal: AbortSignal, phase: RenderPhase, phaseFn?: () => Promise<void>) {
     this.phase = phase;
     this.channel.emit(STORY_RENDER_PHASE_CHANGED, { ... });
+    // Only the play block enters these two through runPhase (SR:354, :356, :362).
+    if (phase === 'played' || phase === 'errored') this.endPlayStep(signal, phase);
     if (phaseFn) {

-  async render({ initial = false, forceRemount = false } = {}) {
+  async render({ initial = false, forceRemount = false, play = false } = {}) {
     ...
     const abortSignal = this.abortController.signal;
+    const cycle = forceRemount || !this.cycle ? this.startCycle(abortSignal, play) : this.cycle;
+    cycle.passes += 1;
     ...
         renderToCanvas: async () => {
           ...
           mounted = true;
+          cycle.mounted = true;
         },
     ...
         showError: (error) => {
           this.phase = 'errored';
+          if (cycle.play === 'before') cycle.failed = true;
           return this.callbacks.showError(error);
         },                                              // showException: the same line
     ...
+      const released = this.renderOptions.autoplay || cycle.release || this.pendingRun !== undefined;
+      const plays = released && forceRemount && !!playFunction && this.phase !== 'errored';
+      if (forceRemount) this.passGate(cycle, plays, released, mounted);
       // The phase should be 'rendering' but it might be set to 'aborted' by another render cycle
-      if (this.renderOptions.autoplay && forceRemount && playFunction && this.phase !== 'errored') {
+      if (plays && playFunction) {
         // SR:334-383: not one character changed
       }
     ...
     } catch (err) {
       this.phase = 'errored';
       this.callbacks.showException(err as Error);
+      this.failBeforeGate(cycle, forceRemount);
       await this.runPhase(abortSignal, 'finished', ...);
+    } finally {
+      // Also runs on the five early returns (SR:296-298, :303-305, :313-315, :381-383, :394-396)
+      // and when the catch itself throws. Synchronous; adds no await.
+      cycle.passes -= 1;
     }

+    if (this.pendingRun && this.isQuiet(cycle)) {
+      // A run that arrived after this mount's gate: serve it now that no pass is running.
+      this.rerenderEnqueued = false;
+      void this.restart();
+    } else
     if (this.rerenderEnqueued) {
       this.rerenderEnqueued = false;
       this.render();
     }
   }

-  async remount() {
-    await this.teardown();
-    return this.render({ forceRemount: true });
+  async remount({ play = false }: { play?: boolean } = {}) {
+    await this.teardown({ remounting: true });
+    if (this.disposed) return;                    // its owner tore it down before this teardown resolved
+    return this.render({ forceRemount: true, play });
   }

   cancelRender() {
+    this.cutPlayStep();                           // no-op unless a play is running
     this.abortController.abort();
   }
   cancelPlayFunction() {
     if (this.phase === 'playing') {
+      this.cutPlayStep();
       this.abortController.abort();

-  async teardown({ keepRenderedDom = false } = {}) {
+  async teardown({ keepRenderedDom = false, remounting = false } = {}) {
     this.torndown = true;
     this.cancelRender();
+    if (!remounting) this.dispose();              // after the cut, so 'disposed' is the last report
     ...
-    window?.location?.reload?.();
-    await new Promise(() => {});
+    await this.reloadDocument();                  // pure extraction of SR:507-508, own commit
```

The tail (parked run, `rerenderEnqueued`) is still skipped by the early returns, as the `rerenderEnqueued` handling is today. That is safe for a parked run: every early return is on `abortSignal.aborted`, an abort comes only from a forced render, a teardown or `cancelPlayFunction` (`SR:221`, `:468`, `:473`), and in each case the run is served by the next gate or closed by disposal. The one path that leaves a run queued with no successor is listed in 18.9.

New methods, all outside `render()`. Every one is synchronous except `restart` and `reloadDocument`:

```ts
private startCycle(signal: AbortSignal, release: boolean): MountCycle;   // registers in `cycles`, sets this.cycle

/** Total: it cannot throw into the play's catch (SR:358) or render()'s (SR:423). */
private report(extra?: Partial<StoryPlayReport>) {
  if (!this.onPlayState) return;
  try { this.onPlayState({ ...this.playReport, ...extra }); }
  catch (error) { logger.warn(error); }           // storybook/internal/client-logger
}

private passGate(cycle: MountCycle, plays: boolean, released: boolean, mounted: boolean) {
  const run = this.pendingRun;
  this.pendingRun = undefined;                    // consumed here, whatever the gate decides
  cycle.play = plays ? 'started' : 'skipped';
  if (plays) cycle.run = run?.token;
  // Hunk H: a held mount-in-play story never calls showMain, so the preparing spinner would stay.
  // Held and not errored only: showMain would replace an error display (pw/WebView.ts:160-169, :220-222).
  if (!released && this.phase !== 'errored' && !mounted && this.story?.usesMount) this.callbacks.showMain?.();
  this.report(!plays && run
    ? { run: run.token, closed: cycle.failed ? 'render-failed' : 'stale-error' }
    : undefined);
}

private failBeforeGate(cycle: MountCycle, forced: boolean) {
  // An aborted cycle consumes nothing: its successor's gate, or disposal, deals with a queued run.
  if (!forced || cycle !== this.cycle || cycle.play !== 'before' || cycle.signal.aborted) return;
  cycle.play = 'skipped';
  cycle.failed = true;
  const run = this.pendingRun;
  this.pendingRun = undefined;                    // no retry: this is what stops a remount loop
  this.report(run ? { run: run.token, closed: 'render-failed' } : undefined);
}

private endPlayStep(signal: AbortSignal, phase: 'played' | 'errored') {
  const cycle = this.cycles.get(signal);
  if (!cycle || cycle.play !== 'started' || cycle.settled) return;
  cycle.settled = true;                           // also true for a cut-off play that finally returned
  if (cycle.outcome) return;
  cycle.outcome = signal.aborted ? 'aborted' : phase;
  if (cycle === this.cycle) this.report({ run: cycle.run });
}

private cutPlayStep() {
  const cycle = this.cycle;
  if (cycle?.play !== 'started' || cycle.outcome) return;
  cycle.outcome = 'aborted';
  this.report({ run: cycle.run });
}

private dispose() {
  if (this.disposed) return;
  this.disposed = true;
  const run = this.pendingRun;
  this.pendingRun = undefined;
  this.report({ disposed: true, ...(run && { run: run.token, closed: 'superseded' }) });
}

private isQuiet(cycle: MountCycle) {
  return cycle === this.cycle && cycle.passes === 0 && !cycle.signal.aborted && !this.disposed;
}

get playedThisMount() { return this.cycle?.play === 'started'; }
/** State derived as in 18.2. `held` = !renderOptions.autoplay. Reads own fields only. */
get playReport(): StoryPlayReport;

play({ token, restart = false }: { token?: string; restart?: boolean } = {}): void {
  if (this.disposed) return;
  if (!this.story?.playFunction) return this.report({ answers: token, refused: 'no-play' });
  const cycle = this.cycle;
  const running = cycle?.play === 'started' && !cycle.settled;     // includes a cut-off play still executing
  const live = running && !cycle.outcome;
  if (this.pendingRun || (live && !(restart && this.viewMode === 'story')))
    return this.report({ answers: token, refused: 'busy' });
  if (live) this.cutPlayStep();                   // 'aborted' closes the old run before the new one is queued
  this.pendingRun = { token };
  this.report({ answers: token, ...(live && { cut: true }) });     // state 'queued': the acknowledgement
  // No cycle yet (joined, first render about to start) or a pass under way: its gate, or its end, serves the run.
  const passRunning = !cycle || (!cycle.signal.aborted && cycle.passes > 0);
  if (passRunning && !running) return;
  void this.restart();
}

cancelPlay({ token }: { token?: string } = {}): void {
  if (this.disposed) return;
  if (this.renderOptions.autoplay) return this.report({ answers: token, refused: 'autoplay' });
  const cycle = this.cycle;
  const live = cycle?.play === 'started' && !cycle.outcome;
  if (live && this.viewMode !== 'story') return this.report({ answers: token, refused: 'not-cancellable' });
  const run = this.pendingRun;
  this.pendingRun = undefined;
  if (cycle?.play === 'before') cycle.release = false;
  if (run) this.report({ run: run.token, closed: 'cancelled' });
  if (live) this.cutPlayStep();
  this.report({ answers: token, ...(live && { cut: true }) });     // the ack, before any teardown starts
  if (live) void this.restart();
}

private async restart() {
  const prev = this.cycle;
  const willPlay = this.pendingRun !== undefined;
  // Keep the DOM until the next mount replaces it, as the same-story re-render does (SR:492-497).
  // A mount-in-play story that will rest mounts nothing, so its played DOM must go.
  await this.teardown({ remounting: true, keepRenderedDom: willPlay || !this.story?.usesMount });
  // teardown judges by `phase`, which a rerender during play overwrites (SR:449-455).
  for (let i = 0; i < 3 && prev?.play === 'started' && !prev.settled; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));        // as SR:501; no helper exists outside the tests
  }
  if (prev?.play === 'started' && !prev.settled) return this.reloadDocument();
  if (this.disposed || this.cycle !== prev) return;   // disposed, or another remount took over and serves the run
  return this.render({ forceRemount: true });
}

/** The one reload site. PR 3.1 puts the PREVIEW_RELOADING emit here (prop:569), so both callers announce it. */
private async reloadDocument() {
  window?.location?.reload?.();
  await new Promise(() => {});
}
```

`restart()` can add three ticks to teardown's three; beyond five nested timeouts they are no longer instant (`SR:489`), so the last ones take about 4 ms each.

#### `pw/Preview.tsx` (base class, so inline docs renders are covered)

```diff
       this.channel.on(FORCE_REMOUNT, this.onForceRemount.bind(this));
       this.channel.on(STORY_HOT_UPDATED, this.onStoryHotUpdated.bind(this));
+    this.channel.on(PLAY_STORY, this.onPlayStory.bind(this));
+    this.channel.on(CANCEL_STORY_PLAY, this.onCancelStoryPlay.bind(this));

@@ onUpdateArgs, pw/Preview.tsx:376
-          r.story && r.story.usesMount ? r.remount() : r.rerender()
+          r.story && r.story.usesMount ? r.remount({ play: r.playedThisMount }) : r.rerender()

-  async onForceRemount({ storyId }: { storyId: StoryId }) {
-    await Promise.all(this.storyRenders.filter((r) => r.id === storyId).map((r) => r.remount()));
+  async onForceRemount({ storyId, isDebugging }: { storyId: StoryId; isDebugging?: boolean }) {
+    await Promise.all(
+      this.storyRenders.filter((r) => r.id === storyId).map((r) => r.remount({ play: isDebugging === true }))
+    );

@@ renderStoryToElement, pw/Preview.tsx:475
     this.storyRenders.push(render);
+    this.observePlay(render);

+  /** Level, not edge: read from the handshake when a render joins, and updated on a late grant. */
+  private playReporting = false;
+
+  /** Called where a render joins storyRenders, never at construction. */
+  protected observePlay(render: StoryRender<TRenderer>) {
+    render.onPlayState = (report) => {
+      // Ungranted, only a report that answers a tokened command or is about a tokened run is sent.
+      if (this.playReporting || report.answers !== undefined || report.run !== undefined)
+        this.channel.emit(STORY_PLAY_STATE_CHANGED, report);
+    };
+    if (this.playReporting) this.channel.emit(STORY_PLAY_STATE_CHANGED, render.playReport);
+  }
+
+  onPlayStory({ storyId, token, restart }: PlayStoryPayload) {
+    const renders = this.storyRenders.filter((r) => r.id === storyId);
+    const refused = isFrozenDocument() ? 'frozen' : renders.length === 0 ? 'no-render' : undefined;
+    if (refused) {
+      if (token) this.channel.emit(STORY_PLAY_STATE_CHANGED, { storyId, answers: token, refused });
+      return;
+    }
+    renders.forEach((r) => r.play({ token, restart }));
+  }
+  onCancelStoryPlay({ storyId, token }: CancelStoryPlayPayload) { /* same shape, r.cancelPlay */ }
+
+  /** Called by the handshake when MANAGER_HELLO grants 'play-control'. Per document. */
+  enablePlayReporting() {
+    this.playReporting = true;
+    this.storyRenders.forEach((r) => this.channel.emit(STORY_PLAY_STATE_CHANGED, r.playReport));
+  }
```

```ts
// The base class also runs without a DOM document (pw/PreviewWithSelection.tsx:125 guards for React Native).
const isFrozenDocument = () => {
  const search = globalThis.document?.location?.search;
  return typeof search === 'string' && shouldFreeze({ search });   // pw/setupStoryFreezer.ts:30-34
};
```

`pw/PreviewWithSelection.tsx` gets one line and no play methods: `this.observePlay(render)` between the push at `:547` and `renderToElement` at `:548`.

- **Why at the join and not at construction.** The render is constructed at `:404-412`, before `prepare()` (`:438`) and before the `STORY_UNCHANGED` decision (`:458-469`). On that path the new render is dropped with no teardown and the old one is kept. A held render that rested and was never remounted has `torndown === false`, so every HMR `onStoriesChanged` (`:244-254`) and every same-story `SET_CURRENT_STORY` takes exactly that path. A report at construction would announce a `renderId` that never reaches a gate and is never closed.
- **At the join the story is loaded**, so `none` against `pending` and `mountsInPlay` are known (`SR:136-139`; the docs path passes the story in, `pw/Preview.tsx:463-472`).
- **In the selection path the cycle does not exist yet at the join.** `play()` treats "no cycle" as "the first gate serves it".
- **In the docs path the first synchronous part of the render has already run** (`renderToElement` at `pw/Preview.tsx:473`, push at `:475`). Nothing is missed, because the first report-worthy step, the gate, is at least one microtask later (`SR:292-294`). The order is left alone. Consequence: a `PLAY_STORY` sent in response to a docs render's first `loading` finds no render and is answered `no-render`. A docs-side sender waits for the join report or a later phase.
- **A `PLAY_STORY` that arrives during `prepare()`** is answered `no-render`. The instance layer never sends that early, because it waits for the join report (18.5).

Dropped from the spike: `runInstancePlay` and `cancelInstancePlay` (gated on `managerDocsInstanceId`) and the ungated `hasDeferredPlay`, all on `PreviewWithSelection` (spike:`code/core/src/preview-api/modules/preview-web/PreviewWithSelection.tsx:304-326`; `prop:614-623` lists the identity removal, `prop:1072` these methods). `pw/embedMode.ts` is PR 5.1's, not this PR's.

#### Why the autoplay path is observably unchanged

> **Prototype status.** Written before play turns and before #37871; it does not hold against the current file as written.
>
> - The play block is no longer unchanged against the cited lines: after the gate comes the turn request and an abort check, and the turn is ended on both exits.
> - "No new await" holds only for renders created without `takePlayTurn` (docs renders). For `PreviewWithSelection` renders there is one added `await` at the gate.
> - `remount()` no longer has a single await. It joins the shared teardown (`joinTeardown`) inside `remountPromise`.
> - `render()` on a forced remount calls `checkIfAborted` on the replaced cycle's signal after `cancelRender()`, so a cycle that is replaced while it completes reports `aborted`.
> - The preview-api unit suite passes with these changes; the prototype edited tests in `StoryRender.test.ts` and `PreviewWeb.test.ts`. A PR 5.4b would have to restate this argument against the current file.

For a render with `renderOptions.autoplay === true`, no `PLAY_STORY` or `CANCEL_STORY_PLAY` received, and no grant. Two preconditions: `report()`, `playReport`, `startCycle` and `dispose` are synchronous and cannot throw, and Hunk H fires only for a held render.

1. **Gate.** `released` is `true`, so `plays` is `forceRemount && !!playFunction && this.phase !== 'errored'`, the truth value of `SR:333`. All operands are side-effect-free reads, and no `await` sits between `SR:313` and `SR:333`.
2. **Block.** `SR:334-383` is textually unchanged, including the abort return at `:381-383` and the rethrow at `:366-368`.
3. **No new await.** `startCycle`, `passGate`, `endPlayStep`, `cutPlayStep`, `failBeforeGate`, the wrapper lines and the `finally` are synchronous private writes. Microtask order is unchanged, so the tick-sensitive tests keep their counts (`pw/render/StoryRender.test.ts:324-407`, `:546-610`, review; `:469-513` uses `vi.waitFor`, not tick counts).
4. **No new emit.** Every new `channel.emit` is in `Preview` behind `playReporting`, an `answers` token or a `run` token. None exists without a grant or a tokened command. `onPlayState` is set on every joined render, but the handler stays silent.
5. **Tail.** `pendingRun` is only set by `play()`, so the tail reduces to the original `if (this.rerenderEnqueued)` (`SR:436-440`).
6. **Callers.** `remount({ play })` and `render({ play })` only set `cycle.release`, which `released` already covers when autoplay is on. `remount()` keeps its single await (`SR:457-460`).
7. **`runPhase`** gains one synchronous call for two phase values that only the play block passes to it (`SR:354`, `:356`, `:362`; the other `errored` writes are direct assignments at `:280`, `:284`, `:424`).

No existing test in `pw/render/StoryRender.test.ts` or `pw/PreviewWeb.test.ts` is expected to change (review). **Any edit to an existing assertion in PR 5.4b is a red flag for the reviewer.**

Three deliberate differences on existing paths, each its own commit with its own test. They reach held renders that exist on `next` (embed frames, inline docs stories) when PR 5.4b merges, not when PR 5.1 does:

- **`remount()` does not render if the render was disposed by its owner before the remount's teardown resolved.** This is the only one of the three that changes an autoplay render with no command. Today the old story is rendered into the shared canvas again and its play runs with no owner able to tear it down (`SR:217-223`, `:457-460`; `pw/PreviewWithSelection.tsx:473-480`, `:562-571`). No test pins today's behaviour (review: the only `FORCE_REMOUNT` tests are `pw/PreviewWeb.test.ts:1745-1799`, and neither changes selection). (Since written: `next` has this through #37871. `teardown()` sets `torndownForGood`, and `remount()` returns without rendering when it is set. It is no longer a change PR 5.4b makes, it needs no `MIGRATION.md` line, and #37871 added tests that pin it.)
- **`FORCE_REMOUNT { isDebugging: true }` on a held render plays.** Today it renders, stops, and leaves the instrumenter with `playUntil` set (`instr:131-160`; `SR:333`).
- **Hunk H: a held, non-errored mount-in-play story calls `showMain` at its gate.** By reading, nothing else clears the preparing mode in that case: renderers call `showMain` (`code/renderers/html/src/render.ts:45`, `code/renderers/vue3/src/render.ts:57`, `code/renderers/react/src/renderToCanvas.tsx:24-26`) and this story's renderer never runs (`SR:307-309`); `showPreparingStory` arms a 100 ms timer that only `showMode` clears (`pw/WebView.ts:160-162`, `:198-209`). UNVERIFIED: not executed. It also changes what a review thumbnail of such a story measures (18.7), so this commit merges together with PR 5.4e or is held back until then.

#### The `torndown` question

**Drop the reset; `torndown` is neither read nor written by anything new.**

- The spike needed it only because `runDeferredPlay` refused when `torndown` was set, and `remount()` leaves it set for good (`SR:457-460`, `:479`; spike hunks `@@ -220`, `@@ -466`).
- Its side effect is real: `renderSelection` re-renders instead of emitting `STORY_UNCHANGED` when `lastRender.torndown` is set (`pw/PreviewWithSelection.tsx:458-469`), so the reset flips that for every remounted story.
- `torndown` cannot be the liveness guard either, because `remount()`'s own teardown sets it. Liveness here is the new private `disposed` (set only by a teardown that is not a remount) plus membership of `storyRenders`. (On `next` after #37871, `torndownForGood` already plays the role proposed for `disposed`, and a remounting teardown has to go through `joinTeardown`. `torndown` is still never reset after a remount, so the consequence below still holds.)
- Known consequence, accepted in 18.9: every played held render has been remounted, so any `onStoriesChanged` that reaches `renderSelection` replaces it with a new unplayed render. Making `remount()` not mark the render torn down is a separate PR (Part B, PR 5.4f), because it changes the `STORY_UNCHANGED` decision for all users.

#### How the review's blockers and majors are closed

| Finding | Answer |
| --- | --- |
| Report at construction announces a render that is dropped on the `STORY_UNCHANGED` path (blocker) | Observation and the first report happen at the join. A dropped render never reports. Test 45 |
| `PLAY_STORY` answered `no-render` although a report exists | A report exists only for a joined render. "No cycle yet" is served by the first gate |
| Non-throwing renderer error path described as the catch path | Table row split; `cycle.failed` is set by this pass's own wrappers; tests 6, 24 and 25 |
| Closing report precedes the error detail | Order stated in 18.4; the instance layer settles `errored` one step later (18.5) |
| Rerun during a running or paused play ends on an unplayed story | The ack says `cut`; the instance layer re-sends that one run once to the new document (18.5) |
| Rerun out of a debug session stays in debug mode | The instrumenter leaves debug mode on a `PLAY_STORY` it did not send (18.6) |
| Debugger loses its step-back target after the reload in a held frame | Not fixable without the automatic continue. Scoped debugger controls stay off for held instances until PR 5.4d (18.6, Part B) |
| `mounted: false` cannot ride on the size message | Own raw message, `iframe.play` (18.7, PR 5.4e) |
| Thumbnails named as a consumer but get neither run nor cancel | Said plainly: play control serves two of the three consumers (18.7, 18.10, Part B) |
| `play()` promise can stay open for good | Settled on `setMode('muted')`, frame unregistration and `readiness: 'error'`; the rest is the consumer's timeout (18.5) |
| Stale `reported.play` entries after seat reuse | A `disposed` report removes the entry; the layer also clears on a tenancy bump and a confirmed document bump (18.5) |
| A held main canvas has no control that can start the play | `autoplay` becomes a core URL key that the manager URL cannot pass to a primary (18.6, PR 5.1) |
| Run during `completing` overlaps the first pass | No in-place pass exists. A run that misses the gate is parked on `cycle.passes` |
| Pre-gate throw with a pending request loops forever | `pendingRun` is consumed at the gate or in `failBeforeGate`; it never starts a cycle by existing |
| `STORY_FINISHED` of an overlapping rerender read as the play's result | The outcome comes from `runPhase(signal, 'played' \| 'errored')`, keyed by the mount's signal |
| Cancel after a rerender during play leaves the play running on the new mount | `restart()` waits on `cycle.settled`, not on `phase`, and reloads if the play has not returned |
| Old render resurrected after a story switch | `disposed` guard in `remount()` and `restart()` (for `remount()` this is `torndownForGood` on `next` since #37871) |
| Cancel on an autoplay instance reloads into another play | Cancel is refused `autoplay` on a render that is not held |
| Reporting never enabled for renders created after the grant | `observePlay` reads a level at every join; test 49 |
| Handshake dependency pushes play control to 12.0 | The hello triple is split out of PR 5.3 (Part B, PR 5.3a) |

### 18.4 Protocol

#### Events

> **Prototype status.** Not built. The events that exist are the three play-turn events of 18.0, which are not core events.

Three new core events, each with an entry in `CORE_EVENT_SENDERS`, a total `Record` (`core-server/utils/event-senders.ts:8`), so the build fails without them. `token` follows the name `state-replace` uses (`prop:570`). Payload types go in `core-events/data/play.ts`, beside `core-events/data/phases.ts`, which is where `StoryRender` imports `StoryFinishedPayload` from (`SR:7`).

| Constant | Value | Direction | Sender class |
| --- | --- | --- | --- |
| `PLAY_STORY` | `playStory` | manager to one instance window; also local in a preview (docs block, instrumenter) | `any`, as `FORCE_REMOUNT` (`core-server/utils/event-senders.ts:20`) |
| `CANCEL_STORY_PLAY` | `cancelStoryPlay` | same | `any` |
| `STORY_PLAY_STATE_CHANGED` | `storyPlayStateChanged` | preview to manager | `preview` |

```ts
interface PlayStoryPayload {
  storyId: StoryId;
  token?: string;
  restart?: boolean;
  /** Set only by the instrumenter's own continue (PR 5.4d). Mirrors FORCE_REMOUNT (instr:159). */
  isDebugging?: boolean;
}
interface CancelStoryPlayPayload { storyId: StoryId; token?: string }

type StoryPlayState = 'none' | 'pending' | 'idle' | 'queued' | 'playing' | 'played' | 'errored' | 'aborted';

type StoryPlayStatePayload =
  | { storyId: StoryId; answers: string; refused: 'no-render' | 'frozen' }   // no render to describe
  | {
      storyId: StoryId;
      renderId: number;
      state: StoryPlayState;
      /** The renderer ran on this mount. False while a mount-in-play story rests. Meaningful from `idle` on. */
      mounted: boolean;
      mountsInPlay: boolean;
      /** A plain remount of this render rests. */
      held: boolean;
      renderFailed?: true;
      /** Token of the PLAY_STORY this queued, running or ended play belongs to. Absent for autoplay, debugger and args plays. */
      run?: string;
      /** With `run`: that run ended without a play result. */
      closed?: 'cancelled' | 'superseded' | 'render-failed' | 'stale-error';
      /** Token of the command this report acknowledges. */
      answers?: string;
      /** With `answers`: the command was refused; `state` is unchanged. */
      refused?: 'no-play' | 'busy' | 'autoplay' | 'not-cancellable';
      /** With `answers`: the command cut a running play. The document reloads if that play does not return. */
      cut?: true;
      /** Last report of this render. */
      disposed?: true;
    };
```

- **Addressing.** No payload carries an instance id; the manager posts to one window and attributes by `event.source` (`prop:546`). Inside a document, a command acts on every joined render with that story id, as `FORCE_REMOUNT` does (`pw/Preview.tsx:438-440`).
- **Acknowledgement.** Every command with a token gets exactly one report with `answers`, emitted synchronously on receipt and before any teardown starts. For a run it is `queued` or a refusal. When a command cuts a running play, the `aborted` report for the cut play comes first and the ack second.
- **Result.** A run `T` ends at the first report with `run: T` whose state is `played`, `errored` or `aborted`, or which carries `closed`. It is emitted when the play step ends, before `completing`, so a one-at-a-time scheduler frees its slot without waiting for animations and `afterEach`.
- **Order against the error detail.** The report is emitted from `runPhase` after the phase event and before `phaseFn` (`SR:106-117`). So for a throwing play the order is `errored` phase, play report, `PLAY_FUNCTION_THREW_EXCEPTION` (`SR:362-364`), all in one synchronous run. For unhandled errors it is `errored` phase, play report, and `UNHANDLED_ERRORS_WHILE_PLAYING` in a later microtask (`SR:353-354`, `:371-376`). When a play throws and unhandled errors were also collected, the rethrow skips the second event (`SR:366-368`). The existing emits are not moved. `STORY_FINISHED` keeps today's place (`SR:408-422`).
- **Error detail is not duplicated** in the report. It is already scoped to one frame on an instance channel (`prop:348-362`).
- **Tokenless commands** (the instrumenter, a docs block that does not care) are honoured and produce no report without a grant.
- From a foreign frame the report is validated (enum, string, number, boolean) before it is stored.

#### Capability

> **Prototype status.** Not built: there are no hello events and no `play-control`. In the prototype nothing is negotiated. A preview asks for a turn whenever its window name marks it as an instance, and the main canvas does not ask (18.0).

- **Name:** `play-control`, as reserved (`prop:128`). It means: both commands are honoured and play state is reported.
- **Offered** by the preview in `PREVIEW_HELLO.capabilities` unless `shouldFreeze({ search })` is true, which needs `freeze=finished` **and** `viewMode=story` (default when absent, `pw/setupStoryFreezer.ts:30-34`). The same test answers `frozen` to a command. A docs-mode URL with `freeze=finished` is not frozen; it is only `inert`, which keys on the raw param alone (`preview/runtime.ts:45-52`), so it offers the capability.
- **Granted** in `MANAGER_HELLO.granted` to records with routing `scoped` and mode `live`. Not to the main canvas or a ref frame in the first release, so an ordinary session sees no new event.
- **Effective** after `PREVIEW_HELLO_ACK`, like every capability (`prop:568`). The grant is what turns reporting on. Capabilities and the grant are **per document**: a reloaded frame says hello again, and the layer posts nothing to it before the new ack.
- **Independent of `autoplay-off`**, which stays a URL contract fixed at creation (`prop:123`, `:774`):

| Instance | Behaviour |
| --- | --- |
| `autoplay: false` + `play-control` | rests; run and cancel on demand |
| `autoplay: true` + `play-control`, not embedded | plays at boot; `play()` is a rerun; state is reported; cancel is refused `autoplay` |
| `embed: true`, any `autoplay` option | **rests**, reports `held: true`, accepts cancel. On `next` and in PR #36893's expression `embed=true` always wins (`pw/embedMode.ts:5-6`; PR #36893 `embedMode.ts`). Row 2 applies to an embed instance only after PR 5.1 makes the param tri-state. Until then `held` in the report is the truth |
| `autoplay: false`, no `play-control` | rests and cannot be run; `degraded` lists `{ what: 'play-control', reason: 'legacy-preview' }`; the consumer recreates it with `autoplay: true` |

#### Previews that cannot cooperate

| Preview | Behaviour |
| --- | --- |
| Older ref, any origin | No hello, baseline. `autoplay: false` is refused for `trust: 'foreign'` in the first release (`prop:783`), so it autoplays. Neither command is sent. `play()` resolves `unsupported`. `instance.remount()` still replays, knowingly, with no result |
| Current cross-origin ref | Says hello; gets rerun and state, no deferral and no cancel until foreign `autoplay: false` is allowed |
| New preview, old manager or non-manager parent (MCP app, embedding page, top level) | Hello unanswered or not sent; nothing reported. Local commands still work |
| Preview with PR 5.1 but not this protocol | Rests and cannot be run (last row above) |

#### Muted frames

A muted instance has no channel and cannot negotiate (`prop:740-741`, `:862`), and a thumbnail document freezes at its first `finished`. `play()` and `cancelPlay()` resolve `unsupported, reason: 'muted'` without posting. Muted frames get one raw message and nothing else (18.7).

### 18.5 Manager and addon API

> **Prototype status.** Not built: there is no `instance.play()` or `cancelPlay()`. Unlike "No timer is used" below, the turn scheduling that was built uses a timer (`PLAY_TURN_LIMIT_MS`) and a queue bound (`PLAY_TURN_WAITING_LIMIT`), see 18.0.

```ts
type PreviewPlayState = StoryPlayState;

interface PreviewPlayReport {
  state: PreviewPlayState;
  mounted: boolean;
  /** Absent for a muted frame, whose entry comes from the raw `iframe.play` message. */
  mountsInPlay?: boolean;
  held?: boolean;
  renderId?: number;
  renderFailed?: true;
}

interface PreviewInstanceSnapshot {
  reported: PreviewGlobalsState & {
    // ... prop:150-156 ...
    /** Keyed by story, as `stories` is. Absent until the preview reports. */
    play?: Record<StoryId, PreviewPlayReport>;
  };
}

type PlaySettlement =
  | { outcome: 'played' }
  | { outcome: 'errored' }                         // detail: the existing error events on instance.channel
  | { outcome: 'not-run'; reason: 'no-play' | 'no-render' | 'busy' | 'frozen' | 'render-failed' | 'stale-error' }
  | { outcome: 'interrupted'; reason: 'cancelled' | 'aborted' | 'superseded' | 'document-replaced' | 'detached' | 'preview-error' }
  | { outcome: 'unsupported'; reason: 'legacy-preview' | 'muted' | 'frozen' };

type CancelSettlement =
  | { outcome: 'cancelled'; reloaded: boolean }
  | { outcome: 'nothing-to-cancel' }
  | { outcome: 'refused'; reason: 'autoplay' | 'not-cancellable' }
  | { outcome: 'unsupported'; reason: 'legacy-preview' | 'muted' | 'frozen' };

interface PreviewInstance {
  // ... prop:735-758 ...
  /**
   * Runs the story's play function on a fresh mount. Needs 'play-control'. Never rejects.
   * `storyId` defaults to the instance's selection. `restart` cuts a running play; the frame may reload.
   * A play function that never returns keeps the promise open: the caller owns the timeout, and cancelPlay() is the way out.
   */
  play(options?: { storyId?: StoryId; restart?: boolean }): Promise<PlaySettlement>;
  /** Drops a queued run or stops a running play and restores the unplayed render. The frame may reload. */
  cancelPlay(storyId?: StoryId): Promise<CancelSettlement>;
}

/** Addition to PreviewInstanceScope (prop:820-823): Rerun from scoped UI goes to the owner. Default: instance.play({ restart: true }). */
declare function experimental_PreviewInstanceScope(props: {
  source: PreviewScopeSource;
  onPlayRequest?: (storyId: StoryId) => void;
  children: ReactNode;
}): ReactElement;
```

Rules of the instance layer:

- **`reported.play` lifetime.** An entry is written from each report and removed by a report with `disposed: true` whose `renderId` matches. The whole map is cleared on every tenancy bump (`setStory`) and on every confirmed document bump or `PREVIEW_RELOADING` notice. A tentative bump (`prop:335`, `:344`) clears nothing. Without this, a seat that returns to a story it showed before would still hold that story's old entry.
- **Sending.** A command is posted only when the current document has acknowledged `play-control` and `reported.play[storyId]` exists. Until then `play()` waits. It resolves `unsupported` if the document reaches `initialized` without the capability, and `not-run: 'no-render'` on `readiness: 'error'` before sending. UNVERIFIED: that a capable preview's ack always precedes `CURRENT_STORY_WAS_SET`; the hello is emitted at channel creation (`prop:575`), long before the index loads.
- **Readiness for schedulers.** `readiness: 'error'` counts as "absent". If `prepare()` fails, the render never joins and never reports (`pw/PreviewWithSelection.tsx:437-448`), so a seat that only watched `reported.play` would wait for good.
- **One run per (instance, story).** A second `play()` without `restart` returns the same promise.
- **Settlement** is by the closing report (18.4), with one delay: on a closing report with state `errored` the store is updated at once, and the promise settles at the next of `PLAY_FUNCTION_THREW_EXCEPTION`, `UNHANDLED_ERRORS_WHILE_PLAYING`, any later phase event for that story from that instance, or a document change. By the order in 18.4 one of these always follows, so a consumer that reads the detail after settlement finds it.
- **The layer also settles by itself**, because some paths never deliver a closing report:
  - `superseded` on `setStory` and `destroy()`;
  - `detached` on `setMode('muted')` (a muted record returns before parsing, `prop:249`) and when the frame element is unregistered while the handle lives on through the hook's reference count (`prop:772`);
  - `preview-error` on `readiness: 'error'` after the command was posted;
  - `document-replaced` on a confirmed document bump or a `PREVIEW_RELOADING` notice (`prop:329-346`, `:569`). A tentative bump settles nothing.
- **No timer is used.** A parked run behind an `afterEach` that never ends, and a play that never returns, keep the promise open. `cancelPlay()` drops a queued run and settles it `cancelled`.
- **One re-send, for one case.** When the ack of a run sent with `restart: true` carries `cut: true`, the layer arms that run. If the document is then replaced before a closing report, the run is posted once more, without `restart`, to the new document, as soon as the sending rule allows. The join report of the new render is enough, so the first gate serves it and there is no double render. The run is disarmed by any closing report and by the re-send itself. The re-sent run cannot cause another reload: without `restart` it never cuts a play. Every other document change still settles `document-replaced` with no re-send, and the consumer's policy decides.
- **Args re-armed after a document change** (rule 5 of `prop:510-516`) for a story whose reported entry says `mountsInPlay` and `playing` are held until the state leaves `playing`. Otherwise the re-sent update remounts a mount-in-play story in the middle of its play, which reloads again (18.2). Whether this is enough for a play that starts by itself after each reload is a question for prototypes 4 and 9 (`prop:524-527`).
- **`cancelPlay()`** is not posted when the reported entry says `held: false`; it resolves `refused: 'autoplay'`. Otherwise it resolves on the ack unless the ack carries `cut: true`; then on the next `idle` or `none` for that story, on the first play report of a new document after a confirmed bump (`reloaded: true`), or on `readiness: 'error'`.
- `instance.remount()` keeps its meaning: on a held instance it resets the story to unplayed. `PreviewInstanceOptions.autoplay` is unchanged and still recreates the instance (`prop:774`).
- **`autoplay` is a core URL key.** `PreviewInstanceOptions.queryParams` refuses it (`prop:729-730`); only the `autoplay` option and the docs block set it.

### 18.6 Debugger, rerun, afterEach, a11y, statuses, STORY_FINISHED

**Phase observers need no change for the play itself.** A run is a normal forced cycle with the render's own `renderId` (`SR:94`):

- The interactions lifecycle leaves its terminal status because the cycle emits `rendering` (`ct/renderLifecycle.ts:27`, `:63-70`, `:80-98`), and accepts play errors because `errored` directly precedes them (`:163-171`; `SR:362-364`).
- The instrumenter resets on `playing` (`instr:225-226`), and `completing` overwrites `played`, so the "ran after the play function completed" throw keeps its short window (`instr:604-607`, review).

**What goes stale in a held frame, and the fix.** Both fixes are in the scoped interactions session (PR 4.3), not in the page panel:

- The panel resets only on a `rendering` phase (`ct/renderLifecycle.ts:185-197`). A resting mount-in-play story emits none, so after a cancel or a plain remount the panel would keep the status of the cut or failed play; `errored` and `aborted` are terminal (`:27`). The page panel clears play errors on `FORCE_REMOUNT` (`:215-225`), and a `PLAY_STORY` run sends none. So the scoped session resets on the play report `queued`, `idle` and `aborted`.
- A plain `FORCE_REMOUNT` resets the instrumenter with `isPlaying: true` (`instr:106-129`, `:263`), and a held render never emits `playing` or `played` to clear it, so with retained calls in the log Next and End would stay enabled (`instr:726-733`, review). The scoped session enables Next and End only while `reported.play[storyId].state` is `playing`.
- At rest the interactions badge reads "Pass" with only the render row. The scoped panel shows "not run" while the state is `idle`.

**The instrumenter and the two commands.** The instrumenter cannot see whether `StoryRender` accepted a command; it only hears the local event, as it hears `FORCE_REMOUNT` today. Its listeners are therefore conservative:

- On `CANCEL_STORY_PLAY`: always leave debug mode (`isDebugging: false`, `playUntil: undefined`). If its own record of the story's phase is `playing`, also do the full reset it does on `FORCE_REMOUNT`, with `isPlaying: false`, so the cut play's calls are not re-synced into the log of an unplayed render. A cancel that does nothing (state `idle` or `played`) therefore leaves the log alone.
- On a `PLAY_STORY` without `isDebugging`: leave debug mode if `restart` is set or its record of the phase is not `playing`. Otherwise the command is about to be refused `busy` and nothing changes. The usual reset at `playing` then clears the log. This is what makes a Rerun out of a debug session a normal run, as a plain `FORCE_REMOUNT` does on the canvas today (`instr:106-129`, `:263`; the reset at `playing` alone keeps `isDebugging`, `:225-226`).
- Both listeners run synchronously on receipt, so they run before any reload the command causes, and the envelope written on `PREVIEW_RELOADING` (`prop:639`) holds no live debug session.
- Where the record of the phase is wrong (a mount-in-play story before `mount()`, or after a rerender during play, `SR:449-455`), these rules err towards not resetting. See 18.10.

**Debugger.**

- Which controls end in a local `FORCE_REMOUNT { storyId, isDebugging: true }`: Start (`instr:131-160`), Back (`:162-173`), Go to when no resolver is pending or the call already ran (`:175-191`), and Next when no resolver is pending and a call is waiting (`:193-208`). End never remounts (`:210-213`); Next and Go to with a pending resolver only resolve it. `onForceRemount` passes `isDebugging` through, so core replays. The spike's `runDebuggedPlay` and its `__STORYBOOK_PREVIEW__` access are deleted.
- **Back while paused reloads the frame** (`prop:633`; `SR:487-508`). The new document is held by its URL, so nothing plays. With PR 5.4b alone the debugger is not usable there. After the reload all calls are waiting again; Start and Back are off because no call is done (`instr:726-733`, review); Next overwrites the restored `playUntil` with the first waiting call (`instr:200-203`, `:146-148`), so the user lands at step 1 and not where Back pointed; End clears the debug state and plays nothing. Only Go to reaches an intended call. If the PR 3.1 envelope leaves out `shadowCalls`, the log is empty and every control is off (`instr:709-720`, review).
- **So scoped debugger controls stay off for a held instance until PR 5.4d.** Held instances are host-trust in the first release (`prop:783`), so manager and preview are the same build and the panel change can ship in PR 5.4d itself. No marker beyond the frame-local one of `prop:670` is needed.
- **Automatic continue (PR 5.4d, after PR 3.1).** When the instrumenter restores a session from its frame-local envelope (`prop:636-647`), it emits one tokenless local `PLAY_STORY { storyId, isDebugging: true }` at that story's first `loading` phase. In the selection path the render has joined by then (`pw/PreviewWithSelection.tsx:547-548`), local listeners run synchronously (`channels/main.ts:62-81`), and the request is served at the first gate with no second render. It must not ship on the shared parent slot (`instr:286-303`), where a restored `isDebugging` can belong to another frame. UNVERIFIED end to end; it belongs to prototype 4.
- A debugger play has no `run` token and bypasses the consumer's scheduler. It is reported as `playing`; a scheduler counts it as running. In the prototype nothing bypasses the turn gate: a debugger remount in an instance window takes a turn like any other play (18.0). An instance frame also no longer shares the instrumenter's parent slot (7.2 note).

**Rerun.**

- The panel emits a plain `FORCE_REMOUNT` (`ct/Panel.tsx:261-263`), which rests a held render, and must, or it would bypass the owner. Inside a scope whose instance has `play-control`, the panel's rerun calls the scope's `onPlayRequest` (default `instance.play({ restart: true })`). This is a panel change in PR 4.3, not an interception of `FORCE_REMOUNT` in the scope's `emit`, which would also catch the toolbar remount and the docs reload button.
- Rerun while a play runs or is paused cuts it. Nothing in the instrumenter or user-event reads the abort signal, and a paused play is a pending promise (`instr:463-489`), so this usually reloads the frame. The re-send rule of 18.5 then plays the new document once. On the canvas today the same click replays because the reloaded document autoplays.
- **A primary can never be held.** Once the `autoplay` param exists it would reach the main canvas and ref frames from the manager URL: `getStoryHrefs` strips only `id`, `viewMode`, `embed` and `freeze` from the pass-through params (`mapi/url.ts:287-288`), `FramesRenderer` forwards the custom query params (`mprev/FramesRenderer.tsx:70-89`), and `setQueryParams` sends them all in `UPDATE_QUERY_PARAMS` (`mapi/url.ts:327-340`), which the preview merges into its own URL (`prop:520-522`). On such a canvas no control could start the play: Rerun rests, and the debugger controls are off while the log is empty. So PR 5.1 adds `autoplay` to the keys `getStoryHrefs` omits and to what `UPDATE_QUERY_PARAMS` leaves out for a primary. This also removes the stored-status misfire (`ct/Panel.tsx:286-299`) for a canvas opened with `autoplay=false`.

**`afterEach`, a11y, reports.**

- They run once per cycle: once for the unplayed render, once after the play (`SR:402-422`). The second `STORY_FINISHED` carries the play cycle's status and reports. Reports do not accumulate, because each pass builds a new story context with a new `ReporterAPI` (`pstore/StoryStore.ts:270-275`).
- a11y resets on `loading` and takes its result from each `STORY_FINISHED` (`code/addons/a11y/src/components/A11yContext.tsx:279-307`, review), so a held-then-run story shows the resting audit and then the played one. Cost: axe runs twice per played story.
- For a resting mount-in-play story the first audit is of an empty canvas and passes. Unchanged; a scoped panel should read `mounted: false` before showing it.

**Statuses and other consumers.**

- No status store is written from a preview render (map), so nothing changes.
- `STORY_FINISHED` and `STORY_RENDERED` appear twice for a held-then-run story, as after a Rerun today. Events of a scoped instance do not reach the global channel: that is its routing (`prop:76`, `:348-362`).
- In dev a local `PLAY_STORY` or `CANCEL_STORY_PLAY` also goes to the server over the websocket, as every channel emit does (`channels/main.ts:69-73`). The server runs its own listeners and does not relay to other clients (`core-server/utils/get-server-channel.ts:140-147`), so sibling frames are not triggered.
- Key forwarding is off while any render plays (`pw/PreviewWithSelection.tsx:261-264`; `SR:336`).

### 18.7 Consumers

#### Review thumbnails

> **Prototype status.** Thumbnails are muted registered frames (`usePreviewFrame('muted')`; `id={frameId}` in `review/CollectionGrid.tsx` replaces `data-is-storybook-thumbnail`), and a muted record is dropped before parsing. `iframe.play` is not built. The boot scheduler is no longer the grid's alone: the frame pool boots through the same queue, so the cap of three is shared by the grid and every pooled surface. Line cites into the review files below have moved.

**Play control does not serve them.** They are muted, so they have no channel, and the document strips its scripts and timers one microtask after the first `finished` (`pw/setupStoryFreezer.ts:299-315`). Nothing in PR 5.4a to 5.4d changes what a thumbnail shows for a story whose play opens a dialog. What they get:

1. **A "nothing mounted" signal as its own raw message (PR 5.4e).**
   - It cannot ride on `iframe.resize`. `parseIframeResizeMessage` rejects a message whose width or height is not positive (`shared/constants/iframe-resize.ts:26-27`, `:68-70`), and it would drop the new field with it. For a resting mount-in-play story `#storybook-root` has no children, so the measurement is of the hidden `sb-*` wrappers plus body padding (`pw/setupContentResizeBroadcast.ts:244-294`). One review read the result as zero by zero in most layouts. I did not settle it; either way the size message is the wrong carrier.
   - The message: `{ context: 'iframe.play', storyId, state, mounted }`, posted to the parent at freeze time from the `onFrozen` hook that already triggers the frozen measurement (`pw/PreviewWithSelection.tsx:131-144`; `pw/setupContentResizeBroadcast.ts:473-477`), read from the current render's `playReport`. Embed documents only, like the size message (`:428`).
   - The manager validates it (enum, boolean, the story id must equal the record's selection) and stores `{ state, mounted }` in `reported.play`; the other fields of `PreviewPlayReport` are absent for a muted frame. The grid can then settle the cell at once and draw its own placeholder. Today the cell keeps its spinner until the 4.5 s fallback and then shows whatever the frame holds (`review/usePreviewThumbnail.ts:31`, `:146-152`).
   - The only readers of `iframe.resize` on `next` are the review grid's hook and reducer (`review/usePreviewThumbnail.ts:184-194`, `review/previewThumbnailState.ts:58-86`). The MCP preview app listens for its own `storybook-mcp:size-changed` message (`code/addons/mcp/src/constants.ts:2`) and is not affected.
   - Hunk H interacts: with `showMain` called, the body of a resting mount-in-play thumbnail gets `sb-show-main`, and with the padded layout the measured size can become a small positive box (`code/core/assets/server/base-preview-head.html`, `.sb-show-main.sb-main-padded`). UNVERIFIED. That is why Hunk H merges with this PR.
2. **Played thumbnails are a separate follow-up, a URL contract and not play control.** `embed=true&freeze=finished&autoplay=true` would play in the first cycle through the unchanged autoplay path, so `finished`, the freeze and the measurement all come after the play (`SR:333-422`). Its real work:
   - the tri-state `autoplay` param (PR 5.1): absent means `!embed` as today, `false` off, `true` on even with `embed`;
   - slot release. The grid does **not** hold a slot until the frozen message: the slot is released on the iframe's load or error event or after 1.5 s (`review/CollectionGrid.tsx:261-262`, `review/previewScheduler.ts:9`, `:28-33`), and the spinner is cleared after 4.5 s at the latest. With playing thumbnails the plays would run without the cap of three, and a play longer than 4.5 s would be shown mid-play. Release and spinner must move to the frozen message;
   - `inert` on `body` and the pre-freeze styles apply from boot (`preview/runtime.ts:45-52`; `pw/setupStoryFreezer.ts:296`). UNVERIFIED: focus-based user events under `inert`, and plays that await a transition, may fail. A play that never ends never freezes;
   - a prototype and a product decision by the review owners.

Scheduling stays in the grid.

#### Manager-docs play scheduler

> **Prototype status.** In the prototype the order of plays is core code (play turns in the registry), and there is no manager-side run or cancel API for the reducer's ports to map onto. Deferred play, run on demand and cancel remain design.

The reducer stays addon code; its ports map onto public API only:

| Spike | This design |
| --- | --- |
| `ready` / `absent` on every `STORY_FINISHED` (spike:`code/addons/manager-docs/src/preview.ts:124-132`) | `reported.play[storyId].state` is `idle` / `none`; `readiness: 'error'` is also absent |
| `start` → `runInstancePlay()` (spike:`preview.ts:296-304`) | `instance.play()` |
| `done` / `error` from the run promise | `PlaySettlement`; a swallowed play exception is `errored`, where the spike said `done` |
| `pause`: an abort with a latch that never resumes (spike:`runtime/iframe-plays.ts:110-128`) | `instance.cancelPlay()`; the seat returns to `idle` and can be queued again; no latch exists |
| Rerun: leave, enter, `FORCE_REMOUNT`, wait for `ready` (map) | `onPlayRequest` → re-enqueue → `instance.play({ restart: true })` |
| `runDebuggedPlay`, `debuggerRemount` (spike:`preview.ts:120-133`, `:192-201`) | deleted (18.6) |
| `hasDeferredPlay`, `runInstancePlay`, `cancelInstancePlay`, `__STORYBOOK_PREVIEW__` (spike:`preview.ts:37-39`, `:82`) | deleted |

- Seats with a mount-in-play story overlay their own placeholder on `mounted: false`.
- A new entry under a new `renderId` (HMR, retarget) re-queues the seat.
- **Policy advice:** do not pre-empt. Cancelling a running play usually reloads the frame, so "start a focus play, cancel all others" is one frame reload per pre-empted play, outside the boot scheduler. Let running plays finish and hold only new starts.

#### Inline docs stories

- They are `StoryRender`s in the docs preview's `storyRenders` (`pw/Preview.tsx:463-475`), so a block can emit `PLAY_STORY { storyId }` on `docsContext.channel`, the way the Canvas reload button emits `FORCE_REMOUNT` (map: `code/addons/docs/src/blocks/blocks/Canvas.tsx:87-101`).
- Limits:
  - a command sent on a render's first `loading` is answered `no-render` (18.3);
  - inline copies of one story share args and `cleanupStory` by story id (`pstore/StoryStore.ts:289-305`), so a `PLAY_STORY` plays all copies at once on shared spies;
  - a running play cannot be cancelled or restarted, because the fallback reload would reload the whole docs page;
  - a mount-in-play story with autoplay off has no `StoryRender` at all, because the block shows its message (`code/addons/docs/src/blocks/components/Story.tsx:130-139`), so the command answers `no-render`.
- No docs UI ships here. A docs play button needs a per-render handle and not the story-id event, so open question 7 must be answered first.

#### Iframe docs stories

- **Classic docs page.** The docs preview cannot post to its child frame (map). The contract stays the URL. PR #36893 does more than add the param: docs iframes default to `autoplay=false`, the "mounts inside of play" message now applies to iframe stories too (`if (!props.autoplay && story.usesMount)`), so a mount-in-play iframe story with autoplay off has no iframe at all, and "run" is changing the `autoplay` prop, which changes `src` and makes a new iframe (`key={src}`). Its `MIGRATION.md` entry says a docs page runs a play only with `autoplay`; once a manager-owned frame can run one on demand, that text needs a sentence saying so.
- **Manager-owned frame.** It is an instance and takes the manager-docs row.
- **Nested frames.** A nested story frame posts its local emits to its parent, the docs preview, which accepts on origin alone (`prop:873`). A `PLAY_STORY` from the child's instrumenter (PR 5.4d) would therefore play the parent's inline copies of that story id, as a `FORCE_REMOUNT` from the child's instrumenter remounts them today. Pre-existing exposure, now with one more event. Not verified beyond the proposal's own statement.

### 18.8 Test plan

> **Prototype status.** Items 15, 35 and 48 describe behaviour `next` has had since #37871 (`torndownForGood`), so they characterise `next`, not a new guard. #37871 also added tests to `StoryRender.test.ts` and `PreviewWeb.test.ts`, so the test line numbers cited in this section are no longer valid. No item here covers play turns; their tests are listed in 18.0.

**PR 5.4a, characterisation only** (`pw/render/StoryRender.test.ts`, `pw/PreviewWeb.test.ts`). Each item records what `next` does; where two reviews disagreed the test decides.

1. `autoplay: false`, ordinary story: the exact phase list, one `STORY_RENDERED`, one `STORY_FINISHED success`. Today only "play not called" is pinned (`pw/render/StoryRender.test.ts:98`).
2. `autoplay: false`, `usesMount`: no `rendering`, renderer not called, `showMain` not called, `finished` with `success`.
3. `autoplay: true`, first render: the complete ordered `channel.emit` log for a passing play, a throwing play, a throwing play with `throwPlayFunctionExceptions: false`, and unhandled errors. This is the snapshot the source PR must not change, and the unhandled-errors test the proposal asks for (`prop:1009`).
4. Play throws and unhandled errors were also collected, flag unset: `UNHANDLED_ERRORS_WHILE_PLAYING` is not emitted and `STORY_FINISHED` carries `error` with empty reporters (`SR:366-368`, `:423-433`).
5. `autoplay: true`, mount-in-play: the full ordered log, plus the two error variants (play never calls `mount`; play calls `context.mount` without destructuring). Today only `showException` is asserted (`pw/render/StoryRender.test.ts:247-290`).
6. The renderer calls `showError` or `showException` during an autoplay render: no `playing`, no play call, then `completing`, `completed`, `STORY_RENDERED`, and whether `afterEach` runs and what status `STORY_FINISHED` carries. By reading it runs and the status is `success` (`SR:386-422`); one review expected it skipped.
7. Loader, `beforeEach` and a rejecting renderer: the catch-path log.
8. `disableKeyListeners` is true during the play, false after a passing play and after a swallowed throw, and stays true after a rethrown one (`SR:336`, `:366-379`); the window `error` and `unhandledrejection` listeners are added once and removed on the same paths. Only the "during" half has coverage today, indirectly (`pw/PreviewWeb.test.ts:4215-4235`).
9. `remount()` with autoplay off does not play; `remount()` leaves `torndown === true`.
10. `cancelPlayFunction()` during a play: the emitted sequence, including the late `played`. And its two no-op cases: a mount-in-play story before `mount()` returns, and after a rerender during play.
11. `remount()` during a play that settles within three ticks (resolve and reject), and one that does not (reload). Teardown during `completing` does not reload; that is already pinned (`pw/render/StoryRender.test.ts:437-467`).
12. A rerender during play (`SR:449-455`): the interleaved log of both passes, including that `played` arrives after the rerender's `finished`.
13. A pass aborted before its gate (teardown during `beforeEach`, and between mount and the gate): nothing after `aborted`, and an enqueued rerender is not processed.
14. `PreviewWeb`: re-selecting a story after a remount re-renders (no `STORY_UNCHANGED`); HMR with an unchanged implementation on a never-remounted held render emits `STORY_UNCHANGED`.
15. `PreviewWeb`: `FORCE_REMOUNT`, then `SET_CURRENT_STORY` before the remount's teardown resolves. Records today's behaviour, which the `disposed` guard changes.
16. `PreviewWeb`: the full `mockChannel.emit` log and the `view.showMain` call counts of an autoplay render, a `FORCE_REMOUNT`, and an args update on a mount-in-play story; and the same for an `embed=true` frame and an inline docs render (`autoplay: false`) of a mount-in-play story.

**PR 5.4b, `StoryRender`.**

17. Deferred then run: phases equal the autoplay list; play called once with a fresh abort signal; loaders run before the mount; `afterEach` after the play; reports `queued, playing, played`.
18. Run during the initial `loading`: one cycle, no teardown, one `STORY_FINISHED`.
19. Run before the first cycle exists (`play()` before `renderToElement`): served by the first gate.
20. Run during `completing`, `completed` and `afterEach`: the resting cycle finishes with its `STORY_FINISHED`, then one play cycle; no reload.
21. Run during a plain rerender's `loading`: parked, then one play cycle.
22. Run twice: second refused `busy` while queued and while playing; accepted after the play ended.
23. `restart` during a play that never returns: reload, ack with `cut: true`, and the order `aborted` (old run) then `queued` (new). During one that returns: old run `aborted`, new run plays.
24. Loader, `beforeEach` and a rejecting renderer in the run's cycle: exactly one cycle, phases end `finished` with `STORY_FINISHED error`, `closed: 'render-failed'`, no further render.
25. Renderer reporting through `showError` / `showException` in the run's cycle: the other phase list (`completing, completed, afterEach, finished` with `success`), `idle, renderFailed, closed: 'render-failed'` from the gate. Asserted separately from 24.
26. A superseded cycle writes `errored` before the new gate: play skipped, `closed: 'stale-error'`, no `renderFailed`, no `showMain`.
27. A queued run whose cycle is aborted before its gate and throws on the abort: the run is not consumed and the next gate serves it.
28. Abort during loading, then remount, then `PLAY_STORY` is served (`passes` is back at 0).
29. No play function: refused `no-play`, no render.
30. `usesMount`: run mounts once; report goes from `mounted: false` to `true`; cancel leaves nothing mounted.
31. Deferred then cancel, before the gate: the cycle ends unplayed, `closed: 'cancelled'`.
32. Cancel during a play that returns, and one that does not (reload); the ack is emitted before `cleanupStory` is called; cancel after a rerender during play still waits for the play; cancel then immediate run is accepted.
33. Cancel refused on an autoplay render and for a running play in a docs-mode render; cancel in `idle` and `played` renders nothing.
34. Run after teardown: `teardown()` then `play()` renders nothing. Owner teardown during the run's own teardown: no render, `closed: 'superseded'`, and the `disposed` report is the last one.
35. `remount()` then owner teardown during its await: no render.
36. Play throws: `errored`, with the order `errored` phase, report, `PLAY_FUNCTION_THREW_EXCEPTION`; with `throwPlayFunctionExceptions: false`: `errored` although `STORY_FINISHED` says `success`. Unhandled errors: `errored` phase, report, `UNHANDLED_ERRORS_WHILE_PLAYING`.
37. `afterEach` throws after a successful play: state stays `played`.
38. Args rerender during a commanded play: the run stays open until the play step ends; the rerender's `STORY_FINISHED` closes nothing.
39. `cancelPlayFunction()` during a commanded play with phase `playing`: `aborted` with the run's token; a later run restarts. In its two no-op cases: no abort, no report, state stays `playing`.
40. Hunk H: a held `usesMount` render calls `showMain` once; an autoplay one never; a gate that sees `errored` never, held or not.
41. A throwing `onPlayState` leaves the PR 5.4a logs unchanged.
42. With no `onPlayState` set, every PR 5.4a log is identical.

**PR 5.4b, `PreviewWeb.test.ts` and others.**

43. Both commands reach the selected render and inline docs renders by story id; none after `teardownRender`; unknown story answers `no-render`; a `freeze=finished` story document answers `frozen`; a docs-mode URL with `freeze=finished` does not.
44. `PLAY_STORY` received during `prepare()`: a tokened one answers `no-render`; nothing else happens.
45. HMR with an unchanged implementation on a held idle render emits `STORY_UNCHANGED` and no play report. HMR on a played (remounted) held render: the old render's `disposed` report, then the new one's `pending` and `idle`.
46. `FORCE_REMOUNT { isDebugging: true }` plays with autoplay off; a plain one does not.
47. Args update on a mount-in-play story: replays when its play ended on this mount; rests when it never played; remounts during the play (reload when the play does not return).
48. `FORCE_REMOUNT` then `SET_CURRENT_STORY` before the teardown resolves: no phase events, no `STORY_RENDERED` and no play call for the old story id.
49. A render that joins after `enablePlayReporting()` reports `pending` and then its gate state; before a grant only tokened answers are emitted.
50. Two docs renders of one story id both answer. A `PLAY_STORY` on a docs render's first `loading` answers `no-render`.
51. Autoplay identity: with both listeners registered and `observePlay` installed but no grant, the logs and `showMain` counts of item 16 are identical.
52. `instrumenter.test.ts`: `CANCEL_STORY_PLAY` always leaves debug mode and resets the log only when the recorded phase is `playing`; a foreign `PLAY_STORY` leaves debug mode with `restart` or when not playing, and changes nothing otherwise; one marked `isDebugging` is ignored.
53. Not a unit test: the typecheck fails without the three `CORE_EVENT_SENDERS` entries. No test file sits beside `core-server/utils/event-senders.ts`.

**PR 5.4c, manager:** settlement for every outcome; coalescing; no send before the join report of the current document; `unsupported` for legacy, muted and frozen; `errored` settles after the detail event; `interrupted` on `setStory`, `destroy`, `setMode('muted')`, frame unmount, `readiness: 'error'` and a confirmed document change, and nothing on a tentative bump; the one re-send after a `cut` restart, and no re-send otherwise; `reported.play` cleared on tenancy and document bumps and by a `disposed` report; seat reuse that returns to an earlier story does not send before the new join report; re-armed args held while a mount-in-play story plays; cancel resolution on ack, on `idle`, and on a new document; a malformed report from a foreign frame dropped. Stories with `play` for a scope: Rerun reaches `onPlayRequest`; a scoped panel on an idle instance shows "not run"; Next and End follow the play state; debugger controls are off on a held instance.

**PR 5.4d:** the instrumenter emits one `PLAY_STORY` after a restored session and none otherwise; prototype 4 as merge gate.

**PR 5.4e:** the `iframe.play` parser accepts a valid message and rejects a malformed one or a wrong story id; `parseIframeResizeMessage` is unchanged; a thumbnail URL is unchanged; a grid story with a resting mount-in-play story under the padded, centered and fullscreen layouts.

**E2E** (`code/e2e-internal`): one held instance of a dialog story: closed, run, open, cancel, closed. One Rerun while the debugger is paused and one while a long play runs: the story ends played, not in debug mode.

### 18.9 Accepted limitations

- **Double render.** A scheduled play is a resting cycle plus a play cycle: loaders, `beforeEach`, `afterEach` (axe included) and both event pairs run twice, and the component mounts twice. Avoided only when the run arrives before the first gate.
- **Fresh mount.** Component-local state and anything the user did to the resting story is lost on run. Args and globals survive. Playing on the existing DOM is not offered.
- **No cheap cancel.** Nothing in the instrumenter or `storybook/test` reads `abortSignal`; the only readers are the loader, `beforeEach` and `afterEach` loops in `prepareStory.ts` and portable stories (grep, review). A running play stops when it returns or when the document reloads.
- **No pause and resume.**
- **Parked runs wait** for the animation wait and `afterEach` when they arrive after the gate. Outside Vitest browser mode the animation wait is at least 100 ms and at most 5 s (`pw/render/animation-utils.ts:3`, `:111-158`); in Vitest browser mode it is skipped (`:5-8`; `SR:387-391`), and it returns at once when `document.getAnimations` is missing (`:112-120`). A run that arrives during `completing` could be served at once, because a teardown there does not reload (`pw/render/StoryRender.test.ts:437-467`; `isPending` excludes it, `SR:160-164`) and it would save one `afterEach`. It is left out of PR 5.4b because it decides by `phase`, which this design otherwise avoids; it is a follow-up once the tests exist.
- **Hot updates reset played seats.** A played held render has been remounted, so `renderSelection` replaces it on the next `onStoriesChanged` (`pw/PreviewWithSelection.tsx:458-469`). The consumer sees a new `idle` entry and re-queues. PR 5.4f removes this.
- **Kept DOM during a run's teardown.** `cleanupStory` runs `beforeEach` cleanups and cleans hooks while the unplayed component stays mounted through the next cycle's loaders. The same window exists today on the same-story re-render path (`pw/PreviewWithSelection.tsx:473-479`).
- **Docs duplicates.** Two renders of one story id are commanded together, `cleanupStory` is keyed by story id (`pstore/StoryStore.ts:293-305`), and `renderId` is `Date.now()` (`SR:94`), so `reported.play` for duplicates is best effort.
- **Plays the scheduler did not start**: debugger remounts and args updates on a played mount-in-play story. Reported as `playing` without `run`.
- **A queued run with no successor.** If a superseded mount-in-play cycle writes the phase `playing` while the current cycle is before its gate, a hot update aborts the current cycle (`SR:471-476`) and nothing starts a new one. The run stays `queued` until `cancelPlay()`, a remount or disposal. I could not construct this without two overlapping cycles and a hot update.
- **Thumbnails** get no run or cancel, and played thumbnails are not turned on (18.7).
- **Foreign refs** get no deferral in the first release.
- **Pre-existing, left alone, each worth its own PR:**
  - a rethrown play error leaves `disableKeyListeners` true and the window listeners attached (`SR:366-379`). In a long-lived held frame, key forwarding stays off until the next play on that render that does not rethrow, or until the render is replaced (`pw/PreviewWithSelection.tsx:261-264`);
  - `played` can follow `aborted` (`SR:351-357`); this design does not depend on that order;
  - a cut-off play that later throws still emits `PLAY_FUNCTION_THREW_EXCEPTION`, `showException` and `STORY_FINISHED error` into the next cycle (`SR:358-368`, `:423-434`). Consumers must read the play state, which stays `aborted`;
  - the same late write sets `this.phase` with no cycle check (`SR:106-112`), so it can make the next cycle's gate skip its play. `restart()` avoids it by waiting on `settled`; the public `remount()` path (Rerun, debugger, args on mount-in-play) does not. The report is truthful (`closed: 'stale-error'`), the play is not rescued;
  - a `remount()` racing an owner teardown runs `cleanupStory` twice concurrently. `restart()` inherits this; (Fixed on `next` by #37871: remount and teardown join one teardown promise, `joinTeardown`.)
  - a held mount-in-play story reports `STORY_RENDERED` and `STORY_FINISHED success` with nothing mounted, and a11y audits the empty canvas;
  - the instrumenter attributes calls to the selection, not the played story, in docs documents (`instr:449-451`).
- **Traffic.** State reports from N instances also go out on the dev websocket, as every preview event does (`channels/main.ts:69-73`). No server listener exists for them.

### 18.10 Open questions

**Not designed away. These stay true after every PR in Part B:**

- **Play control serves two of the three consumers.** A muted, frozen thumbnail can be neither run nor cancelled. The consumer list of section 12 changes accordingly (Part B).
- **A stale `errored` phase can skip a play.** Fixing it means `runPhase` ignores a superseded cycle, which changes the phase events every user sees. It is a PR 5.4f item, not part of PR 5.4b.
- **The debugger cannot step in a held frame before PR 5.4d.** Controls stay off there.
- **The instrumenter guesses whether a command took effect**, from its own record of the phase. Wrong guesses err towards not resetting: a cancel or a foreign run can leave a stale log after a rerender during play, and a non-restart run that races a debugger play in motion is not handled. A precise answer needs a local signal from `StoryRender` to the instrumenter, which would be a new emit on every held render. Prototype 4 should say whether the guess is good enough.

**Questions:**

1. **Is the double render acceptable to the manager-docs owners?** If not, an opt-in in-place mode can be added later without changing the protocol (`PLAY_STORY { inPlace: true }`), but it needs a per-renderer check and a rule for mocks.
2. **Should thumbnails play at all**, and if so for every story or only mount-in-play ones? Needs the review owners and the freezer prototype.
3. **Is the single re-send enough?** It covers only a restart that cut a play. A general re-send after any document change is still left out, because every variant reviewed had an arming bug.
4. **Should the main canvas be granted `play-control`?** With `autoplay` as a core URL key a primary is never held, so the only gain would be state for the page panel, at the cost of a new event in every session. Proposed: no.
5. **Can the hello triple ship without parent-only acceptance (PR 5.2)?** My reading: a grant only turns reports on, and both commands are honoured ungranted, exactly like `FORCE_REMOUNT` today. The security owner must confirm.
6. **PR #36893 reconciliation in PR 5.1:** take its read-once field; decide tri-state `autoplay=true` against `embed=true`; make `autoplay` a core URL key; decide whether its docs behaviour change (default off for iframe stories, the message replacing the iframe for mount-in-play stories, the `MIGRATION.md` entry) comes along, and reword the entry so that it does not rule out a play started on demand.
7. **A handle on the function `renderStoryToElement` returns** (per render, so duplicates are addressable), or channel events only? Must be answered before any docs play UI.
8. **Sender class `any`** for the two commands means anything that can emit on a preview channel can run or cancel a play there, as it can remount today, nested story frames included. Acceptable under PR 1.4's role gate?
9. **`@storybook/test-runner`** is not in this repo. It sends no commands and the autoplay stream is unchanged, but nobody has checked what it waits on.
10. **Should the docs path push before `renderToElement`** (`pw/Preview.tsx:473-475`), as the selection path does? It would let a docs sender act on the first `loading`. Left alone here because it changes a path every docs page takes.

### 18.11 Verification notes

- **Read on `next` for this revision:** `SR` in full; `pw/Preview.tsx:80-529`; `pw/PreviewWithSelection.tsx:115-622`; `pw/embedMode.ts`; `pw/setupStoryFreezer.ts:20-40`, `:236-330`; `preview/runtime.ts:30-75`; `instr:40-90`, `:90-324`, `:440-495`, `:690-745`; `ct/renderLifecycle.ts:15-110`, `:155-226`; `ct/Panel.tsx:135-155`, `:250-300`; `channels/main.ts:57-86`; `core-server/utils/event-senders.ts:1-40`; `core-server/utils/get-server-channel.ts:136-180`; `core-events/data/phases.ts`; `pw/render/animation-utils.ts:1-40`, `:100-160`; `shared/constants/iframe-resize.ts` in full; `pw/setupContentResizeBroadcast.ts:200-300`, `:336-372`, `:415-490`; the review grid's `previewScheduler.ts:1-60`, `usePreviewThumbnail.ts:20-40`, `:135-210`, `previewThumbnailState.ts:50-90`, `CollectionGrid.tsx:245-270`; `mapi/url.ts:55-82`, `:270-345`; `mprev/FramesRenderer.tsx:60-92`; `pw/WebView.ts:155-242`; `pstore/StoryStore.ts:268-308`; `code/addons/docs/src/blocks/components/Story.tsx:40-70`, `:95-142`; `code/addons/docs/src/blocks/blocks/Story.tsx:85-105`; `code/core/assets/server/base-preview-head.html:1-60`; `pw/render/StoryRender.test.ts:36-80`, `:430-515` and its test titles; `pw/PreviewWeb.test.ts:4215-4256` and a filtered list of its titles; the proposal's sections 1 to 3, 4.3 to 4.6, 5.5, 6 to 13.
- **Read off `next`:** the spike diff of `StoryRender.ts` and `embedMode.ts`; spike `PreviewWithSelection.tsx:296-330`; spike `runtime/iframe-plays.ts:1-180`; a grep of spike `preview.ts`; PR #36893's `MIGRATION.md`, `blocks/Story.tsx`, `components/Story.tsx`, `PreviewWithSelection.tsx`, `embedMode.ts`, `embedMode.test.ts` and docs hunks.
- **Grep:** no `PLAY_STORY`, `CANCEL_STORY_PLAY`, `STORY_PLAY_STATE_CHANGED` or `PREVIEW_RELOADING` in `core-events/index.ts`; `FORCE_REMOUNT` is in the generated `manager/globals/exports.ts:537`; the readers of `iframe.resize` under `code/core/src` and `code/addons/*/src`; `showMain` in the react, html and vue3 renderers; `usesMount` at `pstore/csf/prepareStory.ts:126`.
- **Checked against code where a review and the design, or two reviews, disagreed:**
  - the join site (`pw/PreviewWithSelection.tsx:547-548`) and the dropped render on the `STORY_UNCHANGED` path (`:458-469`): the review is right;
  - `afterEach` after a renderer-reported error: by `SR:386-402` it runs. The code-claims review says so; the autoplay review's "afterEach skipped" does not match the code. Test 6 decides;
  - `cancelPlay` ran `restart()` before the ack: reordered;
  - the debugger controls after a reload (`instr:131-213`): the reviews are right, the design's "one extra click" was wrong;
  - `shouldFreeze` needs `viewMode=story`; `isFrozenDocument` did not exist;
  - the size parser rejects non-positive sizes (`shared/constants/iframe-resize.ts:68-70`).
- **Taken from the reviews or the maps, not re-read by me:** `code/core/src/test/preview.ts`; the tick counts in `pw/render/StoryRender.test.ts:324-407` and `:546-610`; `pw/PreviewWeb.test.ts` bodies other than `:4215-4256`; `instr:604-607`; the instrumenter's control-state lines as numbered by the reviews; the a11y addon; `code/addons/mcp/src/preview.ts`; the `abortSignal` grep; `pw/UrlStore.ts`; non-React renderers beyond their `showMain` call; the spike's `play-scheduler.ts` and the manager-side Rerun sequence; "no status store is written from a preview render"; the docs preview being unable to post to its child frame.
- **UNVERIFIED, by design step:**
  - every claim of "unchanged" in 18.3 is by reading; PR 5.4a's logs and test 51 are what proves it;
  - `keepRenderedDom` for a run in renderers other than React. The same mechanism serves the same-story re-render for all renderers today, which is why I expect it to hold;
  - Hunk H: the preparing mode staying for a held mount-in-play story, and its effect on what a thumbnail measures;
  - what the size message carries for a resting mount-in-play story;
  - the instrumenter's listener rules (18.6) and its automatic continue (PR 5.4d);
  - the re-send rule and the args hold against the tentative and confirmed bumps of `prop:329-346`, which exist only on paper;
  - that three zero-delay ticks are not throttled in a hidden frame (`prop:703` raises the same doubt);
  - that a capable preview's ack precedes `CURRENT_STORY_WAS_SET`.
- **One caution:** the pseudo-diffs name methods (`passGate`, `restart`, `dispose`, …) that do not exist yet; their bodies are a specification, not tested code.

---

---

## 19. Refs and the main canvas through the component

Nothing was built or run when this section was written. A prototype exists now. It registers the canvas and ref frames and lets the canvas adopt a pooled frame (19.14). It does not build the seat components, claims, role addressing, `pendingHostGlobals` or the `globalTypes` seed described below. Where the prototype differs, the subsection says so. Paths and prefixes follow this proposal (`pm/`, `pw/`, `pstore/`, `mapi/`, `mprev/`, `ct/`, `review/`, relative to `code/core/src`). The baseline for every "today" statement is `next`. Evidence marks used in this section:

- A plain `path:line` was opened on `next` while writing or revising this section (19.13 lists the ranges).
- "(review)" was opened by one of the four reviews of this section and not re-opened by the author.
- "(map)" is taken from the research maps and was not re-opened.
- "(PR)" was read in the saved diff of draft PR #36971; "(PR 38245)" in the saved diff of draft #38245.
- "By reading" means read, not executed. "UNVERIFIED:" means nobody checked it.

### 19.1 Decision in one paragraph

> **Prototype status.** The prototype built the role move that this paragraph leaves undesigned, in a narrow form: the canvas takes a warm frame at mount and on a selection change (19.14). Against the text below:
>
> - Reason 1 is worked around. `canvasSeat.ts` writes the DOM contract imperatively, and `Iframe.tsx` points `Zoom.IFrame` at the adopted element.
> - Reason 2 still holds and is worked around. The preview is not asked to announce itself again; the manager replays what it recorded from that frame.
> - Reason 3 still holds. Adoption is used only when a warm frame already shows the selection; otherwise `SET_CURRENT_STORY` is sent as today.
> - Rejected items 2, 4 and 5 are what the prototype does: a separate record id plus an imperative writer; parking and keep-alive; a kept canvas frame under pages (behind `CANVAS_KEEPS_ITS_FRAME`, off, parked on `body` outside the `main` landmark).
> - Rejected item 3: the tracker now compares `{ storyId, refId }`. After a successful re-seat the emit is replaced by a local `channel.receive` of `SET_CURRENT_STORY`, so the URL `args` echo still runs and nothing is posted to a preview.
> - Rejected item 6: when the manager has heard no host `SET_GLOBALS` yet, an adopted frame's recorded `SET_GLOBALS` is replayed with that frame's user globals. Globals are seeded in that one case.

**The main role becomes a pointer in the registry that a record claims. In 11.x the only claimant is the canvas host seat. The canvas becomes a core-owned set of seats (one host seat, one per ref), each rendered through one shared element module at the exact seam where `FramesRenderer` sits today. The canvas shell (`mprev/Preview.tsx`) and its one selection effect do not move.**

This resolves the first known conflict only in part, and says so: the role is no longer a DOM query for a fixed id, but its holder is fixed by policy in 11.x. Moving the role between two booted records is **not designed here** (19.12, item A). One designated holder is still right for 11.x for three reasons that are in the code:

- The DOM id, the title and `data-is-storybook` sit on an element under `Zoom.IFrame`, whose `shouldComponentUpdate` blocks every re-render except a `src` change (`components/components/Zoom/ZoomIFrame.tsx:21-36`). React cannot move them between two live elements.
- A preview cannot be asked to announce itself again. `SET_GLOBALS` and `CURRENT_STORY_WAS_SET` are emitted during boot and on later events of the preview's own, never on request (R7).
- The canvas already retargets without reload with a plain `SET_CURRENT_STORY`, so it needs no role move.

The spine is the strangler design: new path beside the old one behind a flag, one parity suite on both, named shims, deletion on stated criteria. Grafted onto it:

- from the adopt-in-place design: the primary preset renders literally today's element through `Zoom.IFrame`, so React keeps writing the DOM id and attributes and the output is identical;
- from the assignable-main design: host-level state split by what it depends on, `services:*` addressed to the host role, and "a role address is never delivered to a registered ref".

Rejected, with the reason each was shown wrong or unsafe:

1. **A fixed frame with "drop when vacant".** `updateGlobals` hard-targets `storybook-preview-iframe` (`mapi/globals.ts:68-76`). An unregistered frame with that id, or an active unregistered frame, receives it today through the id match or the fallback (`pm/index.ts:205-222`, `:233-244`). A drop rule kills toolbar globals there.
2. **The registry writing the DOM id and attributes, and a separate record id for the host seat.** It creates two writers for `data-is-storybook` (`ZoomIFrame.tsx:28-30` is the other), strips the id when a ref callback detaches, and addresses selection to a string that is not a DOM id, which breaks PR 1.2's kill switch. Both become necessary again for a role move (19.12, item A); they are rejected for Phase 7 only.
3. **Moving the `SET_CURRENT_STORY` emit into the seat.** Today one tracker serves the whole canvas and compares values (`mprev/Preview.tsx:58-67`). A per-seat tracker stops emitting on host → ref → host. On a selection change, that emit's local echo is the only trigger that recomputes the URL `args` param (`mapi/url.ts:376`, `channels/main.ts:69-74`); `STORY_ARGS_UPDATED` also runs `updateArgsParam`, debounced and from any sender (`mapi/url.ts:379-391`), but not at navigation time. A first-commit skip emits on deep links when the entry resolves late.
4. **Slots with opaque record ids, imperatively created frames, parking and keep-alive inside step 4.** It changes the reload ledger. The proposed reveal signal, `CURRENT_STORY_WAS_SET`, is emitted before the render starts (`pw/PreviewWithSelection.tsx:295-296`), so it would show the previous story. All of it belongs to the pool phase.
5. **A hidden main frame under pages, or a host preview on demand.** The layout unmounts the canvas on purpose (`manager/App.tsx:20-28`, `manager/components/layout/MainAreaContainer.tsx:86-92`) and allows one `main` landmark (`MainAreaContainer.tsx:32-36`, `:75-78`).
6. **Seeding host globals from a scoped instance.** `SET_GLOBALS` carries that frame's own user globals, not defaults (`pw/Preview.tsx:252-256`; `pw/PreviewWithSelection.tsx:166-170`). The re-push at `mapi/globals.ts:141-147` would spread them to the canvas. Only `globalTypes` is seeded.
7. **Routing derived from the role.** A canvas seat has no instance channel, so a host seat that failed or lost a claim would be dropped silently, which is worse than today, where every `iframe[data-is-storybook]` is heard (`pm/index.ts:342`). Routing follows the record's kind (R4).

Two things could not be designed away and are listed first in 19.12: moving the role between two booted records, and a session with no host preview, which still has no readiness, no layout options from parameters, no preview-implemented services and no visible host-globals writes.

### 19.2 The main role and host-level state

> **Prototype status.** R1 to R9 are design. None of `hostPrimary`, `activePrimary`, `claimHostPrimary`, `claimDefaultRecipient`, a registry keyed by element, kind `legacy`, `trust` or aliases exists.
>
> - The built registry is a `Map` keyed by id with records `{ id, element, kind, mode, refId? }`. One element has one record. Re-registering it under another id moves the record and its play turns.
> - Main and ref records still take the DOM path for outbound sends. There is no default-recipient or host-role pointer.
> - R6 and R7: the registry writes nothing to the DOM, but `canvasSeat.ts` does, on an adopted frame. A frame that booted as an instance can take the main role.
> - R9 lists five things a role move needs. The prototype has four and no counterpart for the fifth (19.14).
> - Host-level state: the sender guard on the URL `globals` writer is built. `pendingHostGlobals`, the `globalTypes` seed and role-addressed `services:*` are not. The globals rule built for composed Storybooks is in 5.3.

**"Main" is four things today.**

| Meaning | Mechanism on `next` | Evidence |
| --- | --- | --- |
| Address of the host frame | DOM id compared with `options.target` | `pm/index.ts:202-222`; `mapi/globals.ts:68-76`; `mapi/channel.ts:62-73` |
| Startup flush gate | `querySelectorAll('#storybook-preview-iframe')` | `pm/index.ts:109-118`, `:283-290` |
| Default recipient | `[data-is-storybook="true"]`, route-derived, flipped in the render phase | `pm/index.ts:233-244`; `mprev/FramesRenderer.tsx:13-19`; `ZoomIFrame.tsx:28-30` |
| Source of host state | URL comparison of the sender (`'local'` or `!ref`), not the id | `mapi/refs.ts:72-86`; `manager-api/lib/events.ts:17-27`; `mapi/stories.ts:1158-1160`, `:1228`, `:1243`, `:1259`, `:1297`; `mapi/globals.ts:118`, `:135` |

The third is already assignable (`setDefaultRecipient`, `prop §4.2`). Scoped routing already removes the fourth for secondary instances (`prop §5.2`). This section makes the first, and the addressee of `services:*`, follow a role.

**The rule.**

- **R1. Two pointers.** The registry holds `hostPrimary` and `activePrimary`. The second is the proposal's default recipient.
- **R2. Holder.** One registered record with `trust: 'host'` and `mode: 'live'`. Only core claims it, through `claimHostPrimary(element)` in the non-globalised registry module. A claim for a foreign or muted record is refused with a dev error. Muting the holder is refused.
- **R3. `activePrimary` follows the route**, as `getActive` does (`mprev/FramesRenderer.tsx:13-19`): the seat `storybook-ref-<refId>` when `refId && refs[refId]`, otherwise the host seat. The canvas claims it in a layout effect (19.3). A claim for a seat that has no record yet is stored and resolves when the seat registers; until then no registered default recipient exists.
- **R4. Routing follows the kind, not the role.** A record routes `main` when its kind is `main` (a canvas host seat), `ref` (a canvas ref seat) or `legacy` (an adopted frame). A record of kind `instance` routes `scoped`. Phase 6 only: an `instance` record that holds `hostPrimary` routes `main`. The role governs addressing and `services:*`, never who is heard.
- **R5. Ids stay; the address names the role.** The canvas host seat's record id is `storybook-preview-iframe` and ref seats are `storybook-ref-<id>`, so "existing DOM ids are instance ids" still holds. As an *address*, `storybook-preview-iframe` and `storybook_internal` resolve to the role holder first.
- **R6. React writes the DOM contract.** The holder's element carries `id="storybook-preview-iframe"`, `title` equal to the id, `data-is-storybook`, `data-is-loaded`, `allow` and `allowFullScreen`, written by the same element code as today (`mprev/Iframe.tsx:33-44`, `mprev/Viewport.tsx:365`). The registry asserts in dev that the holder's element has that id; the assertion warns and never throws. It writes nothing.
- **R7. Policy for 11.x.** Only a canvas host seat claims the role, when it registers, which is before its document can speak. It releases the claim when it unregisters. Nothing re-announces when a role is assigned after boot:
  - `SET_GLOBALS` is emitted at init and again on every preview-config change (`pw/Preview.tsx:238-257`, `:262-281`, the emit at `:280`).
  - `CURRENT_STORY_WAS_SET` is emitted on every `SET_CURRENT_STORY` (`pw/PreviewWithSelection.tsx:295`), and at boot only when the URL specifier resolves to an entry (`:222-223`). It is not emitted at boot when the entry is not found (`:206-217`). When a selection arrived during init, the boot path emits nothing (`:193-196`) and the `:295` emit follows.
  - The manager handlers for both are idempotent for the same sender, so repeats are harmless.
- **R8. Several canvases in one manager document.** Defined so that mounting and unmounting in any order never strips a surviving canvas; not a supported product configuration.
  - The registry is keyed by element. Canvas seat ids need not be unique. Each canvas passes an owner object to its seats.
  - `claimHostPrimary` and `claimDefaultRecipient` are stacks. The most recent live claim holds; releasing any claim, in any order, leaves the most recent remaining one.
  - An id used as an address resolves to the most recently registered live record with that id. An older canvas's seats are heard (R4) but not addressed while a newer canvas is mounted.
  - Today such a document behaves differently in both directions: outbound goes to every matching frame (`pm/index.ts:205-222`, `:233-244`), and inbound from two same-origin frames without `refId` is dropped as ambiguous (`pm/getEventSourceUrl.ts:29-34`, `:59-71`; `pm/index.ts:406-415`). Both are expected differences (19.7).
  - No manager-realm document in this repo mounts two canvases: `container/Preview` is imported only by `manager/App.tsx:17`. Stories that mount managers run in the preview realm (below).
- **R9. Lifting R7 is the pool's job and is not designed here.** A role move between booted records needs, beyond the pointer:
  - an imperative writer of `id`, `title` and `data-is-storybook`, or an element that is not under `Zoom.IFrame` (#36971 writes them imperatively: `frame.iframe.id = ACTIVE_FRAME_ID`, PR, `FramePool.ts` `activate`);
  - a record id for the previous holder that is distinct from the role address, or the rule of R8 that a non-holder record with that id is unaddressed;
  - the reserved `held` mode with a filtered replay, because nothing re-announces (R7);
  - an idle gate before the move. This is this design's own requirement, inferred from the reload in `StoryRender.teardown` (`pw/render/StoryRender.ts:478-508`); #36971 gates retargeting, not promotion (19.8);
  - revoking a `play-control` grant on promotion (`prop §18.4`).

**The registry is inert in the preview realm.** Every story that mounts the canvas (`manager/index.stories.tsx`, the `FramesRenderer`, `Viewport` and `Iframe` stories) runs registration and claims inside the internal Storybook's preview, whose transport is `page: 'preview'` (`pm/index.ts:225-228`, `:316-321`). Registry functions are bookkeeping; only a transport with `config.page === 'manager'` reads them. Element keying and claim stacks keep a docs page with several managers consistent.

**Resolving an address**, in order. `services:*` from the manager is resolved as a role-addressed send.

1. The record: for a role address the `hostPrimary` holder, for `storybook-ref-<id>` or a bare `refId` that ref's record. If it is not connected, the event goes to that record's outbox (`prop §4.4` step 2), with two exceptions below.
2. 11.x only, for every address: an unregistered `iframe[data-is-storybook][data-is-loaded]` whose DOM id equals the resolved address. This is today's id match (`pm/index.ts:206-211`). It serves any unregistered frame: a core seat during a registration gap, #36971's active pool frame, an addon page or a fork that renders its own frame.
3. 11.x only, and only when no primary record of any kind is registered: the unregistered `[data-is-storybook="true"]` frames. This is today's fallback (`pm/index.ts:222`).
4. Otherwise it is posted to no frame, and the no-recipient rules below apply. It never reaches a registered ref.

Rule 2 runs ahead of `prop §4.4` step 3 ("known ref without a frame"), so a targeted send to an unregistered ref-id frame is delivered as today.

**Sends that find no connected recipient.** Today every event sent while no frame matches is buffered without its target, whatever the target was (`pm/index.ts:171-175`; `channels/types.ts:5-9`), and replayed untargeted, so to the active frame, on the next send that finds a frame or the next accepted envelope (`pm/index.ts:176-178`, `:194-200`, `:429-431`). The replay is lossy: the fallback selector does not need `data-is-loaded` (`:233-244`), and a frame still on `about:blank` is skipped after the buffer was already emptied (`:41-49`, `:181-183`).

| Event | No holder or no default recipient | Record registered, not connected |
| --- | --- | --- |
| `UPDATE_GLOBALS` to the role address | Not posted, not buffered. `pendingHostGlobals` is the only carrier (below) | Same: never put in an outbox |
| `PRELOAD_ENTRIES`, any address or none | Dropped silently. Hovering a sidebar row on a page is a normal action; for host rows that emit is role-addressed (`manager/components/sidebar/Tree.tsx:564-568`, `SearchResults.tsx:166-170`, `Sidebar.tsx:31`, `mapi/channel.ts:62-73`) | Outbox |
| `SET_CURRENT_STORY`, `UPDATE_QUERY_PARAMS` | Bounded buffer, latest of each only | Outbox, latest only, with the boot-selection rule below |
| `services:*` | Not posted, not buffered. A booting preview asks for a sync itself. UNVERIFIED: that a command invoked with no answerer fails cleanly | Outbox |
| Everything else, untargeted or host-addressed, core or addon | Bounded buffer, in order, keeping address and options; oldest dropped with one dev warning | Outbox |
| Page-wide state | Replayed on connect (`prop §4.4`) | Replayed on connect |

- When the buffer moves to a **registered** primary, `SET_CURRENT_STORY` and `UPDATE_QUERY_PARAMS` are discarded: that frame's URL was built from the current route and query params (`mprev/FramesRenderer.tsx:75-79`).
- When it moves to a **legacy** frame, everything is replayed, as today.
- After PR 2.1, `UPDATE_QUERY_PARAMS` is addressed (`prop §11`). Its host copy is role-addressed and follows the same row.
- This replaces "dropped, with one dev warning per event type" in `prop §4.4` step 6.

**The boot-selection rule for an outbox.** At the first connect of a document, a queued `SET_CURRENT_STORY` whose `storyId` and `viewMode` equal the selection that document boots is discarded. A different one is kept and delivered.

- For a record's first document the boot selection is the `id` and `viewMode` of `assignedUrl`. For a later document (an in-place reload) it is the later of the last `SET_CURRENT_STORY` posted to that record and the last `CURRENT_STORY_WAS_SET` received from it, because a preview writes its selection into its own URL (`pw/UrlStore.ts:48-56`, `:115-118`). If neither is known, nothing is discarded.
- Why: a preview that receives `SET_CURRENT_STORY` before its store is ready takes the already-selected branch (`pw/PreviewWithSelection.tsx:193-196`), which does not apply the URL's `args` and emits no `STORY_SPECIFIED` (against `:203`, `:222`, `:225`). Without the rule, the first selection of every lazy ref, whose emit runs in the commit that mounts the frame (`mprev/Preview.tsx:60-78`), would drop the args the ref URL carries (`mapi/url.ts:281-283`, `:309`). Today that emit is never delivered: the fallback finds the new frame, which is still on `about:blank`.
- A different selection queued before the first envelope is delivered during init. The preview then boots straight onto it, with no `STORY_SPECIFIED`. Today it is lost; for the host the `STORY_SPECIFIED` handshake corrects it afterwards (`mapi/stories.ts:1201-1206`), for a ref nothing does. Expected difference (19.7).
- UNVERIFIED: that 7.x to 10.x ref previews handle a `SET_CURRENT_STORY` received before init. If prototype 2 finds one that does not, canvas seats send `SET_CURRENT_STORY` at the record's first `CURRENT_STORY_WAS_SET`, `STORY_MISSING` or `CONFIG_ERROR` instead of at connect, deduplicated against the handshake's own emit.

**Host-level state, by what it depends on.**

| Class | Members | Writer | With no host preview |
| --- | --- | --- | --- |
| Project facts | `globalTypes` | a `!ref` `SET_GLOBALS` on the global channel (`mapi/globals.ts:129-136`); or the seed below | last value; `{}` if never reported (`mapi/globals.ts:79-84`) |
| Session intent | custom query params, the route, URL `args`, `pendingHostGlobals` | manager state and the URL | kept |
| Liveness | host `globals`, `userGlobals`, `storyGlobals` and the URL `globals` param; `previewInitialized`; layout options from parameters; the `STORY_SPECIFIED` handshake; the services peer; a ref's readiness | the host preview's echoes and events (`mapi/globals.ts:110-126`; `mapi/url.ts:393-402`; `mapi/stories.ts:1158-1211`, `:1220-1250`, `:1333-1341`), or that ref's seat | no change. `previewInitialized` keeps its last value, since it is only ever set to true (`mapi/stories.ts:946-952`, `:1391`) |

Writers that are not tied to the holder, corrected from the first draft:

- The URL `args` writer runs on the manager's own `SET_CURRENT_STORY` echo and needs no preview (`mapi/url.ts:376`; `channels/main.ts:73`). It also runs on `STORY_ARGS_UPDATED` from any frame (`mapi/url.ts:379-391`).
- The URL `globals` writer runs on `GLOBALS_UPDATED` from any frame until PR 0.2 adds the sender guard (`mapi/url.ts:393-402`). The prototype has the guard.
- `globals: 'inherit'` reads the manager URL's `globals` param (`mapi/url.ts:257`, `:284-286`). That param changes only on an echo, so a pending write is invisible to new inheriting instances and thumbnails until a host preview echoes.
- The host index is fetched by the manager (`mapi/stories.ts:1402-1404`).
- `SET_INDEX` has a listener (`mapi/stories.ts:1294-1304`) but no emitter in `code/` (by grep: only the constant, tests and that listener). It serves only refs that run an older Storybook. A current-version `auto-inject` ref never delivers an index through its frame; only its readiness depends on the mounted canvas (`mapi/stories.ts:1220-1223`, `:1333-1341`; `manager/components/sidebar/Refs.tsx:106-107`).

Three rules follow.

- **`pendingHostGlobals`.** Held in the module scope of `mapi/globals.ts`, not in store state: `manager-api/tests/globals.test.ts:40-72` compares the whole state (review).
  - `api.updateGlobals(patch)` emits as today. It also merges into a manager-held patch, by key, the keys it sent to the role address. With PR 2.1 those are the host-owned remainder only; keys sent to a ref never enter it.
  - A key is marked *sent* when the transport posts it to a connected holder.
  - A `!ref` `GLOBALS_UPDATED` removes every key marked sent, converged or not. A key the preview does not declare is therefore not resent (the rule of `prop §5.5`, rule 3).
  - A `!ref` `SET_GLOBALS` sends one `UPDATE_GLOBALS` when the patch is non-empty or today's condition holds (`mapi/globals.ts:141-145`). The payload is the stored user globals, only if today's condition holds, overlaid with the patch. All patch keys become sent. With an empty patch this is exactly today's behaviour, including no push when the stored user globals are empty (`globals.test.ts:74-131`, `:257-271`, review).
  - `SET_GLOBALS` repeats on preview-config HMR (R7). The rule is idempotent there: unanswered keys are sent again, answered keys are gone.
  - A role-addressed `UPDATE_GLOBALS` is never put in an outbox or the buffer. While the holder is not connected, the patch is the only carrier. Otherwise the same keys would be sent twice, and `prop §4.4` says core never puts globals in the outbox.
  - The rule reads nothing from the registry, and `provider.channel` may be absent (`types/modules/api.ts:45`, review), so it is inert for a provider without a channel.
  - In a normal session the echo removes the keys at once and nothing changes. What changes: a write that got no echo (no host preview; a write posted into a document that then reloaded; an init that never completed, `pw/Preview.tsx:331-336`) is sent at the host preview's next `SET_GLOBALS` and wins over the stored value for its keys.
- **`globalTypes` seed.**
  - While no `!ref` `SET_GLOBALS` has been processed this session (a module-scope boolean set in that handler), the instance layer copies `globalTypes` from the latest `SET_GLOBALS` of any host-trust, live scoped instance into the store. "Latest", because an edit to `globalTypes` re-emits from every instance (R7).
  - Seeded types pass the plain-data validation of `prop §4.7` rule 2, and `toolbar.shortcuts` in a seed is ignored. In a built Storybook a navigated registered frame keeps host trust (`prop §4.7`, residual risk), so the seed must not open a second path into the toolbar sink.
  - `globals` and `userGlobals` are never seeded. The first real `!ref` `SET_GLOBALS` overwrites the seed.
  - Muted frames cannot seed: they are dropped before parsing (`prop §4.3` step 4).
- **Services.** `services:*` from the manager is a role-addressed send. Today those emits are untargeted (`shared/open-service/service-transport.ts:153`, `:206`, `:245`, `:287`) and reach the active frame, a ref included. With the role: the holder, then an unregistered frame with the main id, then active unregistered frames when no primary record exists. Never a registered ref. On a ref route the host seat is mounted and hidden (`mprev/FramesRenderer.tsx:110-112`, `mprev/Viewport.tsx:26`), so preview-implemented services keep an answerer. Risks, all UNVERIFIED and gating PR 7.2b:
  - that those services answer independently of the hidden frame's selection. On a ref deep link the host seat booted on a story id it does not have and shows an error page (`pw/PreviewWithSelection.tsx:206-217`, `:588-598`);
  - timer and `requestAnimationFrame` throttling in a `display: none` frame (`prop §8`);
  - that no same-version host and ref pair relies on today's leak.

**Behaviour by session.**

| Session | `hostPrimary` | Behaviour |
| --- | --- | --- |
| Canvas route, host story | canvas host seat, active | today's |
| Ref route | canvas host seat, hidden; the ref seat is active | today's; `services:*` now reach the host seat |
| Canvas mounted but `display: none` (non-pages route outside the regex, `MainAreaContainer.tsx:56-60`, `:89-91`) | as on a canvas route | today's |
| Page, or review summary, after a canvas existed | none | facts and intent kept; liveness frozen; a global write is deferred; returning boots a fresh document, as today. Prototype: not when a `<Story>` on the page gave its frame to the canvas; the canvas then mounts with that document and boots nothing (19.14) |
| Never mounted (first load on a page or the review summary) | none | `globalTypes` is `{}` until a live host-trust instance seeds it; `previewInitialized` is false |
| Unregistered frames only (`renderPreview` with its own connected iframe; #36971 pool frames) | none; rules 2 and 3 | today's, `services:*` included |
| `renderPreview` with no connected frame | none | today's: the loader stays until something calls `api.setPreviewInitialized()` (map) |

**A surface that replaces the canvas** has two possible positions, with different outcomes.

- *As a page, or anywhere the canvas subtree is unmounted:* a no-holder session. Its own seats are scoped instances with their own reported globals and `globalTypes` (`prop §5.5`). It gets no liveness class. Host globals are write-deferred there: `api.updateGlobals` outside a scope changes nothing visible until a host preview boots, and warns once in dev. Such a surface must not show the page toolbar unscoped.
- *Inside the canvas shell, in place of `FramesRenderer` under `ApplyWrappers` on `/docs/`,* as the spike does (spike:`code/core/src/manager/components/preview/Preview.tsx:168-193`): on `next` story ↔ docs keeps one iframe, and nothing is keyed by view mode (`mprev/FramesRenderer.tsx:110-112`; `mprev/Viewport.tsx:295`, `:365`). Replacing the seats would unmount the host seat on every story → docs navigation and boot a fresh document on the way back. The rule for such a surface: it renders **beside** `CanvasSeats`, which stays mounted with no visible seat, so the holder, liveness, services and retarget without reload survive. This is not delivered in Phase 7. It needs a "no visible seat" state in `CanvasSeats`, and it costs a hidden host preview that also renders the docs entry the route selects. It belongs to the hosting decision (#38251).

The addon panel is only shown for `viewMode === 'story'` (`manager/components/layout/Layout.tsx:114`), so no core panel waits on liveness on a docs route.

### 19.3 The canvas component tree

> **Prototype status.** `CanvasSeats`, `CanvasChrome`, `CanvasStory`, `useCanvasSeatSet`, `useCanvasSelection`, the `frame` prop on `Viewport`, `updatePreviewFrame`, `claimHostPrimary`, `claimDefaultRecipient` and the `WeakMap` restore do not exist. `Viewport.tsx` is unchanged. The built shape:
>
> - `FramesRenderer` stays and provides `CanvasSeatContext`.
> - `IFrame` registers in a layout effect keyed on `id`: the main id through `mountCanvasSeat`, any other canvas id through `getCanvasFrameInit`, which takes the kind from the id string, not from a `seat` prop.
> - The selection effect emits when `storyId` or `refId` differs. A successful `reseatCanvas` replaces the emit with a local `receive`.
> - A canvas frame is also removed when a warm frame takes its place.

Nothing replaces `mprev/Preview.tsx`. It stays the canvas shell. Only the else-branch at `mprev/Preview.tsx:176-186` changes.

```
container/Preview (mapper)                         unchanged     manager/container/Preview.tsx:112-119
└ mprev/Preview   canvas shell                     unchanged; the effect body at :60-78 becomes
   │                                               useCanvasSelection(), called at the same place
   Helmet · ZoomProvider · ReviewToolbarHeader · ToolbarComp      mprev/Preview.tsx:88-101
   <main id="storybook-preview-region">                           :102-109
     Canvas: Loader + ApplyWrappers                               :153-188
       customCanvas(storyId, viewMode, 'canvas', baseUrl, scale, queryParams)   :173-174, unchanged
     | <FramesRenderer/>      legacy path (flag off, kill switch)
     | <CanvasSeats/>         new path; same props
         <CanvasChrome/>      the [data-is-storybook] CSS and the skip link, moved verbatim
                              (mprev/FramesRenderer.tsx:21-51, :95-109)
         per seat, keyed by DOM id:
           <Viewport id src active scale
                     frame={<CanvasStory seat id src active />} />
```

```ts
// mprev/CanvasSeats.tsx. Props are FramesRendererProps (mprev/utils/types.tsx:49-59).
export const CanvasSeats: FC<FramesRendererProps>;

// mprev/useCanvasSeatSet.ts. The body of mprev/FramesRenderer.tsx:62-91 AND the parameter
// defaults at :57-60, used by BOTH paths.
type CanvasSeatId = 'storybook-preview-iframe' | `storybook-ref-${string}`;
interface CanvasSeat { id: CanvasSeatId; refId?: string; src: string }
declare function useCanvasSeatSet(input: {
  api: API; refs: FramesRendererProps['refs'];
  refId?: string; storyId?: string; viewMode?: string; queryParams?: Record<string, any>;
}): { seats: CanvasSeat[]; active: CanvasSeatId };

// mprev/CanvasStory.tsx. Core-internal wrapper; not exported from any package entry.
interface CanvasStoryProps {
  seat: 'host' | { refId: string };  // names the seat, never the content
  id: CanvasSeatId;                  // DOM id, record id and title, fixed for the seat's life
  src: string;                       // from the seat set; see "ref src changes" in 19.5
  active: boolean;                   // route-derived
}

// mprev/Viewport.tsx gains one prop, the shape PR #36971 adds (PR, Viewport.tsx hunk).
frame?: ReactNode;                   // rendered in place of <IFrame/> at mprev/Viewport.tsx:365

// channels/postmessage/frames.ts, non-globalised. Keyed by element.
registerPreviewFrame(element, init /* no routing field; optional owner */): () => void;
updatePreviewFrame(element: HTMLIFrameElement, patch: { assignedUrl?: string; mode?: InstanceMode }): void;
claimHostPrimary(element: HTMLIFrameElement): () => void;
claimDefaultRecipient(owner: object, id: CanvasSeatId | null): () => void;
```

**The seat set.** The defaults at `mprev/FramesRenderer.tsx:57-60` (`viewMode = 'story'`, `queryParams = {}`, `storyId = '*'`) are behaviour and move into the hook. At `/` the route has no `storyId` and no `viewMode` (`router/utils.ts:18-36`, review). The host seat must boot with `id=*&viewMode=story`, so the preview picks the first entry and emits `STORY_SPECIFIED` (`pw/PreviewWithSelection.tsx:203-226`; `mapi/stories.ts:1158-1210`). Moved without the defaults, the seat boots `id=undefined` and the first-load handshake never runs.

**What is shared, and what is not.** `<Story>` / `PreviewInstanceFrame` (`prop §9.2`) and `CanvasStory` are two components that share one element module, `mprev/Iframe.tsx`:

| | Shared module | `CanvasStory` (primary preset) | `PreviewInstanceFrame` (scoped preset) |
| --- | --- | --- | --- |
| The styled `<iframe>`, `allow="clipboard-write;"`, `allowFullScreen` | yes | uses | uses |
| The registration effect (register, `updatePreviewFrame` on `src`, unregister) | yes | uses | uses |
| `id`, `title` equal to the id, `data-is-storybook`, `data-is-loaded` | no | writes them, as `mprev/Iframe.tsx:33-44` does | forbidden (`prop §4.2`) |
| `Zoom.IFrame` | no | yes | no |
| Boot scheduler, live-instance ceiling | no | exempt, and not counted | yes |
| Instance channel, `pending`/`reported`, `tenancy`, public handle, forwarded attributes | no | none | yes |

- `CanvasStory` registers the element in a mount-time layout effect and unregisters in its cleanup. The host seat also calls `claimHostPrimary`. Kind and trust come from the `seat` prop, not from the id string.
- A `src` change calls `updatePreviewFrame(element, { assignedUrl })`, which also moves the record's `expectedOrigin`, `sourceUrl` and boot selection.
- `CanvasSeats` provides an owner through context and calls `claimDefaultRecipient(owner, active)` in a layout effect, released in the cleanup. Child layout effects run first, so the records exist. A frame rendered outside a canvas (a story) gets a per-element owner.
- Because `seat` exists only on this non-exported wrapper, an addon cannot obtain a host-role record through the public component.
- On the legacy path, `IFrame` registers only when its `id` is a canvas seat id, and claims the role for the main id. Any other id (`mprev/Iframe.stories.tsx` uses `id="iframe"`) stays an unregistered, adopted frame.

**Selection.** `useCanvasSelection` is today's effect, verbatim, in the same component. It is the only emitter for the legacy path, the new path and a custom canvas. The seat's story is a boot value in `src`; a seat is never retargeted from its own props.

**Proof that retarget-without-reload and today's reload triggers are kept.** Each mechanism is the same code at the same place.

| Guarantee today | Evidence | New path |
| --- | --- | --- |
| Main `src` computed once per mount, with `refId: undefined` and the defaults | `mprev/FramesRenderer.tsx:57-60`, `:64`, `:70-80` | same lines, moved into `useCanvasSeatSet` |
| Ref `src` recomputed only when it no longer starts with `<ref.url>/iframe.html`, and only for refs in `refsToLoad` | `mprev/FramesRenderer.tsx:66-68`, `:82-91` | same lines, same hook |
| No re-render reaches the iframe unless `src` changes | `ZoomIFrame.tsx:21-36` | same `Zoom.IFrame` |
| Nothing is keyed by story or view mode | `mprev/FramesRenderer.tsx:111`; `mprev/Viewport.tsx:295`, `:365` | `Viewport` and `CanvasStory` keyed by seat id |
| `SET_CURRENT_STORY` is emitted when `entry` and `viewMode` are set, `storyId` differs from the stored value, and `viewMode` matches `/docs\|story/`. The stored value is updated before the view-mode match, so a `storyId` change under another view mode while the canvas is mounted is consumed without an emit. "Not on first render" means "not while `storyId` equals the value at mount" | `mprev/Preview.tsx:58-78` (`:61`, `:63-67`, `:69`) | same effect, same component |
| The active frame switches before that effect runs | render-phase flip, `ZoomIFrame.tsx:28-30` | the same flip, plus `claimDefaultRecipient` in a layout effect, which precedes passive effects of the same commit |
| The emit's local echo rewrites the URL `args` param | `channels/main.ts:69-74`; `mapi/url.ts:376` | same `api.emit` |
| Frames are destroyed only when the Preview subtree unmounts: a pages route, the review summary, a full load | `MainAreaContainer.tsx:86-92`; `manager/App.tsx:25-28` | `CanvasSeats` has the same parent and the seat set is a `useRef` created on mount |
| A ref version switch navigates the same element | `mapi/refs.ts:201-215`; `ZoomIFrame.tsx:35` | same `src` prop change on the same element |
| **Existing reload trigger:** a retarget reloads the iframe when the outgoing render is still pending after three ticks | `pw/render/StoryRender.ts:478-508` | unchanged; preview-side. The load ledger must use fixtures that are idle before each step |

**One timing difference.** Today the active frame flips in the render phase, so every emit in the commit phase sees the new frame. With a layout effect in `CanvasSeats`, layout effects and `componentDidUpdate` of components committed earlier in the same commit (the toolbar is rendered before the canvas, `mprev/Preview.tsx:96-101`) still see the previous primary on a host ↔ ref switch. Passive effects, the selection effect included, are unaffected. This is the exception to "nothing reads both" in `prop §4.2`, it already applies to the legacy path from PR 1.2, and it is an expected difference (19.7). If a caller is found, the registry can pick, among one owner's registered seats, the one whose element has `data-is-storybook="true"`, which is today's timing.

**The wrapper list and the renderer are fixed per canvas mount.** `Canvas` passes its render function as children of `Consumer`, and `ManagerConsumer` stores children once in `useRef(children)` (`manager-api/root.tsx:293-318`). The function, and the `wrappers`, `withLoader` and `baseUrl` it closes over, are those of `Canvas`'s first render until `Canvas` unmounts (`mprev/Preview.tsx:118-126`, `:172`). Two consequences, on both paths:

- A later change of the `types.PREVIEW` list never reaches `ApplyWrappers`, so it cannot change the nesting or remount frames.
- Nothing passed to `Canvas` as a prop can select the renderer after first mount. The flag is therefore a module constant, with a story-only override read at call time inside the render function (PHASE 7).

**Registration lifetime.**

- The registry keeps the document state, trust and `refId` of an element in a `WeakMap`. Re-registering the same element restores them, so a detach and re-attach does not leave a record waiting for a first envelope that an idle preview never sends.
- While a core seat is unregistered, its DOM attributes are still there and legacy adoption applies. For the host seat that is today's behaviour. For a ref seat it must not be: `prop §4.3` gives legacy frames host-level treatment. So an unregistered frame whose DOM id starts with `storybook-ref-`, or whose `src` origin differs from the manager's, is adopted with **foreign** trust: foreign parse options, the namespace drop, the role gate and hash-only `NAVIGATE_URL` apply. A previously registered element keeps its trust and `refId` from the `WeakMap`.
- Targeted sends to an unregistered seat arrive through rule 2 of 19.2.
- No Suspense, `lazy` or StrictMode exists in `manager/` or `manager-api/` source (review). UNVERIFIED: that React runs layout-effect cleanups for content hidden by a re-suspending boundary, should one be added.

### 19.4 View modes, loader, zoom, wrappers, toolbar, focus

- **Story and docs.** One host seat serves both. The preview picks the render class from the index entry's type (`pw/PreviewWithSelection.tsx:378`, `:403-427`), and `SET_CURRENT_STORY` defaults `viewMode` to `'story'` (`:291`).
- **Loader.** It stays in `Canvas`, an overlay sibling of the wrappers, with the same inputs: `refs[refId].previewInitialized`, or `state.previewInitialized` plus builder progress (`mprev/Preview.tsx:153-171`; `mprev/utils/components.ts:63-71`). Both flags keep their writers because seat events reach the same reducers.
- **Zoom.** `ZoomProvider` stays in the shell (`mprev/Preview.tsx:93`). At a scale other than 1 in story mode the transform is on `Viewport`'s inner div and the iframe gets `scale={1}` (`mprev/Viewport.tsx:357-365`). In docs mode the scale is forced to 1 (`mprev/Preview.tsx:53`, `:93`; `mprev/tools/zoom.tsx:53`, review).
- **Viewport chrome.** One `Viewport` per seat, as today (`mprev/FramesRenderer.tsx:110-112`). The iframe keeps its ancestors, so drag handles and `data-scale` keep working (`mprev/Viewport.tsx:350-356`). Each instance still calls `useViewport` and registers the same three shortcuts (`viewport/useViewport.ts:90-109`). Unchanged here.
- **Wrappers.** `ApplyWrappers` wraps `CanvasSeats` once with `{ index, children, id: 'canvas', storyId }` (`mprev/Wrappers.tsx:18-22`; `mprev/Preview.tsx:137`, `:172`). `CanvasSeats` is one child, as `FramesRenderer` is. A `<Story>` elsewhere is never wrapped.
- **Toolbar and panels.** Page-level, bound to the route (`prop §5.1`). Outside the seat and unchanged.
- **Focus.** `storybook-preview-region` and `storybook-preview-wrapper` stay on shell elements (`mprev/Preview.tsx:102`; `mapi/layout.ts:187`; `mprev/Wrappers.tsx:32`). The `focusIframe` shortcut and the F6 replay address the region (`mapi/shortcuts.ts:380-382`, `:613-625`). The skip link moves with `CanvasChrome`; the sidebar's link target is unchanged (`manager/components/sidebar/Sidebar.tsx:147`).

### 19.5 Refs through the component

A canvas ref is `<CanvasStory seat={{ refId }}>`: record `storybook-ref-<id>`, `kind: 'ref'`, `trust: 'foreign'`, alias the bare `refId`, routing main. Prototype: a canvas ref frame is registered by `IFrame` as `{ id: 'storybook-ref-<id>', kind: 'ref', mode: 'live', refId }`, with no trust or alias field.

| Aspect | Today | Through the component |
| --- | --- | --- |
| First mount | eager for `auto-inject`, on first selection otherwise (`mprev/FramesRenderer.tsx:66-68`). No login or error check: a ref behind login still mounts | same predicate, same hook. Where a `<Story>` is rendered does not decide mounting |
| Persistence | the map only grows; a visited ref stays hidden (`:64`, `:110-112`; `mprev/Viewport.tsx:26`) | same |
| Destroyed | when the Preview subtree unmounts | same parent, same moment |
| URL | `refs[id].url + '/iframe.html'`, `id`, `viewMode`, `refId`, inherited args, custom params, `version`, no globals (`mapi/url.ts:275-309`) | same call to `api.getStoryHrefs` |
| Deep link | `state.refs` is seeded synchronously, so the frame mounts on first render with the story in `src` (map: `mapi/refs.ts:375-393`) | same |
| First selection of a never-loaded lazy ref | the emit runs in the commit that mounts the frame and is never delivered: no `data-is-loaded`, the fallback picks the same new frame, which is skipped as `about:blank` (`mprev/Preview.tsx:60-78`; `pm/index.ts:205-222`, `:233-244`, `:41-49`, `:181-183`). The ref boots from `src` | queued in the record's outbox and discarded at connect as equal to the boot selection (19.2). The ref boots from `src`, args included |
| Later selections | `SET_CURRENT_STORY` with `target: refId`, rewritten to `storybook-ref-<id>` (`mprev/Preview.tsx:70-75`; `mapi/channel.ts:62-73`) | same emit; now resolved to the record |
| A second, different selection before the frame speaks | lost. The id match fails without `data-is-loaded`; the fallback picks the same ref frame; the message is posted into a document that is not listening yet, or skipped on `about:blank` | kept in that record's outbox, latest only, and delivered at connect (`prop §4.4` step 2, from PR 1.2). Expected difference |
| Version switch | same element, new `src` (`mapi/refs.ts:201-215`) | same, plus `updatePreviewFrame` |
| Ref `src` changes that are neither | `checkRef` rewrites `refs[id].url` to the parsed URL (credentials stripped, `mapi/refs.ts:159-173`, `:306-308`) and in dev to a redirected origin (`:177-189`, `:266-269`). When that differs from the configured URL, `mprev/FramesRenderer.tsx:84` recomputes `src` and the same element navigates again, possibly to another origin | same hook; `updatePreviewFrame` moves `expectedOrigin` with it |
| Readiness and loader | `refs[id].previewInitialized` (`mapi/stories.ts:946-952`; `mprev/Preview.tsx:155`); kept across a version switch (`mapi/refs.ts:321-357`, review) | unchanged |
| Index of an `auto-inject` ref | `SET_INDEX` only from a ref on an older Storybook that still emits it (19.2); the sidebar waits on the ref's `previewInitialized` (`Refs.tsx:106-107`) | unchanged; needs the canvas mounted, as today |
| A ref frame that loads a page which never speaks (login, a redirect) | receives every post once `load` has fired (`pm/index.ts:206`), with target origin `'*'` when built (`:94-97`, `:185`) | receives nothing: it never connects. Its outbox keeps the latest selection. Expected difference |
| Auth and error states | sidebar, from `state.refs` (map) | untouched |

Old and cross-origin refs need nothing new. They keep posting `{ key, event, refId }` to the parent (`pm/index.ts:160-169`, `:225-228`) and a plain `SET_CURRENT_STORY` is the retarget they already handle (`pw/PreviewWithSelection.tsx:146`, `:285-297`). The origin policy stays per record: pinned in dev, `'*'` when built (`pm/index.ts:94-97`, `:185`).

Preserved although they look accidental:

- An eager auto-inject seat boots with whatever story id the route has (`mprev/FramesRenderer.tsx:85`).
- The host seat boots with a ref story's id on a ref deep link (`:70-80`). This one is load-bearing. The preview then shows a loading exception and emits `STORY_MISSING`, not `STORY_SPECIFIED` (`pw/PreviewWithSelection.tsx:206-217`, `:588-598`). If the host seat booted with `*` instead, its `STORY_SPECIFIED` would reach the non-leaf branch and navigate the manager to the host's first story (`mapi/stories.ts:1165-1168`, `:1207-1210`).
- The selected ref's `version` goes into every URL built at that moment (`mprev/FramesRenderer.tsx:62`, `:76`, `:86`).

The visible gain of RFC step 3, globals and toolbar addons for refs, comes from PR 2.1. Rendering refs through the component is meant to be invisible, apart from the differences listed in 19.7. In the prototype part of that gain is built without PR 2.1: picked globals reach the shown ref (5.3), Controls load on a direct load of a ref story, and a switch between a host story and a ref story with the same id selects it.

### 19.6 Custom canvases, wrappers, non-iframe previews

**`renderPreview`.**
- On `next` it is not reachable through the published package. `renderStorybookUI`, the base `Provider` and the canvas shell are bundled only into the globalised manager runtime, which constructs its own `ReactProvider` without `renderPreview` (`manager/runtime.tsx:38-77`, `:85`); no `exports` entry exposes them (`code/core/package.json:143-158`, `code/core/build-config.ts:309-314`, review). By grep, `renderPreview` occurs in manager code only in `mapi/provider.ts`, `types/modules/api.ts`, `mprev/Preview.tsx` and `manager/README.md`, a README for a package that no longer exists. No file under `docs/` mentions it (review). So the consumers can only be forks or bundlers of core source.
- The seam, the plain-function call and the six arguments are kept anyway, because keeping them is free (`mprev/Preview.tsx:173-174`; `mprev/utils/types.tsx:40-47`).
- The flag has no effect when `api.renderPreview` exists (`mapi/provider.ts:9-13`). Core renders no seats and no frame behind it, as today.
- `useCanvasSelection` keeps emitting for it. By reading, PR #36971 returns before the emit for every local entry with its flag on (PR, `Preview.tsx` hunk), which would silence a custom canvas. Not copied.
- A custom canvas with its own `iframe[data-is-storybook]` is an unregistered frame. It is heard through legacy adoption and addressed through rules 2 and 3 of 19.2, `services:*` included, whatever its iframe's id. `Zoom.IFrame` is not edited, so a canvas built on it keeps its attribute flip.
- No ref frame is rendered under a custom canvas, as today.
- Before legacy adoption is removed in 12.0, either a custom canvas can return a core seat, or `renderPreview` is deprecated with it (19.12).

**`types.PREVIEW` wrappers.** The contract is unchanged (`mprev/Wrappers.tsx:10-26`; `types/modules/addons.ts:410-427`, review). Only core's `iframe-wrapper` is registered in this repo (map). UNVERIFIED: third-party use.

**Non-iframe and websocket-only previews.** The registry and the role live in the postMessage transport. With no registered and no adoptable frame there is no holder and the postMessage leg delivers nothing, as today.
- Through core alone, a preview that is not an iframe of this manager cannot reach a manager listener: the dev server hands an inbound websocket message to its own handler only (`core-server/utils/get-server-channel.ts:140-147`) and broadcasts only what the server emits (`:171-177`). So the registry, the role and `pendingHostGlobals` are inert for it. Any bridge lives in the external packages (`common/satellite-addons.ts:8-16`, review). UNVERIFIED: what those packages do.
- `API_Provider.channel` is optional and every core emit uses `provider.channel?.`. Phase 7 code keeps supporting a provider without a channel, and adds no manager-api decision keyed on the registry.

### 19.7 Compatibility contracts kept

> **Prototype status.** After an adoption the id, title, `data-is-storybook` and `data-is-loaded` sit on a different iframe element than the one React rendered, written by `canvasSeat.ts`. React's own iframe is taken out of the DOM and put back at unmount. Selectors by id or title still match; code that holds the element reference does not see the new element. Difference 7 as built: the manager also sends `MANAGER_INERT_ATTRIBUTE_CHANGED` to every live instance frame; main and ref frames get it as before.

| Contract | Read or written by | Outcome | Earliest removal |
| --- | --- | --- | --- |
| DOM id `storybook-preview-iframe` on exactly one iframe per canvas | Core: `pm/index.ts:287`; `mapi/channel.ts:65`, `:71`; `mapi/globals.ts:73`; `mprev/FramesRenderer.tsx:18`, `:70`, `:75`. Stories: `manager/index.stories.tsx:241`, `:267`; `mprev/FramesRenderer.stories.tsx:76`; `mprev/Viewport.stories.tsx:55`. Unit tests: `pm/index.test.ts:365-448`; `manager-api/tests/globals.test.ts:103`, `:269`. `code/e2e-internal`: `story-docs.spec.ts:44`; `iframe-messaging.spec.ts:75`, `:94`, `:121`, `:138`; `addon-pseudo-states.spec.ts:34`, `:49`; `open-service-sync.spec.ts` (about 25 sites); `docgen-hot-update.spec.ts:84`; `internal-storybook.smoke.spec.ts:26`, `:29`. `code/e2e-sandbox`: `util.ts:268` (used by every spec there); `addon-panel.spec.ts:109` (reaches the frame's `contentWindow` channel); `docgen-hot-update.spec.ts:93` (all review). `framedPreview()` on `kasper/live-editing` (map) | same element code; on the role holder (R6) | not planned |
| DOM id `storybook-ref-<id>` | `mapi/channel.ts:66-70`; `REF_FRAME_ID_PREFIX` rules (PR 38245) | unchanged | when those rules are per record |
| iframe `title` equals the id; `allow`, `allowFullScreen` | `mprev/Viewport.tsx:365`; `mprev/Iframe.tsx:40-41`; `iframe[title="storybook-ref-<id>"]` in `test-storybooks/portable-stories-kitchen-sink/react/e2e-tests/composition.spec.ts:36`, `:59`, `:92`, `:117` | unchanged. Does not hold for #36971 pool frames (19.8) | separate a11y change |
| `data-is-storybook` true or false, `data-is-loaded`, the global CSS | `mprev/Iframe.tsx:35-36`; `ZoomIFrame.tsx:29`; `mprev/FramesRenderer.tsx:44-51`; `pm/index.ts:206`, `:211`, `:237`, `:342`; `pm/getEventSourceUrl.ts:25` | written by the same element code; CSS in `CanvasChrome`. Scoped instance frames still do not carry them | 12.0, with adoption |
| The first `iframe` in the document is the preview | `scripts/bench/utils.ts:53` | holds while the host seat is first in DOM order (the main area precedes the overlay cell, `Layout.tsx:209-215`). It would pick a scoped instance on a surface that renders one before, or without, the canvas | not planned |
| Addresses `storybook-preview-iframe`, `storybook_internal`, `storybook-ref-<id>`, bare `refId`, none | the seven core `options.target` senders: `mapi/globals.ts:73`; `mapi/stories.ts:803`, `:811`, `:1274`; `mprev/Preview.tsx:74`; `Tree.tsx:567`; `SearchResults.tsx:169` | resolve to the role holder, the ref record, or the default recipient | not planned |
| `SET_CURRENT_STORY` as a global-channel emit, untargeted for host stories | `mapi/url.ts:376`; addon listeners | same effect, same payload | not planned |
| Untargeted `SET_CURRENT_STORY` from the `STORY_SPECIFIED` handler | `mapi/stories.ts:1201-1206` | unchanged; goes to the default recipient | not planned |
| `renderPreview` seam and signature | `mprev/Preview.tsx:173-174` | unchanged | 12.0 at the earliest, if deprecated |
| Unregistered `iframe[data-is-storybook]` heard and sent to | `pm/index.ts:233-244`, `:342` | legacy adoption plus rules 2 and 3; foreign trust for ref-id frames | 12.0 |
| `types.PREVIEW` wrapper props and single nesting | `manager/container/Preview.tsx:76`, `:107`; `mprev/Wrappers.tsx:18-22`, `:31` | unchanged | not planned |
| `storybook-preview-region`, `storybook-preview-wrapper` | `mapi/shortcuts.ts:381`, `:615`; `mprev/Wrappers.tsx:32`; `Sidebar.tsx:147`; `Heading.stories.tsx:231` (review) | unchanged | not planned |
| Sticky `previewInitialized`, host and per ref | `mprev/Preview.tsx:155-160`; `controls/components/ControlsPanel.tsx:138-146`; `Refs.tsx:106-107` | unchanged writers and readers | after a readiness follow-up |
| `Zoom.IFrame` exported and unchanged | external canvases (map: `components/index.ts:51`) | unchanged | 12.0 deprecation at the earliest |
| Two transport warning texts | `pm/index.ts:352-367`, pinned by `iframe-messaging.spec.ts:61`, `:99` (review) | kept verbatim by the registry rewrite | not planned |

Checked and found to need nothing (review, by grep, so it is not re-checked):

- No file under `docs/` and nothing in `MIGRATION.md` mentions `storybook-preview-iframe`, `data-is-storybook`, `storybook-preview-wrapper` or `renderPreview`. The DOM contract is de facto only.
- No manager-side code under `code/addons/*/src` selects the canvas iframe, the wrapper or the data attributes, and none passes `options.target`. Their main-frame dependencies are channel singletons (`last(REGISTER_THEMES)`, `last(SNIPPET_RENDERED)`), which are unchanged because the host seat still routes to the global channel.

**Expected differences against `next` today.** Anything else is a parity failure. Each needs a `MIGRATION.md` entry in the PR named.

| # | Difference | Introduced by |
| --- | --- | --- |
| 1 | A host-addressed send never reaches a registered ref. Today an unmatched target falls back to the active frame | PR 1.2 |
| 2 | Sends to a seat are queued until its document's first envelope, also after an in-place reload once `load` is seen. Today they are posted as soon as the frame has loaded | PR 1.2 |
| 3 | A different selection made before a seat's document speaks now arrives, during init, so that boot emits no `STORY_SPECIFIED`. The first selection of a lazy ref still boots from `src` | PR 1.2, with the boot-selection rule in PR 7.2 |
| 4 | The no-canvas buffer is bounded and keeps each event's address. `SET_CURRENT_STORY` and `UPDATE_QUERY_PARAMS` are discarded when it moves to a registered primary. Hover and search `PRELOAD_ENTRIES` emitted on a page is dropped, not replayed. A targeted event buffered with no canvas is no longer replayed to the active frame | PR 1.2 and PR 7.2 |
| 5 | A global write that got no echo is sent as one merged patch to the host preview at its next `SET_GLOBALS` and wins for its keys. Today a buffered `UPDATE_GLOBALS` is replayed in order, untargeted, to the active frame, which can be a ref | PR 7.3a |
| 6 | `services:*` follow the host role: on a ref route they go to the hidden host seat, not to the active ref; with no host preview they are not buffered | PR 7.2b |
| 7 | `MANAGER_INERT_ATTRIBUTE_CHANGED` also reaches hidden seats | PR 1.2 |
| 8 | A ref frame that loads a page which never speaks receives nothing | PR 1.2 |
| 9 | On a host ↔ ref switch, an emit from a layout effect or `componentDidUpdate` committed before the canvas goes to the previous primary | PR 1.2 |
| 10 | Two canvases in one manager document: both are heard, only the most recent is addressed | PR 1.1 and PR 7.2 |

### 19.8 Relationship to PR #36971 and the integration branch

> **Prototype status,** against the "This design" column below. The prototype does four things the table declines and not the one it adopts:
>
> - The id is moved between live elements imperatively (`canvasSeat.ts`).
> - Events of a frame are held and replayed in filtered form (`frameFacts.ts`). The replay carries the frame's `GLOBALS_UPDATED` and, when no host document was heard, its `SET_GLOBALS`. It does not carry `STORY_SPECIFIED`.
> - Keeping the canvas under pages exists behind `CANVAS_KEEPS_ITS_FRAME` (off).
> - After a successful re-seat the `SET_CURRENT_STORY` emit is skipped and re-injected with `channel.receive`.
> - `Viewport` did not gain a `frame` prop. The swap happens inside `IFrame`.
>
> Refs are still excluded from adoption.

#36971 was read at head `771f7a496ca` (draft, base `kasper/dev-server-cache-headers`).

| #36971 (PR) | This design |
| --- | --- |
| "Every frame is equal"; the preview is the frame holding `storybook-preview-iframe` and `data-is-storybook="true"` (`FramePool.ts` class comment, `ACTIVE_FRAME_ID`, `activate`, `deactivate`) | The role is a registry pointer. Every host-trust live record could hold it; in 11.x only the canvas host seat claims it |
| The id moves between live elements, written imperatively (`frame.iframe.id = ACTIVE_FRAME_ID`) | Not designed here (R9). It needs the imperative writer that 19.1 rejects for Phase 7 |
| `hold`, a replay attribute and a log replayed on activation or release | The reserved `held` mode. Precondition for lifting R7. A replay must not carry `SET_GLOBALS`, `GLOBALS_UPDATED` or `STORY_SPECIFIED`: facts and intent are re-armed, not replayed. It must also expect repeats (R7) |
| `whenIdle` precedes `SET_CURRENT_STORY` to a pooled frame. Stated reason: "a preview that tears down a render that still runs reloads itself". `show` activates a frame that already shows the entry without waiting, and activates a view frame right after posting the switch | The PR gates retargeting, not promotion; promotion is covered by hold plus the log replay. An idle gate before a role move is this design's own requirement (R9). The canvas itself is retargeted mid-render today and keeps that |
| A `SET_GLOBALS` captured while a frame was not heard is handed to the manager at `activate` or `release`, unless `globalsHeard` is already set. An active frame that is not held reaches the manager directly each time | Different from the seed in 19.2: the PR never seeds from a frame that was not shown. The seed here is `globalTypes` only |
| Pool frames are created with `id="storybook-pool-frame-N"`, `title="storybook-preview"`, `data-is-storybook="false"`; they take the main id only while active and get `data-is-loaded` after load (`create`, `activate`) | They do not meet R6. They are unregistered legacy frames, and "title equals the id" does not hold on that path |
| `keepMain` keeps the main slot mounted under pages (PR, `MainAreaContainer.tsx` hunk) | Not adopted: it changes the reload ledger. Possible later as a policy |
| Skips the manager's `SET_CURRENT_STORY` emit for local entries and re-injects it with `channel.receive` (PR, `Preview.tsx` hunk) | Not needed: the emit is real and echoes locally |
| `isHiddenPoolFrame` filter in `pm/index.ts` (PR) | Must stay ahead of legacy adoption while pool frames are unregistered: hidden pool frames carry `data-is-storybook` |
| `SET_CURRENT_STORY { autoplay, globals, args }` (PR, `FramePool.ts` `show`, `PreviewWithSelection.tsx` hunk) | Overlaps `state-replace` (`prop §6.2`). Reconciled there. Canvas seats use the plain payload, which every ref understands |
| Refs excluded (`local = !(refId && refs[refId])`) | Refs are seats |
| `Viewport` gains `frame?: ReactNode` | Adopted with the same shape |

**If #36971 lands before Phase 7.** With its flag on, the host seat's `Viewport` gets `<FramePoolHost>` in the `frame` slot, where the PR plugs in today, and no `CanvasStory` for the host. No record holds the role. `CanvasSeats` still claims the host seat as default recipient; that claim has no record, so no registered default recipient exists and legacy outbound adoption serves the active pool frame. Rule 2 finds it by id for host-addressed sends and `services:*`. With no pool frame active the address resolves to nothing instead of to an active ref. The two flags do not combine for the host seat; ref seats are unaffected. Rebuilding the pool on the registry stays the Phase 6 item and depends on 19.12, item A.

**#38245 and `kasper/live-editing`.**
- They key ref identity, built-mode origin and service isolation on the DOM id prefix `storybook-ref-` (PR 38245: `REF_FRAME_ID_PREFIX`, by grep only). Canvas ref seats keep that id, so this section is correct whichever lands first.
- `framedPreview()` reads `#storybook-preview-iframe` (map). It keeps working because the id is on the holder.
- A foreign scoped `<Story refId>` outside the canvas has a `storybook-instance-*` id and would be misclassified under those rules. That is `prop §4.7`'s existing concern and is not widened here.

### 19.9 Required changes to earlier sections of this proposal

Every quoted sentence below exists verbatim in the proposal (review, and re-read for this revision).

**§0.**
- Replace "This conflicts with a choice made below: the main role is pinned to the fixed iframe `storybook-preview-iframe`. It has to become assignable to a record. Open question 3 already raises this for draft PR #36971, and open question 5 (a session with no primary mounted) is the same problem from the other side." with "Section 19 designs this: the main role is a registry pointer that the canvas host seat claims. Its holder is fixed in 11.x; moving it between booted records is not designed (section 19.12)."
- Replace "These three are a later phase that needs its own design and verification pass." with "These three are designed in section 19 and delivered in Phase 7."

**§1, choice 2.** "which is the frame the route selects" becomes "which is the record the route selects".

**§2.**
- Principle 5: append "`storybook-preview-iframe` and `storybook_internal` are role addresses: they resolve to the record holding the host role, and are never delivered to a registered ref."
- Principle 10: "has no e2e spec at all (section 12)" becomes "has one e2e spec, outside `code/`: `test-storybooks/portable-stories-kitchen-sink/react/e2e-tests/composition.spec.ts`, which composes hosted 7.6.18 and 8.0.0 Storybooks and runs in CI (`scripts/ci/test-storybooks.ts:47-53`)".

**§3.**
- Type comment "`// main canvas (mprev/FramesRenderer.tsx:70)`" becomes "`// the canvas host seat; as an address, the host role (section 19.2)`".
- "`type Routing = 'main' | 'scoped'; // main: events reach the global channel`": add "derived from `kind` at delivery, not stored (section 19.2, R4)". Remove `routing: Routing;` from `FrameRecord` and from the `registerPreviewFrame` init.
- `aliases` comment "bare refId; 'storybook_internal' for the main canvas" becomes "bare refId".
- Add after the types: "The registry holds two pointers, `hostPrimary` and `activePrimary`, both claim stacks (section 19.2, R1 and R8). Records are keyed by element; canvas seat ids need not be unique."
- "Where state lives" table: column "Main canvas" becomes "Canvas host seat".
- Presets table: row "Main canvas | main | host | live | main" becomes "Canvas host seat | main | host | live | main". Add under the table: "From Phase 7 the first two presets and the last two share one element module (section 19.3). They remain different components."
- After "**An instance is a seat: one frame.**" add: "The canvas is a consumer with permanent seats named by origin: one host seat and one per ref. Core owns their eviction policy, which is never while mounted."

**§4.2.**
- API block: `updatePreviewFrame` takes the element. `setDefaultRecipient(id | null)` becomes `claimDefaultRecipient(owner, id | null): () => void`. Add `claimHostPrimary(element): () => void` with the same export rule. `setInstanceHandler(id, …)` is unchanged: instance ids are unique.
- "Core's `IFrame` (`mprev/Iframe.tsx:29-47`) registers in a ref callback and updates the record when `src` changes." becomes "The primary preset (`CanvasStory`, and core's `IFrame` on the legacy path when its id is a canvas seat id) registers in a layout effect and updates the record when `src` changes. Re-registering an element restores its document state, trust and `refId`."
- "`FramesRenderer`, which is not blocked by that `shouldComponentUpdate`, sets the default recipient in a layout effect from the same `active` value, and clears it (`setDefaultRecipient(null)`) in the effect's cleanup." becomes "`CanvasSeats` (and `FramesRenderer` on the legacy path) claims the default recipient in a layout effect from the same `active` value and releases the claim in the effect's cleanup."
- "Between render and commit the attribute and the registry disagree; nothing reads both." Append: "One exception: on a host ↔ ref switch, layout effects of components committed earlier still see the previous default recipient (section 19.3)."
- Legacy adoption, inbound bullet: append "An unregistered frame whose DOM id starts with `storybook-ref-`, or whose `src` origin differs from the manager's, is adopted with foreign trust."
- Legacy adoption, outbound bullet: append "An address resolves to an unregistered frame as section 19.2 lists."
- "A canvas that renders no connected frame at all gets nothing, and untargeted preview commands are dropped (section 4.4)." becomes "A canvas that renders no connected frame at all gets nothing posted; untargeted and host-addressed commands wait in the bounded buffer (section 19.2)."

**§4.3.**
- Step 5: append the foreign-trust adoption rule.
- Step 12: "`routing === 'scoped'`" and "`routing === 'main'`" read the value derived from `kind`.
- Bus-hygiene table (a): row "main" becomes "canvas host seat"; row "legacy" becomes "legacy with host trust: nothing. Legacy with foreign trust: as ref".
- (b): "host-trust senders (main, legacy)" becomes "host-trust senders (canvas host seat, host-trust legacy)".

**§4.4.**
- "Default recipient | no target: the active primary": add "the host-role holder, or the route's ref seat".
- Step 1 becomes "**Resolve the target**: role address, then exact instance id, then alias (bare `refId`). `services:*` is resolved as a role address."
- Step 2: append "A role-addressed `UPDATE_GLOBALS` is never queued (section 19.2). At a document's first connect a queued `SET_CURRENT_STORY` equal to the selection that document boots is discarded."
- Step 3: the citations "`mprev/FramesRenderer.tsx:61-63`, `:76-85`" are stale; on `next` they are `:66-68` and `:82-91`. Prepend: "An unregistered loaded frame whose DOM id equals the address receives it first (11.x only)." Append: "unless no primary record is registered and unregistered `[data-is-storybook="true"]` frames exist, in which case it goes to those, as today (11.x only)."
- Step 6, third bullet, "Neither, after `FramesRenderer` has unmounted: untargeted preview commands are dropped, with one dev warning per event type. Nothing accumulates." becomes "Neither: the bounded buffer of the first bullet is used again, with the exclusions and the move rule of section 19.2."
- Step 7: "`services:*` goes to the default recipient only when it has host trust, never to a ref." becomes "`services:*` is a role-addressed send (section 19.2): the host-role holder, then unregistered frames as rules 2 and 3 list; never a registered ref; not buffered."
- "Core never puts args or globals in the outbox." Append: "For the host role the carrier is `pendingHostGlobals` (section 19.2)."

**§4.7**, integration-branch paragraph. Append: "Canvas ref seats keep the prefixed DOM id and the host-role holder keeps `storybook-preview-iframe`, so those id tests and `framedPreview()` hold for the canvas (section 19.8)."

**§5.1.**
- "the main canvas, or the ref frame of the route's `refId`" becomes "the host-role holder, or the ref seat of the route's `refId`".
- Replace the block from "**Not solved: a session that never mounts a primary.**" through "This is open question 5 and it constrains where manager-docs can be hosted." with "A session with no host preview is scoped in section 19.2: project facts and session intent are kept or seeded; liveness, services and visible host-globals writes are not available."

**§5.2.**
- Row "`GLOBALS_UPDATED` to URL (`mapi/url.ts:393-402`) | only for the main instance": "the main instance" becomes "a `!ref` sender".
- Add two rows: "`SET_GLOBALS` re-apply | merges `pendingHostGlobals` (section 19.2)" and "`globalTypes` seed | one `store.setState` from the instance layer while no host `SET_GLOBALS` has been processed; validated to plain data".

**§5.3.**
- "remaining keys -> UPDATE_GLOBALS to 'storybook-preview-iframe' (today's path)" gains "(a role address; only these keys enter `pendingHostGlobals`, section 19.2)".
- Add a rule: "Keys sent to a ref never enter `pendingHostGlobals`, so a ref's value is never pushed to the host after its next boot."

**§5.4.** Viewport row: cite "`mprev/CanvasSeats.tsx` (`mprev/FramesRenderer.tsx:110-112` on the legacy path)".

**§6.1**, table row "Retarget without reload, autoplay control, `await-state` | no" becomes "Barrier retarget (`state-replace`), autoplay control, `await-state` | no. A plain `SET_CURRENT_STORY` retarget works, as today (`mprev/Preview.tsx:69-75`)".

**§6.3.** "**Main canvas and refs:** no quarantine of any kind. Behaviour is unchanged." becomes "**Canvas seats (host and refs):** strategy `select`: a plain `SET_CURRENT_STORY` from the canvas's one selection effect, never a `src` change, no token and no quarantine."

**§8**, open-service row. "The main canvas is unchanged." becomes "`services:*` from the manager follow the host role (section 19.2): on a ref route they reach the hidden host seat."

**§9.1.**
- Before "Hook lifecycle" add: "Canvas seats are not created through this API. Everything in their URL is a boot value read once by the seat set; a changed `queryParams` never recreates one."
- "The first release is baseline only" list: add "This describes scoped instances."

**§9.2.**
- "The only way to get a registered frame." becomes "The only way for an addon to get a registered frame. Core's canvas seats use a non-exported preset that shares the element module."
- Append to the scheduler bullet: "Canvas seats are exempt and do not count toward the ceiling: their `src` is in the first commit."
- "Defaults match the main canvas" becomes "The styled iframe and its `allow`/`allowFullScreen` defaults are shared with the canvas; the primary preset alone writes the id and the `data-is-storybook` attributes".

**§10.**
- Main canvas row, "What changes": add "Rendered through the shared element module from Phase 7; holds the host role."
- Ref rows: add "Rendered through the shared element module from Phase 7."
- Frame pool row: replace "UNVERIFIED mapping … its code was not read" with "Pool frames as registered host-trust records; assigning the shown one the host role is not designed (section 19.12). Diff partly read: `FramePool.ts` in the ranges of section 19.13."
- React Native row: add "Role resolution is inert without records; core does not relay a websocket-only preview's events to the manager (section 19.6)."

**§11.**
- "The `globals` writer is guarded to the main instance." becomes "… to `!ref` senders."
- `UPDATE_QUERY_PARAMS`: "The main frame gets everything, as today." becomes "The host copy is addressed to the host role and follows the no-recipient table of section 19.2."

**§12.**
- PR 0.1: "No e2e spec covers composition today." becomes "One e2e spec covers composition today, in `test-storybooks/` against old cross-origin refs (section 19.10). None exists in `code/e2e-internal`."
- PR 1.1 file list: `mprev/{Iframe.tsx,FramesRenderer.tsx}` becomes "`mprev/{Iframe.tsx,FramesRenderer.tsx}`, plus `mprev/useCanvasSeatSet.ts` once PR 7.1 has merged and `mprev/{CanvasSeats.tsx,CanvasStory.tsx}` once PR 7.5 has". Add `mprev/Iframe.stories.tsx` (its `id="iframe"` frame stays unregistered).
- PR 1.2 file list: `mprev/FramesRenderer.tsx` gets the same addition. PR 1.2 ships the edited step 6 (bounded buffer), not the drop rule. Its kill switch covers role resolution, the no-recipient buffer and `services:*` addressing, and is removed one minor after PR 7.2 ships, not after PR 1.2.
- PR 1.4: its scope "4.4 step 7" is the edited step; the role half lands in PR 7.2b.
- Phase 6, first bullet becomes "Frame pool (#36971) rebuilt on the registry: records, a host-role move with `held`, a filtered replay and an idle gate. Needs the design of section 19.12, item A."
- Add Phase 7 and its dependency lines.
- 12.0 list: add "removal of the `[data-is-storybook]` global CSS together with legacy adoption", and as a precondition of removing adoption "a custom canvas can return a core seat, or `renderPreview` is deprecated".
- `MIGRATION.md` list: add the ten differences of section 19.7, each in the PR its table names.

**§14.**
- Row "Existing DOM ids are instance ids…": append "The two legacy main strings are also role addresses, and the role wins."
- Row "Adopted legacy frames keep today's full delivery…": append "including address resolution and `services:*`; ref-id frames are adopted with foreign trust".
- Row "Owner owns eviction…": append "Core is the owner of canvas seats."
- New rows:
  - "Host role as a registry pointer, fixed by policy in 11.x | A fixed designated frame; or free assignment now | 19.1".
  - "Routing by kind | Routing derived from the role | 19.1, item 7".
  - "No hidden main frame under pages; `globalTypes`-only seed | Hidden frame; seeding globals | 19.1".
  - "One selection effect in the canvas shell | Prop-driven retarget in each seat | 19.1".

**§15.**
- Question 3: the sentence "either the main role becomes assignable to a record, or the pool keeps one designated main frame" becomes "the role is a registry pointer whose holder is fixed in 11.x; moving it is not designed (section 19.12). Also open: ordering and who rebases."
- Question 5 becomes "Scoped in section 19.2: facts kept or seeded; liveness, services and visible host-globals writes are not available without a host preview. Still open: where manager-docs renders, and the static-build service hub (question 8)."

**§16.**
- Prototype 2: add "a `SET_CURRENT_STORY` delivered before init to 7.x to 10.x refs".
- Add prototype 11: canvas parity harness on both paths, including a detach and re-attach of a live seat and an in-place reload.
- Add prototype 12: a role move between two booted records with `held`, an imperative DOM-contract writer, and the interactions and actions panels listening.
- Add prototype 13: `services:*` answered by a hidden host seat on a ref route, including a host seat that booted on a missing story.

**§17.** "Draft PR #36971's code, and the unpublished composition advisories: not read." becomes "Draft PR #36971's code: partly read (section 19.13). The unpublished composition advisories: not read."

**§18.**
- §18.4, "**Granted** in `MANAGER_HELLO.granted` to records with routing `scoped` and mode `live`." becomes "… to records of kind `instance` with mode `live` that do not hold the host role. A grant is revoked when a record is assigned the host role (Phase 6)."
- §18.5: add "Canvas seats are never granted `play-control` and have no `play()`; this matches PR 5.4c."
- "**A primary can never be held.**": append "'Primary' here means a canvas seat. Whether a promoted pool record may have been held is a Phase 6 question."

**`rfc-preview-instances.md`.** (The RFC has been rewritten since this list was made. The line numbers and several of the quoted sentences below no longer exist in it. Treat the list as history, to be derived again against the current RFC if this phase goes ahead.)
- Line 71, "Each `<Story>` owns its args and globals.": add "Canvas seats are the exception: their args and globals stay in the manager store."
- Step table, step 3: "Globals and toolbar addons work for refs" is delivered by per-ref globals (deliverable 3), not by rendering refs through the component. Step 3 becomes "Nothing visible; ref frames move onto the shared element module."
- Step table, step 4: "the story route is one full-size `<Story>`" becomes "the canvas renders its seats through the same element module as `<Story>`".
- Line 87, "`FramesRenderer` and the per-surface frame code are gone": add "The seat policy (which refs mount, which seat is active, the CSS and the skip link) stays canvas code."
- Line 135: "Items 8 and 9 are the eventual goal and are not designed in detail yet." becomes "Items 8 and 9 are designed in section 19 of the technical proposal."
- Line 139: "making the canvas a `<Story>` means that role must become assignable" becomes "the role becomes a registry pointer held by the canvas host seat; moving it between live frames is not designed."
- Line 150 ("What is a session with no main preview?"): add the scoping of section 19.2.

### 19.10 Test plan

React components are tested with stories and `play` functions; logic in `.test.ts` (`AGENTS.md`).

**Four ledgers, recorded against `next` today, before any source change.**
- DOM ledger: for every canvas iframe, the id, title, both data attributes, `allow`, `allowfullscreen`, the ancestor chain up to `#storybook-preview-wrapper`, and element identity across steps.
- Load ledger: element identity and `src` per step, and the count of `load` events. Fixtures are idle before each step, because a retarget during a pending render reloads (19.3).
- Emit ledger: every emit on the provider channel, with type, `options.target` and order.
- Delivery ledger: per seat window, the ordered channel envelopes it receives.

The first three run as stories on a fake provider channel, with synthetic `refs` state, on both renderers through the story-only override (PHASE 7). They prove DOM, load and emit parity only. Every real divergence for an ordinary user is in delivery, and from PR 7.2 on both paths share the registry, so comparing new against legacy cannot see it. The delivery ledger is therefore recorded against `next`:

- in `pm/index.test.ts`, with `postMessage` spies driven by the same scenario scripts;
- in one e2e that records envelopes inside the preview with an init script, the technique `code/e2e-internal/helpers.ts:17-36` already uses to wrap the `message` listener.

A stub preview inside a story cannot serve: it would post to the internal Storybook's own preview channel, which accepts on origin alone (`pm/index.ts:316-321`).

**Scenarios.**
1. Story to story, ten times.
2. Story to docs and back.
3. Host to ref to the same host story. Asserts that a `SET_CURRENT_STORY` is emitted on the return and that the URL `args` param is recomputed.
4. Ref to host to the same ref story.
5. Ref to ref.
6. Cold deep link to a host story with `args`: no `SET_CURRENT_STORY`, and the `args` param survives.
7. Deep link to a ref story whose index arrives late: no emit when the entry resolves.
8. An auto-inject ref that is never selected: its seat mounts eagerly; the ledger expects readiness events only, and a `SET_INDEX` only from an old-version fixture.
9. A ref version switch on the selected ref and on an unselected lazy ref.
10. An unknown `refId`.
11. A settings round trip and a review-summary round trip: new documents, same emits.
12. The first-load `STORY_SPECIFIED` handshake in both directions (`mapi/stories.ts:1201-1210`).
13. No duplicate `SET_CURRENT_STORY` in any scenario.
14. Order of `SET_CURRENT_STORY` against `UPDATE_QUERY_PARAMS`.
15. `updateGlobals` on a host route, on a ref route, and on a page followed by opening the canvas. Includes a viewport shortcut pressed on `/settings`: addon shortcuts live in a module-level map and fire on any route (`mapi/shortcuts.ts:181`, `:268-271`, `:537-539`; `viewport/useViewport.ts:90-109`).
16. The remount tool.
17. Unregistered frames: an iframe carrying the main id, an iframe carrying another id, a pool-shaped frame (main id only while active), and no iframe. For each: selection, `updateGlobals`, a `services:*` send, and a host-addressed send before the frame is in the DOM. A story with a stub `customCanvas` plus `pm/index.test.ts`; it cannot be an e2e (19.6).
18. Two canvases in one document: unmount the newer; unmount the older; the older changes `src`. Outbound has a baseline (today: all matching frames). Inbound has none: today the event is dropped as ambiguous.
19. A seat detached and re-attached while its document is alive; StrictMode double mount; a detached-and-reattached ref seat cannot deliver `services:*` or a symbol-bearing payload.
20. A late `types.PREVIEW` wrapper. Expected on both paths: no change until the canvas remounts (19.3).
21. Cold start at `/`: the host seat's `src` has `id=*&viewMode=story`.
22. First selection of a never-loaded lazy ref with `args` in the URL: the ref window receives no `SET_CURRENT_STORY`, and the args apply.
23. A second, different selection before the ref's first envelope: it arrives.
24. A selection changed between host-seat registration and its first envelope, at boot and during an in-place reload.
25. An in-place reload of the host seat (Vite full reload, the web-components forced reload). Expected: same element and `src` attribute, one more `load`, `data-is-loaded` unchanged, no loader, a `SET_GLOBALS` re-push only under `mapi/globals.ts:141-147`, `STORY_SPECIFIED` answered by `SET_CURRENT_STORY` only when the selection differs.
26. Zoom at a scale other than 1 in story mode, and docs mode (19.4).
27. A ref whose URL `checkRef` rewrites (credentials, dev redirect): the same element navigates; the record's expected origin moves.
28. A ref frame that loads a non-Storybook page.
29. A `storyId` change under a non-canvas view mode while the canvas is mounted: consumed without an emit.
30. Sidebar hover and search preload on a page, then the canvas.

**Unit tests.**
- Registry: address resolution order including rule 2 for ref addresses; claim stacks in every unmount order; refused claims; the no-recipient table; the boot-selection rule for a first and a later document; element-keyed restore; foreign-trust adoption; inert under `page: 'preview'`.
- `mapi/globals.ts`: `pendingHostGlobals` merge, per-key clear on echo, merged re-push, empty stored globals, HMR repeat, host-owned remainder only, no double send with an unconnected holder, the seed, its validation and its overwrite, a provider without a channel.
- `useCanvasSeatSet` policy, defaults included.

**Existing tests that must stay green unchanged on both paths** (all review):
- every story in `manager/index.stories.tsx`. `AboutPage`, `GuidePage` and `ShortcutsPage` unmount the canvas, so they exercise unregister and claim release; `FocusRegionShortcuts`, `LandmarkNavigationFromPreview` and `LandmarkNavigationWithReducedMotion` (`:203-274`) pin `focusIframe` and the F6 replay;
- `components/components/Zoom/Zoom.stories.tsx`;
- `manager-api/tests/url.test.js:253-300` (the second case needs a metadata mock once PR 0.2 adds the sender guard);
- `pm/index.test.ts:213-453`: all build unregistered frames and stub `document.querySelectorAll`, so they pin legacy adoption and rules 2 and 3 until 12.0.

**e2e.**
- `test-storybooks/portable-stories-kitchen-sink/react/e2e-tests/composition.spec.ts` is the only automated coverage of old cross-origin refs. It is a must-stay-green gate for PR 7.2, 7.5 and 7.6 and runs with the flag on; the flag goes in that test-storybook's `main.ts`.
- `code/e2e-internal/iframe-messaging.spec.ts` stays a gate (`prop §12`, PR 1.1).
- Existing specs that already pin canvas behaviour and are named gates: `code/e2e-sandbox/addon-controls.spec.ts:68-78` (scenario 6); `code/e2e-internal/addon-pseudo-states.spec.ts:22-51` (globals across navigation); `code/e2e-internal/navigation.spec.ts:9-36` (partial-id redirect through `STORY_SPECIFIED`); `code/e2e-sandbox/preview-api.spec.ts:86-88` (remount); `code/e2e-sandbox/manager.spec.ts:322-327` (settings round trip, URL only) (all review).
- New: the composition spec of PR 0.1 in `code/e2e-internal`; a ref-route case for `open-service-sync` (none exists: its 13 tests are all on host routes, and no spec under `code/e2e-internal` or `code/e2e-sandbox` touches a ref, review).
- Gaps to close before PR 7.6 and PR 7.8: no spec covers zoom, F6 or shortcuts pressed inside the preview, Escape leaving fullscreen from the preview (`mapi/shortcuts.ts:597-607`), an in-place preview reload, or a settings round trip that checks globals or the loader.
- Fixtures: the internal Storybook has one ref, `icons`, cross-origin (`code/.storybook/main.ts:151-157`). Scenarios 5, 8, 9, 27 and a same-origin ref have no real fixture. Until PR 0.1 or prototype 2 provides them, they are covered by stories with synthetic refs and by unit ledgers only. The prototype adds opt-in refs from the environment for local runs: `STORYBOOK_DEMO_REFS` (a JSON object of ref id to URL or `{ title, url }`) and `STORYBOOK_DEMO_REF_URL` (ref `demo`), in `code/.storybook/main.ts`. They are not wired into CI.
- `features` is fixed when the manager is built or started, so a second flag value needs a second run of the internal Storybook. PR 7.5 owns adding that job. UNVERIFIED: how CI adds it. Sandboxes on the daily pipeline only.

### 19.11 Accepted limitations

- **The role does not move between booted records.** No promotion of a docs or pool frame to the canvas without reload (19.12, item A). Prototype: promotion without reload is built for a same-origin, idle, pooled frame of this Storybook where `moveBefore` exists (19.14). What remains: without `moveBefore` there is no adoption, and no ref frame becomes the canvas.
- **A session with no host preview has no liveness.** No readiness, no layout options from parameters, no preview-implemented services, and refs that wait on readiness stay loading in the sidebar. This is `next` today.
- **Host globals are write-deferred without a host preview.** A write changes nothing in `getGlobals()`, the URL or new `'inherit'` instances until a host preview boots and echoes. Today the same write is buffered and equally invisible.
- **A review-summary-only session has no `globalTypes`.** Its frames are muted and cannot seed.
- **The canvas is not kept alive** under pages or the review summary. Returning boots a fresh document. Still the default in the prototype; now a switch (`CANVAS_KEEPS_ITS_FRAME`, off) and an open decision.
- **A surface that replaces the seats inside the canvas shell** loses the one-document story ↔ docs navigation. The supported shape, beside a mounted `CanvasSeats`, is not delivered here (19.2).
- **A canvas seat is a hosting component, not a per-instance state owner.** Args and globals for primaries stay in the manager store. Selection is driven by the shell's effect, not by the seat's props.
- **The seat policy survives `FramesRenderer`.** The seat set, the active selection, the CSS and the skip link stay canvas code, because ref mounting cannot be derived from where a `<Story>` is rendered. What is removed is the frame hosting.
- **One `Viewport` and one shortcut registration per seat.**
- **Sticky `previewInitialized`.** No loader on a remounted canvas. By reading: `mprev/Preview.tsx:153-160` with `mapi/stories.ts:946-952` and `:1391`.
- **Parity quirks kept:** the auto-inject boot id, the host seat's id on a ref deep link (load-bearing, 19.5), the `version` source. A fourth quirk, no retarget between a host story and a ref story with the same id (`mprev/Preview.tsx:63` on `next`), is gone in the prototype: the effect compares `{ storyId, refId }`.
- **Refs under a custom canvas** stay unrendered.
- **`services:*` on a ref route** go to a hidden host frame that shows another story, or an error page.
- **Seeded `globalTypes` do not run `SET_GLOBALS` listeners** and never register toolbar shortcuts. Those run when a real host reports.
- **Two canvases in one manager document** share one manager store and only the most recent is addressed.
- **The layout-effect window** on a host ↔ ref switch (19.3).
- **A render discarded after `ZoomIFrame`'s render-phase flip** leaves the attribute wrong for legacy readers and CSS until the next render. Existing; the registry is unaffected.

### 19.12 Open questions, ranked by risk

**Not designed away.** These two limit what Phase 7 and Phase 6 can promise.

A. **Moving the host role between booted records.** The pointer exists; a move additionally needs the five items of R9: an imperative writer of the DOM contract (or an element outside `Zoom.IFrame`), a record id distinct from the role address, `held` with a filtered replay, an idle gate, and grant revocation. Until that is designed, #36971's "every frame is equal" maps onto the registry only as unregistered legacy frames (19.8), and RFC step 4 delivers "the canvas host seat is a registry record", not "any `<Story>` can become the canvas". Effect on PART B: the Phase 6 pool bullet depends on this item and on prototype 12. Prototype: built for host frames (19.14). Pooled frames are registered `instance` records, and a pooled host `<Story>` can become the canvas. Still open: browsers without `moveBefore`, ref frames, and the decisions listed in Prototype status.

B. **A session with no host preview (open question 5).** Scoped, not solved: facts are kept or seeded, but readiness, services and visible host-globals writes need a host preview. A docs-in-manager surface therefore either renders beside a mounted `CanvasSeats` (19.2; a hosting decision for #38251, with a hidden preview that renders the docs entry too), or accepts those limits as a page. Effect on PART B: nothing in Phase 7 delivers either; both are follow-ups.

**Ranked questions.**

1. **Ordering and Phase 1's precondition.** PR 7.2 inherits them through PR 1.2: the ordering against #38245 and `kasper/live-editing`, and the security-owner review against the unpublished advisories (`prop §12`, Phase 1). Who rebases?
2. **External consumers of the DOM contract.** The contract is de facto only, so this is the whole compatibility risk and cannot be reduced from inside this repo. UNVERIFIED: the Chromatic addon, addon-designs, the React Native packages, community Playwright code. Must be checked before the default flip, not at deletion.
3. **`services:*` to the hidden host seat on ref routes.** The three UNVERIFIED items of 19.2. Prototype 13 gates PR 7.2b.
4. **A `SET_CURRENT_STORY` before init on old refs.** With the outbox this path runs whenever a different selection is queued before a ref speaks. Prototype 2; the fallback gate is in 19.2.
5. **Does anything rely on buffered replay after a no-canvas period?** Kept bounded and addressed here. UNVERIFIED: a caller that needs more than the bound, needs `PRELOAD_ENTRIES` or `services:*` replayed, or relies on the replay going to the active frame.
6. **Re-registration of a live element.** Prototype 11.
7. **May the default flip ship in a minor?** Nothing observable beyond 19.7 is intended and a kill switch exists, but every user changes code path.
8. **Deprecate `renderPreview` in 12.0 together with legacy adoption?** It has no reachable consumer on `next` (19.6). The alternative is a supported way for a custom canvas to return a core seat.
9. **Flag shape.** Every member of `StorybookFeatures` is a boolean today (`types/modules/core-common.ts`, for example `:640`, `:647`, `:729`). PART B uses two booleans. Type, docs and telemetry shape need confirming.
10. **Pool promotion details beyond item A:** focus when the role moves, service resync for a re-promoted record, play state of a held record (`prop §18`). Prototype: a re-seat moves focus to the new frame if the previous canvas frame had it, a hidden spare that takes focus is evicted, and a re-registered frame keeps its play turn. Service resync is not handled.
11. **Readiness-driven loader** to replace the sticky flag: a visible change, own flag.
12. **Where the shared element module lives.** No file under `manager-api/` imports from `manager/` or from `storybook/internal/components` today (review, by grep). `CanvasStory` lives in `mprev/` and is unaffected. Exporting `PreviewInstanceFrame` from `storybook/manager-api` (PR 4.1) introduces a new dependency direction for that entry (`code/core/build-config.ts:239`, review). UNVERIFIED: that it builds.
13. **The layout-effect window.** UNVERIFIED: that no core or addon code emits to "the preview" from a layout effect or `componentDidUpdate` on a route switch.
14. **External websocket bridges.** What the on-device packages do is not established (19.6).

### 19.13 Verification notes

**Opened on `next` for this revision:**
- In full: `mprev/Preview.tsx`, `mprev/FramesRenderer.tsx`, `mprev/Iframe.tsx`, `components/components/Zoom/ZoomIFrame.tsx`, `pm/index.ts`, `pm/getEventSourceUrl.ts`.
- `manager-api/root.tsx:285-322`; `mapi/channel.ts:55-80`; `mapi/globals.ts:60-150`.
- `pw/PreviewWithSelection.tsx:140-305`, `:588-600`; `pw/Preview.tsx:236-285`, `:322-340`; `pw/render/StoryRender.ts:474-510`; `pw/UrlStore.ts:25-60`, `:100-130`.
- `mapi/url.ts:245-312`, `:325-410`; `mapi/stories.ts:1150-1345`; `mapi/refs.ts:155-192`, `:262-270`, `:300-360`.
- `manager/components/sidebar/Tree.tsx:560-570`, `SearchResults.tsx:164-171`, `Sidebar.tsx:29-32`; `mapi/shortcuts.ts:179-183`, `:264-272`, `:533-541`, `:594-628`.
- `mprev/Viewport.tsx:10-30`, `:285-300`, `:345-370`; `mprev/Viewport.stories.tsx:40-62`; `mprev/Iframe.stories.tsx:1-45`; `manager/components/layout/MainAreaContainer.tsx:28-95`; `manager/App.tsx:15-30`; `manager/components/layout/Layout.tsx:205-218`.
- `core-server/utils/get-server-channel.ts:138-178`; `manager/runtime.tsx:36-48`, `:80-88`; `code/.storybook/main.ts:148-158`; `code/e2e-internal/helpers.ts:15-38`; `scripts/bench/utils.ts:48-56`; `scripts/ci/test-storybooks.ts:44-55`; `test-storybooks/portable-stories-kitchen-sink/react/e2e-tests/composition.spec.ts:10-40` and that project's `refs` block by grep.
- By grep: `SET_INDEX` under `code/core/src`, `code/addons`, `code/lib`, `code/renderers`, `code/frameworks`, `code/builders`; the `channel.emit` sites of `shared/open-service/service-transport.ts`; `experimental*` keys in `types/modules/core-common.ts`; `renderPreview` under `code/core/src`; importers of `FramesRenderer`, `Iframe.tsx` and `container/Preview`.
- The proposal, sections 0 to 6, 8 to 17 and the cited lines of section 18; `rfc-preview-instances.md` in full.

**Read in saved diffs:**
- #36971 at `/private/tmp/claude-501/s/534829198013/scratchpad/pr36971.diff`: in `FramePool.ts` the class comment, `heard`, `activate`, `scheduleRelease`, `release`, `hearUnheard`, `show`, the first lines of `create`, `whenIdle`, `onMessage` and the start of `onFrameEvent`; attribute writes by grep. The `pm/index.ts`, `MainAreaContainer.tsx`, `FramesRenderer.tsx`, `Preview.tsx`, `Viewport.tsx` and `PreviewWithSelection.tsx` hunks were read for the first draft and confirmed by review. The rest of `FramePool.ts` was not read.
- #38245 at `/private/tmp/claude-501/s/534829198013/scratchpad/pr38245.diff`: `REF_FRAME_ID_PREFIX` uses by grep only.
- Spike `c9452b3ded7`: `mprev/Preview.tsx:150-200`.

**Claims of the first draft that the reviews showed wrong, corrected here against the code:**
- "A preview emits `SET_GLOBALS` and `CURRENT_STORY_WAS_SET` once at boot": false for both (R7).
- "The buffer replays untargeted events": it buffers any send that finds no frame and drops the target.
- "A change in the `types.PREVIEW` list would remount the seats": false; the render function is captured once.
- "A registration failure degrades to today's behaviour": false for targeted sends to a ref seat and unsafe for trust; both now specified.
- "`SET_INDEX` from the ref" as general auto-inject behaviour: no emitter exists on `next`.
- "That emit's local echo is the only thing that recomputes the URL `args` param": only on a selection change.
- "URL args/globals writers are the holder's events": the args writer runs on the manager's own echo; the globals writer has no sender check.
- "A second selection before load falls back to the active frame": the active frame is the same ref frame; the message is lost.
- "`whenIdle` is required for any role move" as a reading of #36971: the PR gates retargeting; the requirement is this design's.
- "Assignable by mechanism; `assignHostPrimary` does not change when the pool lands": overstated; a move is not designed.
- "`services:*` to the holder, and to no frame when there is none": it cut off unregistered frames that receive them today.
- "Routing derived from the role": it made a non-holder host seat deaf.
- "None of 7.x depends on Phase 5", "7.0 can merge today" with its e2e part, and "No e2e spec covers composition today": all three false.
- Kept from the first draft's list of dropped candidate claims: "everything that selects the id keeps working" under drop-when-vacant; a first-commit skip as "parity"; "`SET_GLOBALS` carries defaults"; "#36971 seeds from a frame it did not show"; "reveal at `CURRENT_STORY_WAS_SET` prevents the flash"; "a websocket-only preview still sets globals and readiness"; "flags are read at module load at `manager/container/Menu.tsx:213`"; "later `queryParams` are ignored".

**Taken from the reviews, not re-opened:** the full reader inventory of 19.7 and its line numbers; `code/core/package.json:143-158`, `code/core/build-config.ts:239`, `:309-314`, and `manager/runtime.tsx:49-77`; `code/core/assets/server/template.ejs` and `builder-manager/utils/template.ts:62-63` (the `FEATURES` global is set before the manager's module script); `router/utils.ts:18-36`; `pstore/StoryIndexStore.ts:28-29`; `mprev/tools/zoom.tsx:53`; `manager-api/tests/globals.test.ts` and `url.test.js` line ranges; `manager/index.stories.tsx:104-143`, `:203-274`; `mapi/refs.ts:321-357` as "keeps the flag across a version switch"; `types/modules/api.ts:45`; `types/modules/addons.ts:410-427`; `common/satellite-addons.ts:8-16`; the addon greps under `code/addons`; the absence of Suspense, `lazy` and StrictMode; the e2e spec line ranges of 19.10; the absence of `docs/` and `MIGRATION.md` mentions.

**Taken from the maps, not re-opened:** `framedPreview()` on `kasper/live-editing`; `mapi/refs.ts:375-393`; `components/index.ts:51`; `api.setPreviewInitialized()` in `manager/index.stories.tsx`; `mprev/Toolbar.tsx` and the tools; the open-service README; the instrumenter.

**Still UNVERIFIED:** every item marked so above; anything on `kasper/live-editing`; the #38245 diff beyond one grep; external consumers of the DOM contract and of websocket bridges; old refs receiving `SET_CURRENT_STORY` before init; services answered by a hidden frame; React's layout-effect behaviour under hidden boundaries; how CI runs a second flag value; all browser behaviour. Nothing was executed. The prototype's measured results (Prototype status) cover the adoption path of 19.14, not the seat design of this section.

### 19.14 As built: the canvas takes a warm frame

This is what the prototype does in place of the role move that 19.1 leaves undesigned. Code: `mprev/utils/canvasSeat.ts`, `mprev/utils/canvasFrames.ts`, `mprev/Iframe.tsx`, `mprev/Preview.tsx`, `manager/components/story/frameFacts.ts`. Tests: `mprev/utils/canvasSeat.test.ts`, `manager/components/story/openInCanvas.test.ts`. Measured in Chromium only.

**What it does.** A warm frame that already shows the wanted story becomes the main preview. The same iframe element is moved into the canvas seat with `Element.prototype.moveBefore`. Its document does not load again, so component state and scroll position stay.

**Two entry points.**

- At canvas mount: `mountCanvasSeat`, from the layout effect in `Iframe.tsx`. Example: "Open in canvas" from a page. React's own iframe gets no `src`, is taken out of the DOM, and is put back at unmount.
- On a selection change: `reseatCanvas`, from the selection effect in `mprev/Preview.tsx`. When it succeeds, `SET_CURRENT_STORY` is not posted to a preview. It is delivered locally with `channel.receive`, so manager listeners still run, the URL `args` echo among them.

**Where the frames come from.** A pooled live `<Story>` of this Storybook offers its frame when it is opened in the canvas (`StoryHandle.experimental_openInCanvas`, then `offerFrameToCanvas`). With `CANVAS_KEEPS_ITS_FRAME` on, an idle canvas document is also kept aside. At most `MAX_SPARE_CANVAS_FRAMES = 2` wait, in a hidden parking element appended to `document.body`.

**Conditions.**

- The browser has `moveBefore` (`canMoveFrames`), and `REGISTER_CANVAS_FRAMES` and `CANVAS_TAKES_WARM_FRAMES` are on (`canCanvasTakeFrames`).
- The frame is connected, same-origin, on its current document and idle, a replay is available, and its record log did not overflow (`canWait`; `FACTS_LOG_LIMIT = 2000`).
- It shows the selection, and the selection is not a ref story (`pickForMount`, `reseatCanvas`).
- For a swap on navigation it also holds the manager's user globals and, for a prepared entry, the entry's args (`isBindable`).
- A `<Story>` gives its frame only when it is revealed and idle, shows that story in `story` view mode, and is not a ref instance. A frame that still renders or plays is not given, so a running play does not move.
- An inline `<Story>` (not pooled) gives its state, not its frame.

**What the swap writes.** On the adopted element: `id` and `title` `storybook-preview-iframe`, `data-is-storybook`, `data-is-loaded`, and an empty window name, so the document stops asking for play turns. The element is re-registered as kind `main`, which moves its record and any play turn it holds. The previous canvas frame is unregistered and removed; with `CANVAS_KEEPS_ITS_FRAME` on, a resting one is parked instead as an `instance` frame under a new id. On a re-seat, if the previous canvas frame had the focus, focus moves to the new frame. At canvas mount focus is not moved.

**How the manager learns what the frame shows.** The preview is not asked to announce itself again. The manager recorded the frame's events while it was an instance (`frameFacts.ts`) and replays them into the global channel with `channel.receive`, one macrotask after the swap:

- `SET_GLOBALS`, only if the manager has not heard a host document yet;
- `CURRENT_STORY_WAS_SET`, and `STORY_CHANGED` on navigation;
- `STORY_PREPARED` or `DOCS_PREPARED` with current args, `STORY_ARGS_UPDATED`, the last `GLOBALS_UPDATED`;
- the kept render events of the last render and the last played render, including events prefixed `storybook/instrumenter/` and `storybook/a11y/`, and `SNIPPET_RENDERED`.

If a replay is not possible, the frame is reloaded. When a frame given by a `<Story>` is taken, other stories it edited are reset with `RESET_STORY_ARGS` after the replay.

**Against R9's five items** (19.2).

| R9 item | Prototype |
| --- | --- |
| An imperative writer of the DOM contract | yes, `canvasSeat.ts` |
| A record id distinct from the role address | yes; a parked frame is `storybook-instance-<n>` |
| Hold with a filtered replay | yes, `frameFacts.ts` |
| An idle gate | yes (`canWait`, `isBindable`), weaker than 20.6 asks: no quiet interval, no layout check, no check for a command outstanding on the losing frame |
| Grant revocation | no counterpart; there is no `play-control` grant |

**Limits.** Without `moveBefore` there is no adoption, and navigation falls back to state only. No ref frame is adopted. Not exercised: a re-seat while a command is outstanding on the losing frame, the service hand-over in a static build, the Interactions tracker reset, and any browser other than Chromium.

---

## 20. A state-owning story and the route binding

Nothing was built or run when this section was written. The prototype builds none of the session and route-binding design. It does build promotion by state and a re-seat, both in simpler forms (notes in 20.1 and 20.6, and 19.14). Paths and prefixes follow this proposal (`pm/`, `pw/`, `pstore/`, `mapi/`, `mprev/`, `ct/`, `review/`, relative to `code/core/src`); `prop §n` is this document. The baseline for every "today" statement is `next`. Evidence marks used in this section:

- A plain `path:line` was opened on `next` while writing or revising this section (20.15 lists the ranges).
- "(review)" was opened by one of the four reviews of this section and not re-opened for the revision.
- "(map)" is taken from the research maps and was not re-opened. "(critique)" comes from a design critique of the first draft.
- "(PR)" is a line of the saved diff of draft #36971, `/private/tmp/claude-501/s/534829198013/scratchpad/pr36971.diff`. 20.15 lists the ranges read; other PR lines are "(PR, review)".
- "By reading" means read, not executed. "UNVERIFIED:" means nobody checked it.

### 20.1 Verdict and decision in one paragraph

> **Prototype status.** Two statements below are overtaken.
>
> - Re-seating does not depend on `state-replace` and has callers: `mountCanvasSeat` at canvas mount and `reseatCanvas` on navigation (19.14). No `state-replace` capability exists. A warm pooled frame is converged with `UPDATE_GLOBALS`, `RESET_STORY_ARGS`, `UPDATE_STORY_ARGS`, `FORCE_REMOUNT` or `SET_CURRENT_STORY`.
> - Rejection 4 (sending args at `STORY_PREPARED`) and rule B7 are not what the prototype's promotion does. `openStoryInCanvas` sends the missing args with `api.updateStoryArgs` at the canvas's first `STORY_PREPARED` for the story, with no idle gate, and stops waiting after `OPEN_IN_CANVAS_TIMEOUT_MS = 15_000`. The reload risk that rejection 4 describes for a mount-in-play story (prototype 15) is therefore open for the prototype's path. Either B7 gets built or this text changes; the document does not present B7 as built.

**The inversion is sound for state and for the URL. It is not sound, as first drafted, for moving a document.** Its sound form: the owner of args and globals is a manager-side *session* that mirrors one preview document lineage and outlives every frame; `<Story>` is a view of a session; the story route binds the session of the route's origin to the URL through one explicit writer; a composed ref is the same session type with a trust and capability profile; "main" is the seat of the bound session. That part can ship in small steps, and two of them fix defects that exist on `next`.

What the reviews changed in the verdict:

- **An ordinary user does not see identical behaviour.** The first draft declared seven differences. Reading the code gives twenty-four (20.10, differences 11 to 34). One of them was a regression the draft introduced (the frame's own URL stopped following navigation); it is designed away here (B11). The rest are fixes or canonicalisations, each declared and pinned.
- **"Every frame is equal" is reachable by state, for every `<Story>`** (promotion: its state becomes the route's). That is the owner's inversion, and #36971 does not have it.
- **"Every frame is equal" by document (re-seating) was too optimistic.** The draft's re-seat rested on "the store slot is the single copy". A session that spans two live documents breaks that: each document has its own args map and its own user globals (`pstore/ArgsStore.ts:28-55`; `pstore/GlobalsStore.ts:24-35`). The true shape needs three things the draft did not have: a copy of *intent* held by the host session, per-record facts kept by the registry for frames that are not shown, and a selection that is told to manager listeners but not posted. With those, re-seating is "converge the warm frame first, then move a pointer", which is close to what #36971's pool does. It is designed below as an ordered procedure (20.6), but it has no shippable caller before the pool, it depends on `state-replace` (PR 5.3), and it is gated on two prototypes. Several limits cannot be designed away (20.13).

Adopted from the owner's idea: one owner type for canvas, refs and instances; one component; an explicit route binding that replaces the implicit one at `mapi/url.ts:357-402`; a main role that is "which session is bound" and can move.

Not adopted, each because the code contradicts it:

- **A React component as the owner.** The canvas is unmounted on pages and under the review summary (`manager/components/layout/MainAreaContainer.tsx:86-92`; `manager/App.tsx:25-28` (review)).
- **One story as the unit.** A document has one globals store and one args map keyed by story id that is never evicted (`pstore/ArgsStore.ts:28-84`; `pstore/GlobalsStore.ts:24-69`).
- **The bound story owning its selection.** Route fields have one writer (`manager-api/root.tsx:219-238`); a bound `<Story>` takes its selection from the route and changes it by navigating.
- **Moving the route sessions' reported state out of the flat store now.** Every existing getter resolves the route tuple against origin-keyed slots (`mapi/stories.ts:550-587`), so those slots do not lag the route (20.3). A second copy of *reported* state buys nothing while a session has one document. A copy of *intent* is needed only from re-seating on (20.6).
- **Two-way URL sync, and re-sending args after every new document.** The first fights the `replace` writes and needs a parser the manager does not have. The second is a reload loop for mount-in-play stories (B7).

Rejected alternatives, each shown wrong or unsafe:

1. **A full external session store with overlaying getters and hook subscriptions for every reader.** `reported`, gates and capabilities are facts about a document; a session seated on a frame that booted earlier never hears `STORY_PREPARED` again for a story that frame already prepared (`pw/PreviewWithSelection.tsx:457-469`), so its args gate never opens.
2. **An external store plus a projector as a "pure refactor".** The manager-api suites initialise one module with `{ store, provider }` and seed the store directly (`manager-api/tests/globals.test.ts:74-105`), so a store in another module's closure is either unreachable or not the owner.
3. **"Impose the session value wherever the mirror differs."** The store holds the last *reported full args*, not user intent, so an unedited story whose default changed in the file would get the old default pushed back and offered for Save (`mapi/stories.ts:1237-1241`; `controls/manager.tsx:44-50`).
4. **Re-arming carried args at `STORY_PREPARED`.** `STORY_PREPARED` is emitted just before the render starts (`pw/PreviewWithSelection.tsx:506-512`, then `:548`). An args update on a mount-in-play story is a remount (`pw/Preview.tsx:370-377`), whose teardown reloads the iframe when the render is still pending after three ticks (`pw/render/StoryRender.ts:457-460`, `:478-508`). By reading. #36971 calls `syncArgs` from its `STORY_PREPARED` handler for the active frame (PR `:2180-2185`), so prototype 15 tests that PR's own pattern too.
5. **A level rule as the only selection sender.** It drops the tracker's leaf guard (`mprev/Preview.tsx:61`; `mapi/stories.ts:1167-1168`, `:1201`) and changes how many `SET_CURRENT_STORY` a document receives, which the preview-side instrumenter counts (`instrumenter/instrumenter.ts:269-275`, `:319-343`).
6. **Binding the route to an arbitrary instance session.** Per-story args persist across navigation because one document serves the canvas; a single-story session would leave every other story's edits behind.
7. **A frame layer in the content overlay cell.** A frame there is outside `#storybook-preview-wrapper`, the main landmark, the viewport chrome and the canvas scroll container (critique; `mprev/Viewport.tsx:350-365`).
8. **Showing a global written with no host document at once.** `getStoryHrefs` reads the URL params, not the session (`mapi/url.ts:253-286`). Stays write-deferred (20.7).
9. **The store slot as the only copy across two documents** (the first draft's re-seat). The incoming document's own `STORY_PREPARED` overwrites the slot, because the reducer spreads the payload into `index[id]` (`mapi/stories.ts:862-878`, `:1237-1241`); leaving it out makes Controls and the URL describe args the visible document does not have.
10. **Bind first, reconcile afterwards.** Posting globals and args at the bind puts the main DOM id on a frame that visibly shows other state, and needs a feed hold of unbounded length. The rule is the reverse: a frame is bindable only after it reports the wanted state (20.6).

### 20.2 The unit of state and where it lives

**The unit.**

| State | Unit | Evidence | At a re-seat (PR 8.9 only) |
| --- | --- | --- | --- |
| Reported state | one document | `pstore/ArgsStore.ts:28-31`; `pstore/GlobalsStore.ts:24-35` | the incoming document's own reports replace it in the slot |
| User globals | one session (document lineage) | one `userGlobals` per document (`pw/Preview.tsx:252-256`) | must be equal in the incoming document before the bind |
| Args | (session, story id) | `pstore/ArgsStore.ts:41-55`: seeded once per story, kept for the document's life | carried from the host session's intent copy |
| Prepared facts (`argTypes`, `parameters`, `initialArgs`) | (session, story id), per document | one emit site, the selected story in story mode (`pw/PreviewWithSelection.tsx:493-512`) | the incoming document's |
| Selection of a bound session | the route | `manager-api/root.tsx:219-238` | unchanged |
| Selection of an unbound session | the `id` prop | `prop §9.1` | — |

"One story" is the special case of a session whose document only ever shows one story (a review cell, a docs embed).

**Three things that were conflated, and the facts that belong to each.**

| Thing | What it is | Lifetime | Holds |
| --- | --- | --- | --- |
| Seat | one iframe element and its registry record (`prop §3`) | the component that renders it | nothing durable |
| Document | what a seat hosts | until reload or unmount | the real args and globals. The registry keeps *record facts* about it |
| Session | the manager-side owner: mirrors a document, holds intent, prepares the next document | route sessions: the manager page. Instance sessions: reference-counted (`prop §9.1`) | adopted state, intent, the seat pointer |

Cardinality: a record hosts at most one session at a time. An instance session has one record for its whole life. A route session has zero or one. A record with no session exists only in the canvas frame layer (20.6) and is *logged*, never silently dropped.

```ts
/** Names a session. Not an instance id and not an address (prop §14 keeps DOM ids as instance ids). */
type SessionKey = 'host' | `ref:${string}` | `instance:${string}`;   // instance: `${ownerId}--${key}`, prop §3

/** Also the whitelist of keys a foreign sender may write (B8). */
type SessionStory = Pick<API_StoryEntry, 'args' | 'initialArgs' | 'argTypes' | 'parameters' | 'prepared'>;

/** A user edit of one story, relative to a baseline. Two forms, because the two carriers differ. */
interface ArgsDelta {
  storyId: StoryId;
  /** buildArgsParam(baseline, args): for `src` and the manager URL. Deep and sparse; URL-safe values only. */
  urlSafe: string;
  /** For UPDATE_STORY_ARGS, which is a shallow spread: the full current value of every top-level key
   *  that differs from the baseline. `undefined` deletes a key. */
  patch: Args;
}

/** Facts about one record's current document. Kept by the registry (pm/frames.ts), per record. */
interface RecordFacts {
  recordId: PreviewInstanceId;
  documentSeq: number;                                  // FrameRecord.document.seq, prop §4.5
  shows: {
    requested?: { storyId: StoryId; viewMode: 'story' | 'docs' };     // boot selection, then the last SET_CURRENT_STORY posted
    acknowledged?: { storyId: StoryId; viewMode: 'story' | 'docs' };  // last CURRENT_STORY_WAS_SET of this document
  };
  preparedHere: Set<StoryId>;                           // opens the args gate (prop §4.4)
  delivered: Set<StoryId>;                              // at most one delivery per (document, story), B7
  // Canvas-layer records only (PR 8.9):
  userGlobals?: Globals;                                // from its SET_GLOBALS and GLOBALS_UPDATED
  args: Map<StoryId, Args>;                             // from its STORY_PREPARED and STORY_ARGS_UPDATED
  phases: Map<number /* renderId */, string>;           // last phase per render
  boot: Map<string, ChannelEvent>;                      // latest SET_GLOBALS; latest sync request per serviceId
  log: ChannelEvent[];                                  // bounded, with pinned entries (20.6)
  outstanding: number;                                  // state commands posted and not yet echoed
}

/** Shared by every session. PreviewInstanceSnapshot (prop §3) extends it with id, ownerId, refId, mode,
 *  tenancy and reported.selection / render / contentSize / play. */
interface PreviewSessionSnapshot {
  key: SessionKey;
  trust: TrustClass;
  retarget: 'select' | 'reload' | 'barrier';            // route sessions: 'select' (prop §6.3)
  selection?: { storyId: StoryId; viewMode: 'story' | 'docs' };   // desired
  /** Adopted. Route sessions: a read view of the origin's store slot. Absent for a ref until PR 2.1. */
  globals?: PreviewGlobalsState;
  stories: Record<StoryId, SessionStory>;
  /** Owner writes no document has confirmed. Route sessions: globals only. `sent` is per (key, document). */
  pending: { globals?: { patch: Globals; sent: Map<string, number> }; args?: Record<StoryId, { patch: Args; revision: number }> };
  seat?: RecordFacts;                                   // a read view of the seated record's facts
  readiness: 'none' | 'created' | 'connected' | 'initialized' | 'error';
  capabilities: PreviewCapability[];
  degraded: Array<{ what: string; reason: DegradedReason }>;
}

interface PreviewSession {
  getSnapshot(): PreviewSessionSnapshot;
  subscribe(listener: () => void): () => void;
  updateArgs(patch: Args, storyId?: StoryId): void;     // same order as PreviewInstance.updateArgs
  resetArgs(argNames?: string[], storyId?: StoryId): void;
  updateGlobals(patch: Globals): void;                  // a ref session: declared keys only; the split stays in api.updateGlobals
  /** The delta of one story against its reported initialArgs, or against `baseline` when given. */
  deltaOf(storyId: StoryId, baseline?: Args): ArgsDelta | undefined;
}

/** Core-internal (B10). Never on the public handle or on fullAPI. */
interface RouteSession extends PreviewSession {
  attachSeat(recordId: PreviewInstanceId): () => void;
}

interface RouteBinding {
  designated(origin: 'host' | `ref:${string}`): RouteSession;
  /** Derived, never stored. */
  bound(): RouteSession | undefined;
  /** Called by the shell's one effect. W2 and the frame-URL job run on a change of (origin, storyId, viewMode);
   *  the SET_CURRENT_STORY emit runs on a change of (origin, storyId) only, under today's guards. */
  sync(route: { refId?: string; storyId: StoryId; viewMode: string }): void;
  /** W1: what a pushed history entry for `target` carries. */
  paramsFor(target: { refId?: string; storyId: StoryId; viewMode: string }): { args?: string; globals?: string };
}
```

**The rules (B1 to B11; R1 to R9 of `prop §19.2` keep their numbers).**

- **B1. One route session per origin, always.** `host`, and one `ref:<id>` per entry of `state.refs`. A *seat* exists only for the host, for `auto-inject` refs and for refs that were visited, as today (`mprev/FramesRenderer.tsx:64-68`, `:82-91`). A lazy ref that was never visited has a session and no frame.
- **B2. One copy of reported state per document lineage.** A route session's adopted state *is* the origin's existing store slot, written by the existing reducers on the global channel (`prop §14`, "Reducers stay on the Channel").

  | Session field | Store slot | Writer |
  | --- | --- | --- |
  | `host.stories[id]` | `index[id]`, `filteredIndex[id]` | `mapi/stories.ts:862-878` |
  | `ref:<id>.stories[id]` | `refs[id].index`, `filteredIndex`, `storyUpdates` | `mapi/stories.ts:880-900` |
  | `host.globals` | `globals`, `userGlobals`, `storyGlobals`, `globalTypes` | `mapi/globals.ts:85-108`, `:136` |
  | `ref:<id>.globals` | the four optional keys on `refs[id]` (`prop §5.3`, flagged) | PR 2.1 |
  | readiness | `previewInitialized`, `refs[id].previewInitialized` | `mapi/stories.ts:1220-1223`, `:1333-1341` |

  An instance session keeps its own external store (`prop §5.5`). One interface, two backends. One existing gap is named: the host has no equivalent of a ref's `storyUpdates` cache, so a host `STORY_PREPARED` that arrives before the manager's index is dropped (`mapi/stories.ts:862-878` writes only when `index[storyId]` exists). A delivery therefore needs both `preparedHere` and a slot entry with `initialArgs`; the gate alone is not enough.
- **B3. Where the rest lives, and how a reducer knows the document.** Intent and bookkeeping live in the `init` closure of the module that owns the concern: globals intent in `mapi/globals.ts` (this is `pendingHostGlobals`, PR 7.3a), the selection key and deliveries in `mapi/stories.ts`, the writers in `mapi/url.ts`. Nothing is added to `state` (`manager-api/tests/globals.test.ts:94-99` compares the whole state).
  - Document identity reaches a reducer as a **manager stamp on the event**, `event.documentSeq`, written beside `instanceId` (`prop §4.3` step 9). Reducers read it from `this`. They read nothing from the registry, so the suites that drive a reducer on a transport-less emitter keep working.
  - An event with no stamp (a test, the websocket, a manager-local emit) counts as "a new document". That keeps `globals.test.ts:74-105` green and makes every rule fall back to today's behaviour.
  - Events from a tentative bump onward (`prop §4.5`) carry the tentative number. On a rollback the registry re-attributes what it recorded under it. Resets (B5) wait for the confirmed bump.
  - A newly registered element is a new document. A re-registered live element is not (`prop §19.3` restores its document state).
- **B4. Adopt within a document.** Every report from a session's current document is adopted and never answered with a push: in-story `useArgs`, the docs Controls block, a story-file HMR rebase (`pstore/ArgsStore.ts:45-54`), a preview-config HMR `SET_GLOBALS` (`pw/Preview.tsx:262-281`). User writes emit as today and state changes on the echo (`mapi/stories.ts:798-813`; `mapi/globals.ts:68-76`). A route session has no pending layer for args; rules 1 to 4 of `prop §5.5` apply to it for globals only.
- **B5. A new document boots from the URL, as today.** The bound seat's `src` takes the manager URL's `args` and `globals` (`mprev/FramesRenderer.tsx:70-91`; `mapi/url.ts:281-286`), and the preview maps and validates them before the first render (`pw/PreviewWithSelection.tsx:452-455`; `pstore/ArgsStore.ts:57-73`). The binding guarantees the URL describes the story being booted (W1). At a confirmed document change of a route seat:
  - **A route seat that is not the bound seat boots with no `args`.** Today every seat's `src` is built from the route's story id and the route's args (`mprev/FramesRenderer.tsx:60`, `:75-79`, `:85-89`), so on a host deep link each `auto-inject` ref boots `id=<host story>&args=<its args>`, and on a ref deep link the hidden host seat boots with the ref story's id and args.
  - **Globals.** `pendingHostGlobals` sends once, as `prop §19.2` specifies, with one amendment: a `SET_GLOBALS` stamped with a document that already sent one is adopted and answered with unanswered pending keys only, never with the stored user globals. By reading, today's re-push (`mapi/globals.ts:133-147`) reverts an edited default of any key the user did *not* change: the manager stores the full globals object as `userGlobals` (`:136`), so after a preview-config HMR that edits any `initialGlobals` value the received object differs from the stored one and the whole old object is sent back, even with no toolbar edit, as long as the stored globals are not empty. For a key the user did change, the preview has already re-applied its own delta (`pstore/GlobalsStore.ts:24-35`) and the two agree. UNVERIFIED at runtime.
  - **Args of every other story of that origin are reset in the slot** (and in `storyUpdates` for a ref), in place. A story with `initialArgs` gets `args = initialArgs`. A story that has `args` but no `initialArgs` (edited only in a docs page) loses its `args` key. `prepared`, `argTypes` and `parameters` are not touched; `addPreparedStories` relies on them when the index is rebuilt (`manager-api/lib/stories.ts:330-349` (review)). The new document does not have those edits (`pstore/ArgsStore.ts:41-45`). Today they stay in the cache; the next visit writes the stale delta into the manager URL and the frame URL while the story renders defaults, and nothing corrects the URL afterwards (`mapi/url.ts:364-373`, `:376`; no `STORY_PREPARED` listener exists in `mapi/url.ts`). By reading.
  - Nothing else is sent. A non-URL-safe edit does not survive a document change, as today.
  - **A re-seat is not a document change in this sense.** The user did nothing that loses state, so nothing is reset (20.6).
- **B6. Args intent is a delta, in two forms.** `deltaOf(storyId)` is computed from the same report pair with the function the URL already uses (`router/utils.ts:47-77`, `:189-194`). `urlSafe` is for `src` and the URL. `patch` is for `UPDATE_STORY_ARGS`: `deepDiff` returns partial nested objects and sparse arrays (`router/utils.ts:55-75`), which the preview applies deeply for URL and HMR deltas (`pstore/ArgsStore.ts:57-65`) but shallowly for `UPDATE_STORY_ARGS` (`:75-84`), so the patch carries whole top-level values, the shape Save already builds (`controls/manager.tsx:44-50`). A story with no `initialArgs` from a `STORY_PREPARED` has no delta. This is an explicit guard and a change from today's writer: with `initialArgs` undefined, `deepDiff` returns the whole args object (`router/utils.ts:47-50`), so today such a story gets all its URL-safe args written.
- **B7. Deliveries into a live document** have three uses: promotion on a seat without `state-replace` (20.6), an instance session's re-arm after a document change (`prop §5.5`, rule 5), and nothing else. Never an ordinary navigation, a canvas remount or a re-seat. A delivery:
  - carries `patch`, filtered per top-level key against the target document's reported `argTypes` (a key without an argType is dropped; a value outside declared `options` is dropped), because `UPDATE_STORY_ARGS` is unvalidated (`pstore/ArgsStore.ts:75-84`);
  - waits for the args gate **and** for idle. Idle is defined as #36971 defines it (PR `:1306`, `:1318-1320`, `:1794-1796`): the last phase of every render of that story in that document is `finished`, `errored` or `aborted`, no state command is outstanding, and nothing about a render was reported for 250 ms. `StoryRender.isPending()` is not a usable gate: it is false in `played`, `completing` and `completed`, and `afterEach`, which is pending, follows in the same cycle (`pw/render/StoryRender.ts:160-164`, `:386-422`). This folds in the `prop §18.5` rule that holds re-armed args while a mount-in-play story plays;
  - has a residual race: the manager sees phases through messages, so a render can become pending again between the observation and the delivery. The worst case is one reload. If the document is replaced before the echo, the delta is dropped and `degraded` records `'rejected'`; it is never re-armed. So the bound is **at most one reload per delivery, and no loop**;
  - gives up after a bound (proposed: 30 s, #36971's `BUSY_TIMEOUT`, PR `:1302`) with `degraded: 'timeout'`. A paused debugger or a play that never returns would otherwise hold it for good;
  - is kept in the URL while outstanding: W2 and W4 write the delivery's `urlSafe` string until the echo or the drop, so a reload in that window boots with it.
  - UNVERIFIED: which phases a preview older than 8.5.0 reports (it has no `STORY_FINISHED`, map). Until prototype 2 says, a foreign session's delivery treats `completed`, `played`, `errored` and `aborted` plus the quiet interval as idle.
- **B8. A foreign sender writes whitelisted keys of validated data.** Today a ref's `STORY_PREPARED` and `DOCS_PREPARED` payloads are spread whole into its index entries and into `storyUpdates` (`mapi/stories.ts:1237-1241`, `:1286-1291`, `:880-900`), and `storyUpdates` is applied after `addRefIds` (`mapi/refs.ts:348-355`). A ref can therefore overwrite `refId`, `importPath`, `type`, `title` and `tags` on its own entries, and the overwrite persists. It is harmless for addressing today only because the bare `refId` target never matches a frame and falls back to the active frame (`pm/index.ts:209-222`). With real targets it would redirect the user's Controls edits. So for a foreign sender, `updateStory`, `storyUpdates` and the instance store of PR 4.1 keep the keys of `SessionStory` only, and `argTypes` and `parameters` pass the plain-data validation of `prop §4.7` rule 2. `argTypes[x].name` is rendered as a React child (map: `code/addons/docs/src/blocks/components/ArgsTable/ArgRow.tsx:119`; no exploit was run).
- **B9. A ref version switch resets that ref's session state.** Today `setRef` spreads the old ref (`mapi/refs.ts:356`), so `storyUpdates` survives `changeRefVersion` (`:201-215`) and one version's args are applied to same-id entries of the next (`:350`, `:354`). `changeRefVersion` clears `storyUpdates` and, with PR 2.1, the ref's globals. Readiness is not reset: it is sticky today and `prop §19.5` keeps it.
- **B10. Route sessions are core-internal.** Every module's `api` object is merged into the one API every addon receives (`manager-api/root.tsx:197-205`). So `mapi/sessions.ts` is not a module with an `api`; `RouteSession`, `RouteBinding`, `attachSeat` and the primary and layer presets are reached through a non-globalised module only. The public hook and frame accept instance sessions and refuse a route session. Trust comes from the registry record at attach, and a mismatch (a host session on a foreign record, or the reverse) is refused in the registry module, not in the facade. This replaces the guarantee of `prop §19.3` ("Because `seat` exists only on this non-exported wrapper…"). UNVERIFIED: that `mprev/` code and manager-api code share one copy of such a module in the built bundle; it is the open point of `prop §4.2`.
- **B11. The frame's own URL is a job of the binding**, not a side effect of the manager URL writer (20.3).

**Prepared data.** `STORY_PREPARED` is authoritative for `args` too: an HMR re-emits it with rebased args and no `STORY_ARGS_UPDATED` (map). A docs-mode document reports `DOCS_PREPARED` and `GLOBALS_UPDATED` only (`pw/PreviewWithSelection.tsx:516-542`); stories embedded in it fill `stories[id].args` only through `STORY_ARGS_UPDATED` (`mapi/stories.ts:1321-1329`), without `initialArgs`.

### 20.3 The route binding

**Definition.** `designated(origin)` is fixed (B1). `bound()` is `getActive` lifted out of the component (`mprev/FramesRenderer.tsx:13-19`): `ref:<refId>` when `refId && refs[refId]`, otherwise `host`, on a story or docs route while the canvas subtree is mounted. That is the precise meaning of "for as long as it is visible". It is computed from `store.getState()`, not stored, so it cannot lag. "Mounted" must use the predicates the layout uses, shared and not copied: `isPagesViewMode` (`manager/components/layout/Layout.tsx:113`), the review-summary test (`ReviewProvider.tsx:129` (review)) and the `Match` pattern at `MainAreaContainer.tsx:89`. A copy that drifts would write the URL while the canvas is unmounted. A custom canvas (`mprev/Preview.tsx:173-174`) counts as a mounted view of `host`.

**URL slots.**

| Slot | While a session is bound | Notes |
| --- | --- | --- |
| `path` | the route. Input, never output | `router/router.tsx:43-67` |
| `args` | the bound session's selected story, story view mode, with reported `initialArgs`: its `urlSafe` delta | host and ref alike (`mapi/url.ts:364-371`) |
| `globals` | the **host** session's user globals diffed against `initialGlobals`, also on a ref route | host-level: `getStoryHrefs` reads it for share links and thumbnails (`mapi/url.ts:284-286`, `:309`) |
| `refGlobals` | not in the first release | `prop §11`, PR 2.2 |
| other keys | addon pass-through, unchanged | `mapi/url.ts:65-73`, `:327-347` |

**URL to session: only when a document boots.** The manager never parses `args` or `globals` (map: `parseArgsParam` exists only in preview-api). They reach a document through `src`, and the session adopts what that document then reports. A value that arrives by in-session navigation is not input: the preview reads neither on `SET_CURRENT_STORY` (`pw/PreviewWithSelection.tsx:285-297`). This is today's behaviour and stays.

**Session to URL: one writer, five triggers.** All writes use `replace`. A write is skipped only when the **complete target** (path, every custom param, hash) equals the current location. Comparing one param is not enough: today every write navigates with all of `customQueryParams`, which is how a param set with `api.setQueryParams` (store only, `mapi/url.ts:327-341`) reaches the manager URL (`:372`, `:396-400`).

| # | Trigger | What is written | Replaces |
| --- | --- | --- | --- |
| W1 | `selectStory` pushes a history entry | `args`: the target's `urlSafe` delta when the target has reported `initialArgs`, otherwise none. `globals`: carried as today; when the current params have none (after a bare navigation), the last string W5 wrote, kept in the `mapi/url.ts` closure. Other custom params are carried as today | `navigateWithQueryParams` re-appending the previous story's `args` (`mapi/stories.ts:453-456`, `:679-681`; `manager-api/lib/url.ts:1-10`) |
| W2 | the shell's effect sees a change of (origin, storyId, viewMode) after mount | story route, target has reported `initialArgs`: its delta. Target not reported: `args` is left untouched. Docs route: `args` is removed | the listener at `mapi/url.ts:376` stays and calls the same writer, so any `SET_CURRENT_STORY` on the channel still recomputes |
| W3 | `STORY_ARGS_UPDATED` from the bound session's seat | same, `requestIdleCallback` with a 1000 ms timeout | `mapi/url.ts:379-391`. Two fixes: a sender guard (today any frame triggers it), and the fallback branch stores its timer (`:385-390` never assigns `handleOrId`) |
| W4 | `STORY_PREPARED` for the bound session's selected story | same. Immediately for a host-trust sender; through W3's debounce for a foreign one | new. Today nothing corrects the URL after the preview's report. The `stories` listeners are registered before `url`'s (`manager-api/root.tsx:182-193`), and `updateStory` writes the slot before its first await (`mapi/stories.ts:862-878`, `:880-900`) |
| W5 | `GLOBALS_UPDATED` from the host session's seat | `globals` | `mapi/url.ts:393-402` with PR 0.2's sender guard |

Details that matter:

- **W1 closes the navigation leak, B5 the mount leak.** With W1 no pushed entry carries another story's args, so a first-visit lazy ref no longer boots with them (its `src` is computed in render from `customQueryParams`, `mprev/FramesRenderer.tsx:82-91`, before the effect that rewrites them, `mprev/Preview.tsx:60-78`). The leak at canvas mount needs no navigation and is closed by the non-bound-seat rule of B5. By reading; UNVERIFIED in a browser. The two `STORY_SPECIFIED` navigations keep carrying params (`mapi/stories.ts:1194`, `:1209`). Review navigation already uses a bare target (map) and is unchanged.
- **W1 applies wherever `selectStory` runs from a route without the canvas**: a sidebar or search click and the jump shortcuts on a settings page, `closeSettings`, `selectFirstStory` (`mapi/stories.ts:644-685`; `mapi/settings.ts:41-51`). The slots still hold the dead document's args there. The story opened first boots with its URL-safe edits; B5 then resets every other story. So which story's edits come back depends on which is opened first, and they come back in part (URL-safe keys only). Declared (difference 14).
- **W1's `globals`.** Today a bare navigation to settings drops `globals` from the URL (`mapi/settings.ts:52-54`), the returning document boots with default globals, and the user's come back only through the `SET_GLOBALS` re-push and its echo (`mapi/globals.ts:141-147`; `mapi/url.ts:393-401`). With the re-attached string the document boots with them in `src`, its `SET_GLOBALS` equals the stored value, and no re-push happens. By reading; declared (difference 14). On the page itself nothing changes: `getStoryHrefs` still sees no `globals` there.
- **W2 never runs at mount**, like today's effect (`mprev/Preview.tsx:58-65`), and never deletes for an unprepared target. Today the writer computes `''` for a target with no report and navigates with `args: null` (`mapi/url.ts:370-373`; `router/utils.ts:189-194`). By reading (review), that also deletes the args a partial-id or first-story deep link carries through a `STORY_SPECIFIED` navigation, while the story has them applied. With W1 no pushed entry carries foreign args, so nothing needs deleting; W4 canonicalises.
- **W2 on a view-mode-only change** (a docs route to the story route of one id) is a new write. Today nothing runs there: the tracker compares `storyId` only (`mprev/Preview.tsx:63`).
- **W4 runs on every `STORY_PREPARED`**, so also on every story-file HMR. Visible while editing: changing a default to the value the user had set removes that arg from the URL at once, and removing an argType drops the user's arg (the preview drops deltas without an argType, `pstore/ArgsStore.ts:57-65`). Today the URL keeps the stale text until the next control edit. A foreign sender goes through the debounce because W4 would otherwise give a ref an immediate URL-write trigger again, after PR 1.4 closes the one at `mapi/url.ts:376`. The content is sanitised either way (`router/utils.ts:85-123`).
- **Docs-edited args.** A story edited in a docs Controls block has `args` but no `initialArgs`, so W1 and W2 write none (B6). Its delta reaches the URL at W4, when the story is prepared in story mode. Today its full URL-safe args are written at the echo. `manager-api/tests/url.test.js:302-333` pins that (`&args=a:1` for a story with no `initialArgs`) and changes.
- **Sender guards and events with no source.** `getEventMetadata` throws for an event with no `source`, in `new URL(undefined)` (`manager-api/lib/events.ts:17-19`; `mapi/refs.ts:72-74`). The guards treat "no source" as "not from a frame" and accept it; the manager's own `SET_CURRENT_STORY` echo is such an event, and `url.test.js:281-333` emits on a bare emitter. Until PR 1.1 the guards rest on the envelope's self-declared `refId` (`manager-api/lib/events.ts:22-26`): a ref cannot pose as the host, but it can pose as another ref. They are advisory between refs until the registry stamp exists.
- **Order of params and hash.** The writer builds path, then params, then hash. Today four sites pass `` `${path}${hash}` `` to `buildNavigationUrl`, which appends `&key=value` after it: `applyQueryParams`, the args writer, the globals writer (`mapi/url.ts:343-345`, `:358-372`, `:394-399`) and `gotoStory` with `scrollTo` (`mapi/stories.ts:679-681`; `manager-api/lib/url.ts:1-10`). `useNavigate` splits on `#` (`router/router.tsx:53-67`), so by reading the params land in the fragment when the hash is not empty. Two facts follow. When the part before `#` equals the current search, `useNavigate` does not navigate; it emits `NAVIGATE_URL` with `#hash&key=value`, which reaches the preview's `scrollToAnchor` (`pw/PreviewWithSelection.tsx:155-158`) and the manager's own handler (`mapi/url.ts:404-406`). And the args writer returns early on docs routes (`:360-362`), so the reachable case is the globals writer on a docs route with a heading anchor; because the hash is read back from `location`, each later write appends the params again. Fixing the order changes which branch `useNavigate` takes: the in-page scroll branch is reached today only when the URL has no custom params, and afterwards whenever they are unchanged. UNVERIFIED at runtime; PR 8.0 pins it.
- **Encoding of a frame URL.** Any seat that is not the route's current story gets `queryParams.args` raw: `inheritArgs` defaults to `isCurrentStory`, which needs the story id and the `refId` to match the route's (`mapi/url.ts:250-251`, `:256`, `:281-283`), and the string is concatenated at `:299` and `:309`. That covers a cold load (index not loaded), the hidden host seat on a ref route, and every `auto-inject` ref seat on a host route. After B5 only the cold load of the bound seat is left. UNVERIFIED: that a crafted manager URL can add preview params this way.
  - The other path is lossy. `parseSerializedParam` splits each pair on every `:` and keeps two parts (`mapi/url.ts:40-50`), so `d:!date(2024-01-01T10:30:00.000Z)` becomes `d:!date(2024-01-01T10`. `buildArgsParam` writes dates with literal colons (`router/utils.ts:151-152`, `:182-183`, `:213`) and the preview needs the closing `)` (`pw/parseArgsParam.ts:79-81`). So on `next` a Date arg survives a cold deep link and is truncated on the warm path (share links, lazy ref frames, a canvas remount). One review confirmed the truncation by evaluating the function body in node.
  - The rule: every `args` and `globals` string placed in a frame URL goes through one encoder that splits each pair on the first `:` only, as the preview does (`pw/parseArgsParam.ts:103-104`). `parseSerializedParam` is fixed first; the cold path is routed through it only after that. UNVERIFIED: how often a Date reaches the URL in practice.

**The frame's own URL (B11).** Today the only emitter of `UPDATE_QUERY_PARAMS` is `api.setQueryParams`, and it emits only when `customQueryParams` changes (`mapi/url.ts:327-340`). At a navigation they change because the pushed URL still carries the previous story's args and the echo rewrites them. W1 removes that difference, so W1 alone would stop the frame's URL from following navigation: `getDerivedStateFromProps` copies the pushed params into state without an emit (`manager-api/root.tsx:226-235`). The same staleness exists on `next` for browser back and forward. The preview merges the payload over its search string, so a param also cannot be removed by omission (`pw/UrlStore.ts:31-46`, `:120-124`): after A (edited) to B the frame URL is `id=b&args=<A's>`, and a self-reload applies A's args to B.

The rule: `binding.sync` owns the frame URL.

- On every (origin, storyId, viewMode) change after mount, and after W3, W4 and W5, the bound seat is sent one `UPDATE_QUERY_PARAMS` built from the route's current custom params, with `args` and `globals` always present (an empty string when absent). It is compared against the last payload sent to that seat's current document, not against store state.
- It is posted after `SET_CURRENT_STORY`, which is today's order (scenario 14 of `prop §19.10`).
- A seat that loses the binding (host to ref, or the reverse) is sent `args: ''` once, so a later self-reload does not apply another story's args.
- Addressing goes through the registry's per-record send (`prop §4.6`). It cannot use `options` in the payload: `Channel.emit` reads `args[0].options` as send options (`channels/main.ts:64-67`), and the preview writes the whole payload into its URL (`pw/UrlStore.ts:120-124`). By reading. Until PR 1.2 the emit is untargeted and reaches the active frame, which is the bound seat; the send to the seat that lost the binding waits for PR 1.2.
- An explicit empty value goes to host-trust seats only until prototype 2 has shown that older refs treat it as "none". On `next` an empty param parses to `{}` (`pw/UrlStore.ts:84-85`; `pw/parseArgsParam.ts:103-105`). For a foreign seat the key is omitted, as today.

**Cases.**

| Case | Today (by reading) | With the binding |
| --- | --- | --- |
| A (edited) to B and back, canvas mounted | args survive in the one document | same final state and URL; the intermediate pushed URL differs |
| Browser back or forward | the popped entry's `args` is ignored and overwritten; the frame URL is not updated | the session wins (W2); the frame URL is updated |
| Cold deep link, manager reload | the route story's URL-safe args and host globals, through `src` | same; W4 settles the text |
| Deep link with a partial id and `args` | the writer deletes `args` before the story is prepared | untouched; W4 settles the text |
| `selectStory` from a route without the canvas (settings close, sidebar click on a page) | args lost; globals re-pushed after a first render with defaults | the first-opened story boots with its URL-safe edits and the user's globals; other stories reset. **Visible change** |
| Open settings, then browser Back | restored from the history entry | same |
| Preview reloads itself | the frame URL holds the last non-empty `args` it was sent, which may be another story's; other stories stale in the cache | the frame URL holds the selected story's delta or an explicit empty; others reset (B5) |
| Story edited only in a docs block, then opened in story mode | its full URL-safe args are written | none until W4, then its delta |
| Story-file HMR | the URL keeps the old text until the next edit | W4 rewrites it at once |
| Docs route | a carried `args` stays in the URL | removed |
| Any pushed entry | carries the previous story's `args` until the echo | carries the target's |

`closeSettings` uses `settings.lastTrackedStoryId`, the bare entry id (`mapi/stories.ts:678`; `mapi/settings.ts:41-51`). After a ref story, `selectStory` looks that id up in the host index and throws "Unknown id or title" unless the host happens to have it (`mapi/stories.ts:688-707`), so the close button does nothing. The binding stores the last bound `(origin, storyId)` beside it; the fix turns an error into a navigation (difference 27).

**How the existing API and hooks read the bound story.** Unchanged code, because of B2.

| API | Change |
| --- | --- |
| `getData`, `getCurrentStoryData`, `getParameters`, `getCurrentParameter`, `isPrepared`, `useArgs`, `useArgTypes`, `useStoryPrepared` | none (`mapi/stories.ts:550-587`; hooks: map) |
| `getGlobals` and siblings, `useGlobals`, `useGlobalTypes` | none for the host; `prop §5.3` for a bound ref (flagged) |
| `updateStoryArgs`, `resetStoryArgs` | the emit gets a real target (PR 0.2). The target comes from `story.refId`, as today (`mapi/stories.ts:798-813`); B8 makes that field manager-written. A closure captured before a route change still addresses its own story |
| `updateGlobals` | `prop §5.3` and `pendingHostGlobals` |
| `getStoryHrefs` | none. The URL params stay the carrier; W1 and W4 make them right earlier |
| `api` captured in `addons.register` (eight sites, `prop §9.3`) | none: the base `api` resolves the route |
| `useParameter`, `manager/container/Panel.tsx` | none required here. `prop §5.4`'s "derive from state" is PR 4.2's item and is amended in 20.10 |
| `SET_CURRENT_STORY`, `STORY_PREPARED`, `STORY_ARGS_UPDATED`, `GLOBALS_UPDATED`, `UPDATE_GLOBALS` on the global channel | unchanged for bound and designated sessions |

**Timing, and why section 14's objection does not apply.** Section 14 rejected "projecting the focused instance into top-level state" because route fields are set in `getDerivedStateFromProps`, so a projection that follows the route lags by a commit. Confirmed (`manager-api/root.tsx:219-238`). Here nothing follows the route: the slots are keyed by origin and story id, and the getter composes the route tuple with a lookup in the same snapshot (`mapi/stories.ts:583-587`). In the render where `state.storyId` is new, `useArgs()` already reads the new story's slot, as today. The memoised-getter decision of section 14 stands.

Order on a host navigation A to B:

1. `selectStory` sets `lastTrackedStoryId` and pushes `?path=/story/b&args=<B's delta or none>&globals=…` (W1).
2. `getDerivedStateFromProps` sets the route fields and `customQueryParams`.
3. Render: no seat `src` changes.
4. The shell's passive effect calls `binding.sync(route)`: W2 (skipped in the common case), then `SET_CURRENT_STORY` exactly when it is emitted today plus the one new case of 20.4, then the frame-URL job.
5. The preview reports `CURRENT_STORY_WAS_SET`, `STORY_CHANGED`, `STORY_PREPARED` (reducer, then W4), `GLOBALS_UPDATED` (reducer, then W5).

**Notification is unchanged, including a gap that exists on `next`.** A host args echo mutates `index` in place and sets the same references (`mapi/stories.ts:862-878`), and `shouldComponentUpdate` sees no change (`manager-api/root.tsx:240-244`). The provider commits only when the idle URL write changes `customQueryParams`. Resolved by reading (review): no other manager listener of `STORY_ARGS_UPDATED` commits the provider (the three listeners are `mapi/url.ts:379`, `mapi/stories.ts:1322` and `shared/checklist-store/checklistData.tsx:418`), and a replace to an identical URL changes no state (`root.tsx:220-237`). So after a non-URL-safe edit, or a Reset that only undoes such edits, nothing commits. The symptom to look for: `ArgControl` copies its stale `arg` prop on blur (`code/addons/docs/src/blocks/components/ArgsTable/ArgControl.tsx:58-66`), and `hasUpdatedArgs` is not recomputed (`controls/components/ControlsPanel.tsx:103-106`). UNVERIFIED at runtime whether another commit source hides it. PR 8.0 pins it; PR 8.7 is the fix.

### 20.4 Selection and retarget

- **The story id is a prop for an unbound `<Story>`** and calls `setStory` (`prop §9.1`). **For a bound `<Story>` the selection is the route.** The canvas renders one view per seat with `binding.designated(origin)` and passes no id. An inactive seat's session keeps its selection, which is what a hidden frame does today.
- **One emitter stays in the shell.** Rejection 3 of `prop §19.1` stands for the emit site: `binding.sync` is called from the one effect at `mprev/Preview.tsx:60-78`, also under a custom canvas, and it emits `api.emit(SET_CURRENT_STORY, { storyId, viewMode, options: { target } })` with today's payload. What 19.1 bundled into that emit is split:

  | Job | Today | Here |
  | --- | --- | --- |
  | Tell the frame | the effect, keyed on `storyId` alone, seeded at mount | the same effect, keyed on (origin, storyId), seeded at mount |
  | Recompute URL `args` | the emit's local echo (`channels/main.ts:69-74`; `mapi/url.ts:376`) | W2, called directly; the echo listener stays as a second caller |
  | Keep the frame's own URL current | a by-product of the echo's `setQueryParams` | the frame-URL job (B11) |
  | Not send what a booting document already selects | the message is lost by accident (`prop §19.5`) | the boot-selection rule of `prop §19.2`, unchanged |

- **The key is recorded only while the entry is resolved.** Today `previousStoryId` is updated only inside `entry && viewMode` (`mprev/Preview.tsx:61-67`). The (origin, storyId) key keeps that, or a late-resolving entry would change the emit count on deep links.
- **Emit counts do not change**, with two exceptions.
  - Host `a--b` to a loaded ref's `a--b` now emits. Today it does not (`mprev/Preview.tsx:63`); `prop §19.11` kept that as a quirk. Sessions are keyed by origin, so the key is too. (Built in the prototype: `previousSelection = { storyId, refId }`.)
  - At a re-seat (PR 8.9) the selection is delivered to manager listeners and not posted (20.6).
- Host A to ref B to host A still emits on the return (scenario 3 of `prop §19.10`). That send is not free to drop: every `SET_CURRENT_STORY` after a document's first makes the preview-side instrumenter trash non-retained state and sync an empty log (`instrumenter/instrumenter.ts:269-275`, `:319-343`). The count is preview-visible behaviour.
- **Guards kept:** `entry && viewMode` (the leaf guard, `mprev/Preview.tsx:61`), and the `isLeaf` test before the `STORY_SPECIFIED` handler's own emit (`mapi/stories.ts:1167-1168`, `:1201-1206`). A comparison of what a record shows against the desired selection is used in two places only: the boot-selection filter (`shows.requested`) and bindability (`shows.acknowledged`, 20.6).
- **Retarget without reload** is the plain `SET_CURRENT_STORY` for every route session (`retarget: 'select'`): no token, no quarantine, never a `src` change (`prop §6.3`). `reload` and `barrier` are the instance policies. This is the real difference between "the canvas" and "an instance": settings on one class, not two components.
- **Story and docs in one document.** One session, one seat. The preview picks the render class from the entry type (`pw/PreviewWithSelection.tsx:377-378`, `:403-427`). An arg edited in a docs page is adopted into `stories[id].args` and applies in story mode in the same document, as today.
- **A selection before init** takes the preview's already-selected branch and skips the URL's args (`pw/PreviewWithSelection.tsx:193-196` against `:219-225`). The boot-selection rule keeps a deep link's args.

### 20.5 Refs: the same, and where not

> **Prototype status.**
>
> - No `features.experimentalRefGlobals` exists. A ref's globals are neither "entirely the host's" nor dropped: the built rule is in 5.3 (the host is the single writer; the shown ref gets the user's picks for keys it declares). The URL sender guard is built.
> - Row 10: Save is off for a ref story (the Save bar is hidden; `saveStory` and `createStory` throw). The docgen query is not turned off for refs. Its gate is tracked per ref instead (`trackDocgenGate`, `useStoryDocgenGateReady`).

A composed ref story is a view of `binding.designated('ref:<id>')`: the same class, the same binding rule, the same writer for `args`, the same adopt and reset rules, the same plain retarget. Old and cross-origin refs need nothing new: every command used is in the baseline set a 7.6.18 preview listens to (map).

**Removed by this work.**

| Difference today | Evidence | With sessions |
| --- | --- | --- |
| A first-visit ref frame can boot with the previous story's args | `mprev/FramesRenderer.tsx:82-91`; `mapi/stories.ts:453-456` (by reading) | W1 |
| Every seat boots with the route story's args at canvas mount | `mprev/FramesRenderer.tsx:60`, `:70-91` | B5 |
| A ref's `GLOBALS_UPDATED` rewrites the host `globals` param; a ref's `SET_GLOBALS` re-pushes host globals | `mapi/url.ts:393-402`; `mapi/globals.ts:129-149` | W5 and PR 0.2 |
| Any frame's `STORY_ARGS_UPDATED` triggers the URL writer | `mapi/url.ts:379-391` | W3's sender guard |
| Args writes use a bare `refId` target and arrive by fallback | `mapi/stories.ts:798-813`; `pm/index.ts:209-222` | PR 0.2 |
| No retarget between a host and a ref story with one id | `mprev/Preview.tsx:63` | the (origin, storyId) key. Built in the prototype as a `{ storyId, refId }` comparison |
| A host `STORY_SPECIFIED` can navigate the manager away from a ref story | below | the guard of PR 8.1 |
| The close button of settings does nothing after a ref story | `mapi/settings.ts:41-51`; `mapi/stories.ts:688-707` | PR 8.1 |
| Ref story updates survive a version switch | `mapi/refs.ts:201-215`, `:356` | B9 |
| A ref can overwrite `refId`, `importPath` and `type` on its entries; its `argTypes` are stored unvalidated | `mapi/stories.ts:1237-1241`, `:880-900` | B8 |

The `STORY_SPECIFIED` row is an existing defect, not one this design avoids by accident. On a ref route the hidden host seat boots on the ref's story id (`mprev/FramesRenderer.tsx:75-79`). The preview resolves a specifier with no exact match to the first entry whose id starts with it (`pstore/StoryIndexStore.ts:35-39`). So on a ref route `x--y`, a host that has `x--y-z` emits `STORY_SPECIFIED` for that story (`pw/PreviewWithSelection.tsx:203-223`); on the manager side `isLeaf` is computed against the host index and is false (`mapi/stories.ts:1167-1168`), and the handler navigates away (`:1207-1210`).

**Not the same under any design.** "Exactly the same" is false; the accurate statement is "one owner type and one binding, with a trust and capability profile".

| # | Where | Difference |
| --- | --- | --- |
| 1 | Trust | foreign parse options; whitelisted keys and validated `globalTypes`, `argTypes`, `parameters`; no ref shortcuts; hash-only `NAVIGATE_URL`; no `services:*` or `UNIVERSAL_STORE:*`; the role gate (`prop §4.7`) |
| 2 | URL | a ref session syncs selection and `args` only. Its globals have no slot, so "synced to the URL while visible" is half true for a ref, and a manager reload loses them. W4 from a ref is debounced. An explicit empty param is not sent to it until prototype 2 passes |
| 3 | Globals | the toolbar on a ref route is not owned by the bound session. Args, facts and selection come from the bound session; globals follow `prop §5.3`: per-key ownership with host fallback behind `features.experimentalRefGlobals`, and entirely the host's with the flag off (`mapi/globals.ts:68-76`, `:118-125`). The URL `globals` slot is always the host's |
| 4 | Obedience | a dev-mode ref accepts commands only from its own origin or a loopback manager, while its reports are accepted (map: `pm/index.ts:316-331`). It ends `not-writable` |
| 5 | Version | 7.6.18 and 8.0.0 throw on `UPDATE_GLOBALS` and `UPDATE_STORY_ARGS` before init; before 8.3.0 `GLOBALS_UPDATED` is only a write echo, without `userGlobals` or `storyGlobals`; no `STORY_FINISHED` before 8.5.0 (map, release tags). The session defaults `userGlobals = globals`, `storyGlobals = {}` |
| 6 | Deliveries (B7) | baseline commands only, never before the gates, and with the weaker idle definition. A ref that sends no `STORY_PREPARED` never opens the args gate: adopt only, `degraded: 'legacy-preview'` |
| 7 | Seat | bound to its origin; keeps the DOM id `storybook-ref-<id>` and a title equal to it (`prop §19.7`). A ref seat is never re-seated and cannot seat a host session |
| 8 | Lifecycle | index type, auth, index error, lazy mounting, version switch. A ref behind login has a session with `readiness: 'none'` for as long as it takes |
| 9 | Reports acted on | `STORY_SPECIFIED` (`mapi/stories.ts:1160`), `STORY_CHANGED` with `setOptions` (`:1228`), `STORY_PREPARED` with `setOptions` (`:1243`) and sibling preload (`:1258-1261`) stay host-only |
| 10 | Host-only facilities | statuses, the debugger, open in editor, Save from UI, the docgen service. Today the Save bar shows for a ref story in dev and `saveStory` sends the ref entry's `csfId` and `importPath` to the host server (`controls/components/ControlsPanel.tsx:108-114`; `controls/manager.tsx:31-54`); the docgen id is the bare component id (`ControlsPanel.tsx:224`). The guards ship standalone (PR 8.1), keyed on the route's `refId`, and are a visible change (difference 25) |
| 11 | Custom canvas | no ref frame is rendered (`mprev/Preview.tsx:173-174`); the ref session exists with no seat |
| 12 | Docs mode | one ref document holds many stories and reports none of them per story |

**Authority.** By reading, the inversion removes more foreign authority than it adds (W3 and W5 guards, the `STORY_SPECIFIED` guard, B8, B9). Three new paths were found by review and are closed in the design: promotion of globals from a foreign instance (20.6), session resolution from a field a ref could write (B8), and W4 as an unthrottled trigger (20.3). `SHARED_STATE_*` and `SELECT_STORY` authority for refs is unchanged from `prop §4.3`.

### 20.6 Moving the binding

**The role.** `hostPrimary` of R1 is the record `designated('host')` is seated on; `activePrimary` is the record `bound()` is seated on. Both are derived. Two moves exist, and they are different work.

| Move | What moves | Document | Delivered by |
| --- | --- | --- | --- |
| **Promotion** ("open this `<Story>` in the canvas") | the promoted story's args, and its user globals only on request | the canvas's own document; none is created when the canvas is mounted | PR 8.8 |
| **Re-seating** (a frame that already shows what the route wants becomes the canvas) | the host route session's seat pointer | reused | PR 8.9, with the pool as its caller |

#### Promotion

> **Prototype status.** Built, under another name and with other rules.
>
> - API: the `<Story>` prop `experimental_openInCanvas` and `StoryHandle.experimental_openInCanvas(options?: { globals?: boolean })`, implemented by `openStoryInCanvas` (`manager/components/story/openInCanvas.ts`). There is no feature flag and no `unsupported` result.
> - Globals are copied by default (`options?.globals !== false`). That contradicts "Proposed: none" in open question 7. They are never taken from a ref instance.
> - Mechanism: `setQueryParams({ args, globals })`, then `selectStory`, then the args and globals the canvas still lacks after `STORY_PREPARED` and `GLOBALS_UPDATED`, bounded by 15 seconds. There is no `state-replace` path and no B7 gate (20.1 note).
> - A pooled host instance also offers its frame to the canvas (19.14).

`experimental_promoteToCanvas(instance, { globals?: boolean })`. It resolves `unsupported` unless `features.experimentalRouteBinding` is on: with the flag off, `selectStory` re-appends the previous custom params and the echo rewrites `args` from the slot, so the pushed delta would not survive.

1. Read the instance session's state for the story.
2. `selectStory(storyId)` with the instance's `urlSafe` delta as the pushed `args` (W1's input is overridden once).
3. Make the origin's route session report the same args, by the first path that applies:

   | Canvas state | Path |
   | --- | --- |
   | Unmounted (the promoter is a page) | the new document boots from the URL (B5): mapped, validated, before the first render. URL-safe part only |
   | Mounted, seat has `state-replace` (`prop §6.2`) | the selection carries the instance's args as `state.args`, a replace, applied before the render |
   | Mounted, baseline | plain `SET_CURRENT_STORY`, then one delivery under B7 |

   On the baseline path the patch is computed at delivery time against what the canvas document reported for that story: every top-level key whose value differs gets the instance's value, and a key the instance does not have gets `undefined`. So the result is the instance's state, not a union with edits the canvas document already held for that story.
4. The route session changes only by its own document's report (B4). The manager never writes the host slot itself, so there is no combine logic to drift from the preview's, and other stories' args in that document are untouched.
5. While the delivery is outstanding, W2 and W4 keep its `urlSafe` string in the URL (B7). Otherwise W4 would rewrite the URL to the canvas document's own args at `STORY_PREPARED` and a reload in that window would lose the promoted state.

Globals are not copied by default: a `globals` prop on an embed is authoring intent, and copying it would replace the user's toolbar globals for every story (critique). With `{ globals: true }`:

- a host-trust instance's user-globals delta goes through `api.updateGlobals`;
- **a foreign-trust instance is refused.** Its values are chosen by a foreign frame and are not validated (`pstore/GlobalsStore.ts:61-69` filters keys only); through `api.updateGlobals` they would be posted to the host frame (`mapi/globals.ts:68-76`), enter `pendingHostGlobals` and reach the host URL. Today a ref's `SET_GLOBALS` and `GLOBALS_UPDATED` are dropped for the host (`mapi/globals.ts:118-125`, `:137-139`), and rejection 6 of `prop §19.1` forbids seeding host globals from an instance.

#### Re-seating: what it takes

> **Prototype status.** A re-seat is built, in a simpler form than this subsection designs. 19.14 describes it. Differences, by paragraph below:
>
> - **The layer record.** There is no `canvas-layer` kind, no `logged` routing, no `storybook-canvas-<n>` id, no `documentSeq` or `via: 'replay'` stamp, and no `play-control` grant. A frame that waits for the canvas is an ordinary `instance` record.
> - **The frame layer and the DOM contract.** There is no `features.experimentalMovableCanvas`. React still renders the host iframe under `Zoom.IFrame`. A warm frame is re-parented with `moveBefore` into the place of React's iframe, so "frames are never re-parented" does not describe it. At mount the swap runs in a layout effect; on navigation it runs from the shell's passive effect. A pooled `<Story>` frame from any surface, a page included, can become the canvas. Waiting frames sit in a parking element on `document.body`, not in the preview wrapper.
> - **The intent copy, bindable, convergence.** There is no intent copy; `mapi/stories.ts` is unchanged. Bindable is `canWait` plus `isBindable` (19.14). Convergence of a pooled frame does patch with `UPDATE_STORY_ARGS`, `RESET_STORY_ARGS` and `UPDATE_GLOBALS` (5.5).
> - **The procedure.** Steps 5 (outbox triage), 7 (the frame-URL job) and 8 (services hand-over) do not exist. The replay has no pinned entries: when the log overflows the frame is not adoptable. `SET_GLOBALS` is replayed in one case (19.14).
> - **The losing seat.** With the default switches the previous canvas frame is unregistered and removed. It is parked only with `CANVAS_KEEPS_ITS_FRAME` on.
> - **R9 and its preconditions.** Both preconditions are built for the frames concerned: senders are resolved by window, and an instance frame's instrumenter keeps its state to itself.
> - **Resources.** Pool frames are capped by `maxFrames` and `maxParked` per surface. A frame handed to the canvas leaves the pool and frees its place. Frames that wait for the canvas are capped separately by `MAX_SPARE_CANVAS_FRAMES`.

The draft treated a re-seat as a pointer move with a replay. Three findings changed that, all by reading.

- **Args.** Each document seeds and keeps its own per-story args (`pstore/ArgsStore.ts:28-55`). A story the incoming document already prepared is not prepared again, and a story it prepares later reports that document's own args (`pw/PreviewWithSelection.tsx:458-469`, `:506-512`), which the reducer spreads into the slot. #36971 keeps two copies for this: a pool-level `storyArgs` map and per-frame `args` (PR `:1402-1403`, `:1480-1481`, `:2180-2191`).
- **Globals.** A warm frame holds its own user globals. #36971's `shows()` requires the frame's globals to equal the manager's before it activates without posting (PR `:1768-1775`), and tracks them per frame (PR `:2176-2179`).
- **The selection emit.** The shell's `api.emit(SET_CURRENT_STORY)` is untargeted for a host story, and `Channel.emit` hands it to the transport, which posts it to the default recipient (`channels/main.ts:62-74`; `pm/index.ts:202-244`). Posted to a frame that already shows the story, it re-runs `renderSelection`, and the instrumenter empties its log unless this is that document's first selection (`instrumenter/instrumenter.ts:269-275`, `:319-343`). #36971 skips the emit and calls `channel.receive` instead (PR `:2498-2514` (review)).

**The rule: converge first, then bind.** A warm frame is brought to the wanted state while it is not the canvas. The bind posts nothing.

**The layer record.** A third preset, beside the canvas seat and the instance:

| Preset | kind | trust | mode | routing | Session |
| --- | --- | --- | --- | --- | --- |
| Canvas layer seat | `canvas-layer` (new) | host | live | `main` while it is `hostPrimary`; otherwise `logged` | the host route session while bound; none otherwise |

- `logged` means: events are recorded in that record's facts and bounded log (20.2) and delivered to no channel. This keeps the safeguard of rejection 7 of `prop §19.1`: a host-trust canvas record is never silently dropped.
- A layer record is never granted `play-control`. `prop §18.4` grants it to every scoped live record, independently of autoplay; a layer record would then keep reporting `STORY_PLAY_STATE_CHANGED` after it became the canvas, which 18.4 excludes for the canvas. The grant rule becomes "kind `instance`, mode `live`".
- A record that seats an instance session is kind `instance` and is not re-seated in PR 8.9. Whether a pool frame can serve a docs slot and the view in turn is a PR 8.10 question (20.13).
- Record ids are `storybook-canvas-<n>` (a reserved prefix, added to the rule of `prop §3`). The DOM id is the role address and is written only on the holder.
- **Stamps.** While a record holds the host role, its fed events are stamped `instanceId: 'storybook-preview-iframe'`, the role id, and the record id travels in a separate field. `prop §5.2` moves the Interactions lifecycle to "`this.instanceId` against the active primary"; a stamp that changed at every re-seat would break every consumer that compares it. Replayed events get the same stamps plus `source` (the record's `sourceUrl`) and `via: 'replay'`. Without `source`, every reducer that calls `getEventMetadata` throws (`manager-api/lib/events.ts:17-19`).
- The log stores events after the inbound steps of `prop §4.3` (origin, parse by trust, stamps, bus hygiene, role gate), never raw messages. The replay path is host-trust only and asserts it.

**The frame layer and the DOM contract.** Kept exactly: `#storybook-preview-iframe` on one iframe, `#storybook-preview-wrapper`, `#storybook-preview-region`, `data-is-storybook`, `data-is-loaded`.

- The `frame` slot of `Viewport` renders *in place of* the host iframe. `prop §19.3` defines it so, and #36971 uses it so (`{frame ?? <IFrame/>}`, PR `:2549-2571`, passed only for the active frame id, `:2473-2481`). So the layer cannot sit beside a React-written host seat in that slot. **Decision: with `features.experimentalMovableCanvas` on, the host seat is a layer seat from its first render**, and the layer is what the slot holds. With the flag off nothing changes. The alternative, a second slot beside a React-written host element, keeps two writers of `data-is-storybook` on that element (`ZoomIFrame.tsx:28-30` is the other), which is what rejection 2 of `prop §19.1` was about.
- The layer renders its frames as an append-only keyed list at the place the host iframe has today, with no extra element, so the ancestor chain is unchanged (`mprev/Viewport.tsx:350-365`). Frames are never re-parented or reordered.
- A layer frame is not under `Zoom.IFrame`. That component renders a fragment and the canvas always passes `scale={1}` (`ZoomIFrame.tsx:61-64`; `mprev/Viewport.tsx:357-365`), but it has two live effects, and both must be replaced: the render-phase attribute flip (`:28-30`), and `shouldComponentUpdate`, which stops React from patching the iframe and lets only a `src` change through (`:32-35`). So a layer frame's element is never re-rendered by React, its JSX carries no `id`, `title` or `data-is-storybook`, and its `src` is written once: a `src` change is a new record.
- **The writer** has two inputs and a fixed phase. `id` and `title` follow `hostPrimary`. `data-is-storybook` is written only on that element and its value follows `activePrimary`: on a ref route the id stays on the hidden host seat with the value `false`, as today, because `updateGlobals` and `services:*` still address it by the main id (`mapi/globals.ts:68-76`; `pm/index.ts:205-222`). It runs in a layout effect of the layer, the place of `claimDefaultRecipient`, never from the shell's passive effect: on a ref to host switch the ref frame flips to `false` in the render phase, and a writer that ran after paint would leave one frame in which every iframe is `display: none` (`mprev/FramesRenderer.tsx:44-51`). It unsets on the old element and sets on the new one in one synchronous block, so two elements never carry the id (`pm/index.ts:209-220` posts to every match).
- **Unbound layer frames keep layout.** They carry no `data-is-storybook`, so the global CSS does not apply; an inline style hides them at the canvas size (`visibility: hidden`, taken out of flow), as #36971 does (PR `:1332-1337`). `data-is-storybook="false"` would make them `display: none` and a warm frame would run its play against a zero-size document. On a ref route the whole host `Viewport` is `display: none` (`mprev/Viewport.tsx:26`), so no layer frame has layout there. A record whose shown story rendered without layout is not bindable; it is re-shown first. UNVERIFIED: timer and `requestAnimationFrame` throttling in hidden same-origin frames (`prop §8`).
- The layer dies with the canvas, as frames do today. `keepMain` is not adopted (rejection 5 of 19.1).
- A frame rendered on a page, or anywhere outside the host seat's `Viewport`, cannot be re-seated. It is promoted by state. UNVERIFIED: that remove-and-insert reloads an iframe, and what `Node.moveBefore` does on the supported browsers; React 18.3.1 has no `moveBefore` (map).

**The intent copy.** From PR 8.9 the host route session keeps, in the `mapi/stories.ts` closure, `intent: Map<StoryId, { args; initialArgs }>`: the last adopted report per story from a *fed* document. It is the same value as the slot while one document serves the session, so it costs nothing before a re-seat. It is what a new seat is converged to, and it is not overwritten when a different document reports the story for the first time. B5 clears it for other stories at a confirmed reload of the bound document, like the slot.

**Bindable.** A layer record can take the binding for a desired selection only when all of this holds. Each line answers a failure a review found.

- Its link is `connected`, its document phase `settled` and not tentative, its readiness `initialized`, and no failure event was logged for the selection.
- `shows.acknowledged` equals the desired story and view mode, and `shows.requested` equals `shows.acknowledged`. "Last sent" alone is not "displays": between a posted selection and its acknowledgement the document still shows the previous story (`pw/PreviewWithSelection.tsx:285-297`).
- Its reported `userGlobals` equal the host session's.
- Its reported args for the story equal the host session's intent for it, or the session has no intent for that story.
- Every render of the story there is in an ended phase, the quiet interval has passed, and the render had layout.
- Its boot contract is the canvas's: no `embed`, no `freeze`, default autoplay, no `previewState=await`. Autoplay is read from the URL when a render is constructed (`pw/PreviewWithSelection.tsx:411`), so a frame that rested cannot be made to play by a same-story selection; #36971 refuses the same case (`lacksPlay`, PR `:1778-1787`).
- No state command is outstanding on the seat that would lose the binding. Otherwise its echo would arrive after the move and be lost.

If no record is bindable, nothing is re-seated and the bound seat is retargeted with a plain `SET_CURRENT_STORY`, as today.

**Convergence, while unbound.** The pool (the caller) shows a story in a warm seat with `SET_CURRENT_STORY` carrying `state: { args, globals }` (`state-replace`, PR 5.3): the session's intent for that story as a replace, and the host user globals. This is #36971's `show()` (PR `:1975-1981` (review)). A warm seat whose facts stop matching (the user edited the story or a global elsewhere) is shown again the same way. Nothing is patched with `UPDATE_STORY_ARGS` or `UPDATE_GLOBALS`, so B7 and rejection 4 do not apply to a re-seat. PR 8.9 therefore depends on PR 5.3; layer seats are host previews of the manager's own build, so the capability is always there once it exists.

**The procedure.** Navigation to B on a host route, with warm seat Y bindable for B and X bound.

| Step | When | What | Delivery ledger |
| --- | --- | --- | --- |
| 0 | before, asynchronously | Y converges; its reports go to its facts and log | Y receives `SET_CURRENT_STORY` with state |
| 1 | render of the route commit | nothing; no `src` changes | — |
| 2 | layout effect of the layer | decide: pick the bindable record. The decision must exist by now, so it is not made in `binding.sync` | — |
| 3 | same effect | Y is held (its events queue), X becomes `logged`; the seat pointer and both registry claims move to Y | — |
| 4 | same effect, one synchronous block | the writer moves `id`, `title`, `data-is-storybook`, `data-is-loaded` and the hidden style. If focus was on X's iframe element, it moves to Y's | — |
| 5 | same effect | outbox entries of X for the role or untargeted: story-addressed commands (`UPDATE_STORY_ARGS`, `RESET_STORY_ARGS`, `FORCE_REMOUNT`, `PLAY_STORY`, instrumenter events), `SET_CURRENT_STORY` and `UPDATE_QUERY_PARAMS` are dropped; document-independent entries move to Y. A one-shot token names this selection | — |
| 6 | the shell's passive effect (`binding.sync`) | W2. The selection matches the token, so it is delivered with `Channel.receive` (`channels/main.ts:133-135`) and not posted. This is the one case where the manager's `SET_CURRENT_STORY` is not posted | zero `SET_CURRENT_STORY` to X or Y |
| 7 | same effect | the frame-URL job: Y gets the full current params with explicit `args` and `globals`; X gets `args: ''` and `globals: ''` | one `UPDATE_QUERY_PARAMS` each |
| 8 | same effect | services: Y's retained sync request per service is answered, and the manager hub sends its own sync request to Y | per service |
| 9 | one macrotask later, after panels subscribed | `globalTypes` are installed from Y's latest `SET_GLOBALS` if they differ (a `setState`, not an event). The Interactions render tracker is reset. Then the replay through `Channel.receive`, in order: `CURRENT_STORY_WAS_SET`, a synthetic `STORY_CHANGED`, Y's own `STORY_PREPARED` or `DOCS_PREPARED`, Y's own last `GLOBALS_UPDATED`, the pinned log, the events queued since step 3 | — |
| 10 | after the replay | Y is fed | — |

Notes on the steps:

- **Step 6 against scenario 3.** Host A to ref to host A must still post one `SET_CURRENT_STORY` to the host seat although it already shows A (20.4). That is not a re-seat and has no token. A general "the seat already shows it" filter cannot replace the token.
- **Step 8.** A sync request carries the frontier at emit time, and the hub replies only when it dominates that vector (`shared/open-service/service-transport.ts:198-219`, `:231-251`), so answering a stale request can be a silent no-op; hence the hub's own request. The retained request is kept outside the selection log, since it precedes any selection (#36971's `unheard` map, PR `:1399-1401`, `:2152-2160`). Results and errors of correlated requests in flight from X are let through by `callId` for a bounded time and then rejected: an acknowledged command has no other timeout (`service-transport.ts:511-522`, `:495-509`, `:553-577`).
- **Step 9, what is replayed.** The events are Y's own reports, not events built from the session; since Y converged they describe the same state, and "reported is what the document says" (B4) holds. Never `STORY_SPECIFIED`, which can navigate the manager (`mapi/stories.ts:1201-1210`), and never Y's `SET_GLOBALS` as an event: its handler writes `globals`, `userGlobals` and `globalTypes` together and may re-push (`mapi/globals.ts:129-149`). A `STORY_SPECIFIED` from a later reload of Y is fed, under the handler's guards.
- **Step 9, pins.** The log is bounded (#36971 keeps 2000 events and pins four lifecycle types, PR `:1310-1317`, `:2219-2227`). Pinned here regardless of the bound: the last `STORY_FINISHED` and `STORY_RENDERED`, the last phase event per render, the instrumenter's last `SYNC` and every `CALL` it references, and addon result events after the last `rendering`. Reasons: the Controls docgen gate opens on `STORY_FINISHED` by default, on `STORY_PREPARED` only with the `DOCGEN_STORY_PREPARED` global, and only in development with the docgen service on (`controls/components/ControlsPanel.tsx:187-211`, `:213-233`); a11y reports on `STORY_FINISHED` (`code/addons/a11y/src/components/A11yContext.tsx:314-316`); layout options are applied on `STORY_CHANGED` (`mapi/stories.ts:1225-1235`).
- **Step 9, the Interactions tracker.** It drops a same-story phase whose `renderId` is lower than the last it saw (`ct/renderLifecycle.ts:52-61`), and `renderId` is `Date.now()` at construction (`pw/render/StoryRender.ts:94`). A seat whose render is older than the last render the manager heard for that story would be ignored. `resetRenderLifecycle` exists (`ct/renderLifecycle.ts:132-137`). UNVERIFIED: how core triggers it without naming the addon (a new core event, or its existing reaction to a story change); part of prototype 12.
- **Replayed and synthetic events do not run pending bookkeeping.** By `prop §19.2`, any `!ref` `GLOBALS_UPDATED` removes every key marked sent. The mark is therefore kept per (key, document), as `prop §5.5` rule 1 already does for instances, and events tagged `via: 'replay'` clear nothing.
- **Re-seat with a retarget is not in PR 8.9.** If no warm seat has acknowledged the selection, the bound seat is retargeted as today. Moving the id to a frame that is still switching would show a third story, and removing it first (what #36971 does at `leave()`, PR `:1523-1537`) leaves an interval with no holder. The rule for PR 8.10: the old seat keeps the contract and stays visible until the new seat has acknowledged; then steps 3 to 10 run.

**The losing seat.** It has no session. Its routing is `logged`. A play running in it is left alone and the record is not idle until it ends; a render paused by the debugger never ends, so the pool evicts that record (a new document) instead of retargeting it. Its own URL is cleared at step 7. It is not addressed by the main id any more. It may be shown again, converged and bound like any warm seat. A `STORY_FINISHED` it emits after the move is logged and not fed, so statuses for the story it was playing are not updated; today a navigation mid-play aborts that render as well.

**After a re-seat.** The bound seat's own retargets are plain `SET_CURRENT_STORY` when its document's last report for the target story equals the session's intent, or the session has none. Otherwise the selection carries `state.args` and uses the barrier of `prop §6.3`. That is a change to canvas retargets, behind the flag (difference 34). An in-place reload of the bound seat boots from its own URL, which step 7 and the frame-URL job keep current; B5 then applies.

**R9's five items, and a sixth.**

| R9 item (`prop §19.2`) | Answer |
| --- | --- |
| 1. An imperative writer of `id`, `title`, `data-is-storybook`, or an element outside `Zoom.IFrame` | Both, for layer seats, with the flag on: one writer with two inputs, in a layout effect. Ref seats, and the host seat with the flag off, keep React as the writer (R6) |
| 2. A record id distinct from the role address | Yes, with the stamp rule above. `storybook-preview-iframe` and `storybook_internal` resolve to the holder. PR 1.2's kill switch is gone by then (removed one minor after PR 7.2, `prop §19.9`), so nothing falls back to DOM id matching for a registered record |
| 3. A `held` mode with a filtered replay | Not a mode. A routing value `logged` with record facts and a pinned log, a hold of one macrotask at the bind, and the ordered replay of step 9 |
| 4. An idle gate | Part of bindability. Nothing is sent at the bind, so nothing can tear a render down |
| 5. Revoking a `play-control` grant | Not needed: a layer record is never granted it |
| 6. (new) Manager-to-preview state | **Not solved.** State that earlier commands established in the old document and that has no level in the manager is not replayed: an addon's untargeted events (`prop §4.4`, accepted limit) and highlight state. `useSharedState` is covered because the synthetic `STORY_CHANGED` makes it re-emit (`manager-api/root.tsx:452-458` (review)). Listed in 20.13 |

**Preconditions for two live same-origin frames, independent of moving anything:** sender resolution by window identity (`prop §4.3` step 2; today such events are dropped as ambiguous, map), and instrumenter state off `window.parent` (`prop §7`).

**Resources.** Unbound layer seats go through the boot scheduler and count toward the live-instance ceiling; the bound seat does not. UNVERIFIED: the cost when a Vite full reload or the web-components forced reload reloads every layer frame at once.

**Host-level state.**

| Class (`prop §19.2`) | In this design |
| --- | --- |
| Project facts: `globalTypes` | the host slot. Installed from the bound seat's latest `SET_GLOBALS`; the seed rule of 19.2 stays |
| Session intent | the route and custom params stay in manager state; `pendingHostGlobals` is the host session's `pending.globals`; args deltas are derived (B6); from PR 8.9 the intent copy |
| Liveness | properties of the host session's seat. No seat, no liveness (20.7) |
| `services:*` | addressed to the host role, as 19.2 decided; never a registered ref. At a re-seat, step 8 |

**Mapping onto PR #36971's pool.**

| #36971 (PR) | Here |
| --- | --- |
| "All equal" frames; the shown one takes the id (`activate`, `deactivate`, PR, review) | layer records; the holder carries the contract; written by one writer in a layout effect |
| The view lease owns entry, globals, autoplay (`:1759-1765`) | the host route session |
| `storyArgs` and per-frame `args` (`:1402-1403`, `:1480-1481`) | the intent copy and `RecordFacts.args` |
| `syncArgs` at `STORY_PREPARED` and at activate, whole args (`:2180-2185`; review) | not used: a warm seat is shown with `state`. The pattern is rejection 4, so prototype 15 measures it |
| `shows()`: same entry, equal globals, not lacking its play; then activate without posting (`:1768-1775`) | bindable, then the bind |
| `show()` posting `SET_CURRENT_STORY { autoplay, globals, args }` (review) | convergence with `state-replace` (`prop §6.2`); the two payloads are reconciled there |
| `hold`, the log, `release`, a synthetic `STORY_CHANGED` (review) | the hold and the replay of step 9 |
| The `unheard` map for `SET_GLOBALS` and sync requests (`:1399-1401`, `:2152-2160`) | `RecordFacts.boot` |
| Skipping the emit and `channel.receive` (review) | step 6 |
| Hidden frames off-screen with `visibility: hidden` (`:1332-1337`) | adopted for unbound layer frames |
| Frame URLs without args (`:1404-1406`) | warm seats boot without `args` and `globals`; the bound seat's URL is kept current |
| Idle as ended phases plus a quiet interval (`:1306`, `:1318-1320`, `:1794-1796`) | adopted (B7 and bindability) |
| `keepMain` | not adopted |
| Refs excluded | refs are route sessions; a ref seat is never re-seated |
| Slot leases with their own globals | instance sessions on instance records (PR 8.10) |

In #36971 a frame is never the owner: the manager's state is pushed into whichever frame is shown. Re-seating here ends in the same place. The owner's inversion, where a docs story's own state becomes the route's, is promotion.

### 20.7 A session with nothing bound

Pages, the review summary, and a first load on either. `bound()` is undefined.

| Aspect | Behaviour |
| --- | --- |
| Route sessions | exist, with no seat |
| Reads through the existing API | the host session's adopted state, because the slots did not go anywhere. This is `next` today and `prop §5.1` |
| URL | the writer does nothing. At the next `selectStory`, W1 writes the target's `args` and re-attaches the last `globals` string. Until then `getStoryHrefs` sees no `globals`, as today |
| Globals write | merged into `pendingHostGlobals`, sent once to the next host document. **Not shown at once** (rejection 8 of 20.1). `prop §19.11`'s "write-deferred" stands |
| Args write | `UPDATE_STORY_ARGS` and `RESET_STORY_ARGS` for the host or a route origin are **not posted and not buffered**, with no holder and also while the record is not connected. Today any send that finds no frame is queued without its target and replayed untargeted at the next flush (`pm/index.ts:171-178`, `:194-200`); replayed into a fresh document it throws before init (`pw/Preview.tsx:364-367`) or for a story that document never rendered (`pstore/ArgsStore.ts:75-78`). Two rows are added to the no-recipient table of `prop §19.2` (difference 31) |
| Returning to the canvas | a new document boots from the URL (B5); other stories reset |
| `globalTypes` when the host never booted | `{}` until seeded (19.2); a review-only session cannot seed |
| A docs-in-manager page of unbound `<Story>`s | each has its own session, readiness, globals and `globalTypes`. It needs no hidden host preview for state. It still gets no page-level liveness |
| Not solved | readiness, layout options from parameters, preview-implemented services, refs that wait on readiness in the sidebar. Item B of 19.12 stands |

### 20.8 Performance

**Typing in a control, host story.** Counted by reading (review).

| Step | Today | With the binding |
| --- | --- | --- |
| Keystroke | one `UPDATE_STORY_ARGS` out (`mapi/stories.ts:798-805`) | same |
| Echo | one in-place slot write and one `setState` whose `shouldComponentUpdate` returns false (`mapi/stories.ts:862-878`; `manager-api/root.tsx:240-244`); one idle callback rescheduled | same code |
| Idle burst | one history `replace`, unconditional. Only if the string changed: one `customQueryParams` write, one `UPDATE_QUERY_PARAMS`, one provider commit | no `replace` when the complete target is unchanged; otherwise the same |

There is no pending layer and no second store for a route session, so nothing is added per keystroke. On a browser without `requestIdleCallback`, today each keystroke schedules its own writer 100 ms later (`mapi/url.ts:385-390`), so N keystrokes give N replaces; with the timer stored it is one. UNVERIFIED: which supported browsers lack it.

**Ref story.** Each echo builds a new `refs` object and commits the whole manager (`mapi/stories.ts:900`; `mapi/refs.ts:359-372`). Unchanged here. Making the ref path write in place needs PR 8.7's subscription first, or nothing re-renders.

**Navigation.** On `next`: one push and two unconditional replaces (the args writer at the echo, the globals writer at the render's `GLOBALS_UPDATED`; `mapi/url.ts:372`, `:393-401`; `pw/PreviewWithSelection.tsx:515`, `:523-528`). With the binding: one push and zero or one replace (W4, only when the string differs), and one `UPDATE_QUERY_PARAMS`. The history-write count goes down.

**Globals.** Up to three `setState` calls per echo, as today (`mapi/globals.ts:99-107`).

**Many instances.** Unchanged from `prop §5.5`: an instance session never touches the manager store or the global channel.

**A re-seat.** One DOM write block, two `UPDATE_QUERY_PARAMS`, the service hand-over, about five reducer runs, the log replay (bounded), at most one URL write. Standing cost with the flag on: record facts and a bounded log per layer record, and one intent entry per visited story.

**The compare is not the cost.** `isEqual` returns early on identical references (map: about 2 microseconds for an untouched 20k-entry index, about 3 ms when it is shallow-copied). B5's reset must therefore mutate entries in place and never copy the index; `manager-api/tests/stories.test.ts:1852-1869` (review) pins index and entry identity.

### 20.9 What section 19 keeps, what this replaces

| Section 19 | Status | Becomes |
| --- | --- | --- |
| The strangler spine: flag, parity suite, named shims, deletion criteria | kept | — |
| The canvas shell and its one effect do not move (19.1, 19.3) | kept | the effect calls `binding.sync` |
| The seat set, `CanvasChrome`, one `Viewport` per seat (19.3, 19.4) | kept | the seat set stops passing `args` to non-bound seats (B5) |
| R1 two pointers | kept, restated | derived from sessions (20.6) |
| R2, R3, R8 | kept | from PR 8.9 the layer makes the claims, in its layout effect |
| R4 routing follows the kind | amended from PR 8.9 | a `canvas-layer` record routes `main` while it holds the host role and `logged` otherwise |
| R5 ids stay; the address names the role | amended from PR 8.9 | the role address stays; a layer record's id is not the DOM id; fed events carry the role id as `instanceId` |
| R6 React writes the DOM contract | kept for ref seats, and for the host seat with `experimentalMovableCanvas` off | the writer, for layer seats |
| R7 nothing re-announces | still true | no longer blocks: a warm seat's announcements are kept in its facts and replayed |
| R9 "not designed here" | **replaced** | 20.6, with a sixth item that is not solved |
| `pendingHostGlobals` | kept | the host session's `pending.globals`; amended: answers a repeated `SET_GLOBALS` with pending keys only (B5); the sent mark is per (key, document) |
| "The rule reads nothing from the registry" (19.2), "adds no manager-api decision keyed on the registry" (19.6) | kept in substance | it reads a stamp on the event (B3) |
| The no-recipient table | amended | two rows for args writes (20.7) |
| The boot-selection rule, the `globalTypes` seed, services to the host role | kept | — |
| 19.3 "an addon cannot obtain a host-role record through the public component" | **replaced** | B10 |
| 19.3 "two components that share one element module" | replaced from PR 8.5 | one component with presets |
| 19.5 readiness kept across a version switch | kept | B9 resets story updates and globals only |
| "A canvas seat is a hosting component, not a per-instance state owner" (19.1, 19.11) | **replaced** | a canvas seat is a view of a route session |
| Rejection 2 (registry writes the DOM id; separate record id) | withdrawn for layer seats | 20.6 |
| Rejection 3 (emit in the seat) | kept for the emit site; its URL argument is retired | W2 and B11 |
| Rejection 6 (seeding host globals from an instance) | kept | promotion copies globals only on request, and never from a foreign instance |
| Rejection 7 (routing from the role) | kept as a safeguard | routing follows (kind, host role) for layer records only, and an unbound one is logged |
| Rejections 1, 4, 5 | kept | — |
| "No retarget between a host story and a ref story with the same id" | **replaced** | the (origin, storyId) key |
| 19.7 expected differences 1 to 10 | kept | 11 to 34 added (20.10) |
| 19.12 item A | **split** | promotion designed; re-seating designed for layer seats, not proven; the rest in 20.13 |
| 19.12 item B | kept | 20.7 |

### 20.10 Required changes to earlier sections of this proposal

Every sentence quoted here was read in this proposal or the RFC while writing or revising this section. Where 19.9 already rewrites a sentence, the text below is the final one and the 19.9 edit is superseded.

**§0.** Replace "Moving the main role between two booted frames is the part that section leaves undesigned." with "Moving the main role is designed in section 20: by state (promotion), and by document for frames in the canvas frame layer (re-seating), with the limits of section 20.13."

**§3.**
- `InstanceKind` gains `'canvas-layer'`. The comment "`'held' is reserved for the frame pool`" becomes "no `held` mode: an unbound canvas-layer record is routed `logged` (section 20.6)". `Routing` gains `'logged'`.
- `ChannelEvent` gains `documentSeq?: number` (a manager stamp), and `via` gains `'replay'`.
- After `PreviewInstanceSnapshot`, add the types of 20.2. Add: "A session is the owner. A record hosts at most one session at a time. `<Story>` is a view of a session."
- "**An instance is a seat: one frame.**" becomes "**An instance session has one seat for its whole life. A route session has zero or one seat at a time.**" The rejected alternative "instance = occurrence with attach and detach" stays rejected for instances; add "Core does hold state without a frame for route sessions, and always has: the store slots survive the canvas."
- "Where state lives", final headers: "Route session `host`" and "Route session `ref:<id>`" (supersedes 19.9's "Canvas host seat"). Add under the table: "These slots are the sessions' adopted state (B2)."
- Presets table: add the canvas-layer row of 20.6. 19.9's addition "They remain different components." is withdrawn from PR 8.5 on.
- The comment "Keyed by story, because a docs-mode instance prepares several stories." becomes "Keyed by story, because a `select` session shows several stories over time. A docs-mode document reports none of its embedded stories with `STORY_PREPARED`; their `args` arrive only through `STORY_ARGS_UPDATED`."
- Reserved names: add the prefix `storybook-canvas-`.

**§4.2.** Add B10 after the export-surface bullets. "An instance frame must **not** carry `data-is-storybook`" gains "An unbound canvas-layer frame carries none either."

**§4.3.** Step 9 gains the `documentSeq` stamp and the role-id rule for a layer record that holds the host role. Step 12: `logged` goes to the record's facts and log only. Bus-hygiene table (a): add "canvas-layer: as the canvas host seat while fed; nothing delivered while logged".

**§4.4.** The gates table gains a row: "idle | every render of that story in that document in an ended phase, no state command outstanding, 250 ms quiet | a delivery (B7)". "Core never puts args or globals in the outbox." gains "A host or route args write with no connected document is dropped (section 20.7)."

**§4.7.** The summary table gains: "Ref `STORY_PREPARED` and `DOCS_PREPARED` payloads | spread whole into the entry | whitelisted keys, plain data (B8)". "UNVERIFIED: whether ref-supplied `argTypes` and `parameters` from `STORY_PREPARED` reach a similar sink today." becomes "They do reach a React child (`ArgRow.tsx:119`, map), and the payload can overwrite `refId` and `importPath`; closed by B8."

**§5.1.** Final sentence (supersedes 19.9's edit): "The focused session is the **bound session**: the route session of the route's origin. It is derived from the route, never set. Args, prepared facts and selection come from it; globals follow section 5.3. Its seat is the active primary."

**§5.2.** Add rows: W3's sender guard and stored timer; W4; the `STORY_SPECIFIED` guard on ref routes; B8. The `SET_GLOBALS` re-apply row gains "and only for a document that has not sent one before (B5)". Add: "A sender guard treats an event with no `source` as not from a frame."

**§5.3.**
- "No first-party tool has that pattern (checked by grep in viewport, backgrounds, measure, outline, toolbar, themes and a11y)." is wrong: `viewport/useViewport.ts:71-88` (review) has `storyGlobals` in an effect's dependency list and calls `updateGlobals` from it. Replace with "One first-party effect has that pattern (`viewport/useViewport.ts:71-88`), so the stable identity is a hard requirement."
- "UNVERIFIED: which release added those fields." becomes "Added in v8.3.0 (map: commit `fcc3c02f8ffe`)."
- "`changeRefVersion` (`mapi/refs.ts:201-215`) clears the ref's globals" becomes "… clears the ref's globals and `storyUpdates` (B9)".

**§5.4.** The `useParameter` row gains: "The derived value must define the window between the route commit and `STORY_PREPARED` as 'the previous value', not `undefined`: `useViewport` resolves against it, and a first-visit `undefined` followed by a pinned viewport can reset the user's viewport global (critique)."

**§5.5.**
- The title becomes "Sessions: pending and reported". Add: "Rules 1 to 4 hold for instance sessions, and for a route session's globals. A route session has no pending args; rule 5 is replaced for it by B5."
- "Args are validated and mapped by the preview, and `undefined` deletes a key" becomes "URL args and HMR deltas are validated and mapped by the preview (`pstore/ArgsStore.ts:57-73`); `UPDATE_STORY_ARGS` is not (`:75-84`), and `undefined` deletes a key".
- Rule 5 gains: "For args this is a delivery under B7: a patch of whole top-level values, at idle, once, dropped if the document is replaced before the echo. This is the third use of B7, and the `prop §18.5` hold for a playing mount-in-play story is the same gate."
- "UNVERIFIED: that every preview version treats an empty `args` or `globals` param as "none"." gains "On `next` it does (`pw/UrlStore.ts:84-85`; `pw/parseArgsParam.ts:103-105`)."

**§9.1.** `PreviewInstance` gains `deltaOf`. `PreviewInstanceOptions` gains `session?: PreviewSession`, which accepts an instance session only (B10). Add `experimental_promoteToCanvas`. "Changed `args` and `globals` options are ignored after creation; they are initial values." stays.

**§9.2.** Add: "One component with presets chosen by the record kind. A route session's view writes the DOM contract and is exempt from the scheduler and the ceiling. With `experimentalMovableCanvas`, core owns one frame layer in the host seat's `Viewport`." The overlay question of prototype 10 is narrowed to instance frames.

**§9.3.** Add: "A scope source is an instance session or a frameless source. A route session is never a scope source; the base API already reads it."

**§10.** Frame pool row, final text (supersedes 19.9's): "Pool frames as canvas-layer records; the shown one holds the host role after it converged (section 20.6). Slot frames are instance records."

**§11.**
- "**Main instance.** One `args` and one `globals` param, same serialisation and inheritance" gains "written by one writer with triggers W1 to W5 (section 20.3). Navigation carries the target story's `args`. A docs route removes `args`."
- Final `UPDATE_QUERY_PARAMS` sentence (supersedes both earlier edits): "The binding sends the bound seat its own copy after every selection and URL write, compared against what that seat was last sent, with `args` and `globals` always present. An explicit empty value goes to host-trust seats only until prototype 2 passes. Its host copy follows the no-recipient table of section 19.2."

**§12.** Phase 6, first bullet: "Frame pool (#36971): PR 8.9 and PR 8.10. No `held` mode." Phase 7 follow-ups point to Phase 8 (PART B). Add Phase 8 and its dependency lines. `MIGRATION.md` list: add differences 11 to 34, each in the PR its table names.

**§14.**
- The row "Getters compute the active primary, memoised | Projecting the focused instance into top-level state" keeps its reason and gains: "A slot keyed by origin and story does not depend on the route and does not lag; route sessions are stored that way."
- The row "Existing DOM ids are instance ids…" gains: "`SessionKey` names sessions, not records. From PR 8.9 a canvas-layer record's id is not its DOM id."
- The row "An instance is a seat (one frame)" is restated as in §3.
- New rows:

  | Decision | Rejected alternative | Reason |
  | --- | --- | --- |
  | The session is the owner; `<Story>` is a view | State in the component | The canvas unmounts |
  | One route session per origin; promotion delivers into it | Binding the route to an arbitrary instance session | Per-story args would be left behind |
  | Route sessions keep their reported state in the store slots | A second external store with a projector | Two copies, no reader gains, and the suites seed the store |
  | The URL is output after a document boots | Two-way sync | The manager cannot map args; `replace` writes would fight it |
  | Args intent is a delta in two forms; a delivery is idle, once, never re-armed | Re-sending adopted args at `STORY_PREPARED` | Reload loop on mount-in-play stories; old defaults pushed over file edits |
  | One selection emitter in the shell, keyed by (origin, storyId) | A level rule per seat as the only sender | Leaf guard; the instrumenter counts deliveries |
  | The frame's own URL is a job of the binding | A by-product of the manager URL writer | With W1 the by-product never fires |
  | Converge a warm frame, then bind it | Bind, then reconcile | The main id would sit on a frame that shows other state |
  | An intent copy for a session that spans documents | The slot as the only copy | Each document reports its own args into the slot |

**§15.** Question 2(b): "answered by B8 and PR 8.6". Question 3, final text: "the role is the seat of the bound route session; it moves by state from PR 8.8 and by document for canvas-layer records from PR 8.9 (section 20.13 lists what stays open). Also open: ordering and who rebases." Question 5: add a pointer to 20.7.

**§16.** Prototype list: the amendments and additions of 20.14.

**§18.4.** The sentence "**Granted** in `MANAGER_HELLO.granted` to records with routing `scoped` and mode `live`." becomes, finally (supersedes 19.9's edit, including "A grant is revoked when a record is assigned the host role (Phase 6)."): "… to records of kind `instance` with mode `live`. A canvas seat and a canvas-layer record are never granted it, so no grant is ever revoked." (Neither `MANAGER_HELLO` nor `play-control` exists in the prototype. Play is settled by play turns, 18.0.)

**§18.5.** 19.9's addition gains "nor are canvas-layer records". "**Args re-armed after a document change** … are held until the state leaves `playing`." gains "This is the idle gate of B7."

**§19.1.** The first decision paragraph gains: "From Phase 8 the role is the seat of the bound route session, and it can move (section 20.6)." The sentence "Moving the role between two booted records is **not designed here** (19.12, item A)." becomes "… is designed in section 20.6." Rejections 2, 3 and 7 get the notes of 20.9.

**§19.2.** R4, R5 and R9 as in 20.9. In R9, the bullet "revoking a `play-control` grant on promotion (`prop §18.4`)" is removed with the others; R9 becomes "See 20.6." The no-recipient table gains: "`UPDATE_STORY_ARGS`, `RESET_STORY_ARGS` for the host or a route origin | Not posted, not buffered | Not put in an outbox". "The rule reads nothing from the registry" becomes "The rule reads a document stamp on the event and nothing from the registry."

**§19.3.** Replace "Because `seat` exists only on this non-exported wrapper, an addon cannot obtain a host-role record through the public component." with B10. The comparison table is headed "presets" from PR 8.5.

**§19.7.** The contract row "The first `iframe` in the document is the preview" gains "Does not hold with `experimentalMovableCanvas` once a later layer frame is bound; `scripts/bench/utils.ts:53` is changed to select the id in PR 8.9." Add to the expected-differences table:

| # | Difference | Introduced by |
| --- | --- | --- |
| 11 | A pushed history entry carries the target story's `args`, not the previous story's. A first-visit ref no longer boots with them | PR 8.2 |
| 12 | The URL `args` is rewritten at every `STORY_PREPARED` of the route story when it differs from what the preview applied: on a cold deep link, and on a story-file HMR | PR 8.2 |
| 13 | A docs route has no `args` param; switching from docs to the story route of one id writes the story's delta | PR 8.2 |
| 14 | A story opened through `selectStory` from a route without the canvas boots with its last URL-safe edits and with the user's globals; other stories reset (16) | PR 8.2 |
| 15 | Host story to a ref story with the same id emits `SET_CURRENT_STORY` | PR 8.2 |
| 16 | After a new preview document, other stories' edited args read as initial at once. A later visit no longer writes the stale delta into the URLs | PR 8.4 |
| 17 | An edited `initialGlobals` default takes effect at once: a `SET_GLOBALS` repeated in one document is not answered with the stored user globals | PR 8.4 |
| 18 | A story with args but no `initialArgs` (edited only in a docs page) no longer gets its full args written at navigation | PR 8.2 |
| 19 | A route seat that is not the bound seat boots without `args` | PR 8.2 |
| 20 | The frame's own URL follows every navigation, back and forward included. A cleared param is sent as an explicit empty value to host-trust seats | PR 8.2 |
| 21 | Deep-link `args` carried by a `STORY_SPECIFIED` navigation are no longer deleted before the story is prepared | PR 8.2 |
| 22 | A navigation writes one push and at most one replace, not one push and two replaces | PR 8.2 |
| 23 | On a browser without `requestIdleCallback`, typing writes the URL once per burst | PR 8.1 |
| 24 | `STORY_ARGS_UPDATED` from a frame that is not the route's origin no longer rewrites the URL `args` | PR 8.1 |
| 25 | The Save bar and the docgen query are off for ref stories | PR 8.1 |
| 26 | A host `STORY_SPECIFIED` is ignored on a ref route | PR 8.1 |
| 27 | Closing settings after a ref story returns to it | PR 8.1 |
| 28 | A ref version switch drops the previous version's cached story updates | PR 8.1 |
| 29 | Params are written before the hash; the in-page scroll branch is taken whenever the params are unchanged | PR 8.1, if PR 8.0 confirms it |
| 30 | Date args survive the warm frame-URL path | PR 8.1 |
| 31 | An args write with no connected document is dropped, not buffered and replayed | PR 8.4 |
| 32 | From a ref's `STORY_PREPARED` and `DOCS_PREPARED`, only `args`, `initialArgs`, `argTypes`, `parameters` and `prepared` are stored, as plain data | PR 8.6 |
| 33 | With `experimentalMovableCanvas`: the element that carries `#storybook-preview-iframe` changes identity; several same-origin iframes sit in the wrapper; the first iframe in the document, a frame found by URL, and a cached frame handle may be an unbound one | PR 8.9 |
| 34 | With `experimentalMovableCanvas`: at a re-seat the selection reaches manager listeners and is not posted; a later retarget that carries state uses the barrier | PR 8.9 |

**§19.11.** Remove "**A canvas seat is a hosting component, not a per-instance state owner.** …" and "no retarget between a host story and a ref story with the same id (`mprev/Preview.tsx:63`)". "**The role does not move between booted records.**" becomes "**The role moves by state from PR 8.8, and by document only for canvas-layer records that converged (PR 8.9).**"

**§19.12.** Item A becomes: "Designed in 20.6 for promotion and for layer seats. Not designed or not solved: 20.13." The Phase 7 follow-up bullets "the host-role move", "the pool on the registry" and "a selection tracker keyed on `(refId, storyId)`" point to Phase 8.

**`rfc-preview-instances.md`.** (The RFC has been rewritten since this list was made. The line numbers and several of the quoted sentences below no longer exist in it. Treat the list as history, to be derived again against the current RFC if this phase goes ahead.)
- Line 9, "with its own args and globals": add "held by a manager-side session that the frame shows".
- Line 71: "Each `<Story>` owns its args and globals." becomes "Each `<Story>` shows a session that owns its args and globals. The canvas shows the route's session."
- Line 83 (step 4), final text: "Nothing visible beyond the differences listed in the technical proposal; the story route is one full-size `<Story>` that shows the route's session." This supersedes 19.9's weaker wording, from PR 8.5 on.
- Line 91: "**Shared hosting, not shared state.** … Their args, globals and selection stay in the manager store and are driven by the route, as today." becomes "**One owner type.** Canvas and ref frames are views of route sessions, one per origin, synced to the URL while shown. Their reported state stays where every addon reads it today."
- Line 93: "promoting an arbitrary `<Story>` to be the canvas without a reload" becomes "making a frame outside the canvas, or one created static, the canvas without a reload".
- Line 100: the non-goal that names #36555 gains "PR 8.1 turns Save and the docgen query off for ref stories; it does not make them work."
- Line 110, "State is per instance.": add "For the canvas and refs the instance is the route's session."
- Lines 141, 145 and 156 are the lines 19.9 cites as 135, 139 and 150. Line 141 becomes "Items 8 and 9 are designed in sections 19 and 20 of the technical proposal." Line 145: "the role is the seat of the session the route is bound to; it moves by state, and by document within the canvas." Line 156: add the scoping of 20.7.

### 20.11 Test plan

React components are tested with stories and `play` functions; logic in `.test.ts` (`AGENTS.md`). A run is judged by its exit code.

**Two ledgers added to the four of `prop §19.10`, recorded against `next` before any source change (PR 8.0).**
- URL ledger: every push and replace with the full string, in order, and every `UPDATE_QUERY_PARAMS` payload.
- Provider ledger: the number of `ManagerProvider` commits per step.

**Characterisation, each a pin of today's behaviour:**
1. A to B: the pushed URL carries A's `args`; the echo replaces it. The count is one push and two replaces.
2. A (edited) to B (edited) to A through `selectStory`, and back and forward over three stories. Includes the frame's own URL after each step.
3. Cold deep link with `args`; with a partial id (`code/e2e-internal/navigation.spec.ts:9-22` (review)), where the writer deletes `args`; and with an arg the preview drops.
4. Settings round trip by close, by a sidebar click on the settings page, and by browser Back; review-summary round trip. Args, globals and the first render.
5. What every seat's `src` holds at mount on a host deep link with `args` (each `auto-inject` ref) and on a ref deep link (the host seat); and the first visit to a lazy ref right after a host story with URL args.
6. A preview self-reload, then a visit to a story edited before it: the URL gets the stale delta, the story renders defaults, and a second reload brings the old edits back.
7. A docs route after an edited story.
8. A docs route with `#heading`, then a toolbar global change: the search, the fragment after one and after two writes, and the `NAVIGATE_URL` payload. And a docs heading selected from search while a `globals` param is set.
9. The provider commit count for a host args echo, a ref args echo, and a non-URL-safe edit; what an unfocused control and the Save bar show after the last.
10. Panels (Interactions, Actions, a parameter-driven tool) after host A to ref B to host A.
11. The frame `src` for a crafted `args` value and for a Date arg, on the raw path (cold load; host seat on a ref route; `auto-inject` ref on a host route) and on the inherit path.
12. Preview-config HMR that edits the default of a global the user did not change: once with another global edited by the user, once with no user edit. Control: a key the user did change.
13. A story edited only in a docs Controls block, then opened in story mode: the manager URL and the frame URL.
14. A param set with `api.setQueryParams` and not yet in the URL, then an args echo with an unchanged string.
15. A story-file HMR that changes a default to the user's value, and one that removes an argType the user had edited.
16. A ref route `x--y` with a host that has `x--y-z`.
17. `closeSettings` after a ref story.
18. Typing in a control on a browser without `requestIdleCallback`.

**`mapi/url.ts` (PR 8.1, PR 8.2), on both flag values:** W1 to W5 one by one; the skip compares the complete target; case 14 still flushes; W2 never at mount and never deletes for an unprepared target; the docs-edited story writes at W4 only; the fallback debounce cancels; a ref sender does not trigger W3 on a host route and W4 from a ref is debounced; an event with no source passes the guards; the frame-URL job emits after `SET_CURRENT_STORY`, on A (edited) to B (edited) to A and on back and forward, with explicit empties; a Date arg and a value with a colon through the encoder; an outstanding delivery's delta is kept by W2 and W4.

**`mapi/stories.ts`:** the (origin, storyId) key (scenario 3 of 19.10 unchanged; the same-id case emits; scenarios 6, 7, 13, 22, 29 unchanged; a late-resolving entry does not add an emit); a ref `STORY_PREPARED` carrying `refId`, `importPath` and `type` changes none of them; one with a React-element-shaped `argTypes[x].name` is stored as plain data or dropped; `changeRefVersion` leaves no `storyUpdates`; a host `STORY_SPECIFIED` on a ref route does not navigate, case 16 included; Save on a ref route is off.

**`mapi/globals.ts` (PR 8.4):** `globals.test.ts:74-131` unchanged for an event with no document stamp; a second `SET_GLOBALS` with the same stamp sends pending keys only; a tentative stamp counts as a new document.

**Document-aware sessions (PR 8.4):** an in-place reload resets the other stories' args in the slot without replacing the index object or any entry's `prepared`, `argTypes` or `parameters`; a story with args and no `initialArgs` loses its `args`; the selected story is untouched; a tentative bump resets nothing; an args write with no connected document is not posted and not replayed.

**Existing tests that change, each declared in its PR:**
- `manager-api/tests/url.test.js:302-333` expects `&args=a:1` for a story with no `initialArgs`. It changes under B6 (PR 8.2).
- `url.test.js:281-333` emits on a bare emitter with no metadata mock. It stays green only because the guards accept an event with no source.
- `manager-api/tests/stories.test.ts:1009-1093` (review) pins `options.target` for `UPDATE_STORY_ARGS` and `RESET_STORY_ARGS`; it changes with PR 0.2.
- About thirty assertions of the form `navigate('/story/a--2', undefined)` in `stories.test.ts` (review) stay green only if W1 keeps passing `undefined` options and adds nothing when a fixture has no `initialArgs`. None has.

Verified as unaffected by reading (review): `url.test.js:253-279`; `stories.test.ts:881-933`, `:3068-3111`; `code/e2e-sandbox/addon-controls.spec.ts:10-78`; `code/e2e-sandbox/manager.spec.ts:240-328`; `code/e2e-internal/navigation.spec.ts:9-36`; `code/e2e-internal/addon-pseudo-states.spec.ts:22-51`. No existing test covers the frame URL after navigation, a settings round trip with args, back and forward with args, or preview-config HMR of `initialGlobals`.

**Sessions (PR 8.4, PR 8.5):** a route session passed to the public hook or frame is refused; a host session cannot be attached to a foreign record; nothing of `mapi/sessions.ts` is on `fullAPI`.

**Promotion (PR 8.8), stories with `play`, with `experimentalRouteBinding` on:** a docs `<Story>` with URL-safe, non-URL-safe, nested-object and array args promoted with the canvas mounted and unmounted; the canvas renders once with the args on a `state-replace` seat; on a baseline seat exactly one `UPDATE_STORY_ARGS`, after idle, with whole top-level values; a canvas document that already held edits for the story ends with the instance's state; a mount-in-play story is reloaded at most once; a `STORY_PREPARED` before the delivery does not remove the promoted args from the URL; another story's edits in the canvas document survive; globals are untouched without `{ globals: true }`; a foreign instance with `{ globals: true }` is refused and the host globals and URL do not change; with the flag off the call resolves `unsupported`.

**Re-seating (PR 8.9):** prototype 12 as a merge gate. The DOM ledger: with the flag off, unchanged; with it on and a seat that never moves, the same attributes, ancestors and element identity; across a re-seat, one id at every instant; on ref to host and host to ref, exactly one `[data-is-storybook="true"]` at every paint, and the id stays on the host seat. The delivery ledger: zero `SET_CURRENT_STORY` to either window at a re-seat, and one on scenario 3. No `load` on either frame. A frame is not bound while its globals or its args for the story differ, while its selection is unacknowledged, or while the losing seat has an unanswered command. Per-story args survive X to Y to X. A toolbar write right before a navigation is not lost. Controls' docgen gate (development, docgen service on), a parameter-driven tool, Actions, a11y and Interactions after a re-seat, and Interactions after story to docs to story across two seats. No `STORY_PLAY_STATE_CHANGED` and no `STORY_SPECIFIED` reaches the global channel at a re-seat. An in-place reload of a re-seated seat boots with the URL-safe args. An acknowledged service command in flight settles. Focus on the losing frame moves. `services:*` and `updateGlobals` reach the hidden host seat on a ref route.

**e2e:** `code/e2e-sandbox/addon-controls.spec.ts:68-78` and `code/e2e-internal/addon-pseudo-states.spec.ts:22-51` on both flag values; both composition specs. The `test-storybooks` composition spec composes 7.6.18 and 8.0.0, so it is the automated check for anything newly sent to old refs.

### 20.12 Accepted limitations

> **Prototype status.** For the re-seat that was built, the limits are those of 19.14, not the first three bullets below. It needs `moveBefore`. The frame must be a live, same-origin, idle, non-ref instance frame with a complete replay. An inline `<Story>` gives its state, not its frame. "Open in canvas" from a pooled `<Story>` moves the very document the user was looking at, so its component state and scroll position are kept.

- **A non-URL-safe edit does not survive a new preview document**, on any preview without `await-state`. A string is URL-safe only if it matches `[a-zA-Z0-9 _-]*`, a number, a hex colour or an rgb or hsl colour (`router/utils.ts:80-84`, `:107-113`). This is today's behaviour, kept on purpose (B5, rejection 4).
- **Other stories' edits do not survive a new preview document.** They are reset in the manager at once, where today they looked alive until the next visit.
- **After a route without the canvas, the story opened first gets its URL-safe edits back and the others do not.**
- **Back and forward do not restore a history entry's args.** The current value wins, as today.
- **A ref session's globals are not in the URL**, and its toolbar is the host's while the flag is off.
- **The sender guards are advisory between refs until PR 1.1.**
- **The bound session's reported state is the store slot.** There is no per-session external store for the canvas, so hook-level subscriptions and deleting the reducers wait for PR 8.11.
- **Promotion on a baseline seat renders the story once with its current args**, and its play runs on them. The delivery then re-renders; a story without `mount` in its play does not play again. With `state-replace` neither happens.
- **Promotion does not carry play state, in-story state or the interactions log.** Statuses when two sessions of one story disagree stay open (`prop §15`, question 19).
- **Re-seating is limited** to canvas-layer records that converged: core-rendered, in the host seat's `Viewport`, with the canvas's boot contract, on the host origin, on a preview with `state-replace`. "Every frame is equal" is true by state for every `<Story>`, and by document for those.
- **A re-seat shows another document.** Component state, scroll position, focus inside the document and a running play stay in the old one. State an addon pushed into the old document with its own events is not in the new one.
- **External readers of the DOM contract under `experimentalMovableCanvas`:** a cached element or `Frame` handle keeps driving the previous, still-alive document without an error (`code/e2e-internal/iframe-messaging.spec.ts:29` and the `test-storybooks` composition spec cache one per call, review); "the first iframe" and "the frame whose URL matches `iframe.html`" may be an unbound one (`scripts/bench/utils.ts:52-56`); a `load` listener on the previous element never fires for the new one; the `src` attribute of the id-carrying element is that seat's boot URL. UNVERIFIED, from Playwright's documentation: `frame.name()` is computed once from the `name` attribute or the id, so `page.frame({ name: 'storybook-preview-iframe' })` would keep returning the frame created with that id.
- **Docs-mode documents give no per-story facts.** A story edited only in a docs page has no delta until it is prepared in story mode.
- **Write-deferred host globals with nothing bound** (19.11), and everything else in 19.11 not listed as replaced in 20.9.

### 20.13 Open questions, ranked by risk

**Not designed away.** These limit what Phase 8 can promise.

A. **Re-seating is designed, not proven, and cannot ship alone.** It needs the intent copy, record facts and a listener-only selection (20.6); it has no caller before the pool, so PR 8.9 carries the pool's view lease; it depends on PR 5.3; prototype 12 decides whether the replay satisfies the panels. If prototype 12 fails, "every frame is equal" stays true by state only. Prototype: a re-seat is built without PR 5.3 and has callers (19.14). It is proven by Chromium smokes only.

B. **What does not move with a document.** In-frame state, a running play, and manager-to-preview state with no level in the manager (R9, item 6). No manager-side design can move them.

C. **External holders of frame handles** (20.12). The contract is de facto, so this cannot be reduced from inside the repo.

D. **Re-seating beyond the layer.** A frame on a page, a frame created with `embed`, `freeze` or `autoplay=false`, a record that seats an instance session, and a ref seat cannot become the canvas without a new document. The first depends on browser facts nobody checked (re-parenting, `moveBefore`) and on the hosting decision (#38251); the second on play control (`prop §18`). Prototype: a pooled `<Story>` frame on a page can become the canvas where `moveBefore` exists. What remains: browsers without it, ref frames, muted and static frames, and inline `<Story>` frames.

E. **Liveness with nothing bound** (19.12, item B). Unchanged.

F. **State across a new document beyond the URL.** Carrying other stories' edits and non-URL-safe values needs `state-replace` and `await-state` on the seat (PR 5.3). Until then B5 resets.

**Ranked questions.**

1. **Does anything depend on the intermediate URL of a navigation, or on args being carried to a same-named arg of the next story?** UNVERIFIED for e2e outside this repo and for addons. PR 8.0 pins the in-repo cases; W1 is behind a flag until the dogfood period ends.
2. **Mount-in-play stories and any delivery.** B7 is derived by reading. Prototype 15 must show that a delivery at idle does not reload, what happens at `played`, `completed` and `afterEach`, and what happens when the render restarts during it.
3. **Is canonicalising a typed or HMR-stale URL acceptable** (W4, difference 12)?
4. **The hash case, the frame-URL encoding and the Date truncation** (20.3). If PR 8.0 confirms them, they are bugs on `next` and ship in PR 8.1.
5. **The HMR re-push over an edited `initialGlobals` default** (B5). By reading only.
6. **W1's `globals` re-attach.** Is booting a returning canvas with the user's globals wanted, or should it stay today's re-push after a first render? Proposed: re-attach.
7. **Which globals does promotion copy by default?** Proposed: none; never from a foreign instance.
8. **Document identity for B5** comes from PR 1.2. An interim built on `event.from` alone can alternate between two senders and reset on every event (critique); not offered.
9. **How core resets the Interactions tracker at a re-seat** without naming the addon, and whether the pinned log is enough for the panels.
10. **`title` on a re-seat.** #36971 uses one fixed title, `storybook-preview` (PR, review); the composition e2e selects ref frames by title (`prop §19.7`). Proposed: the title moves with the id. Prototype: the adopted frame gets the title `storybook-preview-iframe`; a parked one gets its instance id.
11. **A `name` attribute on layer frames**, so name-based lookups never resolve to a stale holder. It sets `window.name` in the frame, which `prop §7` plans to use for instrumenter persistence. Prototype: live instance frames carry `name` equal to their id (muted ones carry the id only), the preview reads `window.name` to know it is an instance, and an adopted frame's name is cleared. The instrumenter keys on `frameElement.id`, not on the name.
12. **Can a pool frame serve a docs slot and the view in turn?** It would need a hand-back between an instance session and a layer record. PR 8.10.
13. **Unbound layer frames on a ref route have no layout.** Is "not bindable until shown again" enough, and what does throttling do to their convergence?
14. **Should a session-scoped "reset all controls" exist?** Not needed while B5 resets on every new document.
15. **Old refs and an empty `args` param** in `UPDATE_QUERY_PARAMS`, and their phases for the idle gate. Prototype 2.
16. **The host `STORY_PREPARED` that arrives before the index** (B2). Rare; a cache like a ref's `storyUpdates` would close it. Only if PR 8.0 can reproduce it.
17. **Third-party readers of `useStorybookState().globals` or `index[id].args`.** Not surveyed. It is one of the conditions for PR 8.11.
18. **One copy of a core-internal module** shared by `mprev/` and manager-api in the built bundle (B10; `prop §4.2`).

### 20.14 Prototypes that must be built before committing

Numbering continues from `prop §16` and 19.9.

- **Prototype 12 (amended). A re-seat between two booted host records** in a frame layer in the host seat's `Viewport`: the writer in a layout effect, the hold, the ordered replay with pins, the listener-only selection, with Controls (development, docgen service on), Actions, a11y, Interactions and a parameter-driven tool listening. Also: a warm frame with different globals and different args for the story; a re-seat right after a toolbar write; one while the incoming seat's selection is unacknowledged; an in-place reload of a re-seated seat (the debugger's step back) with URL-safe args; an acknowledged service command in flight in a static build; Interactions after story to docs to story across two seats; a host to ref to host switch with the id on the hidden host seat; focus. Replaces "with `held`" in the 19.9 wording. Gates PR 8.9. Status: a re-seat between two booted host documents is built, by `moveBefore` and not in a frame layer (19.14). Not covered: the service hand-over in a static build, the Interactions tracker reset, a re-seat while a command is outstanding on the losing seat, and host to ref to host.
- **Prototype 13** (`services:*` answered by a hidden host seat) now also gates PR 8.9, through PR 7.2b.
- **Prototype 14. The binding's URL ledger.** The eighteen characterisation cases of 20.11 in a real browser, on `next` and with W1 to W5 and the frame-URL job, including a self-reload after A (edited) to B, a reload forced by navigating away mid-play, the `globals` re-attach, and a browser without `requestIdleCallback`. Gates PR 8.2 and decides the contents of PR 8.1.
- **Prototype 15. Deliveries against mount-in-play.** `UPDATE_STORY_ARGS` sent at `STORY_PREPARED`, during `playing`, at `played`, `completed`, `afterEach` and after `finished` plus the quiet interval, to a story whose play destructures `mount` and does not abort within three ticks; with a nested-object and an array arg; count `load` events. Then the same after an instrumenter reload with the debugger paused. Confirms rejection 4 and B7, and measures #36971's `syncArgs` at `STORY_PREPARED`. Gates PR 8.8.
- **Prototype 16. Promotion end to end.** A docs `<Story>` with a non-URL-safe, a nested-object and an array arg promoted into a mounted canvas on a baseline preview and on a `state-replace` preview, and into an unmounted canvas; render counts and the final URL. Gates PR 8.8.
- **Prototype 10 (amended).** Add: whether remove-and-insert reloads an iframe and whether `Node.moveBefore` keeps the document on the supported browsers (map: `shared/constants/environments-support.ts:4-10`). Decides item D of 20.13. Status: the code moves a frame only with `moveBefore` and treats any other re-parenting as a reload. Neither was measured across browsers.
- **Prototype 2 (amended).** Add 7.6.18 and 8.0.0 to the 8.6, 9.1 and 10.x refs. Add: an empty `args` and `globals` in `UPDATE_QUERY_PARAMS`; a ref `STORY_PREPARED` carrying a React-element-shaped `argTypes[x].name`, a `refId` and an `importPath` under the pinned telejson; the phases each version reports. Gates PR 8.6, and the part of PR 8.2 that sends explicit empties to foreign seats.

### 20.15 Verification notes

**Opened on `next` for this revision** (nothing was executed):
- `mapi/url.ts:30-76`, `:240-412`; `mapi/stories.ts:440-460`, `:548-590`, `:640-710`, `:794-815`, `:855-905`, `:1150-1345`; `mapi/globals.ts:50-155`; `mapi/refs.ts:68-114`, `:196-216`, `:316-376`; `mapi/settings.ts:36-58`.
- `manager-api/root.tsx:180-245`; `manager-api/lib/url.ts` and `manager-api/lib/events.ts` in full.
- `mprev/FramesRenderer.tsx:10-20`, `:40-115`; `mprev/Preview.tsx:48-82`, `:150-190`; `mprev/Iframe.tsx:1-47`; `mprev/Viewport.tsx:17-30`, `:286-300`, `:344-372`; `components/components/Zoom/ZoomIFrame.tsx:12-66`; `manager/components/layout/MainAreaContainer.tsx:50-95`; `manager/components/layout/Layout.tsx:113`, `:141` by grep.
- `router/utils.ts:14-125`, `:140-232`; `router/router.tsx:38-72`.
- `pm/index.ts:104-120`, `:160-246`, `:336-346`, `:400-436`; `channels/main.ts:56-92`, `:126-148`.
- `pw/Preview.tsx:236-284`, `:322-432`; `pw/PreviewWithSelection.tsx:140-232`, `:280-302`, `:372-430`, `:445-560`; `pw/render/StoryRender.ts:90-96`, `:155-166`, `:322-340`, `:380-445`, `:455-510`; `pw/UrlStore.ts:28-58`, `:76-125`; `pw/parseArgsParam.ts:70-112`.
- `pstore/ArgsStore.ts` in full; `pstore/GlobalsStore.ts:14-70`; `pstore/StoryIndexStore.ts:26-54`.
- `instrumenter/instrumenter.ts:262-278`, `:316-345`; `controls/manager.tsx:24-58`, `:138-156`; `controls/components/ControlsPanel.tsx:98-116`, `:136-148`, `:185-235`; `ct/renderLifecycle.ts:38-75`, `:128-140`, `:168-200`; `shared/open-service/service-transport.ts:196-252`, `:492-524`, `:553-580`.
- `code/addons/a11y/src/components/A11yContext.tsx:308-320`; `code/addons/docs/src/blocks/components/ArgsTable/ArgControl.tsx:54-68`; `scripts/bench/utils.ts:48-58`.
- `manager-api/tests/url.test.js:1-40`, `:250-335`; `manager-api/tests/globals.test.ts:18-40`, `:72-108`.
- This proposal: lines 1-210, 223-560, 581-634, 728-911, 1098-1112, 1143-1290, 1309-1403, 1938-1965, 2020-2040 and all of section 19. `rfc-preview-instances.md:5-12`, `:60-160`.
- #36971 saved diff: `:1296-1340`, `:1395-1406`, `:1476-1484`, `:1520-1540`, `:1755-1800`, `:2146-2192`, `:2214-2230`, `:2468-2484`, `:2544-2574`.

**Review findings confirmed against the code in this revision:**
- `inheritArgs` is false for every seat that is not the route's current story, and the raw string is concatenated at `mapi/url.ts:299` and `:309`.
- `parseSerializedParam` splits on every colon; `buildArgsParam` writes dates with literal colons.
- `deepDiff` returns the whole update when `initialArgs` is undefined, and `url.test.js:302-333` pins the resulting write.
- `setQueryParams` is the only emit of `UPDATE_QUERY_PARAMS` in the ranges read, and it is guarded by change detection; `getDerivedStateFromProps` writes `customQueryParams` without an emit.
- The manager stores the full globals object as `userGlobals`, and the preview re-applies its own delta in `GlobalsStore.set`.
- A ref's `STORY_PREPARED` payload is spread whole, and `storyUpdates` is applied after `addRefIds`.
- `closeSettings` throws after a ref story unless the host has the id.
- The preview's prefix match, and the `STORY_SPECIFIED` navigation on a ref route.
- `isPending()` excludes `played`, `completing` and `completed`, and `afterEach` follows.
- `ZoomIFrame`'s second effect; the `{frame ?? <IFrame/>}` shape of the slot in #36971.
- `getEventMetadata` throws without a `source`; every module's `api` is merged into one API.
- A sync reply is sent only when the hub's vector dominates the request's; an acknowledged command has no other timeout.
- The readiness, preload and `setOptions` line numbers of 20.5, row 9.
- `Channel.receive` exists on `next` and runs every listener.

**Taken from the reviews, not re-opened:** `manager-api/root.tsx:286-330`, `:365-392`, `:452-458`, `:484-534`; `manager-api/store.ts`; `manager-api/lib/stories.ts:241-249`, `:330-349`; `manager/App.tsx`; `ReviewProvider.tsx:129`; `viewport/useViewport.ts`; `ct/Panel.tsx`; `manager/container/Panel.tsx`; `shared/checklist-store/checklistData.tsx:418`; `pm/getEventSourceUrl.ts`; `core-server/utils/event-senders.ts`; `pstore/StoryStore.ts`; the `stories.test.ts` line ranges; every e2e spec line range; the grep for `SET_CURRENT_STORY` sites and for `STORY_ARGS_UPDATED` listeners; the node evaluation of the two string functions; es-toolkit's `isEqual` shortcut; the #36971 diff outside the ranges above.

**Taken from the maps, not re-opened:** old-ref behaviour at release tags; `ArgRow.tsx:119`; the call-site counts; `isEqual` timings; `shared/constants/environments-support.ts`.

**Files named here that do not exist on `next`:** `mprev/useCanvasSelection.ts`, `CanvasStory.tsx`, `CanvasSeats.tsx`, `PreviewInstanceFrame.tsx`, `CanvasContract.stories.tsx`, `CanvasFrameLayer.tsx`, `pm/frames.ts`, `mapi/sessions.ts`, `mapi/instances.ts`. They belong to Phases 1, 4, 7 and 8. Of these only `pm/frames.ts` exists in the prototype. The prototype's own files are `mprev/utils/canvasSeat.ts` and `canvasFrames.ts`, and in `manager/components/story/`: `Story.tsx`, `PreviewFrameSurface.tsx`, `framePool.ts`, `frameHost.ts`, `framePositioner.ts`, `frameFacts.ts`, `storyInstance.ts`, `openInCanvas.ts`, `storySrc.ts`, `usePreviewFrame.ts`, `forwardKeydown.ts`.

**Claims of the first draft of this section that the reviews showed wrong, corrected here:**
- "An ordinary user sees the same behaviour apart from seven differences": twenty-four.
- "W1 makes W2 a no-op and nothing else changes": it also removed the only `UPDATE_QUERY_PARAMS` a navigation sends. The frame URL is now a job of the binding.
- "A string in a frame URL always goes through `mergeSerializedParams`": that function truncates values with a colon. Fixed first.
- "The raw path is today's cold path": it is every seat that is not the route's current story.
- "W1 closes the leaks": not the one at canvas mount.
- "W2 writes today's `updateArgsParam` result" and "a docs-edited story writes none": the two contradicted each other; today's writer writes the full args.
- "`args` and `globals` return with W1": W1 wrote args only. It now re-attaches the last globals string.
- "A delta is delivered with `UPDATE_STORY_ARGS`": a `deepDiff` object is not a shallow patch. Two forms.
- "Idle means no phase in which `isPending()` holds": not a safe gate.
- "Zero extra reloads": at most one per delivery.
- "Case 12: a global the user had changed": the re-push bites for keys the user did not change.
- "The layer sits in the `frame` slot and the host seat keeps React as the writer": the slot replaces the host iframe.
- "`Zoom.IFrame`'s only live effect is the attribute flip": it also blocks re-renders.
- "A re-seat is a pointer move plus a replay; the slot stays the single copy": two documents hold two states. Converge first; an intent copy.
- "`shows()` then activate without posting means nothing to send": #36971 also requires equal globals.
- "Grant revocation is replaced by a boot-contract precondition": the grant is independent of the boot contract. Layer records are never granted.
- "Role-addressed outbox entries are re-resolved": story-addressed ones are dropped.
- "Replies in flight are not forwarded": an acknowledged command would never settle.
- "PR 1.2's kill switch still finds the element by id": the switch is removed before PR 8.9.
- "Every seat has a session": an unbound layer seat has none; it is logged.
- "The session is resolved from `story.refId`" with no further rule: a ref could write that field.
- "`{ globals: true }` goes through `api.updateGlobals`": not for a foreign instance.
- "PR 8.3 has no behaviour change and depends on nothing": an interface with no caller. Folded into PR 8.4.
- "The quoted §18.4 sentence": it was R9's bullet. The real sentence is quoted now.
- "`closeSettings` selects by host id": it throws.
- "W4 adds a replace per navigation": the count goes down.

**Still UNVERIFIED:** every item marked so above; all browser and React scheduling behaviour; old refs; Playwright's frame naming; hidden-frame throttling; third-party consumers of the intermediate URL, of the DOM contract and of direct state reads; whether the dev server relays a service command's result to the manager; how often a Date reaches the URL. Nothing was executed. For what the prototype built and ran, see Prototype status near the top; the design of this section was not executed.
