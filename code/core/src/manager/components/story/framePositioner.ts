export interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameBinding {
  frame: HTMLElement;
  slot: HTMLElement;
}

export interface PositionTracker {
  /** Places every bound frame now and follows its slot from then on. */
  sync: () => void;
  dispose: () => void;
}

type Box = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;

export interface Scale {
  x: number;
  y: number;
}

export interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const UNSCALED: Scale = { x: 1, y: 1 };

/**
 * Where a frame goes inside `root` to cover `slot`. `root` is the padding box of the root, and
 * `scale` how many viewport pixels one pixel of the root takes, under a transform or a zoom.
 */
export function computePlacement(
  slot: Box,
  root: Pick<Box, 'left' | 'top'>,
  rootScroll: { left: number; top: number },
  scale: Scale = UNSCALED
): Placement {
  return {
    x: (slot.left - root.left) / scale.x + rootScroll.left,
    y: (slot.top - root.top) / scale.y + rootScroll.top,
    width: slot.width / scale.x,
    height: slot.height / scale.y,
  };
}

/** The scale of one axis of an element, from its size on screen and its layout size. */
export function computeScale(rendered: number, layout: number): number {
  return !layout || Math.abs(rendered - layout) < 1 ? 1 : rendered / layout;
}

/**
 * How much of a frame over `slot` the boxes in `clips` cut off, in pixels of the frame. `undefined`
 * when nothing is cut off.
 */
export function computeClip(
  slot: Box,
  clips: readonly Box[],
  scale: Scale = UNSCALED
): Inset | undefined {
  const inset = clips.reduce<Inset>(
    (current, clip) => ({
      top: Math.max(current.top, clip.top - slot.top),
      right: Math.max(current.right, slot.left + slot.width - (clip.left + clip.width)),
      bottom: Math.max(current.bottom, slot.top + slot.height - (clip.top + clip.height)),
      left: Math.max(current.left, clip.left - slot.left),
    }),
    { top: 0, right: 0, bottom: 0, left: 0 }
  );
  if (!inset.top && !inset.right && !inset.bottom && !inset.left) {
    return undefined;
  }
  return {
    top: inset.top / scale.y,
    right: inset.right / scale.x,
    bottom: inset.bottom / scale.y,
    left: inset.left / scale.x,
  };
}

const COLLAPSED_ATTRIBUTE = 'data-slot-collapsed';
/** How often a slot that is off screen is looked at again. */
const OFF_SCREEN_RECHECK_MS = 1000;
const CLIPPING_OVERFLOW = new Set(['hidden', 'clip', 'auto', 'scroll']);

// The padding boxes, on screen, of the elements between `slot` and `root` that clip their content.
const getClips = (slot: HTMLElement, root: HTMLElement): Box[] => {
  const clips: Box[] = [];
  for (let current = slot.parentElement; current && current !== root;) {
    const { overflowX, overflowY } = window.getComputedStyle(current);
    if (CLIPPING_OVERFLOW.has(overflowX) || CLIPPING_OVERFLOW.has(overflowY)) {
      const rect = current.getBoundingClientRect();
      const scaleX = computeScale(rect.width, current.offsetWidth);
      const scaleY = computeScale(rect.height, current.offsetHeight);
      clips.push({
        left: rect.left + current.clientLeft * scaleX,
        top: rect.top + current.clientTop * scaleY,
        width: current.clientWidth * scaleX,
        height: current.clientHeight * scaleY,
      });
    }
    current = current.parentElement;
  }
  return clips;
};

// Calls `onMove` when `element` moves on screen without changing size: an observer whose root is
// cut down to the element's own box sees every move as a change of intersection.
const observeMove = (element: HTMLElement, onMove: () => void): (() => void) => {
  let observer: IntersectionObserver | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(retry);
    observer?.disconnect();
    observer = undefined;
  };

  const watch = (threshold: number) => {
    stop();
    const { left, top, width, height } = element.getBoundingClientRect();
    if (!width || !height) {
      return;
    }
    const { clientWidth, clientHeight } = element.ownerDocument.documentElement;
    const margins = [
      -Math.floor(top),
      -Math.floor(clientWidth - (left + width)),
      -Math.floor(clientHeight - (top + height)),
      -Math.floor(left),
    ];
    let isFirst = true;
    const onChange: IntersectionObserverCallback = ([entry]) => {
      const ratio = entry.intersectionRatio;
      if (ratio !== threshold) {
        if (!isFirst) {
          onMove();
          watch(1);
          return;
        }
        if (ratio) {
          watch(ratio);
        } else {
          retry = setTimeout(() => {
            onMove();
            watch(1);
          }, OFF_SCREEN_RECHECK_MS);
        }
      }
      isFirst = false;
    };
    const options = {
      rootMargin: margins.map((margin) => `${margin}px`).join(' '),
      threshold: Math.max(0, Math.min(1, threshold)) || 1,
    };
    try {
      observer = new IntersectionObserver(onChange, { ...options, root: element.ownerDocument });
    } catch {
      observer = new IntersectionObserver(onChange, options);
    }
    observer.observe(element);
  };

  watch(1);
  return stop;
};

