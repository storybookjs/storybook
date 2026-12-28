# Preview instances in the manager

The [RFC](./rfc-preview-instances.md) explains the user experience and the choices still open. This reference follows a frame from registration through reuse and adoption by the canvas. Paths below are relative to [`code/core/src`](./code/core/src/) unless they start with `code/`.

## Prototype status

The review grid uses the pool for thumbnails. The canvas and composed previews register their frames. The internal demo exercises live reuse, scoped panels and opening a pooled story in the canvas. These APIs are internal.

## Ownership

Two copies of a story may share an index entry. Two successive stories may share an iframe. Reloading that iframe replaces its document while preserving its window identity. These lifetimes determine where the manager keeps state.

| Owner | Lifetime and responsibility |
| --- | --- |
| [Frame registry](./code/core/src/channels/postmessage/frames.ts) | One per JavaScript realm. Records the current address, element, role and mode. Coordinates play turns. |
| [Frame host](./code/core/src/manager/components/story/frameHost.ts) | One per surface. Owns the DOM elements and tracks the events of each live frame across leases. |
| [Frame pool](./code/core/src/manager/components/story/framePool.ts) | One per surface. Assigns leases, queues requests and decides which documents can stay warm. |
| [Story instance](./code/core/src/manager/components/story/storyInstance.ts) | One live holder. A single subscription updates the holder's state and outstanding edits before passing events to its panels. |
| [Instance scope](./code/core/src/manager/components/story/PreviewInstanceScope.tsx) | One React subtree. Connects the manager hooks in that subtree to the current holder. |
| [Canvas](./code/core/src/manager/components/preview/FramesRenderer.tsx) | Follows the route. Keeps the existing manager API and DOM addresses for the host and composed previews. |

A **holder** is the part of the page currently using a frame. When an embedded Button gives its live frame to a Card, the manager can reuse the loaded JavaScript. The Card needs fresh args, globals and panel state. If the Button immediately remounts before the frame changes hands, it can resume its own connection.

## Routing and trust

[`PostMessageTransport`](./code/core/src/channels/postmessage/index.ts) resolves `MessageEvent.source` against each registered iframe's current `contentWindow`. This distinguishes windows that share an origin, path and story ID.

| Registered frame | Address | Inbound channel events |
| --- | --- | --- |
| Host canvas | `storybook-preview-iframe` | Page channel and main-frame subscribers. The registry consumes play requests and ends. |
| Composed canvas | `storybook-ref-<refId>` | Page channel. The registration supplies the ref ID even if the message states another. |
| Live embedded instance | `storybook-instance-<n>` | Subscribers of that instance only. The transport assigns the instance ID from the record. |
| Muted instance | Same instance namespace | Dropped before channel deserialization. |

An embedded ref uses an instance address and carries its `refId` separately. Its events remain scoped. Page-channel messages lose any claimed `instanceId`. A scoped frame cannot carry `data-is-storybook`, which the manager uses for canvas delivery.

Registration returns a disposer tied to the exact record. Late cleanup cannot unregister its replacement. Replacing an element releases the previous element's play turns. Re-registering the same element under a new ID moves its outstanding requests. Multiple transports in the same realm deliver a given message to the registry once.

Unregistering an instance retires its window in a weak set. A late message from that window is ignored unless the window is registered again. The host must unregister **before** removing the iframe, while `contentWindow` is still available.

### Compatibility boundaries

- In development the manager normally checks the assigned origin and pins outgoing messages to that origin. Window identity survives navigation, so both checks matter. Built Storybooks allow redirects across origins. The existing `security.insecureIframeMessaging` opt-out relaxes sender checks. Muted and scoped routing still apply.
- The transport parses serialized instance messages with symbol revival disabled. The global channel retains its existing parser settings. Registration identifies the sender. Payloads still need validation.
- An addressed instance send goes directly to its window. An unknown instance ID is dropped. A frame on its initial `about:blank` document receives no send. The holder keeps pending edits until the preview can accept them.
- Outbound canvas traffic still uses the loaded iframe's DOM ID and the existing active-frame fallback. Unregistered `data-is-storybook` frames retain the legacy sender path for custom managers. Ordinary page broadcasts exclude instances.
- The registry uses `Symbol.for('storybook.channels.preview-frames')` so separately bundled copies can agree on identities. Code already running in the manager can reach it. This mechanism provides routing isolation within the channel. Same-origin scripts, shared browser storage, the dev server and service traffic have their own trust and lifetime rules.

