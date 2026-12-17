import { type RefCallback, useCallback, useRef, useState } from 'react';

import {
  type PreviewFrameMode,
  createPreviewFrameId,
  registerPreviewFrame,
} from '../../../channels/postmessage/frames.ts';

export interface PreviewFrame {
  instanceId: string;
  frameRef: RefCallback<HTMLIFrameElement>;
}

// Pass `id` for a frame whose id was made elsewhere, such as a pooled one.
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
