import { createContext } from 'react';

import type { ChannelEvent } from 'storybook/internal/channels';
import { RESET_STORY_ARGS, SET_GLOBALS } from 'storybook/internal/core-events';
import type { StoryId } from 'storybook/internal/types';

import type { API } from 'storybook/manager-api';

import {
  MAIN_FRAME_ID,
  createPreviewFrameId,
  getPreviewFrame,
  registerPreviewFrame,
  subscribeToPreviewFrame,
  unregisterPreviewFrame,
} from '../../../../channels/postmessage/frames.ts';
import {
  type FrameFactsTracker,
  type ReplayMode,
  isSameState,
  trackFrameFacts,
} from '../../story/frameFacts.ts';
import { canMoveFrames } from '../../story/frameHost.ts';
import { REGISTER_CANVAS_FRAMES } from './canvasFrames.ts';

/**
 * Set to `false` and the main preview never takes the frame of a `<Story>`. With `true` a `<Story>`
 * that is opened in the canvas gives its frame, and the canvas shows that very document.
 */
export const CANVAS_TAKES_WARM_FRAMES: boolean = true;

/**
 * With `false` the iframe of the main preview is removed with it, on a page without a canvas. Set
 * to `true` and an idle one is kept aside, and the canvas takes it back when it returns to the same
 * entry. A kept document stays alive while it is hidden.
 */
export const CANVAS_KEEPS_ITS_FRAME: boolean = false;

/** How many frames wait for the canvas at most. The one that waits longest goes first. */
export const MAX_SPARE_CANVAS_FRAMES = 2;

export interface CanvasSelection {
  storyId?: StoryId;
  viewMode?: string;
  /** The composed Storybook of the selected story, when it is not one of this Storybook. */
  refId?: string;
}

type SeatApi = Pick<API, 'emit' | 'getChannel' | 'getUserGlobals' | 'getData'>;

/** What `FramesRenderer` tells the iframe of the main preview about the canvas it mounts in. */
export interface CanvasSeatMount {
  api: SeatApi;
  selection: CanvasSelection;
}

export const CanvasSeatContext = createContext<CanvasSeatMount | undefined>(undefined);

export type SpareOrigin = 'canvas' | 'story';

export interface SpareFrameOffer {
  /** The id the frame is registered under as a preview instance. */
  id: string;
  element: HTMLIFrameElement;
  facts: FrameFactsTracker;
}

export interface CanvasSeatOptions extends CanvasSeatMount {
  /** Whether the main preview is the one on screen, and not a composed Storybook. */
  active: boolean;
  /** The URL the iframe React made boots with, if no frame takes its place. */
  src: string;
  /** Whether the frame of the canvas waits for the next canvas when this one unmounts. */
  keep: boolean;
  /** Called when another iframe becomes the main preview. */
  onElement: (element: HTMLIFrameElement) => void;
}

export interface CanvasSeatHandle {
  /** Call once effects ran: tells the manager what a frame that was taken shows. */
  afterMount: () => void;
  /** The canvas unmounts. Call before React removes its elements. */
  unmount: () => void;
}

export interface SpareFrameInfo {
  id: string;
  origin: SpareOrigin;
  storyId?: StoryId;
  viewMode?: string;
}

interface SpareFrame extends SpareFrameOffer {
  origin: SpareOrigin;
  stop: () => void;
}

interface Seat {
  element: HTMLIFrameElement;
  facts: FrameFactsTracker;
  options: CanvasSeatOptions;
  className: string;
  /** Set while the frame is the canvas in the page but its events are not passed on yet. */
  heldAs?: string;
  /** What the manager hears once the frame's events are passed on. */
  replay?: ReplayMode;
  resets: StoryId[];
  stop: () => void;
  timer?: ReturnType<typeof setTimeout>;
}

/** The realm's one canvas seat. Its state is closed over, so only these functions reach it. */
interface CanvasSeatStore {
  hasSpare: (mount: CanvasSeatMount) => boolean;
  mount: (element: HTMLIFrameElement, options: CanvasSeatOptions) => CanvasSeatHandle;
  reseat: (selection: CanvasSelection) => boolean;
  offer: (offer: SpareFrameOffer) => boolean;
  list: () => SpareFrameInfo[];
  clear: () => void;
}

