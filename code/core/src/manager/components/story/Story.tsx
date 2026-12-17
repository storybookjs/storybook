import React, {
  type FC,
  type ReactNode,
  type Ref,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Button } from 'storybook/internal/components';
import { buildArgsParam } from 'storybook/internal/router';
import type { Args, Globals, StoryId } from 'storybook/internal/types';

import type { API } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import {
  MAIN_FRAME_ID,
  getPreviewFrame,
  unregisterPreviewFrame,
} from '../../../channels/postmessage/frames.ts';
import { canCanvasTakeFrames, offerFrameToCanvas } from '../preview/utils/canvasSeat.ts';
import { type FrameSurface, useFrameSurface } from './PreviewFrameSurface.tsx';
import { useHostApi, useInstanceScope } from './PreviewInstanceScope.tsx';
import { forwardPreviewKeydown } from './forwardKeydown.ts';
import { isSameState } from './frameFacts.ts';
import type { FrameLease } from './framePool.ts';
import { canOpenStoryInCanvas, openStoryInCanvas } from './openInCanvas.ts';
import {
  type StoryInstance,
  type StoryInstanceState,
  type StorySession,
  createStoryInstance,
} from './storyInstance.ts';
import { type StoryMode, getStorySrc } from './storySrc.ts';
import { usePreviewFrame } from './usePreviewFrame.ts';

export type { StoryMode };

/** Set to `false` to give every live `<Story>` its own iframe, also inside a surface. */
export const STORY_USES_FRAME_POOL: boolean = true;

export interface StoryProps {
  /** The id of a story of this Storybook, or of the composed Storybook named by `refId`. */
  id: StoryId;
  /** Args of this instance only. A live instance takes a change without reloading. */
  args?: Args;
  /**
   * User globals of this instance only. A live instance takes a change without reloading. Without
   * them an instance has the toolbar's as they were when it got its frame, and does not follow it.
   */
  globals?: Globals;
  /** The composed Storybook the story belongs to. */
  refId?: string;
  /** `live` renders an interactive preview, `static` a frozen one that reports nothing. */
  mode?: StoryMode;
  height?: number;
  title?: string;
  /** Called with what a live instance reports about itself. */
  onStateChange?: (state: StoryInstanceState) => void;
  /** Shows a control that opens the story in the canvas, as this instance shows it. */
  experimental_openInCanvas?: boolean | OpenInCanvasOptions;
}

export interface OpenInCanvasOptions {
  /**
   * `false` leaves the toolbar's globals as they are. Otherwise the canvas, and with it the
   * toolbar, takes the user globals of the instance. A composed Storybook never does.
   */
  globals?: boolean;
}

export interface StoryHandle {
  /**
   * Navigates the manager to the story, with the args and user globals the instance has now. A
   * pooled instance of this Storybook gives the canvas its frame, so the canvas shows the very
   * document the instance showed.
   */
  experimental_openInCanvas: (options?: OpenInCanvasOptions) => void;
}

type InnerProps = StoryProps & { handleRef: Ref<StoryHandle> };

const Frame = styled.iframe(({ theme }) => ({
  display: 'block',
  width: '100%',
  border: 0,
  background: theme.background.preview,
}));

const Slot = styled.div(({ theme }) => ({
  width: '100%',
  background: theme.background.preview,
}));

const Controls = styled.div({
  display: 'flex',
  justifyContent: 'flex-end',
});

const getOpenOptions = (control: StoryProps['experimental_openInCanvas']) =>
  typeof control === 'object' ? control : undefined;

const WithCanvasControl: FC<{
  control: StoryProps['experimental_openInCanvas'];
  open: StoryHandle['experimental_openInCanvas'];
  children: ReactNode;
}> = ({ control, open, children }) => (
  // One wrapper with or without the control: the story stays mounted when the control comes or goes.
  <div style={control ? undefined : { display: 'contents' }}>
    {control ? (
      <Controls>
        <Button
          size="small"
          variant="ghost"
          ariaLabel={false}
          onClick={() => open(getOpenOptions(control))}
        >
          Open in canvas
        </Button>
      </Controls>
    ) : null}
    {children}
  </div>
);

const HOST_PARTITION = 'host';
const ACQUIRE_ROOT_MARGIN = '100% 0px';
const RELEASE_ROOT_MARGIN = '200% 0px';

// Composed Storybooks whose preview left a step of a convergence unanswered: no warm frames there.
const refsWithoutReuse = new Set<string>();

const getScrollRoot = (element: HTMLElement): HTMLElement | null => {
  for (let current = element.parentElement; current; current = current.parentElement) {
    const { overflowY } = window.getComputedStyle(current);
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return current;
    }
  }
  return null;
};

const useLatest = <T,>(value: T) => {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
};

