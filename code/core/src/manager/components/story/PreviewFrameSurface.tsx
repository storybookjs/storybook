import React, {
  type CSSProperties,
  type Context,
  type FC,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { styled, useTheme } from 'storybook/theming/emotion';

import {
  type DetachedFrame,
  type FrameBindingState,
  type FrameHost,
  type FramePlacement,
  canMoveFrames,
  createFrameHost,
} from './frameHost.ts';
import { type FramePool, createFramePool } from './framePool.ts';
import type { StorySession } from './storyInstance.ts';
import type { StoryMode } from './storySrc.ts';

export type { FrameBindingState, FramePlacement };

export interface FrameSurface {
  pool: FramePool<StorySession>;
  placement: FramePlacement;
  /** Shows a leased frame in `slot`; `null` hides it again. */
  bind: FrameHost['bind'];
  /**
   * Call in a layout effect with the element of a story, and return the result as its cleanup: a
   * frame has to leave an element before the element leaves the document.
   */
  mount: FrameHost['mount'];
  getFacts: FrameHost['getFacts'];
  /** Takes a frame out of the surface and its pool, as it is, for another owner. */
  detach: (frameId: string) => DetachedFrame | undefined;
}

export interface PreviewFrameSurfaceProps {
  children: ReactNode;
  /** How many frames the surface keeps at most, leased and parked together. */
  maxFrames?: number;
  /** How many idle frames stay warm for the next story. */
  maxParked?: number;
  /**
   * Where a shown frame lives. Defaults to `slot` where the browser can move an iframe without
   * loading it again, and to `layer` elsewhere.
   */
  placement?: FramePlacement;
  /**
   * `static` hosts frames for frozen documents, which the manager does not listen to: such a frame
   * is always a child of the element that shows it, and none stays warm where that would load it
   * again. A live `<Story>` takes no frame from it.
   */
  mode?: StoryMode;
  className?: string;
  style?: CSSProperties;
}

const contexts: Record<StoryMode, Context<FrameSurface | undefined>> = {
  live: createContext<FrameSurface | undefined>(undefined),
  static: createContext<FrameSurface | undefined>(undefined),
};

/** The surface a live `<Story>`, or with `static` a frozen preview, takes its frame from. */
export const useFrameSurface = (mode: StoryMode = 'live'): FrameSurface | undefined =>
  useContext(contexts[mode]);

const Root = styled.div({ position: 'relative' });

const Layer = styled.div({
  position: 'absolute',
  inset: 0,
  overflow: 'hidden',
  pointerEvents: 'none',
  '& > iframe[data-slot-collapsed]': {
    visibility: 'hidden',
  },
});

/**
 * Hosts the preview frames of the live `<Story>` elements inside it, and re-uses a frame for the
 * next story when one is released.
 *
 * With `slot` placement a frame is a child of its story's element, and spare frames wait at the end
 * of the document. With `layer` placement, for browsers that reload an iframe when it moves, the
 * frames sit in one layer over the surface's content: wrap the surface around scroll content, not
 * around the scroll container. Such a frame is cut off where an element between its story and the
 * surface cuts the story off, but it paints above positioned content that has no `z-index`.
 */
export const PreviewFrameSurface: FC<PreviewFrameSurfaceProps> = ({
  children,
  maxFrames,
  maxParked,
  placement: wantedPlacement,
  mode = 'live',
  className,
  style,
}) => {
  const theme = useTheme();
  const background = theme.background.preview;
  const rootRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const isStatic = mode === 'static';
  const [pool] = useState(() =>
    createFramePool<StorySession>({
      maxFrames,
      maxParked: isStatic && !canMoveFrames() ? 0 : maxParked,
    })
  );
  const [placement] = useState<FramePlacement>(() =>
    isStatic ? 'slot' : (wantedPlacement ?? (canMoveFrames() ? 'slot' : 'layer'))
  );
  const surfaceId = useId();
  const [host] = useState(() =>
    createFrameHost({
      surfaceId,
      placement,
      mode: isStatic ? 'muted' : 'live',
      getRoot: () => rootRef.current,
      getLayer: () => layerRef.current,
      background,
      onLoad: pool.reportLoad,
    })
  );

  const surface = useMemo<FrameSurface>(
    () => ({
      pool,
      placement,
      bind: host.bind,
      mount: host.mount,
      getFacts: host.getFacts,
      detach: (frameId) => {
        const detached = host.detach(frameId);
        pool.detach(frameId);
        return detached;
      },
    }),
    [pool, placement, host]
  );

  useLayoutEffect(() => {
    host.sync(pool.getFrames());
    return pool.subscribe(() => host.sync(pool.getFrames()));
  }, [pool, host]);

  useEffect(() => host.setBackground(background), [host, background]);

  useEffect(
    () => () => {
      pool.dispose();
      host.dispose();
    },
    [pool, host]
  );

  const SurfaceContext = contexts[mode];

  return (
    <Root
      ref={rootRef}
      className={className}
      style={style}
      data-preview-frame-surface={surfaceId}
      data-frame-placement={placement}
    >
      <SurfaceContext.Provider value={surface}>{children}</SurfaceContext.Provider>
      {placement === 'layer' && <Layer ref={layerRef} />}
    </Root>
  );
};