const STORE_SYMBOL = Symbol.for('storybook.manager.canvas-seat');

const PARKING_STYLE =
  'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';

const PARKED_ATTRIBUTES = ['inert', 'aria-hidden', 'tabindex', 'data-frame-state', 'style', 'name'];

interface MovingParent {
  moveBefore: (node: Node, child: Node | null) => void;
}

const move = (parent: Node, element: HTMLIFrameElement, before: Node | null) =>
  (parent as unknown as MovingParent).moveBefore(element, before);

// A preview reads the name of its window to know whether it is a preview instance.
const setWindowName = (element: HTMLIFrameElement, name: string) => {
  try {
    if (element.contentWindow) {
      element.contentWindow.name = name;
    }
  } catch {
    // The document is of another origin.
  }
};

const isOwnOrigin = (element: HTMLIFrameElement): boolean => {
  try {
    return !!element.contentWindow?.location.href;
  } catch {
    return false;
  }
};

// Only a document that rests, and that the manager can be told about, waits for the canvas.
const canWait = (element: HTMLIFrameElement, facts: FrameFactsTracker): boolean =>
  canMoveFrames() &&
  element.isConnected &&
  isOwnOrigin(element) &&
  facts.get().connected &&
  !facts.get().overflowed &&
  facts.isCurrentDocument() &&
  facts.isIdle() &&
  !!facts.getReplay('boot');

const showsSelection = (facts: FrameFactsTracker, { storyId, viewMode }: CanvasSelection) => {
  const { shows } = facts.get();
  return !!shows && shows.storyId === storyId && shows.viewMode === (viewMode ?? 'story');
};

const canReplay = (api: SeatApi) => typeof api.getChannel?.()?.receive === 'function';

