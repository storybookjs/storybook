import { createContext } from 'react';

import { RESET_STORY_ARGS, SET_GLOBALS } from 'storybook/internal/core-events';
import type { StoryId } from 'storybook/internal/types';

import type { API } from 'storybook/manager-api';

import {
  MAIN_FRAME_ID,
  getPreviewFrame,
  registerPreviewFrame,
  subscribeToPreviewFrame,
  unregisterPreviewFrame,
} from '../../../../channels/postmessage/frames.ts';
import { type FrameFactsTracker, type ReplayMode, isSameState } from '../../story/frameFacts.ts';
import { type DetachedFrame, canMoveFrames } from '../../story/frameHost.ts';

export { canMoveFrames as canCanvasTakeFrames };

export const MAX_SPARE_CANVAS_FRAMES = 2;

export interface CanvasSelection {
  storyId?: StoryId;
  viewMode?: string;
  refId?: string;
}

type SeatApi = Pick<API, 'emit' | 'getChannel' | 'getUserGlobals' | 'getData'>;

export interface CanvasSeatMount {
  api: SeatApi;
  selection: CanvasSelection;
}

export const CanvasSeatContext = createContext<CanvasSeatMount | undefined>(undefined);

export interface CanvasSeatOptions extends CanvasSeatMount {
  // False while a composed Storybook is on screen.
  active: boolean;
  src: string;
  onElement: (element: HTMLIFrameElement) => void;
}

export interface CanvasSeatHandle {
  // Call once effects ran.
  afterMount: () => void;
  // Call before React removes the canvas's elements.
  unmount: () => void;
}

export interface SpareFrameInfo {
  id: string;
  storyId?: StoryId;
  viewMode?: string;
}

interface SpareFrame extends DetachedFrame {
  stop: () => void;
}

interface Seat {
  element: HTMLIFrameElement;
  options: CanvasSeatOptions;
  // Set while the frame is the canvas but its events are not passed on yet.
  pending?: { id: string; facts: FrameFactsTracker; mode: ReplayMode; document: Document | null };
  stop: () => void;
  timer?: ReturnType<typeof setTimeout>;
}

interface CanvasSeatStore {
  hasSpare: (mount: CanvasSeatMount) => boolean;
  mount: (element: HTMLIFrameElement, options: CanvasSeatOptions) => CanvasSeatHandle;
  reseat: (selection: CanvasSelection) => boolean;
  offer: (offer: DetachedFrame) => (() => void) | undefined;
  list: () => SpareFrameInfo[];
  clear: () => void;
}

const STORE_SYMBOL = Symbol.for('storybook.manager.canvas-seat');

const PARKING_STYLE =
  'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';

const PARKED_ATTRIBUTES = ['inert', 'aria-hidden', 'tabindex', 'data-frame-state', 'style', 'name'];

