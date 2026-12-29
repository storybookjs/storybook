import { useContext, useEffect, useRef, useState } from 'react';

import { ScrollAreaContext } from './SidebarScrollArea.tsx';

/** Return a placeholder ref only until the first visit. Keep focus and expansion on later scrolls. */
export function useDeferredTree(defer: boolean) {
  const placeholder = useRef<HTMLDivElement>(null);
  const scroller = useContext(ScrollAreaContext);
  const [visited, setVisited] = useState(!defer || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (visited) return;
    if (!defer) {
      setVisited(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisited(true);
      },
      // Mount about one viewport ahead so adjacent trees are ready for Tab and Shift+Tab.
      { root: scroller?.current, rootMargin: '800px 0px' }
    );
    observer.observe(placeholder.current!);
    return () => observer.disconnect();
  }, [defer, visited, scroller]);
  return defer && !visited ? placeholder : null;
}
