import {
  type PreviewFrameMode,
  registerPreviewFrame,
  subscribeToPreviewFrame,
} from '../../../channels/postmessage/frames.ts';
import { type FrameFactsTracker, trackFrameFacts } from './frameFacts.ts';
import type { PoolFrame } from './framePool.ts';
import { type PositionTracker, createPositionTracker } from './framePositioner.ts';

/**
 * Where a shown frame lives. `slot`: inside the element of its story, so the page clips, stacks,
 * focuses and reads it like any other content. `layer`: in a layer over the surface, placed over
 * the element of its story.
 */
export type FramePlacement = 'slot' | 'layer';

export type FrameBindingState = 'converging' | 'shown';

type FrameState = FrameBindingState | 'parked';

interface MovingParent {
  moveBefore: (node: Node, child: Node | null) => void;
}

/** Whether this browser moves an iframe to another parent without loading its document again. */
export const canMoveFrames = (): boolean =>
  typeof Element !== 'undefined' && 'moveBefore' in Element.prototype;

export interface FrameHostOptions {
  /** Marks the element spare frames wait in, to tell the surfaces of a page apart. */
  surfaceId: string;
  placement: FramePlacement;
  /**
   * `muted` frames hold documents the manager does not listen to: they take no pointer or focus,
   * have no facts, and are registered only while an element shows them.
   */
  mode?: PreviewFrameMode;
  /** The element of the surface. */
  getRoot: () => HTMLElement | null;
  /** `layer` placement: the element every frame lives in. */
  getLayer: () => HTMLElement | null;
  background: string;
  onLoad: (frameId: string) => void;
}

export interface FrameHost {
  /** Creates and removes iframes so that there is one for each of `frames`. */
  sync: (frames: readonly PoolFrame[]) => void;
  /** Shows a frame in `slot`; `null` hides it again. */
  bind: (
    frameId: string,
    slot: HTMLElement | null,
    state: FrameBindingState,
    title?: string
  ) => void;
  /** `slot` is in the document. Returns the function to call right before it leaves. */
  mount: (slot: HTMLElement) => () => void;
  /** What the document in a frame told about itself. */
  getFacts: (frameId: string) => FrameFactsTracker | undefined;
  /** Gives a frame away, as it is: it stays in the document and registered, and is forgotten here. */
  detach: (frameId: string) => DetachedFrame | undefined;
  setBackground: (background: string) => void;
  dispose: () => void;
}

export interface DetachedFrame {
  id: string;
  element: HTMLIFrameElement;
  facts: FrameFactsTracker;
}

interface Binding {
  slot: HTMLElement;
  state: FrameBindingState;
  title?: string;
}

interface Hosted {
  frame: PoolFrame;
  element: HTMLIFrameElement;
  facts?: FrameFactsTracker;
  stopFacts?: () => void;
  unregister?: () => void;
  binding?: Binding;
}

const PARKING_STYLE =
  'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';

