import { FORCE_REMOUNT } from 'storybook/internal/core-events';

import { EVENTS } from '../../instrumenter/EVENTS.ts';
import type { Controls } from './InteractionsPanel.tsx';

export const createControls = (
  emit: (eventName: string, payload: unknown) => void,
  storyId: string
): Controls => ({
  start: () => emit(EVENTS.START, { storyId }),
  back: () => emit(EVENTS.BACK, { storyId }),
  goto: (callId: string) => emit(EVENTS.GOTO, { storyId, callId }),
  next: () => emit(EVENTS.NEXT, { storyId }),
  end: () => emit(EVENTS.END, { storyId }),
  rerun: () => emit(FORCE_REMOUNT, { storyId }),
});