## Acquiring a frame

[`Story`](./code/core/src/manager/components/story/Story.tsx) checks the ref against the manager's configured refs before requesting a frame. An unknown ref reports an error without allocating one. [`getStorySrc`](./code/core/src/manager/components/story/storySrc.ts) uses the manager's preview URL builder, disables inherited args and encodes the supplied args and globals where possible.

| Placement | Behavior |
| --- | --- |
| Live story outside a live surface | React owns a dedicated iframe. Changing args or globals uses the channel. Changing the story or ref replaces the iframe. |
| Live story in a live `PreviewFrameSurface` | The story requests a frame near the viewport. The pool can reuse a document for another story of the same Storybook. |
| `<Story mode="static">` | A dedicated muted iframe uses `embed` and `freeze`. Its URL carries the initial values. It has no live controller or play. |
| Review grid | A static surface leases muted frames directly. The grid retains control of sizing and loading. |

### Two independent limits

The pool bounds the number of frames. The [boot scheduler](./code/core/src/manager/components/review/components/previewScheduler.ts) bounds how many new documents normally start together across pools. A warm lease needs no boot slot.

| Policy | Default in this branch |
| --- | --- |
| Live surface | 8 total frames, including up to 3 parked |
| Review surface | 48 total frames, including up to 4 parked where moving preserves the document |
| Shared scheduler | 3 concurrent starts. A slot expires after 1.5 seconds if still held. Hover or focus can force a queued review preview to start. |

These are scheduling choices. A timed-out boot can still be loading when the next one starts.

[`PreviewFrameSurface`](./code/core/src/manager/components/story/PreviewFrameSurface.tsx) keeps the pool and host together. The lifecycle of a lease is as follows.

1. Live stories and review thumbnails [observe the nearest scrolling container](./code/core/src/manager/components/story/useFrameVisibility.ts). They acquire near the viewport and release farther away to avoid churn. Each free boot slot goes to the oldest currently visible request first. Offscreen holders can yield under pressure.
2. Prefer a warm match within the host or the requested ref's partition. Otherwise reuse an eligible frame there, evict the oldest parked frame if needed, or wait. A different ref always needs its own partition.
3. For a fresh frame, read the current URL again when the scheduler grants the boot. A selection made while queued can change that URL. Cancellation frees the slot. URL construction errors go to the requester and the queue continues.
4. On release, detach the panel scope and hide the frame. Defer final disposal so the same holder can resume its `StorySession` during an immediate remount. A different holder gets a new connection.
5. Give a busy render up to two seconds to settle. Discard frames that are still busy, have begun playing or are waiting to play. Park eligible idle frames and trim the oldest excess.

Parking sends `UNSELECT_STORY` to a live preview. [`PreviewWithSelection`](./code/core/src/preview-api/modules/preview-web/PreviewWithSelection.tsx) clears selection and tears down the current and mounted renders, which can differ. The next selection waits for teardown. A parked document can still execute scripts.

Unselection has no acknowledgement. A preview with a pending render can ignore it, for example if a remount starts just after the idle check. Older previews may ignore it too. The next holder has to handle a document that still shows the requested story.

### Placement, focus and thumbnails

Where `moveBefore` is available, a live iframe sits in its story's slot and moves to a hidden parking element on release. Ordinary removal and reinsertion can reload the document, including when a framework reorders an ancestor.

Elsewhere, live frames stay in a layer over the surface. [`framePositioner.ts`](./code/core/src/manager/components/story/framePositioner.ts) tracks slot movement, scaling and ancestor clipping. The surface belongs around the scroll content. A rectangular clip in the layer cannot reproduce every rounded corner or stacking relationship of a child iframe.

