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

import { getPreviewFrame, unregisterPreviewFrame } from '../../../channels/postmessage/frames.ts';
import { offerFrameToCanvas } from '../preview/utils/canvasSeat.ts';
import { type FrameSurface, useFrameSurface } from './PreviewFrameSurface.tsx';
import { useHostApi, useInstanceScope } from './PreviewInstanceScope.tsx';
import { forwardPreviewKeydown } from './forwardKeydown.ts';
import { isSameState } from './frameFacts.ts';
import type { FrameLease } from './framePool.ts';
import { openStoryInCanvas } from './openInCanvas.ts';
import {
  type StoryInstance,
  type StoryInstanceState,
  type StorySession,
  createStoryInstance,
} from './storyInstance.ts';
import { type StoryMode, getStorySrc } from './storySrc.ts';
import { useFrameVisibility } from './useFrameVisibility.ts';
import { usePreviewFrame } from './usePreviewFrame.ts';

export type { StoryMode };

export interface StoryProps {
  id: StoryId;
  // A live instance takes a change without reloading.
  args?: Args;
  // Without them an instance keeps the toolbar's from when it got its frame.
  globals?: Globals;
  refId?: string;
  // `static` renders a frozen preview that reports nothing.
  mode?: StoryMode;
  height?: number;
  title?: string;
  onStateChange?: (state: StoryInstanceState) => void;
  experimental_openInCanvas?: boolean | OpenInCanvasOptions;
}

export interface OpenInCanvasOptions {
  // `false` leaves the toolbar's globals alone; a composed Storybook always does.
  globals?: boolean;
}

export interface StoryHandle {
  // A pooled instance of this Storybook gives the canvas its frame and document.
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

// Composed Storybooks whose preview left a step of a convergence unanswered: no warm frames there.
const refsWithoutReuse = new Set<string>();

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

function useOpenInCanvas(
  handleRef: Ref<StoryHandle>,
  story: Pick<StoryProps, 'id' | 'refId' | 'args' | 'globals'> & {
    api: API;
    instance?: StoryInstance;
  },
  offer?: (carryGlobals: boolean) => (() => void) | undefined
) {
  const latest = useLatest({ story, offer });
  const handle = useMemo<StoryHandle>(
    () => ({
      experimental_openInCanvas: (options) => {
        const {
          story: { api, id, refId, instance, args, globals },
          offer,
        } = latest.current;
        const carryGlobals = options?.globals !== false;
        openStoryInCanvas(
          api,
          {
            storyId: id,
            refId,
            args: instance?.getArgs() ?? args,
            initialArgs: instance?.getInitialArgs(),
            globals: carryGlobals ? (instance?.getState().globals ?? globals) : undefined,
          },
          offer && (() => offer(carryGlobals))
        );
      },
    }),
    [latest]
  );
  useImperativeHandle(handleRef, () => handle, [handle]);
  return handle.experimental_openInCanvas;
}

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
  const { instanceId, frameRef } = usePreviewFrame(isLive ? 'live' : 'muted', refId);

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

  const onStateChangeRef = useLatest(onStateChange);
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
  }, [instance, scope, refId, onStateChangeRef]);

  useEffect(() => {
    instance?.setArgs(args ?? {});
  }, [instance, args]);

  useEffect(() => {
    instance?.setGlobals(globals);
  }, [instance, globals]);

  const open = useOpenInCanvas(handleRef, { api, id, refId, args, globals, instance });

  return (
    <WithCanvasControl control={control} open={open}>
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
  const [holding, setHolding] = useState<Holding>();
  const [isRevealed, setIsRevealed] = useState(false);
  const latest = useLatest({ api, id, args, globals, title, onStateChange });
  const latestApi = useLatest(api);
  const partition = refId ? `ref:${refId}` : HOST_PARTITION;
  const { pool } = surface;

  // The frame leaves the element before React takes the element out of the document.
  useLayoutEffect(() => (slotRef.current ? surface.mount(slotRef.current) : undefined), [surface]);

  const { isNear, onScreen, revision, reacquire } = useFrameVisibility(slotRef, pool, 'live');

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
        isVisible: () => onScreen.current,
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
        const announcement = facts?.getAnnouncement();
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
                globalTypes: announcement?.args[0]?.globalTypes,
                previewSender: announcement?.from,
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
            reacquire();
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
          // Stays connected until the pool gives the frame to someone else or drops it.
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
  }, [
    isNear,
    revision,
    onScreen,
    reacquire,
    pool,
    surface,
    partition,
    refId,
    latest,
    latestApi,
    scope,
  ]);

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

  const open = useOpenInCanvas(
    handleRef,
    { api, id, refId, args, globals, instance },
    (carryGlobals) => {
      if (!holding?.instance.isRevealed()) {
        return;
      }
      const frameId = holding.lease.frame.id;
      const facts = surface.getFacts(frameId);
      const { shows, userGlobals } = facts?.get() ?? {};
      if (
        !facts?.canReplay() ||
        !facts.isIdle() ||
        shows?.storyId !== id ||
        shows.viewMode !== 'story' ||
        (!carryGlobals && !isSameState(userGlobals, api.getUserGlobals()))
      ) {
        return;
      }
      const detached = surface.detach(frameId);
      const withdraw = detached && offerFrameToCanvas(detached);
      if (detached && !withdraw) {
        unregisterPreviewFrame(detached.id);
        detached.element.remove();
      }
      reacquire();
      return withdraw;
    }
  );

  return (
    <WithCanvasControl control={control} open={open}>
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
  if (surface && mode === 'live') {
    return <PooledStory {...props} handleRef={handleRef} surface={surface} />;
  }
  return <InlineStory {...props} handleRef={handleRef} />;
});
Story.displayName = 'Story';