/** Owns the iframe elements of one surface: they outlive the stories that show in them. */
export function createFrameHost({
  surfaceId,
  placement,
  mode = 'live',
  getRoot,
  getLayer,
  background: initialBackground,
  onLoad,
}: FrameHostOptions): FrameHost {
  const isMuted = mode === 'muted';
  // Where moving an iframe loads its document again, a spare muted frame keeps none.
  const dropsSpares = isMuted && !canMoveFrames();
  const hosted = new Map<string, Hosted>();
  const mounted = new Set<HTMLElement>();
  let background = initialBackground;
  let parking: HTMLElement | undefined;
  let tracker: PositionTracker | undefined;

  // Spare frames wait at the end of the document, after the main preview.
  const getParking = (): HTMLElement | null => {
    if (placement === 'layer') {
      return getLayer();
    }
    const body = getRoot()?.ownerDocument.body;
    if (!parking && body) {
      parking = body.ownerDocument.createElement('div');
      parking.setAttribute('data-preview-frame-parking', surfaceId);
      parking.setAttribute('aria-hidden', 'true');
      parking.style.cssText = PARKING_STYLE;
      body.appendChild(parking);
    }
    return parking ?? null;
  };

  const getTracker = (): PositionTracker | undefined => {
    const root = getRoot();
    if (!tracker && root) {
      tracker = createPositionTracker(root, function* getBindings() {
        for (const { element, binding } of hosted.values()) {
          if (binding) {
            yield { frame: element, slot: binding.slot };
          }
        }
      });
    }
    return tracker;
  };

  // Moving keeps the document; a frame that is not in the document yet, or anymore, loads it.
  const put = (parent: HTMLElement, element: HTMLIFrameElement) => {
    if (element.parentNode === parent) {
      return;
    }
    if (canMoveFrames() && element.isConnected && parent.isConnected) {
      try {
        (parent as unknown as MovingParent).moveBefore(element, null);
        return;
      } catch {
        // fall through
      }
    }
    parent.appendChild(element);
  };

  const register = ({ frame, element }: Hosted) =>
    registerPreviewFrame(element, { id: frame.id, kind: 'instance', mode, refId: frame.refId });

  const getState = ({ binding }: Hosted): FrameState => {
    const isPlaceable =
      placement === 'layer' || (!!binding && mounted.has(binding.slot) && binding.slot.isConnected);
    return binding && isPlaceable ? binding.state : 'parked';
  };

  const apply = (item: Hosted) => {
    const { element, binding, frame } = item;
    const state = getState(item);
    const isHidden = state !== 'shown';
    const { style } = element;

    if (placement === 'slot') {
      if (state === 'parked' && dropsSpares) {
        element.remove();
      } else if (state === 'parked') {
        const home = getParking();
        if (home && element.parentNode !== home) {
          const { offsetWidth, offsetHeight } = element;
          if (offsetWidth && offsetHeight) {
            style.width = `${offsetWidth}px`;
            style.height = `${offsetHeight}px`;
          }
          style.position = 'absolute';
          put(home, element);
        }
      } else if (binding) {
        put(binding.slot, element);
        style.position = '';
        style.width = '100%';
        style.height = '100%';
      }
    } else if (!element.parentNode) {
      getLayer()?.appendChild(element);
    }

    style.visibility = state === 'parked' ? 'hidden' : '';
    style.opacity = state === 'converging' ? '0' : '';
    style.pointerEvents = isHidden || isMuted ? 'none' : placement === 'layer' ? 'auto' : '';
    element.title = binding?.title ?? frame.title;
    element.setAttribute('data-frame-state', state);
    if (isMuted) {
      if (state === 'parked') {
        item.unregister?.();
        item.unregister = undefined;
      } else {
        item.unregister ??= register(item);
      }
    }
    // A frame that is not shown still holds its last story: keep focus and assistive tech out.
    element.toggleAttribute('inert', isHidden);
    if (isHidden) {
      element.tabIndex = -1;
      element.setAttribute('aria-hidden', 'true');
      if (state === 'parked' && element.ownerDocument.activeElement === element) {
        element.blur();
      }
    } else {
      if (!isMuted) {
        element.removeAttribute('tabindex');
      }
      element.removeAttribute('aria-hidden');
    }
  };

  const create = (frame: PoolFrame): Hosted | undefined => {
    const home = getParking();
    if (!home) {
      return undefined;
    }
    const element = home.ownerDocument.createElement('iframe');
    element.id = frame.id;
    if (isMuted) {
      element.tabIndex = -1;
      element.setAttribute('scrolling', 'no');
    } else {
      element.name = frame.id;
      element.setAttribute('allow', 'clipboard-write;');
      element.setAttribute('allowfullscreen', '');
    }
    element.setAttribute('data-preview-frame', '');
    element.style.cssText =
      placement === 'layer'
        ? 'position:absolute;top:0;left:0;border:0'
        : 'display:block;border:0;position:absolute';
    element.style.background = background;
    element.addEventListener('load', () => onLoad(frame.id));
    element.src = frame.src;
    const item: Hosted = { frame, element };
    if (!isMuted) {
      item.unregister = register(item);
      item.facts = trackFrameFacts(element);
      item.stopFacts = subscribeToPreviewFrame(frame.id, item.facts.record);
    }
    hosted.set(frame.id, item);
    if (!dropsSpares) {
      home.appendChild(element);
    }
    apply(item);
    return item;
  };

  const remove = (item: Hosted) => {
    hosted.delete(item.frame.id);
    item.stopFacts?.();
    item.unregister?.();
    item.element.remove();
  };

  return {
    sync: (frames) => {
      const ids = new Set(frames.map((frame) => frame.id));
      Array.from(hosted.values()).forEach((item) => {
        if (!ids.has(item.frame.id)) {
          remove(item);
        }
      });
      frames.forEach((frame) => {
        const item = hosted.get(frame.id);
        if (!item) {
          create(frame);
        } else if (item.frame !== frame) {
          item.frame = frame;
          apply(item);
        }
      });
      if (placement === 'layer') {
        getTracker()?.sync();
      }
    },
    bind: (frameId, slot, state, title) => {
      const item = hosted.get(frameId);
      if (!item) {
        return;
      }
      item.binding = slot ? { slot, state, title } : undefined;
      apply(item);
      if (placement === 'layer') {
        getTracker()?.sync();
      }
    },
    mount: (slot) => {
      mounted.add(slot);
      hosted.forEach((item) => item.binding?.slot === slot && apply(item));
      return () => {
        mounted.delete(slot);
        hosted.forEach((item) => item.binding?.slot === slot && apply(item));
      };
    },
    getFacts: (frameId) => hosted.get(frameId)?.facts,
    detach: (frameId) => {
      const item = hosted.get(frameId);
      if (!item?.facts) {
        return undefined;
      }
      hosted.delete(frameId);
      item.stopFacts?.();
      return { id: frameId, element: item.element, facts: item.facts };
    },
    setBackground: (next) => {
      background = next;
      hosted.forEach(({ element }) => {
        element.style.background = next;
      });
    },
    dispose: () => {
      Array.from(hosted.values()).forEach(remove);
      tracker?.dispose();
      tracker = undefined;
      parking?.remove();
      parking = undefined;
    },
  };
}