// Shortcuts work from inside a frame of this Storybook; a composed one stays on its own.
const getKeydownHandler = (api: { current: API }, frameId: string, refId: string | undefined) =>
  refId
    ? undefined
    : (payload: unknown) => {
        const frame = getPreviewFrame(frameId)?.element;
        if (frame) {
          forwardPreviewKeydown(api.current, frame, payload);
        }
      };

const InlineStory: FC<InnerProps> = ({
  id,
  args,
  globals,
  refId,
  mode = 'live',
  height = 300,
  title = id,
  onStateChange,
  experimental_openInCanvas: control,
  handleRef,
}) => {
  const api = useHostApi();
  const scope = useInstanceScope();
  const latestApi = useLatest(api);
  const isLive = mode === 'live';
  const { instanceId, frameRef } = usePreviewFrame(isLive ? 'live' : 'muted', undefined, refId);

  // A live frame keeps the URL it booted with; later args and globals reach it over its channel.
  const staticArgsParam = isLive ? undefined : buildArgsParam(undefined, args ?? {});
  const staticGlobalsParam = isLive || !globals ? undefined : buildArgsParam(undefined, globals);
  const frameKey = [
    isLive ? 'live' : 'static',
    ...(refId ? [refId] : []),
    id,
    ...(isLive ? [] : [staticArgsParam]),
    ...(staticGlobalsParam === undefined ? [] : [staticGlobalsParam]),
  ].join(':');
  const frame = useRef<{ key: string; src: string }>();
  if (frame.current?.key !== frameKey) {
    frame.current = { key: frameKey, src: getStorySrc(api, id, mode, { args, globals, refId }) };
  }

  const instance = useMemo(
    () =>
      isLive
        ? createStoryInstance({
            instanceId,
            storyId: id,
            onKeydown: getKeydownHandler(latestApi, instanceId, refId),
          })
        : undefined,
    [isLive, instanceId, id, refId, latestApi]
  );

  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  });

  useEffect(() => {
    if (!instance) {
      return undefined;
    }
    const report = () => onStateChangeRef.current?.(instance.getState());
    const unsubscribe = instance.subscribe(report);
    const disconnect = instance.connect();
    const detach = scope?.attach(instance, { refId });
    report();
    return () => {
      detach?.();
      disconnect();
      unsubscribe();
    };
  }, [instance, scope, refId]);

  useEffect(() => {
    instance?.setArgs(args ?? {});
  }, [instance, args]);

  useEffect(() => {
    instance?.setGlobals(globals);
  }, [instance, globals]);

  const latest = useLatest({ id, args, globals, refId, instance });
  const handle = useMemo<StoryHandle>(
    () => ({
      // React owns this iframe, so the canvas takes what it shows and not the frame.
      experimental_openInCanvas: (options) => {
        const current = latest.current;
        const state = current.instance?.getState();
        openStoryInCanvas(latestApi.current, {
          storyId: current.id,
          refId: current.refId,
          args: current.instance?.getArgs() ?? current.args,
          initialArgs: current.instance?.getInitialArgs(),
          ...(options?.globals !== false && { globals: state?.globals ?? current.globals }),
        });
      },
    }),
    [latest, latestApi]
  );
  useImperativeHandle(handleRef, () => handle, [handle]);

  return (
    <WithCanvasControl control={control} open={handle.experimental_openInCanvas}>
      <Frame
        key={frameKey}
        ref={frameRef}
        id={instanceId}
        {...(isLive ? { name: instanceId } : {})}
        title={title}
        src={frame.current.src}
        style={{ height }}
        allow="clipboard-write;"
        allowFullScreen
        onLoad={() => instance?.frameLoaded()}
        {...(isLive ? {} : { tabIndex: -1, scrolling: 'no' })}
      />
    </WithCanvasControl>
  );
};

interface Holding {
  lease: FrameLease<StorySession>;
  instance: StoryInstance;
}

