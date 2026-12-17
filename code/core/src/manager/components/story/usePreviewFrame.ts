import { type RefCallback, useCallback, useRef, useState } from 'react';

import {
  type PreviewFrameMode,
  createPreviewFrameId,
  registerPreviewFrame,
} from '../../../channels/postmessage/frames.ts';

export interface PreviewFrame {
  instanceId: string;
  /** Pass as the iframe's `ref`. Registers the element while it is mounted. */
  frameRef: RefCallback<HTMLIFrameElement>;
}

/**
 * Registers one preview iframe with the channel's frame registry under its own instance id. `id`
 * names a frame whose id was made elsewhere, such as a pooled one.
 */
export function usePreviewFrame(mode: PreviewFrameMode, id?: string, refId?: string): PreviewFrame {
  const [instanceId] = useState(() => id ?? createPreviewFrameId());
  const unregisterRef = useRef<() => void>();

  const frameRef = useCallback(
    (element: HTMLIFrameElement | null) => {
      unregisterRef.current?.();
      unregisterRef.current = element
        ? registerPreviewFrame(element, { id: instanceId, kind: 'instance', mode, refId })
        : undefined;
    },
    [instanceId, mode, refId]
  );

  return { instanceId, frameRef };
}