// A preview reads the name of its window to know whether it is a preview instance.
const clearWindowName = (element: HTMLIFrameElement) => {
  try {
    if (element.contentWindow) {
      element.contentWindow.name = '';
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
  facts.isCurrentDocument() &&
  facts.isIdle() &&
  facts.canReplay();

const showsSelection = (facts: FrameFactsTracker, { storyId, viewMode }: CanvasSelection) => {
  const { shows } = facts.get();
  return !!shows && shows.storyId === storyId && shows.viewMode === (viewMode ?? 'story');
};

const canReceive = (api: SeatApi) => typeof api.getChannel?.()?.receive === 'function';

function createStore(): CanvasSeatStore {
  let spares: SpareFrame[] = [];
  let seat: Seat | undefined;
  let parking: HTMLElement | undefined;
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
    getParking(element).moveBefore(element, null);
  };

  const show = (spare: SpareFrame, reference: HTMLIFrameElement, active: boolean) => {
    const { element } = spare;
    const { parentNode } = reference;
    if (!parentNode) {
      return false;
    }
    parentNode.moveBefore(element, reference);
    PARKED_ATTRIBUTES.forEach((name) => element.removeAttribute(name));
    element.removeAttribute('data-preview-frame');
    element.className = reference.className;
    reference.removeAttribute('id');
    element.id = MAIN_FRAME_ID;
    element.title = MAIN_FRAME_ID;
    element.setAttribute('data-is-storybook', active ? 'true' : 'false');
    element.setAttribute('data-is-loaded', 'true');
    clearWindowName(element);
    return true;
  };

  const feed = (current: Seat) => {
    current.stop();
    current.pending = undefined;
    registerPreviewFrame(current.element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
    current.stop = subscribeToPreviewFrame(MAIN_FRAME_ID, (event) => {
      announced ||= event.type === SET_GLOBALS;
    });
  };

  // The spare's events are kept, not passed on, until `release`.
  const hold = (current: Seat, spare: SpareFrame, mode: ReplayMode) => {
    spares = spares.filter((other) => other !== spare);
    spare.stop();
    watchFocus();
    current.element = spare.element;
    const { id, facts } = spare;
    current.pending = { id, facts, mode, document: spare.element.contentDocument };
    current.stop = subscribeToPreviewFrame(id, facts.record);
    current.options.onElement(spare.element);
  };

  const release = (current: Seat) => {
    current.timer = undefined;
    if (seat !== current || !current.pending) {
      return;
    }
    const { facts, mode, document } = current.pending;
    const { api } = current.options;
    const announcement = announced ? undefined : facts.getAnnouncement();
    // A replacement may have already announced and prepared a different story.
    const replayed = document === current.element.contentDocument && facts.getReplay(mode);
    feed(current);
    if (!replayed) {
      // The document cannot be described anymore: a new one describes itself.
      current.element.contentWindow?.location.reload();
      return;
    }
    announced ||= !!announcement;
    const channel = api.getChannel();
    if (announcement) {
      channel?.receive?.(announcement);
    }
    replayed.forEach((event) => channel?.receive?.(event));
    facts
      .getEditedStories()
      .forEach((storyId) =>
        api.emit(RESET_STORY_ARGS, { storyId, options: { target: MAIN_FRAME_ID } })
      );
  };

  const releaseSoon = (current: Seat) => {
    clearTimeout(current.timer);
    current.timer = setTimeout(() => release(current), 0);
  };

  const getUsable = () => spares.filter((spare) => canWait(spare.element, spare.facts)).reverse();

  const pickForMount = ({ api, selection }: CanvasSeatMount): SpareFrame | undefined =>
    selection.storyId && !selection.refId && canReceive(api)
      ? getUsable().find((spare) => showsSelection(spare.facts, selection))
      : undefined;

  // A warm frame can take over without a word only if it holds what the manager holds.
  const isBindable = (spare: SpareFrame, selection: CanvasSelection, api: SeatApi) => {
    const { facts } = spare;
    if (!showsSelection(facts, selection)) {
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
        options,
        stop: () => {},
      };
      const spare = pickForMount(options);
      // A frame that waited for this canvas is taken now, or not at all.
      spares.filter((other) => other !== spare).forEach(evict);

      if (spare && show(spare, element, options.active)) {
        element.remove();
        hold(current, spare, 'boot');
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
              if (current.element !== element) {
                current.element.className = element.className;
              }
            });
      mirror?.observe(element, { attributes: true, attributeFilter: ['class'] });
      seat = current;

      return {
        afterMount: () => {
          if (seat === current && current.pending) {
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
          const { element: frame } = current;
          // React removes the iframe it made, so that one is back where React left it.
          if (frame !== element && !element.isConnected && frame.parentNode) {
            element.removeAttribute('src');
            frame.parentNode.insertBefore(element, frame);
          }
          const id = current.pending?.id ?? MAIN_FRAME_ID;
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
        !current.pending &&
        !selection.refId &&
        canReceive(current.options.api) &&
        current.element.getAttribute('data-is-storybook') === 'true';
      const spare = canSwap
        ? getUsable().find((candidate) => isBindable(candidate, selection, current.options.api))
        : undefined;
      // A frame a story gave is for the selection that follows, and for no later one.
      spares.filter((other) => other !== spare).forEach(evict);
      const previous = current.element;
      const hadFocus = previous.ownerDocument.activeElement === previous;
      if (!spare || !show(spare, previous, true)) {
        return false;
      }
      current.stop();
      hold(current, spare, 'navigate');
      if (getPreviewFrame(MAIN_FRAME_ID)?.element === previous) {
        unregisterPreviewFrame(MAIN_FRAME_ID);
      }
      previous.remove();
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
        return undefined;
      }
      hide(element);
      const spare: SpareFrame = { id, element, facts, stop: () => {} };
      keepSpare(spare);
      return () => {
        if (spares.includes(spare)) {
          evict(spare);
        }
      };
    },
    list: () => spares.map(({ id, facts }) => ({ id, ...facts.get().shows })),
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

export function hasSpareCanvasFrame(mount: CanvasSeatMount): boolean {
  return getStore().hasSpare(mount);
}

// Makes `element` the canvas, or puts a frame that waited for the canvas in its place.
export function mountCanvasSeat(
  element: HTMLIFrameElement,
  options: CanvasSeatOptions
): CanvasSeatHandle {
  return getStore().mount(element, options);
}

// True when a waiting frame that shows `selection` became the canvas: nothing has to be sent.
export function reseatCanvas(selection: CanvasSelection): boolean {
  return getStore().reseat(selection);
}

// A navigation can withdraw its own frame until the canvas takes it.
export function offerFrameToCanvas(offer: DetachedFrame) {
  return getStore().offer(offer);
}

export function listSpareCanvasFrames(): SpareFrameInfo[] {
  return getStore().list();
}

export function clearSpareCanvasFrames(): void {
  getStore().clear();
}
