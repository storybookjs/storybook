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
  // `null` hides the frame again.
  bind: FrameHost['bind'];
  // Call in a layout effect and return the result as its cleanup.
  mount: FrameHost['mount'];
  getFacts: FrameHost['getFacts'];
  // Hands a frame, as it is, to another owner.
  detach: (frameId: string) => DetachedFrame | undefined;
}

export interface PreviewFrameSurfaceProps {
  children: ReactNode;
  // Leased and parked frames together.
  maxFrames?: number;
  maxParked?: number;
  // Defaults to `slot` where the browser moves an iframe without reloading it, else `layer`.
  placement?: FramePlacement;
  // `static` hosts frozen documents the manager does not listen to; a live `<Story>` takes none.
  mode?: StoryMode;
  className?: string;
  style?: CSSProperties;
}

const contexts: Record<StoryMode, Context<FrameSurface | undefined>> = {
  live: createContext<FrameSurface | undefined>(undefined),
  static: createContext<FrameSurface | undefined>(undefined),
};

export const useFrameSurface = (mode: StoryMode = 'live'): FrameSurface | undefined =>
  useContext(contexts[mode]);

const Root = styled.div({ position: 'relative' });

const Layer = styled.div({
  position: 'absolute',
  inset: 0,
  // Share one origin without absolutely positioning the iframes. WebKit can size them to zero under zoom.
  display: 'grid',
  gridTemplate: '100% / 100%',
  justifyItems: 'left',
  overflow: 'hidden',
  pointerEvents: 'none',
  '& > iframe[data-slot-collapsed]': {
    visibility: 'hidden',
  },
});

// With `layer` placement, wrap the surface around scroll content, not the scroll container.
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
