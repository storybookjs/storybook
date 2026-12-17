import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type RefCallback,
  type RefObject,
} from 'react';

import { getPreviewFrame } from '../../../../channels/postmessage/frames.ts';
import {
  IFRAME_RESIZE_REQUEST_CONTEXT,
  parseIframeResizeMessage,
  type IframeResizeDimensions,
} from '../../../../shared/constants/iframe-resize.ts';
import { useFrameSurface } from '../../story/PreviewFrameSurface.tsx';
import { PREVIEW_SETTLE_TIMEOUT_MS } from './previewScheduler.ts';
import {
  initialThumbnailState,
  isThumbnailLoading,
  thumbnailReducer,
} from './previewThumbnailState.ts';

/**
 * If iframe.resize never arrives, clear the spinner anyway. 3× the scheduler slot deadline so even
 * a boot that spent a full queue round waiting still gets time to report.
 */
const PREVIEW_SCALE_SETTLE_FALLBACK_MS = PREVIEW_SETTLE_TIMEOUT_MS * 3;

// IntersectionObserver `rootMargin`s for the preview lifecycle: mount a cell's
// iframe well before it scrolls into view, evict it only much further out.
// The gap is hysteresis so scrolling near a boundary doesn't thrash.
const PREVIEW_MOUNT_ROOT_MARGIN = '50% 0px';
const PREVIEW_EVICT_ROOT_MARGIN = '150% 0px';

const THUMBNAIL_PARTITION = 'static';

// Percentage rootMargins are relative to the observer root, so anchor the
// observers to the nearest scroll container rather than the window.
const getScrollRoot = (element: HTMLElement): HTMLElement | null => {
  const radixViewport = element.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
  if (radixViewport) {
    return radixViewport;
  }
  let current = element.parentElement;
  while (current) {
    const { overflowY } = window.getComputedStyle(current);
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return current;
    }
    current = current.parentElement;
  }
  return null;
};

export type UsePreviewThumbnailOptions = {
  storyId: string;
  title: string;
  getPreviewHref: (storyId: string) => string;
  summaryHidden?: boolean;
};

export type UsePreviewThumbnailResult = {
  cellRef: RefObject<HTMLDivElement>;
  /** The element the thumbnail's frame shows in, once the surface's pool leases it one. */
  slotRef: RefCallback<HTMLDivElement>;
  /** True until iframe.resize arrives and the measured scale has painted. */
  isPreviewLoading: boolean;
  rememberedDimensions: IframeResizeDimensions | null;
  forceStartCurrent: () => void;
};

/**
 * Shows the frozen preview of a story in a frame of the enclosing static `PreviewFrameSurface`. The
 * frame is a muted one: the manager does not listen to it. A frame released with its document
 * loaded stays warm, and comes back as it is when the same preview is asked for again.
 */