const describeFailure = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const PooledStory: FC<InnerProps & { surface: FrameSurface }> = ({
  id,
  args,
  globals,
  refId,
  height = 300,
  title = id,
  onStateChange,
  experimental_openInCanvas: control,
  handleRef,
  surface,
}) => {
  const api = useHostApi();
  const scope = useInstanceScope();
  const slotRef = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);
  const [holding, setHolding] = useState<Holding>();
  const [isRevealed, setIsRevealed] = useState(false);
  const [yields, setYields] = useState(0);
  const isInAcquireRange = useRef(false);
  const isOnScreen = useRef(false);
  const latest = useLatest({ api, id, args, globals, title, onStateChange });
  const latestApi = useLatest(api);
  const partition = refId ? `ref:${refId}` : HOST_PARTITION;
  const { pool } = surface;

  // The frame leaves the element before React takes the element out of the document.
  useLayoutEffect(() => (slotRef.current ? surface.mount(slotRef.current) : undefined), [surface]);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) {
      return undefined;
    }
    const root = getScrollRoot(slot);
    const visible = new IntersectionObserver(
      (entries) => {
        isOnScreen.current = !!entries.at(-1)?.isIntersecting;
        pool.refresh();
      },
      { root }
    );
    const acquire = new IntersectionObserver(
      (entries) => {
        isInAcquireRange.current = !!entries.at(-1)?.isIntersecting;
        if (isInAcquireRange.current) {
          setIsNear(true);
        } else if (pool.getStats().queued > 0) {
          setIsNear(false);
        }
      },
      { root, rootMargin: ACQUIRE_ROOT_MARGIN }
    );
    const release = new IntersectionObserver(
      (entries) => !entries.at(-1)?.isIntersecting && setIsNear(false),
      { root, rootMargin: RELEASE_ROOT_MARGIN }
    );
    visible.observe(slot);
    acquire.observe(slot);
    release.observe(slot);
    return () => {
      visible.disconnect();
      acquire.disconnect();
      release.disconnect();
    };
  }, [pool]);

  // A story out of the acquire range gives way to one that waits for a frame, and a story that is
  // off screen to one that waits on screen.
  useEffect(() => {
    if (!isNear) {
      return undefined;
    }
    return pool.subscribe(() => {
      if (!isInAcquireRange.current && pool.getStats().queued > 0) {
        setIsNear(false);
      } else if (holding && pool.shouldYield(slotRef.current)) {
        setYields((count) => count + 1);
      }
    });
  }, [isNear, pool, holding]);

  useEffect(() => {
    const slot = slotRef.current;
    if (!isNear || !slot) {
      return undefined;
    }
    let cleanup: (() => void) | undefined;

    const cancel = pool.acquire(
      {
        partition,
        storyId: latest.current.id,
        title: latest.current.title,
        refId,
        reusable: !refId || !refsWithoutReuse.has(refId),
        holder: slot,
        isVisible: () => isOnScreen.current,
        getSrc: () => {
          const { api: currentApi, id: currentId, args: currentArgs, globals } = latest.current;
          return getStorySrc(currentApi, currentId, 'live', { args: currentArgs, globals, refId });
        },
        onError: (error) =>
          latest.current.onStateChange?.({ status: 'error', error: describeFailure(error) }),
      },
      (lease) => {
        const current = latest.current;
        const { resumed } = lease;
        const facts = surface.getFacts(lease.frame.id);
        const known = facts?.get();
        const instance =
          resumed?.instance ??
          createStoryInstance({
            instanceId: lease.frame.id,
            storyId: current.id,
            ...(lease.reused && {
              adopt: {
                shows: lease.shows,
                globals: known?.userGlobals,
                initialGlobals: known?.initialGlobals,
                globalTypes: facts?.getAnnouncement()?.args[0]?.globalTypes,
                getPrepared: (storyId) => surface.getFacts(lease.frame.id)?.getPrepared(storyId),
              },
            }),
            onKeydown: getKeydownHandler(latestApi, lease.frame.id, refId),
          });
        instance.setArgs(current.args ?? {});
        // A warm frame takes the globals a new one would boot with.
        const bootGlobals = refId ? {} : current.api.getUserGlobals?.();
        instance.setGlobals(current.globals ?? (lease.reused ? bootGlobals : undefined));

        // A preview that leaves a step unanswered cannot take over for another story.
        let isUnfit = false;
        const report = () => {
          if (refId && lease.reused && !isUnfit && instance.didConvergeFail()) {
            isUnfit = true;
            refsWithoutReuse.add(refId);
            setYields((count) => count + 1);
          }
          if (isUnfit) {
            return;
          }
          setIsRevealed(instance.isRevealed());
          surface.bind(
            lease.frame.id,
            slot,
            instance.isRevealed() ? 'shown' : 'converging',
            latest.current.title
          );
          latest.current.onStateChange?.(instance.getState());
        };
        const unsubscribe = instance.subscribe(report);
        const session: StorySession = resumed ?? { instance, disconnect: instance.connect() };
        const detach = scope?.attach(instance, { refId });
        report();
        setHolding({ lease, instance });

        cleanup = () => {
          detach?.();
          unsubscribe();
          surface.bind(lease.frame.id, null, 'shown');
          // The instance stays connected until the pool gives the frame to someone else or drops it.
          lease.release({
            idle: instance.isIdle(),
            storyId: instance.getStoryId(),
            // A hidden frame must not play: a play function takes the focus of the page.
            ...(!instance.isPlaying() && {
              whenIdle: (onIdle, onLost) =>
                instance.subscribe(() => {
                  if (instance.isIdle()) {
                    onIdle();
                  } else if (instance.isPlaying()) {
                    onLost();
                  }
                }),
            }),
            resume: session,
            onPark: instance.unselect,
            onAbandon: session.disconnect,
            discard: isUnfit,
          });
          setHolding(undefined);
        };
      }
    );

    return () => {
      cancel();
      cleanup?.();
    };
  }, [isNear, yields, pool, surface, partition, refId, latest, latestApi, scope]);

  const instance = holding?.instance;

  // A new frame whose document loaded has to answer, or its instance reports an error.
  useEffect(() => {
    if (!holding || holding.lease.reused) {
      return undefined;
    }
    const check = () => {
      if (pool.isLoaded(holding.lease.frame.id)) {
        holding.instance.frameLoaded();
      }
    };
    check();
    return pool.subscribe(check);
  }, [holding, pool]);

  useEffect(() => {
    instance?.setStory(id);
  }, [instance, id]);

  useEffect(() => {
    instance?.setArgs(args ?? {});
  }, [instance, args]);

  useEffect(() => {
    if (globals) {
      instance?.setGlobals(globals);
    }
  }, [instance, globals]);

  const latestHolding = useLatest(holding);
  const handle = useMemo<StoryHandle>(() => {
    // The canvas takes the frame only if the manager can be told all the frame shows.
    const giveFrame = (carriesGlobals: boolean) => {
      const held = latestHolding.current;
      const { api: currentApi, id: storyId } = latest.current;
      const facts = held && surface.getFacts(held.lease.frame.id);
      const { shows, userGlobals } = facts?.get() ?? {};
      const shown = currentApi.getCurrentStoryData();
      const isInCanvas =
        !!getPreviewFrame(MAIN_FRAME_ID)?.element.isConnected && shown?.id === storyId;
      if (
        !held ||
        !facts ||
        refId ||
        isInCanvas ||
        !canCanvasTakeFrames() ||
        !held.instance.isRevealed() ||
        !facts.isIdle() ||
        shows?.storyId !== storyId ||
        shows.viewMode !== 'story' ||
        !facts.getReplay('boot') ||
        !(carriesGlobals || isSameState(userGlobals, currentApi.getUserGlobals()))
      ) {
        return;
      }
      const detached = surface.detach(held.lease.frame.id);
      if (detached && !offerFrameToCanvas(detached)) {
        unregisterPreviewFrame(detached.id);
        detached.element.remove();
      }
      setYields((count) => count + 1);
    };

    return {
      experimental_openInCanvas: (options) => {
        const current = latest.current;
        const state = latestHolding.current?.instance.getState();
        const carriesGlobals = options?.globals !== false;
        const promotion = {
          storyId: current.id,
          refId,
          args: latestHolding.current?.instance.getArgs() ?? current.args,
          initialArgs: latestHolding.current?.instance.getInitialArgs(),
          ...(carriesGlobals && { globals: state?.globals ?? current.globals }),
        };
        // A frame is given only for a story the canvas is going to show.
        if (canOpenStoryInCanvas(current.api, promotion)) {
          giveFrame(carriesGlobals);
        }
        openStoryInCanvas(current.api, promotion);
      },
    };
  }, [latest, latestHolding, surface, refId]);
  useImperativeHandle(handleRef, () => handle, [handle]);

  return (
    <WithCanvasControl control={control} open={handle.experimental_openInCanvas}>
      <Slot
        ref={slotRef}
        style={{ height }}
        data-preview-frame-slot
        data-frame-id={holding?.lease.frame.id}
        data-frame-reused={holding ? String(holding.lease.reused) : undefined}
        data-frame-state={holding ? (isRevealed ? 'shown' : 'converging') : 'pending'}
        aria-owns={surface.placement === 'layer' ? holding?.lease.frame.id : undefined}
      />
    </WithCanvasControl>
  );
};

const UnknownRefStory: FC<StoryProps> = ({ refId, height = 300, onStateChange }) => {
  const latestOnStateChange = useLatest(onStateChange);

  useEffect(() => {
    latestOnStateChange.current?.({
      status: 'error',
      error: `There is no composed Storybook with the id "${refId}"`,
    });
  }, [refId, latestOnStateChange]);

  return <Slot style={{ height }} data-frame-state="error" />;
};

export const Story = forwardRef<StoryHandle, StoryProps>((props, handleRef) => {
  const { mode = 'live', refId } = props;
  const surface = useFrameSurface();
  const api = useHostApi();

  if (refId && !api.getRefs()[refId]) {
    return <UnknownRefStory {...props} />;
  }
  if (STORY_USES_FRAME_POOL && surface && mode === 'live') {
    return <PooledStory {...props} handleRef={handleRef} surface={surface} />;
  }
  return <InlineStory {...props} handleRef={handleRef} />;
});
Story.displayName = 'Story';
