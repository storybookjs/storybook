import { type RefObject, useEffect, useReducer, useRef, useState } from 'react';

import type { FrameSurface } from './PreviewFrameSurface.tsx';
import type { StoryMode } from './storySrc.ts';

const scrollRoot = (element: HTMLElement, review: boolean) => {
  const viewport = review && element.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
  if (viewport) {
    return viewport;
  }
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = window.getComputedStyle(parent);
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return parent;
    }
  }
  return null;
};

// A larger release margin lets a frame stay mounted through small changes of scroll direction.
export function useFrameVisibility(
  holder: RefObject<HTMLElement>,
  pool: FrameSurface['pool'] | undefined,
  mode: StoryMode,
  paused = false
) {
  const [isNear, setIsNear] = useState(false);
  const [revision, reacquire] = useReducer((n: number) => n + 1, 0);
  const onScreen = useRef(false);
  const inRange = useRef(false);
  const review = mode === 'static';

  useEffect(() => {
    const element = holder.current;
    if (!element || paused) {
      return;
    }
    const container = scrollRoot(element, review);
    const root = review && !container?.clientHeight ? null : container;
    const observe = (rootMargin: string, update: (intersects: boolean) => void) => {
      const observer = new IntersectionObserver(
        (entries) => update(!!entries.at(-1)?.isIntersecting),
        { root, rootMargin }
      );
      observer.observe(element);
      return observer;
    };
    const visible = observe('0px', (value) => {
      onScreen.current = value;
      pool?.refresh();
    });
    const acquire = observe(review ? '50% 0px' : '100% 0px', (value) => {
      inRange.current = value;
      if (value || (!review && pool?.getStats().queued)) {
        setIsNear(value);
      }
    });
    const release = observe(review ? '150% 0px' : '200% 0px', (value) => {
      if (!value) {
        setIsNear(false);
      }
    });
    return () => {
      visible.disconnect();
      acquire.disconnect();
      release.disconnect();
    };
  }, [holder, pool, review, paused]);

  useEffect(() => {
    if (!isNear || !pool || paused) {
      return;
    }
    return pool.subscribe(() => {
      if (!review && !inRange.current && pool.getStats().queued > 0) {
        setIsNear(false);
      } else if (pool.shouldYield(holder.current)) {
        reacquire();
      }
    });
  }, [holder, isNear, pool, review, paused]);

  return { isNear, onScreen, revision, reacquire };
}