export const usePreviewThumbnail = ({
  storyId,
  title,
  getPreviewHref,
  summaryHidden = false,
}: UsePreviewThumbnailOptions): UsePreviewThumbnailResult => {
  const surface = useFrameSurface('static');
  const cellRef = useRef<HTMLDivElement>(null);
  const [slot, slotRef] = useState<HTMLDivElement | null>(null);
  const [frame, setFrame] = useState<HTMLIFrameElement>();
  const leasedId = useRef<string>();
  const [isInView, setIsInView] = useState(false);
  const [yields, setYields] = useState(0);
  const isOnScreen = useRef(false);
  const [state, dispatch] = useReducer(thumbnailReducer, initialThumbnailState);
  const settleRafRef = useRef({ raf1: 0, raf2: 0 });
  const titleRef = useRef(title);
  const pool = surface?.pool;

  const { src, bootId } = state;

  // Visibility: mount near the viewport, evict far outside it. While the summary
  // overlay is hidden (`summaryHidden`), the whole subsystem freezes so loaded
  // previews are neither evicted nor re-observed.
  useEffect(() => {
    const host = cellRef.current;
    if (!host || summaryHidden) {
      return undefined;
    }
    const scrollRoot = getScrollRoot(host);
    const root = scrollRoot && scrollRoot.clientHeight > 0 ? scrollRoot : null;
    const onScreenObserver = new IntersectionObserver(
      (entries) => {
        isOnScreen.current = !!entries.at(-1)?.isIntersecting;
        pool?.refresh();
      },
      { root }
    );
    const mountObserver = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsInView(true);
        }
      },
      { root, rootMargin: PREVIEW_MOUNT_ROOT_MARGIN }
    );
    const evictObserver = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          setIsInView(false);
        }
      },
      { root, rootMargin: PREVIEW_EVICT_ROOT_MARGIN }
    );
    onScreenObserver.observe(host);
    mountObserver.observe(host);
    evictObserver.observe(host);
    return () => {
      onScreenObserver.disconnect();
      mountObserver.disconnect();
      evictObserver.disconnect();
    };
  }, [summaryHidden, pool]);

  useEffect(() => {
    if (!isInView) {
      dispatch({ type: 'evicted' });
    }
  }, [isInView]);

  // The frame leaves the element before React takes the element out of the document.
  useLayoutEffect(() => (slot ? surface?.mount(slot) : undefined), [surface, slot]);

  // A thumbnail off screen gives its frame to one that waits for a frame on screen.
  useEffect(() => {
    if (!isInView || !pool) {
      return undefined;
    }
    return pool.subscribe(() => {
      if (pool.shouldYield(cellRef.current)) {
        setYields((count) => count + 1);
      }
    });
  }, [isInView, pool]);

  const handleResize = useCallback((dimensions: IframeResizeDimensions) => {
    dispatch({ type: 'resized', dimensions });
    // Double rAF: let the new scale paint before the spinner clears. Stale
    // callbacks are harmless — the reducer ignores `settled` outside a boot.
    cancelAnimationFrame(settleRafRef.current.raf1);
    cancelAnimationFrame(settleRafRef.current.raf2);
    settleRafRef.current.raf1 = requestAnimationFrame(() => {
      settleRafRef.current.raf2 = requestAnimationFrame(() => {
        dispatch({ type: 'settled' });
      });
    });
  }, []);

  // Ask for a frame per (visible cell × preview href). The pool caps how many frames exist, and
  // its scheduler how many documents load at once; a slot frees on load or on its deadline.
  useEffect(() => {
    const holder = cellRef.current;
    if (!isInView || !surface || !holder || !slot) {
      return undefined;
    }
    const previewHref = getPreviewHref(storyId);
    let cleanup: (() => void) | undefined;
    dispatch({ type: 'enqueued' });

    const cancel = surface.pool.acquire(
      {
        partition: THUMBNAIL_PARTITION,
        // A frozen document cannot take another story: a frame is warm for its own URL only.
        storyId: previewHref,
        exact: true,
        title: titleRef.current,
        holder,
        isVisible: () => isOnScreen.current,
        getSrc: () => previewHref,
      },
      (lease) => {
        const { id } = lease.frame;
        surface.bind(id, slot, 'shown', titleRef.current);
        const element = getPreviewFrame(id)?.element;
        if (!element) {
          lease.release({ idle: false, storyId: previewHref, discard: true });
          return;
        }

        const onMessage = (event: MessageEvent) => {
          // Guard against null === null when the iframe is detached; cross-origin
          // sources are WindowProxy objects, but identity comparison still works.
          if (event.source === null || event.source !== element.contentWindow) {
            return;
          }
          const dimensions = parseIframeResizeMessage(event.data);
          if (dimensions) {
            handleResize(dimensions);
          }
        };
        const requestRemeasure = () => {
          try {
            element.contentWindow?.postMessage(
              JSON.stringify({ context: IFRAME_RESIZE_REQUEST_CONTEXT }),
              '*'
            );
          } catch {
            // Cross-origin or detached iframe; ignore.
          }
        };
        window.addEventListener('message', onMessage);
        element.addEventListener('load', requestRemeasure);
        dispatch({ type: 'started', src: previewHref });
        leasedId.current = id;
        setFrame(element);
        // A warm frame answers at once; a new one when its document has loaded and is frozen.
        requestRemeasure();

        cleanup = () => {
          window.removeEventListener('message', onMessage);
          element.removeEventListener('load', requestRemeasure);
          surface.bind(id, null, 'shown');
          lease.release({ idle: surface.pool.isLoaded(id), storyId: previewHref });
          leasedId.current = undefined;
          setFrame(undefined);
        };
      }
    );

    return () => {
      cancel();
      cleanup?.();
    };
  }, [isInView, yields, storyId, getPreviewHref, surface, slot, handleResize]);

  useEffect(() => {
    titleRef.current = title;
    if (leasedId.current && slot) {
      surface?.bind(leasedId.current, slot, 'shown', title);
    }
  }, [surface, slot, title]);

  useEffect(() => {
    if (!src) {
      return undefined;
    }
    const timer = setTimeout(() => dispatch({ type: 'settled' }), PREVIEW_SCALE_SETTLE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [bootId, src]);

  useEffect(() => {
    const rafs = settleRafRef.current;
    return () => {
      cancelAnimationFrame(rafs.raf1);
      cancelAnimationFrame(rafs.raf2);
    };
  }, []);

  const { dimensions } = state;
  useEffect(() => {
    const toAttribute = (name: string, value: number | undefined) =>
      value === undefined ? frame?.removeAttribute(name) : frame?.setAttribute(name, String(value));
    toAttribute('data-content-width', dimensions?.width);
    toAttribute('data-content-height', dimensions?.height);
  }, [frame, dimensions]);

  const forceStartCurrent = useCallback(() => {
    pool?.bootNow(cellRef.current);
  }, [pool]);

  return {
    cellRef,
    slotRef,
    isPreviewLoading: isThumbnailLoading(state),
    rememberedDimensions: dimensions,
    forceStartCurrent,
  };
};
