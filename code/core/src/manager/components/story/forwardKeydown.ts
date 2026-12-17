import type { API } from 'storybook/manager-api';

type KeydownEvent = Parameters<API['handleKeydownEvent']>[0];

const MODIFIERS = ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const;
const MAX_KEY_LENGTH = 32;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isKeyName = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_KEY_LENGTH;

/** Rebuilds the keydown a preview reported from the fields a shortcut needs, or rejects it. */
export function readPreviewKeydown(payload: unknown): KeydownEvent | undefined {
  const event = isRecord(payload) ? payload.event : undefined;
  if (!isRecord(event)) {
    return undefined;
  }
  const { altKey, ctrlKey, metaKey, shiftKey, key, code, keyCode } = event;
  if (
    !MODIFIERS.every((modifier) => typeof event[modifier] === 'boolean') ||
    !isKeyName(key) ||
    !isKeyName(code) ||
    typeof keyCode !== 'number'
  ) {
    return undefined;
  }
  return { altKey, ctrlKey, metaKey, shiftKey, key, code, keyCode } as KeydownEvent;
}

/**
 * Runs the manager shortcut for a key pressed inside the preview instance in `frame`. The key goes
 * to the shortcut handler only, never onto the manager's channel.
 */
export function forwardPreviewKeydown(api: API, frame: HTMLIFrameElement, payload: unknown): void {
  if (frame.ownerDocument.activeElement !== frame) {
    return;
  }
  const event = readPreviewKeydown(payload);
  if (event) {
    api.handleKeydownEvent(event);
  }
}
