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
import { useFrameVisibility } from '../../story/useFrameVisibility.ts';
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

const THUMBNAIL_PARTITION = 'static';

export type UsePreviewThumbnailOptions = {
  storyId: string;
  title: string;
  getPreviewHref: (storyId: string) => string;
  summaryHidden?: boolean;
};

export type UsePreviewThumbnailResult = {
  cellRef: RefObject<HTMLDivElement>;
  slotRef: RefCallback<HTMLDivElement>;
  /** True until iframe.resize arrives and the measured scale has painted. */
  isPreviewLoading: boolean;
  rememberedDimensions: IframeResizeDimensions | null;
  forceStartCurrent: () => void;
};

// Shows a frozen preview in a muted frame of the enclosing static `PreviewFrameSurface`.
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
  const [state, dispatch] = useReducer(thumbnailReducer, initialThumbnailState);
  const settleRafRef = useRef({ raf1: 0, raf2: 0 });
  const titleRef = useRef(title);
  const pool = surface?.pool;

  const { src, bootId } = state;

  const {
    isNear: isInView,
    onScreen,
    revision,
  } = useFrameVisibility(cellRef, pool, 'static', summaryHidden);

  useEffect(() => {
    if (!isInView) {
      dispatch({ type: 'evicted' });
    }
  }, [isInView]);

  // The frame leaves the element before React takes the element out of the document.
  useLayoutEffect(() => (slot ? surface?.mount(slot) : undefined), [surface, slot]);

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

  // One frame per visible cell and preview href.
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
        isVisible: () => onScreen.current,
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
  }, [isInView, revision, onScreen, storyId, getPreviewHref, surface, slot, handleResize]);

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
