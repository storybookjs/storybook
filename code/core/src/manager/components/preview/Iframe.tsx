import type { IframeHTMLAttributes } from 'react';
import React from 'react';

import { Zoom } from 'storybook/internal/components';

import { styled } from 'storybook/theming/emotion';

import { MAIN_FRAME_ID, registerPreviewFrame } from '../../../channels/postmessage/frames.ts';
import { REGISTER_CANVAS_FRAMES, getCanvasFrameInit } from './utils/canvasFrames.ts';
import {
  type CanvasSeatHandle,
  CanvasSeatContext,
  hasSpareCanvasFrame,
  mountCanvasSeat,
} from './utils/canvasSeat.ts';

const StyledIframe = styled.iframe(({ theme }) => ({
  backgroundColor: theme.background.preview,
  display: 'block',
  boxSizing: 'content-box',
  height: '100%',
  width: '100%',
  border: 'none',
  transition: 'background-position 0s, visibility 0s',
  backgroundPosition: '-1px -1px, -1px -1px, -1px -1px, -1px -1px',
  margin: `auto`,
}));

export interface IFrameProps {
  id: string;
  title: string;
  src: string;
  allowFullScreen: boolean;
  scale: number;
  active: boolean;
}

type ZoomIFrame = InstanceType<typeof Zoom.IFrame>;

export function IFrame(props: IFrameProps & IframeHTMLAttributes<HTMLIFrameElement>) {
  const { active, id, title, src, allowFullScreen, scale, ...rest } = props;
  const iFrameRef = React.useRef<HTMLIFrameElement>(null);
  const zoomRef = React.useRef<ZoomIFrame>(null);
  const seatRef = React.useRef<CanvasSeatHandle>();
  const canvas = React.useContext(CanvasSeatContext);
  const seatMount = REGISTER_CANVAS_FRAMES && id === MAIN_FRAME_ID ? canvas : undefined;
  // A frame that waits for the canvas takes this one's place: this one loads nothing.
  const [takesSpare] = React.useState(() => !!seatMount && hasSpareCanvasFrame(seatMount));
  const mount = React.useRef({ seatMount, active, src });

  React.useLayoutEffect(() => {
    const element = iFrameRef.current;
    if (!element) {
      return undefined;
    }
    const { seatMount: seat, ...options } = mount.current;
    if (!seat) {
      const init = REGISTER_CANVAS_FRAMES ? getCanvasFrameInit(id) : undefined;
      return init ? registerPreviewFrame(element, init) : undefined;
    }
    const handle = mountCanvasSeat(element, {
      ...seat,
      ...options,
      onElement: (next) => {
        Object.assign(iFrameRef, { current: next });
        if (zoomRef.current) {
          zoomRef.current.iframe = next;
        }
      },
    });
    seatRef.current = handle;
    return handle.unmount;
  }, [id]);

  React.useEffect(() => seatRef.current?.afterMount(), []);

  return (
    <Zoom.IFrame scale={scale} active={active} iFrameRef={iFrameRef} ref={zoomRef}>
      <StyledIframe
        data-is-storybook={active ? 'true' : 'false'}
        onLoad={(e) => e.currentTarget.setAttribute('data-is-loaded', 'true')}
        id={id}
        title={title}
        src={takesSpare ? undefined : src}
        allow="clipboard-write;"
        allowFullScreen={allowFullScreen}
        ref={iFrameRef}
        {...rest}
      />
    </Zoom.IFrame>
  );
}