Hidden frames are inert, outside the tab order and hidden from assistive technology. The manager explicitly broadcasts changes to its inert state to live instances. A revealed, focused host instance may forward a validated keyboard event directly to the page shortcut handler. Embedded refs have no such handler.

[`usePreviewThumbnail`](./code/core/src/manager/components/review/components/usePreviewThumbnail.ts) requests an exact match on the preview URL. A frozen document cannot switch stories. The grid listens separately for resize messages, checks their source window and asks for fresh dimensions on reuse and load. The summary keeps mounted previews in place while hidden. A hot update [reloads and freezes the thumbnail again](./code/core/src/preview-api/modules/preview-web/setupStoryFreezer.ts).

Muted frames are registered while shown. Without `moveBefore`, the host retires the window and removes the iframe on release. The static pool keeps zero parked documents in that case.

## Applying edits and reusing a live document

The holder exposes `booting`, `prepared`, `rendered` and `error` states, plus the reported render phase. Its snapshot can include args, initial args, arg types, parameters, user globals, story overrides and global types.

Props describe the values requested by the owner. Panel edits overlay those values until the owner changes the same key. The preview can also update its own args. The holder tracks what was requested, sent and reported separately. This lets a second edit restore a value the story changed, and lets an immediate **Open in canvas** include an edit awaiting acknowledgement.

On a new document, the first render starts with what the URL can carry. Values that require channel delivery may arrive after preparation. A silent document reports an error after ten seconds from load, with additional time for a detectable same-origin preview that is still starting. A late response can clear that error.

A warm document may already hold values for several stories. While the frame is hidden, the new holder works through these steps.

1. Wait for outstanding renders and play requests to settle. Apply the desired globals and restore leftover keys to the document's initial values. Omitted globals on a reused host frame start from the host toolbar's current values.
2. Reset the target story's args, then apply the requested changes to those defaults. Wait for reports so one update cannot silently undo the next.
3. Select the story after the frame settles. If the preview already has that selection, use its recorded preparation data and force a remount. Panels still receive preparation information.
4. Reveal the new rendering once it progresses far enough, including when it requests a play turn. A reported error can also reveal the frame.

A step can advance after two seconds without a reply. The overall five-second timer bounds a single attempt. A document replacement during this sequence can restart it up to twice. If a reused ref fails the exchange, the manager drops the frame and uses fresh documents for that ref. A missing story has its own error path.

## When a frame is idle

A rerender triggered by an args change can finish while an earlier play is still typing. Conversely, play can finish before the rerender. **The latest phase alone cannot establish idleness.**

Both the holder and the frame history use [`FrameActivity`](./code/core/src/manager/components/story/frameActivity.ts). Each maintains its own counters because their lifetimes differ.

- Each `loading` starts a render cycle. Track play tokens independently, including while a request waits for a turn. A frame must finish its work before another holder or the canvas can take it.
- A holder tracks work for its own lifetime. [`frameFacts.ts`](./code/core/src/manager/components/story/frameFacts.ts) tracks the document across holders and retains reports for canvas adoption. A hot update can announce globals again. The holder detects a reload by the sender ID, and the canvas checks the iframe document.
- Current previews close a render cycle with `finished` or `aborted`. A play turn request, `completing` or `afterEach` already tells the manager to wait for `finished`. One failed play can emit `errored` twice, so counting errors would let a busy frame change hands.
- Older composed previews can end at `completed` or `STORY_THREW_EXCEPTION`. The holder allows 100 ms for a later phase to arrive before relying on those signals. Composed frames stay in their own pool partition and cannot move to the canvas.

