// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { API } from 'storybook/manager-api';

import { forwardPreviewKeydown, readPreviewKeydown } from './forwardKeydown.ts';

const KEYDOWN = {
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: true,
  key: 'F',
  code: 'KeyF',
  keyCode: 70,
};

const createApi = () => {
  const handleKeydownEvent = vi.fn();
  const emit = vi.fn();
  const receive = vi.fn();
  const api = { handleKeydownEvent, emit, getChannel: () => ({ emit, receive }) };
  return { api: api as unknown as API, handleKeydownEvent, emit, receive };
};

const addFrame = () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  return frame;
};

describe('readPreviewKeydown', () => {
  it('keeps the fields of a keydown and nothing else', () => {
    const event = readPreviewKeydown({
      event: { ...KEYDOWN, preventDefault: 'no', target: '#root', isTrusted: true },
      options: { target: 'storybook-preview-iframe' },
    });

    expect(event).toEqual(KEYDOWN);
  });

  it.each([
    ['no payload', undefined],
    ['a payload without an event', { key: 'F' }],
    ['an event that is not an object', { event: 'F' }],
    ['an event that is a list', { event: [KEYDOWN] }],
    ['a modifier that is not a boolean', { event: { ...KEYDOWN, metaKey: 'true' } }],
    ['a missing modifier', { event: { ...KEYDOWN, altKey: undefined } }],
    ['a key that is not a string', { event: { ...KEYDOWN, key: 70 } }],
    ['a key that is too long', { event: { ...KEYDOWN, key: 'F'.repeat(33) } }],
    ['a code that is too long', { event: { ...KEYDOWN, code: 'K'.repeat(33) } }],
    ['a missing code', { event: { ...KEYDOWN, code: undefined } }],
    ['a key code that is not a number', { event: { ...KEYDOWN, keyCode: '70' } }],
  ])('rejects %s', (_, payload) => {
    expect(readPreviewKeydown(payload)).toBeUndefined();
  });
});

describe('forwardPreviewKeydown', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('runs the shortcut for a key pressed in the focused frame', () => {
    const { api, handleKeydownEvent } = createApi();
    const frame = addFrame();
    frame.focus();
    expect(document.activeElement).toBe(frame);

    forwardPreviewKeydown(api, frame, { event: KEYDOWN });

    expect(handleKeydownEvent).toHaveBeenCalledExactlyOnceWith(KEYDOWN);
  });

  it('puts nothing on the channel of the manager', () => {
    const { api, emit, receive } = createApi();
    const frame = addFrame();
    frame.focus();

    forwardPreviewKeydown(api, frame, { event: KEYDOWN });

    expect(emit).not.toHaveBeenCalled();
    expect(receive).not.toHaveBeenCalled();
  });

  it('ignores a key from a frame that does not have the focus', () => {
    const { api, handleKeydownEvent } = createApi();
    const frame = addFrame();
    addFrame().focus();

    forwardPreviewKeydown(api, frame, { event: KEYDOWN });

    expect(handleKeydownEvent).not.toHaveBeenCalled();
  });

  it('ignores a malformed keydown from the focused frame', () => {
    const { api, handleKeydownEvent } = createApi();
    const frame = addFrame();
    frame.focus();

    forwardPreviewKeydown(api, frame, { event: { ...KEYDOWN, key: { length: 1 } } });

    expect(handleKeydownEvent).not.toHaveBeenCalled();
  });
});
