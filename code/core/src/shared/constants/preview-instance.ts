// Starts the element id and the window name of a preview instance iframe.
export const PREVIEW_INSTANCE_ID_PREFIX = 'storybook-instance-';

// Preview → manager, `{ storyId, token }`: a story waits for its turn to play.
export const PLAY_TURN_REQUESTED = 'previewInstancePlayTurnRequested';

// Manager → preview, `{ token }`: may repeat; a document that does not know it ends the turn.
export const PLAY_TURN_GRANTED = 'previewInstancePlayTurnGranted';

// Preview → manager, `{ token }`: that request ended its turn, or no longer waits.
export const PLAY_TURN_ENDED = 'previewInstancePlayTurnEnded';

// The preview makes it and the manager echoes it.
export type PlayTurnToken = string | number;

const PLAY_TURN_TOKEN_MAX_LENGTH = 64;

export const getPlayTurnToken = (payload: unknown): PlayTurnToken | undefined => {
  const token =
    typeof payload === 'object' && payload !== null
      ? (payload as { token?: unknown }).token
      : undefined;
  if (typeof token === 'string') {
    return token.length > 0 && token.length <= PLAY_TURN_TOKEN_MAX_LENGTH ? token : undefined;
  }
  return typeof token === 'number' && Number.isSafeInteger(token) ? token : undefined;
};

// Manager → preview: unmount the story and select none.
export const UNSELECT_STORY = 'previewInstanceUnselectStory';

export const isPreviewInstanceWindow = (
  windowRef: Pick<Window, 'name' | 'parent'> | undefined = globalThis.window
): boolean => {
  try {
    return (
      !!windowRef &&
      windowRef.parent !== windowRef &&
      windowRef.name.startsWith(PREVIEW_INSTANCE_ID_PREFIX)
    );
  } catch {
    return false;
  }
};

// A STORY_CHANGED a scope sends its panels when another holder takes over its frame.
export const isNewHolderEvent = (event: unknown): boolean =>
  typeof event === 'object' &&
  event !== null &&
  (event as { newHolder?: unknown }).newHolder === true;