[`StoryRender`](./code/core/src/preview-api/modules/preview-web/render/StoryRender.ts) builds on the teardown work in [#37871](https://github.com/storybookjs/storybook/pull/37871). Remounts sharing a teardown share its replacement render. A remount that supersedes several completing passes reports each outstanding abort before replacing the controller. A permanent teardown still unmounts if story cleanup rejects. A remount preserves the existing DOM while it can be reused.

### Play turns

[`playTurn.ts`](./code/core/src/preview-api/modules/preview-web/playTurn.ts) coordinates with the registry using [three internal events](./code/core/src/shared/constants/preview-instance.ts). A framed selection preview recognizes instance mode from its window name. The manager independently resolves the sender by window. A name alone grants no authority.

| Event | Direction | Meaning |
| --- | --- | --- |
| `PLAY_TURN_REQUESTED` | Preview to manager | A play is ready. The preview supplies its story ID and a token unique to the request within that document. |
| `PLAY_TURN_GRANTED` | Manager to preview | The matching request may proceed. |
| `PLAY_TURN_ENDED` | Preview to manager | The play ended, a waiter aborted, or the document received a grant it did not request. |

A token combines a document key and a counter. The registry validates tokens and matches each one with the frame ID. Duplicate requests keep their place. An old end message cannot release a different request. A new document can return a repeated grant left over from its predecessor.

The manager grants one turn at a time in request order. Each frame can have eight requests waiting, dropping its oldest when full. Removing a frame releases its requests. After ten seconds the manager passes the turn on even if the earlier play is still running. That preview's own activity still matters for reuse.

The main canvas, older previews without this protocol and inline docs renders can play independently. The protocol does not provide commands to defer or cancel arbitrary play functions. Autoplay and stories that mount inside play need explicit semantics before adding such commands.

## Connecting panels

[`instanceScope.ts`](./code/core/src/manager/components/story/instanceScope.ts) provides a scoped view of the manager API and state. One live story can attach at a time. Listeners move with the binding. While unbound the scope reaches no preview. Navigation and page shortcuts remain with the host.

| Consumer | State and behavior |
| --- | --- |
| [Controls](./code/core/src/controls/components/ControlsPanel.tsx) | Edits target the current instance. Delayed writes through an entry owned by a previous instance or story are ignored. Save and create controls are hidden. |
| [Interactions](./code/core/src/component-testing/components/renderLifecycle.ts) | The tab title and panel share a session keyed by the scoped channel. The page has a separate session. A title mounted during play records calls for a panel opened later. The panel resets collapsed steps when its session changes. |
| [Actions](./code/core/src/actions/containers/ActionLogger/index.tsx) | The mounted panel keeps its own log. A holder change clears it even when both holders show the same story. |
| [Frame toolbar](./code/core/src/manager/components/story/FrameToolbar.tsx) | Global tools, including Outline and Measure when enabled, read and update the instance through manager hooks. |

The [instrumenter](./code/core/src/instrumenter/instrumenter.ts) stores debugger state on the same-origin instance's iframe element. The element survives a document reload during step-back. Other previews retain the parent-window path, which can become detached across origins. Page-level test discrepancy reports still travel on the page channel.

## Composed stories on the canvas

[`Preview.tsx`](./code/core/src/manager/components/preview/Preview.tsx) compares both story ID and ref ID when selection changes. The [Controls gate](./code/core/src/controls/components/ControlsPanel.tsx) tracks readiness by ref on the page and by channel inside a scope. In development the normal milestone for requesting server docgen is `STORY_FINISHED`, with an earlier `STORY_PREPARED` option. The [panel container](./code/core/src/manager/container/Panel.tsx) handles unchanged selections and preparation that precedes the index entry.

[`globals.ts`](./code/core/src/manager-api/modules/globals.ts) remembers each ref's declared keys, defaults, last known values, pending sends and story overrides.

1. Derive host choices from differences against the host's initial globals. Before that report, use keys supplied in the URL.
2. Send changes for declared keys to the shown ref. Restore its defaults for previously pushed keys the user reset.
3. Match replies to pending writes so an earlier reply cannot erase a later choice. Overlay the visible story's overrides on the host user globals. Restore the host story's overrides when returning to the host.
4. Keep ref reports out of the [URL writer](./code/core/src/manager-api/modules/url.ts). The host supplies toolbar definitions. Unsupported ref-only globals can still produce a warning.

## Opening a story in the canvas

[`openInCanvas.ts`](./code/core/src/manager/components/story/openInCanvas.ts) handles state transfer. [`canvasSeat.ts`](./code/core/src/manager/components/preview/utils/canvasSeat.ts) can also transfer the iframe. An eligible frame can move without reloading. The state transfer also works when the canvas needs a fresh document.

### State transfer

The target must be an indexed story. For an already prepared, visible selection the manager can apply changes directly. Otherwise it selects the story with URL-safe args and globals, then sends remaining differences after matching preparation and globals reports. Another promotion, a different story or ref selection, or a 15-second deadline cancels pending work and retires the navigation's unclaimed frame.

The manager omits function-valued args from the patch. A ref carries its story and args. For a host story, `experimental_openInCanvas({ globals: false })` preserves the page toolbar's choices.

### Document transfer

Only a pooled, revealed, same-origin host instance showing the selected story can offer its iframe. The document must be connected, current, idle and replayable. The browser must support `moveBefore`. Keeping the page globals also requires the frame to have matching user globals.

1. Detach the element and its recorded facts from the surface. Up to two offers can wait hidden for the next canvas selection. A spare that takes focus, changes document or becomes unusable is evicted.
2. On canvas mount, choose a matching story and view mode. On navigation within an active canvas, also require matching manager user globals and, for a prepared story, matching args. Discard unused offers. The canvas does not keep its outgoing frame as a spare.
3. Move the iframe into place and apply the canvas ID, title, loaded and active attributes. Clear its window name so future plays use canvas behavior. Preserve focus when replacing a focused canvas. Consumers that cached the old element must query by ID again.
4. Keep incoming events scoped through the swap. On navigation, deliver the selection locally so manager listeners run without asking the preview to select twice. After mount, register the element as main and replay the recorded reports into the page channel.
5. Replay the host announcement if needed, selection, preparation with current args, globals, and reports from the last play and latest render. Include relevant Interactions, accessibility and snippet reports. Exclude commands. Reset edits left on other stories in the document.

Only live local frames in browsers with `moveBefore` keep a render log, limited to 2,000 events. Overflow or missing preparation prevents adoption. The canvas checks the document again before replay and reloads if the document changed or replay is no longer possible.

## Verification and further work

- [Registry tests](./code/core/src/channels/postmessage/frames.test.ts) and [transport tests](./code/core/src/channels/postmessage/index.test.ts) exercise same-URL windows, origin handling, forged labels, stale messages and play ordering.
- [Surface stories](./code/core/src/manager/components/story/PreviewFrameSurface.stories.tsx) and [scope stories](./code/core/src/manager/components/story/PreviewInstanceScope.stories.tsx) exercise placement, reuse, delayed panels and isolation. Mock previews let tests withhold replies. Real-preview variants exercise the running Storybook and its addons.
- [The internal E2E suite](./code/e2e-internal/preview-instances.spec.ts) drives the development demo, the ordinary canvas and review. It checks document identity where supported. The typing replay check skips browsers where focus cannot transfer from a manager control into the frame. The prototype encountered that limitation in Firefox 142.
- For manual composition checks, the internal [configuration](./code/.storybook/main.ts) accepts `STORYBOOK_DEMO_REF_URL` for a ref named `demo` and `STORYBOOK_DEMO_REFS` for a JSON map of refs. Check matching host and ref story IDs, a direct ref link, differing defaults and older previews.

Before expanding this interface, exercise service commands in flight during a swap, static builds, cross-origin refs and pages without a main preview. A durable session would need rules for URL restoration, shared addon state, service ownership and simultaneous results for the same story.

Related work includes the [sender checks in #36726](https://github.com/storybookjs/storybook/pull/36726), the [preview pool in #36971](https://github.com/storybookjs/storybook/pull/36971), [autoplay in #36893](https://github.com/storybookjs/storybook/pull/36893) and the [sender](https://github.com/storybookjs/storybook/pull/38132), [nested docs frame](https://github.com/storybookjs/storybook/pull/38139) and [composition](https://github.com/storybookjs/storybook/pull/38245) changes around `kasper/live-editing`. Any further routing restrictions need to account for a docs preview hosting child frames and for a composed instance whose DOM ID belongs to the instance namespace.