function createStore(): CanvasSeatStore {
  let spares: SpareFrame[] = [];
  let seat: Seat | undefined;
  let parking: HTMLElement | undefined;
  // Whether the manager heard a document of this Storybook announce its globals and their types.
  let announced = false;

  const getParking = (element: HTMLIFrameElement): HTMLElement => {
    if (!parking?.isConnected) {
      parking = element.ownerDocument.createElement('div');
      parking.setAttribute('data-canvas-frame-parking', '');
      parking.setAttribute('aria-hidden', 'true');
      parking.style.cssText = PARKING_STYLE;
      element.ownerDocument.body.appendChild(parking);
    }
    return parking;
  };

  // A hidden document that takes the focus of the page is removed, and the focus handed back.
  let lastBlurred: unknown;
  let watched: Document | undefined;
  const onFocusOut = (event: Event) => {
    lastBlurred = event.target;
  };
  const guardFocus = () => {
    const thief = spares.find(({ element }) => element.ownerDocument.activeElement === element);
    if (!thief) {
      return;
    }
    const { body } = thief.element.ownerDocument;
    const previous = lastBlurred;
    evict(thief);
    (previous instanceof HTMLElement && previous.isConnected ? previous : body).focus();
  };
  const onWindowBlur = () => {
    guardFocus();
    setTimeout(guardFocus, 0);
  };
  const watchFocus = () => {
    const next = spares[0]?.element.ownerDocument;
    if (next === watched) {
      return;
    }
    watched?.removeEventListener('focusout', onFocusOut, true);
    watched?.defaultView?.removeEventListener('blur', onWindowBlur);
    watched = next;
    lastBlurred = undefined;
    watched?.addEventListener('focusout', onFocusOut, true);
    watched?.defaultView?.addEventListener('blur', onWindowBlur);
  };

  function evict(spare: SpareFrame) {
    spares = spares.filter((other) => other !== spare);
    spare.stop();
    if (getPreviewFrame(spare.id)?.element === spare.element) {
      unregisterPreviewFrame(spare.id);
    }
    spare.element.remove();
    watchFocus();
  }

  // A spare that renders again, got another document, or said too much is of no use to the canvas.
  const keepSpare = (spare: SpareFrame) => {
    spare.stop = subscribeToPreviewFrame(spare.id, (event) => {
      const { documents } = spare.facts.get();
      spare.facts.record(event);
      if (spare.facts.get().documents !== documents || !canWait(spare.element, spare.facts)) {
        evict(spare);
      }
    });
    spares.push(spare);
    spares.slice(0, Math.max(0, spares.length - MAX_SPARE_CANVAS_FRAMES)).forEach(evict);
    watchFocus();
  };

  const hide = (element: HTMLIFrameElement) => {
    const { offsetWidth, offsetHeight } = element;
    const hadFocus = element.ownerDocument.activeElement === element;
    element.removeAttribute('style');
    if (offsetWidth && offsetHeight) {
      element.style.width = `${offsetWidth}px`;
      element.style.height = `${offsetHeight}px`;
    }
    element.style.position = 'absolute';
    element.style.border = '0';
    element.style.visibility = 'hidden';
    element.style.pointerEvents = 'none';
    element.setAttribute('inert', '');
    element.setAttribute('aria-hidden', 'true');
    element.setAttribute('data-frame-state', 'parked');
    element.tabIndex = -1;
    if (hadFocus) {
      element.blur();
    }
    move(getParking(element), element, null);
  };

  // The frame stops being the main preview: nothing addressed to the canvas reaches it anymore.
  const park = (element: HTMLIFrameElement, facts: FrameFactsTracker) => {
    if (!canWait(element, facts)) {
      return false;
    }
    const id = createPreviewFrameId();
    hide(element);
    element.removeAttribute('data-is-storybook');
    element.removeAttribute('data-is-loaded');
    element.removeAttribute('class');
    element.id = id;
    element.name = id;
    element.title = id;
    setWindowName(element, id);
    registerPreviewFrame(element, { id, kind: 'instance', mode: 'live' });
    keepSpare({ id, element, facts, origin: 'canvas', stop: () => {} });
    return true;
  };

  // Puts a spare frame where `reference` is and makes it the main preview of the page.
  const show = (
    spare: SpareFrame,
    reference: HTMLIFrameElement,
    className: string,
    active: boolean
  ) => {
    const { element } = spare;
    const { parentNode } = reference;
    if (!parentNode) {
      return false;
    }
    move(parentNode, element, reference);
    PARKED_ATTRIBUTES.forEach((name) => element.removeAttribute(name));
    element.removeAttribute('data-preview-frame');
    element.className = className;
    reference.removeAttribute('id');
    element.id = MAIN_FRAME_ID;
    element.title = MAIN_FRAME_ID;
    element.setAttribute('data-is-storybook', active ? 'true' : 'false');
    element.setAttribute('data-is-loaded', 'true');
    setWindowName(element, '');
    return true;
  };

  // From here on the frame's events reach the global channel.
  const feed = (current: Seat) => {
    current.stop();
    current.heldAs = undefined;
    registerPreviewFrame(current.element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
    current.stop = subscribeToPreviewFrame(MAIN_FRAME_ID, (event) => {
      announced ||= event.type === SET_GLOBALS;
      current.facts.record(event);
    });
  };

  // The spare becomes the seat's frame. Its events are kept, not passed on, until `release`.
  const hold = (current: Seat, spare: SpareFrame) => {
    spares = spares.filter((other) => other !== spare);
    spare.stop();
    watchFocus();
    current.element = spare.element;
    current.facts = spare.facts;
    current.heldAs = spare.id;
    current.stop = subscribeToPreviewFrame(spare.id, spare.facts.record);
    // Args another holder left with other stories of the document are not the canvas's.
    current.resets = spare.origin === 'story' ? spare.facts.getEditedStories() : [];
    current.options.onElement(spare.element);
  };

  const release = (current: Seat) => {
    current.timer = undefined;
    if (seat !== current || !current.heldAs) {
      return;
    }
    const { facts, replay, resets } = current;
    const { api } = current.options;
    const announcement = announced ? undefined : facts.getAnnouncement();
    const replayed = replay ? facts.getReplay(replay) : [];
    current.replay = undefined;
    current.resets = [];
    feed(current);
    if (!replayed) {
      // The document cannot be described anymore: a new one describes itself.
      current.element.contentWindow?.location.reload();
      return;
    }
    announced ||= !!announcement;
    const channel = api.getChannel();
    const events: ChannelEvent[] = [...(announcement ? [announcement] : []), ...replayed];
    events.forEach((event) => channel?.receive?.(event));
    resets.forEach((storyId) =>
      api.emit(RESET_STORY_ARGS, { storyId, options: { target: MAIN_FRAME_ID } })
    );
  };

  const releaseSoon = (current: Seat) => {
    clearTimeout(current.timer);
    current.timer = setTimeout(() => release(current), 0);
  };

  const getUsable = () => spares.filter((spare) => canWait(spare.element, spare.facts)).reverse();

  // The canvas takes a frame only if it shows the selection: the manager is told what it shows.
  const pickForMount = ({ api, selection }: CanvasSeatMount): SpareFrame | undefined =>
    selection.storyId && !selection.refId && canReplay(api)
      ? getUsable().find((spare) => showsSelection(spare.facts, selection))
      : undefined;

  // A warm frame can take over without a word only if it holds what the manager holds.
  const isBindable = (spare: SpareFrame, selection: CanvasSelection, api: SeatApi) => {
    const { facts } = spare;
    if (!showsSelection(facts, selection) || !facts.isIdle() || !facts.getReplay('navigate')) {
      return false;
    }
    const { userGlobals, args } = facts.get();
    if (!isSameState(userGlobals, api.getUserGlobals())) {
      return false;
    }
    const entry = selection.storyId ? api.getData(selection.storyId) : undefined;
    return entry?.type !== 'story' || !entry.prepared || isSameState(entry.args, args);
  };

  return Object.freeze<CanvasSeatStore>({
    hasSpare: (mount) => !!pickForMount(mount),
    mount: (element, options) => {
      const current: Seat = {
        element,
        facts: trackFrameFacts(element),
        options,
        className: element.className,
        resets: [],
        stop: () => {},
      };
      const spare = pickForMount(options);
      // A frame that waited for this canvas is taken now, or not at all.
      spares.filter((other) => other !== spare).forEach(evict);

      if (spare && show(spare, element, current.className, options.active)) {
        element.remove();
        hold(current, spare);
        current.replay = 'boot';
      } else {
        if (spare) {
          evict(spare);
        }
        if (!element.getAttribute('src')) {
          element.setAttribute('src', options.src);
        }
        feed(current);
      }
      // React keeps styling the iframe it made: the frame in its place follows.
      const mirror =
        typeof MutationObserver === 'undefined'
          ? undefined
          : new MutationObserver(() => {
              current.className = element.className;
              if (current.element !== element) {
                current.element.className = element.className;
              }
            });
      mirror?.observe(element, { attributes: true, attributeFilter: ['class'] });
      seat = current;

      return {
        afterMount: () => {
          if (seat === current && current.heldAs) {
            releaseSoon(current);
          }
        },
        unmount: () => {
          clearTimeout(current.timer);
          mirror?.disconnect();
          current.stop();
          if (seat === current) {
            seat = undefined;
          }
          const { element: frame, facts } = current;
          // React removes the iframe it made, so that one is back where React left it.
          if (frame !== element && !element.isConnected && frame.parentNode) {
            element.removeAttribute('src');
            frame.parentNode.insertBefore(element, frame);
          }
          if (options.keep && park(frame, facts)) {
            return;
          }
          const id = current.heldAs ?? MAIN_FRAME_ID;
          if (getPreviewFrame(id)?.element === frame) {
            unregisterPreviewFrame(id);
          }
          if (frame !== element) {
            frame.remove();
          }
        },
      };
    },
    reseat: (selection) => {
      const current = seat;
      if (!current || !spares.length) {
        return false;
      }
      const canSwap =
        !current.heldAs &&
        !selection.refId &&
        canReplay(current.options.api) &&
        current.element.getAttribute('data-is-storybook') === 'true';
      const spare = canSwap
        ? getUsable().find((candidate) => isBindable(candidate, selection, current.options.api))
        : undefined;
      // A frame a story gave is for the selection that follows, and for no later one.
      spares.filter((other) => other.origin === 'story' && other !== spare).forEach(evict);
      const previous = current.element;
      const previousFacts = current.facts;
      const hadFocus = previous.ownerDocument.activeElement === previous;
      if (!spare || !show(spare, previous, current.className, true)) {
        return false;
      }
      current.stop();
      hold(current, spare);
      current.replay = 'navigate';
      if (!current.options.keep || !park(previous, previousFacts)) {
        if (getPreviewFrame(MAIN_FRAME_ID)?.element === previous) {
          unregisterPreviewFrame(MAIN_FRAME_ID);
        }
        previous.remove();
      }
      if (hadFocus) {
        spare.element.focus();
      }
      releaseSoon(current);
      return true;
    },
    offer: ({ id, element, facts }) => {
      const record = getPreviewFrame(id);
      const isLiveInstance =
        record?.element === element &&
        record.kind === 'instance' &&
        record.mode === 'live' &&
        !record.refId;
      if (!isLiveInstance || !canWait(element, facts)) {
        return false;
      }
      hide(element);
      const spare: SpareFrame = { id, element, facts, origin: 'story', stop: () => {} };
      keepSpare(spare);
      return spares.includes(spare);
    },
    list: () =>
      spares.map(
        ({ id, origin, facts }) => ({ id, origin, ...facts.get().shows }) as SpareFrameInfo
      ),
    clear: () => {
      Array.from(spares).forEach(evict);
      watchFocus();
      parking?.remove();
      parking = undefined;
      announced = false;
    },
  });
}

// One store per realm: the first copy of this module to run installs it, later copies use it.
function getStore(): CanvasSeatStore {
  const storeGlobal = globalThis as { [key: symbol]: CanvasSeatStore | undefined };

  storeGlobal[STORE_SYMBOL] ??= createStore();

  return storeGlobal[STORE_SYMBOL];
}

/** Whether the canvas, mounting with `mount`, takes a frame that waits for it. */
export function hasSpareCanvasFrame(mount: CanvasSeatMount): boolean {
  return getStore().hasSpare(mount);
}

/**
 * Makes `element`, the iframe React rendered for the main preview, the canvas, or puts a frame
 * that waited for the canvas in its place.
 */
export function mountCanvasSeat(
  element: HTMLIFrameElement,
  options: Omit<CanvasSeatOptions, 'keep'> & { keep?: boolean }
): CanvasSeatHandle {
  return getStore().mount(element, { keep: CANVAS_KEEPS_ITS_FRAME, ...options });
}

/**
 * The canvas is about to select `selection`. If a frame that waits for the canvas shows exactly
 * that, with the manager's globals and args, it becomes the main preview. The frame that was is
 * removed, or waits in its place if the canvas keeps its frame and it rests. Returns whether that
 * happened: then nothing has to be sent.
 */
export function reseatCanvas(selection: CanvasSelection): boolean {
  return CANVAS_TAKES_WARM_FRAMES && getStore().reseat(selection);
}

/** Whether a `<Story>` can give its frame to the canvas. */
export function canCanvasTakeFrames(): boolean {
  return REGISTER_CANVAS_FRAMES && CANVAS_TAKES_WARM_FRAMES && canMoveFrames();
}

/** Hands a live frame of this Storybook to the canvas. Returns whether the canvas keeps it. */
export function offerFrameToCanvas(offer: SpareFrameOffer): boolean {
  return canCanvasTakeFrames() && getStore().offer(offer);
}

/** The frames that wait for the canvas. */
export function listSpareCanvasFrames(): SpareFrameInfo[] {
  return getStore().list();
}

/** Removes every frame that waits for the canvas. */
export function clearSpareCanvasFrames(): void {
  getStore().clear();
}