/**
 * Keeps frames that live in a layer inside `root` over their slots, and cut off where an element
 * between the slot and the root cuts the slot off. It reads layout only when an observer or a
 * scroll says something moved, and then once per animation frame until nothing moves anymore.
 */
export function createPositionTracker(
  root: HTMLElement,
  getBindings: () => Iterable<FrameBinding>
): PositionTracker {
  const written = new WeakMap<HTMLElement, string>();
  const observed = new Map<HTMLElement, () => void>();
  let frameRequest: number | undefined;
  let disposed = false;

  const place = (
    { frame, slot }: FrameBinding,
    rootBox: Pick<Box, 'left' | 'top'>,
    scale: Scale
  ): boolean => {
    const slotBox = slot.getBoundingClientRect();
    const { x, y, width, height } = computePlacement(
      slotBox,
      rootBox,
      { left: root.scrollLeft, top: root.scrollTop },
      scale
    );
    const clip = computeClip(slotBox, getClips(slot, root), scale);
    const collapsed =
      width === 0 ||
      height === 0 ||
      (!!clip && (clip.top + clip.bottom >= height || clip.left + clip.right >= width));
    const clipPath =
      clip && !collapsed
        ? `inset(${clip.top}px ${clip.right}px ${clip.bottom}px ${clip.left}px)`
        : '';
    const key = collapsed ? `collapsed:${x}:${y}` : `${x}:${y}:${width}:${height}:${clipPath}`;
    if (written.get(frame) === key) {
      return false;
    }
    written.set(frame, key);
    frame.style.transform = `translate(${x}px, ${y}px)`;
    frame.style.clipPath = clipPath;
    if (collapsed) {
      frame.setAttribute(COLLAPSED_ATTRIBUTE, 'true');
    } else {
      frame.removeAttribute(COLLAPSED_ATTRIBUTE);
      frame.style.width = `${width}px`;
      frame.style.height = `${height}px`;
    }
    return true;
  };

  // Returns whether any frame was moved.
  const pass = (): boolean => {
    const bindings = Array.from(getBindings());
    const slots = new Set(bindings.map(({ slot }) => slot));
    observed.forEach((stop, slot) => {
      if (!slots.has(slot)) {
        observed.delete(slot);
        resizeObserver?.unobserve(slot);
        stop();
      }
    });
    slots.forEach((slot) => {
      if (!observed.has(slot)) {
        resizeObserver?.observe(slot);
        observed.set(
          slot,
          typeof IntersectionObserver === 'function' ? observeMove(slot, schedule) : () => {}
        );
      }
    });
    if (!bindings.length) {
      return false;
    }
    const rect = root.getBoundingClientRect();
    const scale = {
      x: computeScale(rect.width, root.offsetWidth),
      y: computeScale(rect.height, root.offsetHeight),
    };
    const rootBox = {
      left: rect.left + root.clientLeft * scale.x,
      top: rect.top + root.clientTop * scale.y,
    };
    return bindings.map((binding) => place(binding, rootBox, scale)).some(Boolean);
  };

  function schedule() {
    if (disposed || frameRequest !== undefined) {
      return;
    }
    frameRequest = requestAnimationFrame(() => {
      frameRequest = undefined;
      if (!disposed && pass()) {
        schedule();
      }
    });
  }

  const resizeObserver =
    typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : undefined;
  resizeObserver?.observe(root);
  root.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule, { passive: true });

  return {
    sync: () => {
      if (!disposed && pass()) {
        schedule();
      }
    },
    dispose: () => {
      disposed = true;
      if (frameRequest !== undefined) {
        cancelAnimationFrame(frameRequest);
      }
      resizeObserver?.disconnect();
      root.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      observed.forEach((stop) => stop());
      observed.clear();
    },
  };
}
