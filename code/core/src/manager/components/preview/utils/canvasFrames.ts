import {
  MAIN_FRAME_ID,
  type PreviewFrameInit,
  REF_FRAME_ID_PREFIX,
} from '../../../../channels/postmessage/frames.ts';

export function getCanvasFrameInit(id: string): PreviewFrameInit | undefined {
  if (id === MAIN_FRAME_ID) {
    return { id, kind: 'main', mode: 'live' };
  }
  if (id.startsWith(REF_FRAME_ID_PREFIX) && id.length > REF_FRAME_ID_PREFIX.length) {
    return { id, kind: 'ref', mode: 'live', refId: id.slice(REF_FRAME_ID_PREFIX.length) };
  }
  return undefined;
}
