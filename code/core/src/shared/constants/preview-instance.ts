/** Start of the element id, and of the window name, of a preview iframe that is an instance. */
export const PREVIEW_INSTANCE_ID_PREFIX = 'storybook-instance-';

/** Preview → manager, with `{ storyId, token }`: a story waits for its turn to play. */
export const PLAY_TURN_REQUESTED = 'previewInstancePlayTurnRequested';

/**
 * Manager → preview, with `{ token }`: the play function of that request may run now. It can be
 * sent again for a turn that is held; a document that does not wait for the token ends that turn.
 */
export const PLAY_TURN_GRANTED = 'previewInstancePlayTurnGranted';

/** Preview → manager, with `{ token }`: that request ended its turn, or no longer waits. */
export const PLAY_TURN_ENDED = 'previewInstancePlayTurnEnded';

/** Names one request for the play turn. The preview makes it and the manager echoes it. */
export type PlayTurnToken = string | number;

const PLAY_TURN_TOKEN_MAX_LENGTH = 64;

/** The token of a play turn event, or undefined when the payload does not carry a valid one. */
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

/** Manager → preview: unmount the story and select none, so a spare frame runs nothing. */
export const UNSELECT_STORY = 'previewInstanceUnselectStory';

/** Whether `windowRef` is the window of a preview instance, on any origin. */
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
