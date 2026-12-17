import {
  MAIN_FRAME_ID,
  type PreviewFrameInit,
  REF_FRAME_ID_PREFIX,
} from '../../../../channels/postmessage/frames.ts';

/** Set to `false` to leave the canvas and ref frames out of the frame registry. */
export const REGISTER_CANVAS_FRAMES: boolean = true;

export function getCanvasFrameInit(id: string): PreviewFrameInit | undefined {
  if (id === MAIN_FRAME_ID) {
    return { id, kind: 'main', mode: 'live' };
  }
  if (id.startsWith(REF_FRAME_ID_PREFIX) && id.length > REF_FRAME_ID_PREFIX.length) {
    return { id, kind: 'ref', mode: 'live', refId: id.slice(REF_FRAME_ID_PREFIX.length) };
  }
  return undefined;
}
