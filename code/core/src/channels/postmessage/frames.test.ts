// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/client-logger';

import type { ChannelEvent, ChannelHandler } from '../types.ts';
import {
  MAIN_FRAME_ID,
  PLAY_TURN_LIMIT_MS,
  PLAY_TURN_WAITING_LIMIT,
  broadcastToPreviewFrames,
  createInstanceChannel,
  createPreviewFrameId,
  deliverToPreviewFrame,
  getPreviewFrame,
  getPreviewFrameByWindow,
  hasPreviewFrameSender,
  isPreviewFrameId,
  isRetiredPreviewFrameWindow,
  isScopedPreviewFrame,
  listPreviewFrames,
  registerPreviewFrame,
  sendToPreviewFrame,
  setPreviewFrameSender,
  subscribeToPreviewFrame,
  unregisterPreviewFrame,
} from './frames.ts';
import type { PreviewFrameSender } from './frames.ts';

const SRC = 'http://localhost:6006/iframe.html';
const A = 'storybook-instance-a';
const B = 'storybook-instance-b';

const createFrame = (src = SRC) => {
  const element = document.createElement('iframe');
  element.setAttribute('src', src);
  const contentWindow = {} as Window;
  Object.defineProperty(element, 'contentWindow', { value: contentWindow });
  return { element, contentWindow };
};

const createEvent = (type = 'someEvent'): ChannelEvent => ({ type, args: [], from: 'preview' });

const turnEvent = (type: string, token = 't1'): ChannelEvent => ({
  ...createEvent(type),
  args: [{ storyId: 'a--b', token }],
});

describe('preview frame registry', () => {
  beforeEach(() => {
    // The inventory lives on globalThis; stubbing its slot gives every test an empty one.
    vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
  });

  it('hands out a different id on every call', () => {
    const first = createPreviewFrameId();
    const second = createPreviewFrameId();

    expect(first).toMatch(/^storybook-instance-/);
    expect(second).toMatch(/^storybook-instance-/);
    expect(second).not.toBe(first);
  });

  it('does not repeat an id in a second copy of the module', async () => {
    const first = createPreviewFrameId();

    vi.resetModules();
    const copy = await import('./frames.ts');

    expect(copy.createPreviewFrameId()).not.toBe(first);
  });

  it('finds a registered frame by id and by window', () => {
    const { element, contentWindow } = createFrame();

    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });

    const record = { id: A, element, kind: 'instance', mode: 'live' };
    expect(getPreviewFrame(A)).toEqual(record);
    expect(getPreviewFrameByWindow(contentWindow)).toEqual(record);
  });

  it('refuses an id outside the instance namespace', () => {
    const { element, contentWindow } = createFrame();

    for (const id of ['storybook-preview-iframe', 'storybook-ref-docs', 'a']) {
      expect(() => registerPreviewFrame(element, { id, kind: 'instance', mode: 'muted' })).toThrow(
        /must start with "storybook-instance-"/
      );
      expect(getPreviewFrame(id)).toBeUndefined();
    }
    expect(getPreviewFrameByWindow(contentWindow)).toBeUndefined();
  });

  it('refuses an iframe that carries data-is-storybook', () => {
    const { element, contentWindow } = createFrame();
    element.setAttribute('data-is-storybook', 'true');

    expect(() => registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'muted' })).toThrow(
      /data-is-storybook/
    );
    expect(getPreviewFrame(A)).toBeUndefined();
    expect(getPreviewFrameByWindow(contentWindow)).toBeUndefined();
  });

  it('keeps the mode of a registered frame fixed', () => {
    const { element } = createFrame();
    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'muted' });

    expect(() => Object.assign(getPreviewFrame(A)!, { mode: 'live' })).toThrow(TypeError);
    expect(getPreviewFrame(A)?.mode).toBe('muted');
  });

  it('tells its own ids from other targets', () => {
    expect(isPreviewFrameId(createPreviewFrameId())).toBe(true);
    expect(isPreviewFrameId('storybook-preview-iframe')).toBe(false);
    expect(isPreviewFrameId('storybook-ref-storybook-instance-1')).toBe(false);
    expect(isPreviewFrameId(undefined)).toBe(false);
  });

  it('tells two frames with the same src apart by window', () => {
    const a = createFrame();
    const b = createFrame();
    registerPreviewFrame(a.element, { id: A, kind: 'instance', mode: 'live' });
    registerPreviewFrame(b.element, { id: B, kind: 'instance', mode: 'muted' });

    expect(getPreviewFrameByWindow(a.contentWindow)?.id).toBe(A);
    expect(getPreviewFrameByWindow(b.contentWindow)?.id).toBe(B);
  });

  it('does not resolve a window that is not registered', () => {
    const { element } = createFrame();
    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });

    expect(getPreviewFrameByWindow({})).toBeUndefined();
    expect(getPreviewFrameByWindow(null)).toBeUndefined();
    expect(getPreviewFrame(B)).toBeUndefined();
  });

  it('unregisters through the returned function', () => {
    const { element, contentWindow } = createFrame();
    const unregister = registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });

    unregister();

    expect(getPreviewFrame(A)).toBeUndefined();
    expect(getPreviewFrameByWindow(contentWindow)).toBeUndefined();
    expect(isRetiredPreviewFrameWindow(contentWindow)).toBe(true);
  });

  it('unregisters by id', () => {
    const { element, contentWindow } = createFrame();
    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });

    unregisterPreviewFrame(A);

    expect(getPreviewFrame(A)).toBeUndefined();
    expect(getPreviewFrameByWindow(contentWindow)).toBeUndefined();
  });

  it('keeps a replacement registered when the registration it replaced is disposed', () => {
    const first = createFrame();
    const second = createFrame();
    const unregisterFirst = registerPreviewFrame(first.element, {
      id: A,
      kind: 'instance',
      mode: 'live',
    });
    registerPreviewFrame(second.element, { id: A, kind: 'instance', mode: 'live' });

    unregisterFirst();

    expect(getPreviewFrame(A)?.element).toBe(second.element);
    expect(getPreviewFrameByWindow(first.contentWindow)).toBeUndefined();
    expect(isRetiredPreviewFrameWindow(first.contentWindow)).toBe(true);
  });

  it('resolves a frame that is registered again after it was unregistered', () => {
    const { element, contentWindow } = createFrame();
    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' })();

    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });

    expect(getPreviewFrameByWindow(contentWindow)?.id).toBe(A);
  });

  it('shares its records with a second copy of the module', async () => {
    const { element, contentWindow } = createFrame();
    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });

    vi.resetModules();
    const copy = await import('./frames.ts');

    expect(copy.getPreviewFrameByWindow).not.toBe(getPreviewFrameByWindow);
    expect(copy.getPreviewFrameByWindow(contentWindow)?.id).toBe(A);
  });

  it('delivers an event only to the subscribers of its frame', () => {
    const a = vi.fn<ChannelHandler>();
    const b = vi.fn<ChannelHandler>();
    subscribeToPreviewFrame(A, a);
    subscribeToPreviewFrame(B, b);
    const event = createEvent();

    deliverToPreviewFrame(A, event, {});

    expect(a).toHaveBeenCalledExactlyOnceWith(event);
    expect(b).not.toHaveBeenCalled();
  });

  it('delivers a message once when two transports hear it', () => {
    const handler = vi.fn<ChannelHandler>();
    subscribeToPreviewFrame(A, handler);
    const message = {};

    deliverToPreviewFrame(A, createEvent(), message);
    deliverToPreviewFrame(A, createEvent(), message);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('stops delivering after unsubscribe', () => {
    const handler = vi.fn<ChannelHandler>();
    const unsubscribe = subscribeToPreviewFrame(A, handler);

    unsubscribe();
    deliverToPreviewFrame(A, createEvent(), {});

    expect(handler).not.toHaveBeenCalled();
  });

  it('sends through the installed sender to a registered id only', () => {
    const { element } = createFrame();
    registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
    const sender = vi.fn<PreviewFrameSender>();
    setPreviewFrameSender(sender);
    const event = createEvent();

    sendToPreviewFrame(A, event, { maxDepth: 3 });
    sendToPreviewFrame(B, event);

    expect(sender).toHaveBeenCalledExactlyOnceWith(getPreviewFrame(A), event, { maxDepth: 3 });
  });

  describe('play turns', () => {
    const C = 'storybook-instance-c';
    const REQUESTED = 'previewInstancePlayTurnRequested';
    const ENDED = 'previewInstancePlayTurnEnded';
    const GRANTED = 'previewInstancePlayTurnGranted';
    let sender: ReturnType<typeof vi.fn<PreviewFrameSender>>;

    const register = (...ids: string[]) =>
      ids.forEach((id) =>
        registerPreviewFrame(createFrame().element, { id, kind: 'instance', mode: 'live' })
      );
    const receive = (id: string, type: string, ...args: unknown[]) =>
      deliverToPreviewFrame(id, { ...createEvent(type), args }, {});
    const request = (id: string, token: unknown = 't1') =>
      receive(id, REQUESTED, { storyId: 'a--b', token });
    const end = (id: string, token: unknown = 't1') =>
      receive(id, ENDED, { storyId: 'a--b', token });
    const grants = () => sender.mock.calls.filter(([, event]) => event.type === GRANTED);
    const granted = () => grants().map(([record]) => record.id);
    const grantedTurns = () =>
      grants().map(([record, event]) => `${record.id} ${event.args[0]?.token}`);
    // Without the grants that only confirm a turn.
    const firstGrants = () => Array.from(new Set(grantedTurns()));

    beforeEach(() => {
      vi.useFakeTimers();
      sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('grants the turn at once to a frame that asks while no other plays', () => {
      register(A);

      request(A, 't1');

      expect(granted()).toEqual([A]);
      expect(sender).toHaveBeenCalledExactlyOnceWith(getPreviewFrame(A), {
        type: GRANTED,
        args: [{ token: 't1' }],
        from: 'manager',
      });
    });

    it('makes the other frames wait, and grants them the turn in the order they asked', () => {
      register(A, B, C);

      request(A);
      request(B);
      request(C);
      expect(granted()).toEqual([A]);

      end(A);
      expect(granted()).toEqual([A, B]);

      end(B);
      expect(granted()).toEqual([A, B, C]);
    });

    it('grants the turn again to the frame that asks again for the turn it has', () => {
      register(A, B);
      request(A, 't1');
      request(B);

      request(A, 't1');

      expect(grantedTurns()).toEqual([`${A} t1`, `${A} t1`]);
    });

    it('keeps the turn when the frame that has it ends an earlier request', () => {
      register(A, B);
      request(A, 't2');
      request(B);

      end(A, 't1');

      expect(granted()).toEqual([A]);

      end(A, 't2');

      expect(granted()).toEqual([A, B]);
    });

    it('makes a later request of the frame that plays wait for its own turn', () => {
      register(A, B);
      request(A, 't1');
      request(A, 't2');
      request(B);
      expect(firstGrants()).toEqual([`${A} t1`]);

      end(A, 't1');
      expect(firstGrants()).toEqual([`${A} t1`, `${A} t2`]);

      // What ended already cannot end the turn of the request after it.
      end(A, 't1');
      expect(firstGrants()).toEqual([`${A} t1`, `${A} t2`]);

      end(A, 't2');
      expect(firstGrants()).toEqual([`${A} t1`, `${A} t2`, `${B} t1`]);
    });

    it('skips a frame that gave up waiting', () => {
      register(A, B, C);
      request(A);
      request(B);
      request(C);

      end(B);
      end(A);

      expect(granted()).toEqual([A, C]);
    });

    it('keeps a later request of a frame waiting when its earlier one gives up', () => {
      register(A, C);
      request(C);
      request(A, 't1');
      request(A, 't2');

      end(A, 't1');
      end(C);

      expect(grantedTurns()).toEqual([`${C} t1`, `${A} t2`]);
    });

    it('grants every request that a frame has waiting, in the order they were made', () => {
      register(A, B, C);
      request(C);
      request(A, 't1');
      request(B);
      request(A, 't2');

      end(C);
      end(A, 't1');
      end(B);
      end(A, 't2');

      expect(grantedTurns()).toEqual([`${C} t1`, `${A} t1`, `${B} t1`, `${A} t2`]);
    });

    it('keeps the place of a request that is made again while it waits', () => {
      register(A, B, C);
      request(C);
      request(A, 't1');
      request(B);
      request(A, 't1');

      end(C);
      end(A, 't1');
      end(B);

      expect(grantedTurns()).toEqual([`${C} t1`, `${A} t1`, `${B} t1`]);
    });

    it('keeps the last requests of a frame that asks more often than the limit', () => {
      register(A, B, C);
      request(C);
      for (let token = 0; token <= PLAY_TURN_WAITING_LIMIT; token += 1) {
        request(A, token);
      }
      request(B);

      end(C);
      for (let token = 0; token <= PLAY_TURN_WAITING_LIMIT; token += 1) {
        end(A, token);
      }

      expect(grantedTurns()).toEqual([
        `${C} t1`,
        ...Array.from({ length: PLAY_TURN_WAITING_LIMIT }, (_, index) => `${A} ${index + 1}`),
        `${B} t1`,
      ]);
    });

    it.each([
      ['no payload', []],
      ['no token', [{ storyId: 'a--b' }]],
      ['an empty token', [{ token: '' }]],
      ['a token that is too long', [{ token: 'x'.repeat(65) }]],
      ['a token that is not a number', [{ token: Number.NaN }]],
      ['a token that is an object', [{ token: { toString: () => 't1' } }]],
    ])('drops a request with %s', (_, args) => {
      register(A);
      const handler = vi.fn<ChannelHandler>();
      subscribeToPreviewFrame(A, handler);

      receive(A, REQUESTED, ...args);

      expect(granted()).toEqual([]);
      expect(handler).not.toHaveBeenCalled();
    });

    it('drops an end that names no turn', () => {
      register(A, B);
      request(A);
      request(B);

      receive(A, ENDED);
      receive(A, ENDED, { storyId: 'a--b' });

      expect(granted()).toEqual([A]);
    });

    it('tells a number from the string that reads the same', () => {
      register(A, B);
      request(A, 1);
      request(B);

      end(A, '1');
      expect(granted()).toEqual([A]);

      end(A, 1);
      expect(granted()).toEqual([A, B]);
    });

    it('passes the turn on when the frame that plays is unregistered', () => {
      register(A, B);
      request(A);
      request(B);

      unregisterPreviewFrame(A);

      expect(granted()).toEqual([A, B]);
    });

    it('forgets every request of a frame that is unregistered', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      register(B, C);
      request(A, 't1');
      request(A, 't2');
      request(B);
      request(C);

      unregisterPreviewFrame(A);
      expect(firstGrants()).toEqual([`${A} t1`, `${B} t1`]);

      // The frame is back under its id: what its old document ended is not the turn of another.
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      end(A, 't1');
      end(A, 't2');
      expect(firstGrants()).toEqual([`${A} t1`, `${B} t1`]);

      end(B);
      expect(firstGrants()).toEqual([`${A} t1`, `${B} t1`, `${C} t1`]);
    });

    it('passes the turn on when another iframe takes the id of the frame that plays', () => {
      register(A, B);
      request(A);
      request(B);

      register(A);

      expect(granted()).toEqual([A, B]);
    });

    it('keeps the turn of a frame that is registered under another id while it plays', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      register(B);
      request(A, 't1');
      request(B);

      registerPreviewFrame(element, { id: C, kind: 'instance', mode: 'live' });
      expect(granted()).toEqual([A]);

      // Its old id names no turn any more.
      end(A, 't1');
      expect(granted()).toEqual([A]);

      end(C, 't1');
      expect(granted()).toEqual([A, B]);
    });

    it('keeps counting the time of a turn whose frame is registered under another id', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      register(B);
      request(A);
      request(B);
      vi.advanceTimersByTime(PLAY_TURN_LIMIT_MS - 1);

      registerPreviewFrame(element, { id: C, kind: 'instance', mode: 'live' });
      expect(granted()).toEqual([A]);
      vi.advanceTimersByTime(1);

      expect(granted()).toEqual([A, B]);
    });

    it('grants what a frame waits for behind its own turn under the id it has by then', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      request(A, 't1');
      request(A, 't2');

      registerPreviewFrame(element, { id: C, kind: 'instance', mode: 'live' });
      end(C, 't1');

      expect(firstGrants()).toEqual([`${A} t1`, `${C} t2`]);
      expect(grants().at(-1)?.[0].element).toBe(element);
    });

    it('passes the turn on when another iframe takes the id that the playing frame moved to', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      register(B);
      request(A);
      request(B);
      registerPreviewFrame(element, { id: C, kind: 'instance', mode: 'live' });

      register(C);

      expect(granted()).toEqual([A, B]);
    });

    it('keeps a request waiting while no transport can grant it', () => {
      register(A, B);
      request(A);
      request(B);
      setPreviewFrameSender(undefined);
      end(A);

      setPreviewFrameSender(sender);

      expect(granted()).toEqual([A, B]);
    });

    it('keeps the place of a frame that is registered under another id while it waits', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      register(B);
      request(B);
      request(A, 't7');

      registerPreviewFrame(element, { id: C, kind: 'instance', mode: 'live' });
      end(B);

      expect(grantedTurns()).toEqual([`${B} t1`, `${C} t7`]);
    });

    it('keeps the turn of a frame that sends its globals again while it plays', () => {
      register(A, B);
      request(A);
      request(B);

      receive(A, 'setGlobals');

      expect(granted()).toEqual([A, A]);
    });

    it('grants the turn again to a frame that sends its globals, so a new document gives it back', () => {
      register(A, B);
      request(A, 'old-1');
      request(B);

      receive(A, 'setGlobals');
      expect(grantedTurns()).toEqual([`${A} old-1`, `${A} old-1`]);

      // A document that booted does not know the token, and ends the turn.
      receive(A, ENDED, { token: 'old-1' });
      expect(grantedTurns()).toEqual([`${A} old-1`, `${A} old-1`, `${B} t1`]);
    });

    it('grants the turn again to the frame that plays when it asks with another token', () => {
      register(A, B);
      request(A, 'old-1');
      request(B);

      request(A, 'new-1');
      expect(grantedTurns()).toEqual([`${A} old-1`, `${A} old-1`]);

      receive(A, ENDED, { token: 'old-1' });
      end(B);
      expect(grantedTurns()).toEqual([`${A} old-1`, `${A} old-1`, `${B} t1`, `${A} new-1`]);
    });

    it('keeps what a frame waits for when it sends its globals again', () => {
      register(A, B, C);
      request(C);
      request(A, 1);
      request(B);

      receive(A, 'setGlobals');
      end(C);

      expect(granted()).toEqual([C, A]);
    });

    it('passes the turn on when a frame keeps it longer than the limit', () => {
      register(A, B);
      request(A);
      request(B);

      vi.advanceTimersByTime(PLAY_TURN_LIMIT_MS - 1);
      expect(granted()).toEqual([A]);
      vi.advanceTimersByTime(1);

      expect(granted()).toEqual([A, B]);
    });

    it('does not count the time of an earlier turn against the next one', () => {
      register(A, B, C);
      request(A);
      request(B);
      request(C);
      vi.advanceTimersByTime(PLAY_TURN_LIMIT_MS - 1);
      end(A);

      vi.advanceTimersByTime(PLAY_TURN_LIMIT_MS - 1);

      expect(granted()).toEqual([A, B]);
    });

    it('does not count the time of an earlier turn against the next one of the same frame', () => {
      register(A, B);
      request(A, 't1');
      vi.advanceTimersByTime(PLAY_TURN_LIMIT_MS - 1);
      request(A, 't2');
      end(A, 't1');
      request(B);

      vi.advanceTimersByTime(PLAY_TURN_LIMIT_MS - 1);
      expect(firstGrants()).toEqual([`${A} t1`, `${A} t2`]);

      vi.advanceTimersByTime(1);
      expect(firstGrants()).toEqual([`${A} t1`, `${A} t2`, `${B} t1`]);
    });

    it('ignores the end of a turn that the limit ended', () => {
      register(A, B, C);
      request(A);
      request(B);
      request(C);
      vi.advanceTimersByTime(PLAY_TURN_LIMIT_MS);
      expect(granted()).toEqual([A, B]);

      end(A);

      expect(granted()).toEqual([A, B]);
    });

    it('skips a frame that is gone when its turn comes', () => {
      register(A, B, C);
      request(A);
      request(B);
      request(C);
      unregisterPreviewFrame(B);

      end(A);

      expect(granted()).toEqual([A, C]);
    });

    it('still delivers the events of a turn to the subscribers of the frame', () => {
      register(A);
      const handler = vi.fn<ChannelHandler>();
      subscribeToPreviewFrame(A, handler);

      request(A);
      end(A);

      expect(handler.mock.calls.map(([event]) => event.type)).toEqual([REQUESTED, ENDED]);
    });
  });

  describe('createInstanceChannel', () => {
    it('emits to its frame and echoes to its own listeners', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      const { channel } = createInstanceChannel(A);
      const other = createInstanceChannel(B);
      const listener = vi.fn();
      const otherListener = vi.fn();
      channel.on('updateStoryArgs', listener);
      other.channel.on('updateStoryArgs', otherListener);

      channel.emit('updateStoryArgs', { storyId: 'a--b' });

      expect(sender).toHaveBeenCalledExactlyOnceWith(
        getPreviewFrame(A),
        expect.objectContaining({ type: 'updateStoryArgs', args: [{ storyId: 'a--b' }] }),
        {}
      );
      expect(listener).toHaveBeenCalledExactlyOnceWith({ storyId: 'a--b' });
      expect(otherListener).not.toHaveBeenCalled();
    });

    it('hears the events of its frame, with the event as this', () => {
      const { channel } = createInstanceChannel(A);
      const received: unknown[] = [];
      channel.on('storyRendered', function listener(this: ChannelEvent, ...args: unknown[]) {
        received.push({ instanceId: this.instanceId, args });
      });

      deliverToPreviewFrame(
        A,
        { ...createEvent('storyRendered'), args: ['a--b'], instanceId: A },
        {}
      );
      deliverToPreviewFrame(B, { ...createEvent('storyRendered'), instanceId: B }, {});

      expect(received).toEqual([{ instanceId: A, args: ['a--b'] }]);
      expect(channel.last('storyRendered')).toEqual(['a--b']);
    });

    it('neither sends nor hears after dispose', () => {
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      const { channel, dispose } = createInstanceChannel(A);
      const listener = vi.fn();
      channel.on('storyRendered', listener);

      dispose();
      channel.emit('updateStoryArgs', {});
      deliverToPreviewFrame(A, createEvent('storyRendered'), {});

      expect(sender).not.toHaveBeenCalled();
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('canvas and ref frames', () => {
    const REF = 'storybook-ref-docs';

    const createCanvasFrame = (id: string, src = SRC) => {
      const frame = createFrame(src);
      frame.element.id = id;
      frame.element.setAttribute('data-is-storybook', 'true');
      return frame;
    };

    beforeEach(() => {
      vi.spyOn(logger, 'warn').mockImplementation(() => {});
    });

    it('registers the main frame under its DOM id', () => {
      const { element, contentWindow } = createCanvasFrame(MAIN_FRAME_ID);

      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });

      const record = { id: MAIN_FRAME_ID, element, kind: 'main', mode: 'live' };
      expect(getPreviewFrame(MAIN_FRAME_ID)).toEqual(record);
      expect(getPreviewFrame(MAIN_FRAME_ID)).not.toHaveProperty('refId');
      expect(getPreviewFrameByWindow(contentWindow)).toEqual(record);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('registers a ref frame and derives its ref id from the frame id', () => {
      const { element, contentWindow } = createCanvasFrame(
        REF,
        'https://ref.example.com/iframe.html'
      );

      registerPreviewFrame(element, { id: REF, kind: 'ref', mode: 'live' });

      expect(getPreviewFrame(REF)).toEqual({
        id: REF,
        element,
        kind: 'ref',
        mode: 'live',
        refId: 'docs',
      });
      expect(getPreviewFrameByWindow(contentWindow)?.refId).toBe('docs');
    });

    it('keeps a ref id that is given', () => {
      const { element } = createCanvasFrame(REF);

      registerPreviewFrame(element, { id: REF, kind: 'ref', mode: 'live', refId: 'given' });

      expect(getPreviewFrame(REF)?.refId).toBe('given');
    });

    it('scopes instances only', () => {
      const main = createCanvasFrame(MAIN_FRAME_ID);
      const ref = createCanvasFrame(REF);
      const instance = createFrame();
      registerPreviewFrame(main.element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      registerPreviewFrame(ref.element, { id: REF, kind: 'ref', mode: 'live' });
      registerPreviewFrame(instance.element, { id: A, kind: 'instance', mode: 'live' });

      expect(isScopedPreviewFrame(getPreviewFrame(MAIN_FRAME_ID)!)).toBe(false);
      expect(isScopedPreviewFrame(getPreviewFrame(REF)!)).toBe(false);
      expect(isScopedPreviewFrame(getPreviewFrame(A)!)).toBe(true);
    });

    it('lists every registered frame', () => {
      const main = createCanvasFrame(MAIN_FRAME_ID);
      const instance = createFrame();
      expect(listPreviewFrames()).toEqual([]);

      registerPreviewFrame(main.element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      const unregister = registerPreviewFrame(instance.element, {
        id: A,
        kind: 'instance',
        mode: 'muted',
      });

      expect(listPreviewFrames().map(({ id, kind }) => ({ id, kind }))).toEqual([
        { id: MAIN_FRAME_ID, kind: 'main' },
        { id: A, kind: 'instance' },
      ]);

      unregister();

      expect(listPreviewFrames().map(({ id }) => id)).toEqual([MAIN_FRAME_ID]);
    });

    it.each([
      { name: 'a main frame under another id', id: 'storybook-ref-docs', kind: 'main' },
      { name: 'a main frame under an instance id', id: A, kind: 'main' },
      { name: 'a ref frame under the main id', id: MAIN_FRAME_ID, kind: 'ref' },
      { name: 'a ref frame without a ref id', id: 'storybook-ref-', kind: 'ref' },
      { name: 'a ref frame under an instance id', id: A, kind: 'ref' },
    ] as const)('warns and registers nothing for $name', ({ id, kind }) => {
      const { element, contentWindow } = createCanvasFrame(id);

      const unregister = registerPreviewFrame(element, { id, kind, mode: 'live' });

      expect(logger.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`"${id}"`));
      expect(getPreviewFrame(id)).toBeUndefined();
      expect(getPreviewFrameByWindow(contentWindow)).toBeUndefined();
      expect(unregister).not.toThrow();
    });

    it('warns and registers nothing when the iframe has another id than the one given', () => {
      const { element, contentWindow } = createCanvasFrame('iframe');

      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });

      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(getPreviewFrame(MAIN_FRAME_ID)).toBeUndefined();
      expect(getPreviewFrameByWindow(contentWindow)).toBeUndefined();
    });

    it.each(['main', 'ref'] as const)(
      'warns and registers nothing for a muted %s frame',
      (kind) => {
        const id = kind === 'main' ? MAIN_FRAME_ID : REF;
        const { element } = createCanvasFrame(id);

        registerPreviewFrame(element, { id, kind, mode: 'muted' });

        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(getPreviewFrame(id)).toBeUndefined();
      }
    );

    it('leaves a registered main frame alone when an invalid registration names its id', () => {
      const main = createCanvasFrame(MAIN_FRAME_ID);
      registerPreviewFrame(main.element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      const other = createCanvasFrame('iframe');

      const unregister = registerPreviewFrame(other.element, {
        id: MAIN_FRAME_ID,
        kind: 'main',
        mode: 'live',
      });
      unregister();

      expect(getPreviewFrame(MAIN_FRAME_ID)?.element).toBe(main.element);
    });

    it.each(['main', 'ref'] as const)('does not retire a %s frame on unregister', (kind) => {
      const id = kind === 'main' ? MAIN_FRAME_ID : REF;
      const { element, contentWindow } = createCanvasFrame(id);
      const unregister = registerPreviewFrame(element, { id, kind, mode: 'live' });

      unregister();

      expect(getPreviewFrame(id)).toBeUndefined();
      expect(getPreviewFrameByWindow(contentWindow)).toBeUndefined();
      expect(isRetiredPreviewFrameWindow(contentWindow)).toBe(false);
    });

    it('does not retire a main frame that is unregistered by id', () => {
      const { element, contentWindow } = createCanvasFrame(MAIN_FRAME_ID);
      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });

      unregisterPreviewFrame(MAIN_FRAME_ID);

      expect(getPreviewFrame(MAIN_FRAME_ID)).toBeUndefined();
      expect(isRetiredPreviewFrameWindow(contentWindow)).toBe(false);
    });

    it('keeps the newer of two main frames, without retiring or warning about the older', () => {
      const first = createCanvasFrame(MAIN_FRAME_ID);
      const second = createCanvasFrame(MAIN_FRAME_ID);
      const unregisterFirst = registerPreviewFrame(first.element, {
        id: MAIN_FRAME_ID,
        kind: 'main',
        mode: 'live',
      });
      registerPreviewFrame(second.element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });

      expect(getPreviewFrame(MAIN_FRAME_ID)?.element).toBe(second.element);
      expect(getPreviewFrameByWindow(first.contentWindow)).toBeUndefined();
      expect(isRetiredPreviewFrameWindow(first.contentWindow)).toBe(false);

      unregisterFirst();

      expect(getPreviewFrame(MAIN_FRAME_ID)?.element).toBe(second.element);
      expect(getPreviewFrameByWindow(second.contentWindow)?.id).toBe(MAIN_FRAME_ID);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('registers the same main frame again after it was unregistered', () => {
      const { element, contentWindow } = createCanvasFrame(MAIN_FRAME_ID);
      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' })();

      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });

      expect(getPreviewFrameByWindow(contentWindow)?.id).toBe(MAIN_FRAME_ID);
    });

    it('gives a main frame subscribers, but no sender and no instance channel', () => {
      const { element } = createCanvasFrame(MAIN_FRAME_ID);
      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      const handler = vi.fn<ChannelHandler>();
      const listener = vi.fn();

      const unsubscribe = subscribeToPreviewFrame(MAIN_FRAME_ID, handler);
      const { channel } = createInstanceChannel(MAIN_FRAME_ID);
      channel.on('storyRendered', listener);
      sendToPreviewFrame(MAIN_FRAME_ID, createEvent());
      channel.emit('updateStoryArgs', {});
      deliverToPreviewFrame(MAIN_FRAME_ID, createEvent('storyRendered'), {});

      expect(sender).not.toHaveBeenCalled();
      expect(handler).toHaveBeenCalledOnce();
      expect(listener).not.toHaveBeenCalled();
      expect(unsubscribe).not.toThrow();
    });
  });

  describe('instance frames of a composed Storybook', () => {
    it('keeps the ref id it is registered with, and stays scoped', () => {
      const { element } = createFrame('http://localhost:6007/iframe.html?refId=docs');

      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live', refId: 'docs' });

      expect(getPreviewFrame(A)).toEqual({
        id: A,
        element,
        kind: 'instance',
        mode: 'live',
        refId: 'docs',
      });
      expect(isScopedPreviewFrame(getPreviewFrame(A)!)).toBe(true);
    });

    it('has no ref id when none is given', () => {
      const { element } = createFrame();

      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live', refId: undefined });

      expect(getPreviewFrame(A)).not.toHaveProperty('refId');
    });
  });

  describe('broadcast', () => {
    const registerMain = () => {
      const { element } = createFrame();
      element.id = MAIN_FRAME_ID;
      element.setAttribute('data-is-storybook', 'true');
      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
    };
    const registerRef = () => {
      const { element } = createFrame('https://ref.example.com/iframe.html');
      element.id = 'storybook-ref-docs';
      element.setAttribute('data-is-storybook', 'true');
      registerPreviewFrame(element, { id: 'storybook-ref-docs', kind: 'ref', mode: 'live' });
    };

    it('sends to every live instance, and to no muted, main or ref frame', () => {
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });
      registerPreviewFrame(createFrame().element, { id: B, kind: 'instance', mode: 'muted' });
      registerPreviewFrame(createFrame().element, {
        id: 'storybook-instance-c',
        kind: 'instance',
        mode: 'live',
        refId: 'docs',
      });
      registerMain();
      registerRef();
      expect(listPreviewFrames()).toHaveLength(5);

      broadcastToPreviewFrames('managerInertAttributeChanged', true);

      expect(sender.mock.calls.map(([record, event]) => [record.id, event])).toEqual([
        [A, { type: 'managerInertAttributeChanged', args: [true], from: 'manager' }],
        [
          'storybook-instance-c',
          { type: 'managerInertAttributeChanged', args: [true], from: 'manager' },
        ],
      ]);
    });

    it('reaches no subscriber in the manager', () => {
      setPreviewFrameSender(vi.fn<PreviewFrameSender>());
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });
      const handler = vi.fn<ChannelHandler>();
      subscribeToPreviewFrame(A, handler);

      broadcastToPreviewFrames('managerInertAttributeChanged', true);

      expect(handler).not.toHaveBeenCalled();
    });

    it('does nothing while no transport is installed', () => {
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });

      expect(() => broadcastToPreviewFrames('managerInertAttributeChanged', true)).not.toThrow();
    });
  });

  describe('reach', () => {
    const SLOT = Symbol.for('storybook.channels.preview-frames');
    const readSlot = () => (globalThis as { [key: symbol]: unknown })[SLOT] as object;

    it('installs one frozen object of functions on first use', () => {
      expect(readSlot()).toBeUndefined();

      createPreviewFrameId();
      const registry = readSlot();
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });

      expect(readSlot()).toBe(registry);
      expect(Object.isFrozen(registry)).toBe(true);
      expect(Object.values(registry).every((value) => typeof value === 'function')).toBe(true);
    });

    it('keeps its records, subscribers and sender out of reach of the global', () => {
      const { element, contentWindow } = createFrame();
      const handler = vi.fn<ChannelHandler>();
      const sender = vi.fn<PreviewFrameSender>();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      subscribeToPreviewFrame(A, handler);
      setPreviewFrameSender(sender);
      unregisterPreviewFrame(A);

      const reachable = Reflect.ownKeys(readSlot()).map(
        (key) => (readSlot() as Record<PropertyKey, unknown>)[key]
      );

      expect(reachable).not.toContain(handler);
      expect(reachable).not.toContain(sender);
      expect(reachable.some((value) => value instanceof Map || value instanceof Set)).toBe(false);
      expect(reachable.some((value) => value instanceof WeakSet)).toBe(false);
      expect(isRetiredPreviewFrameWindow(contentWindow)).toBe(true);
    });

    it('cannot have a function replaced', () => {
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });
      const registry = readSlot() as { get: unknown; list?: unknown };

      expect(() => {
        registry.get = () => undefined;
      }).toThrow(TypeError);
      expect(() => {
        delete registry.list;
      }).toThrow(TypeError);
      expect(getPreviewFrame(A)?.id).toBe(A);
    });

    it('hands out a list that is not its own', () => {
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });

      listPreviewFrames().length = 0;

      expect(listPreviewFrames().map(({ id }) => id)).toEqual([A]);
      expect(Object.isFrozen(getPreviewFrame(A))).toBe(true);
    });

    it('leaves the slot an ordinary property, so a test can empty it', () => {
      createPreviewFrameId();

      expect(Object.getOwnPropertyDescriptor(globalThis, SLOT)).toMatchObject({
        writable: true,
        configurable: true,
      });
    });

    it('says whether a transport is installed', () => {
      expect(hasPreviewFrameSender()).toBe(false);

      setPreviewFrameSender(vi.fn<PreviewFrameSender>());
      expect(hasPreviewFrameSender()).toBe(true);

      setPreviewFrameSender(undefined);
      expect(hasPreviewFrameSender()).toBe(false);
    });

    it('shares subscribers, sender and retired windows with a second copy of the module', async () => {
      const { element, contentWindow } = createFrame();
      const handler = vi.fn<ChannelHandler>();
      const sender = vi.fn<PreviewFrameSender>();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      subscribeToPreviewFrame(A, handler);
      setPreviewFrameSender(sender);
      const registry = readSlot();

      vi.resetModules();
      const copy = await import('./frames.ts');

      expect(copy.getPreviewFrame(A)?.element).toBe(element);
      copy.deliverToPreviewFrame(A, createEvent(), {});
      copy.sendToPreviewFrame(A, createEvent());
      copy.broadcastToPreviewFrames('managerInertAttributeChanged', false);
      copy.unregisterPreviewFrame(A);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(sender).toHaveBeenCalledTimes(2);
      expect(isRetiredPreviewFrameWindow(contentWindow)).toBe(true);
      expect(getPreviewFrame(A)).toBeUndefined();
      expect(readSlot()).toBe(registry);
    });
  });

  describe('a frame that changes its role', () => {
    const createMainFrame = () => {
      const frame = createFrame();
      frame.element.id = MAIN_FRAME_ID;
      frame.element.setAttribute('data-is-storybook', 'true');
      return frame;
    };

    it('moves the record of an instance that becomes the main preview, window and all', () => {
      const { element, contentWindow } = createFrame();
      const unregisterInstance = registerPreviewFrame(element, {
        id: A,
        kind: 'instance',
        mode: 'live',
      });
      element.id = MAIN_FRAME_ID;
      element.setAttribute('data-is-storybook', 'true');

      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      unregisterInstance();

      expect(getPreviewFrame(A)).toBeUndefined();
      expect(listPreviewFrames()).toEqual([
        { id: MAIN_FRAME_ID, element, kind: 'main', mode: 'live' },
      ]);
      expect(getPreviewFrameByWindow(contentWindow)?.id).toBe(MAIN_FRAME_ID);
      expect(isRetiredPreviewFrameWindow(contentWindow)).toBe(false);
    });

    it('moves the record of a main preview that becomes an instance', () => {
      const { element, contentWindow } = createMainFrame();
      const unregisterMain = registerPreviewFrame(element, {
        id: MAIN_FRAME_ID,
        kind: 'main',
        mode: 'live',
      });
      element.id = A;
      element.removeAttribute('data-is-storybook');

      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      unregisterMain();

      expect(getPreviewFrame(MAIN_FRAME_ID)).toBeUndefined();
      expect(getPreviewFrameByWindow(contentWindow)).toMatchObject({ id: A, kind: 'instance' });
      expect(isRetiredPreviewFrameWindow(contentWindow)).toBe(false);
    });

    it('lets a subscriber hear the main preview', () => {
      const { element } = createMainFrame();
      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      const handler = vi.fn<ChannelHandler>();
      const event = createEvent();

      const unsubscribe = subscribeToPreviewFrame(MAIN_FRAME_ID, handler);
      deliverToPreviewFrame(MAIN_FRAME_ID, event, {});
      unsubscribe();
      deliverToPreviewFrame(MAIN_FRAME_ID, createEvent(), {});

      expect(handler).toHaveBeenCalledExactlyOnceWith(event);
    });

    it('does not let a subscriber hear a composed Storybook', () => {
      const handler = vi.fn<ChannelHandler>();

      subscribeToPreviewFrame('storybook-ref-docs', handler);
      deliverToPreviewFrame('storybook-ref-docs', createEvent(), {});

      expect(handler).not.toHaveBeenCalled();
    });

    it('gives a main preview that asks for it its turn to play, after an instance', () => {
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });
      const { element } = createMainFrame();
      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });

      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnRequested'), {});
      deliverToPreviewFrame(MAIN_FRAME_ID, turnEvent('previewInstancePlayTurnRequested'), {});
      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnEnded'), {});

      expect(sender.mock.calls.map(([record]) => record.id)).toEqual([A, MAIN_FRAME_ID]);
    });

    it('keeps the turn of an instance that becomes the main preview, until it ends it', () => {
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      registerPreviewFrame(createFrame().element, { id: B, kind: 'instance', mode: 'live' });
      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnRequested'), {});
      deliverToPreviewFrame(B, turnEvent('previewInstancePlayTurnRequested'), {});
      element.id = MAIN_FRAME_ID;
      element.setAttribute('data-is-storybook', 'true');

      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      expect(sender.mock.calls.map(([record]) => record.id)).toEqual([A]);

      deliverToPreviewFrame(MAIN_FRAME_ID, turnEvent('previewInstancePlayTurnEnded'), {});
      expect(sender.mock.calls.map(([record]) => record.id)).toEqual([A, B]);
    });

    it('passes the turn on when another iframe becomes the main preview that plays', () => {
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      registerPreviewFrame(createFrame().element, { id: B, kind: 'instance', mode: 'live' });
      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnRequested'), {});
      deliverToPreviewFrame(B, turnEvent('previewInstancePlayTurnRequested'), {});
      element.id = MAIN_FRAME_ID;
      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });

      registerPreviewFrame(createMainFrame().element, {
        id: MAIN_FRAME_ID,
        kind: 'main',
        mode: 'live',
      });

      expect(sender.mock.calls.map(([record]) => record.id)).toEqual([A, B]);
    });

    it('grants what an instance waits for behind its own turn once it is the main preview', () => {
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      registerPreviewFrame(createMainFrame().element, {
        id: MAIN_FRAME_ID,
        kind: 'main',
        mode: 'live',
      });
      const { element } = createFrame();
      registerPreviewFrame(element, { id: A, kind: 'instance', mode: 'live' });
      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnRequested', 't1'), {});
      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnRequested', 't2'), {});
      sender.mockClear();
      element.id = MAIN_FRAME_ID;

      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      expect(sender).not.toHaveBeenCalled();

      deliverToPreviewFrame(MAIN_FRAME_ID, turnEvent('previewInstancePlayTurnEnded', 't1'), {});

      expect(sender).toHaveBeenCalledTimes(1);
      expect(sender.mock.calls[0][0]).toMatchObject({ id: MAIN_FRAME_ID, element });
      expect(sender.mock.calls[0][1].args).toEqual([{ token: 't2' }]);
    });

    it('keeps an instance that becomes the main preview waiting for the turn it asked for', () => {
      const sender = vi.fn<PreviewFrameSender>();
      setPreviewFrameSender(sender);
      registerPreviewFrame(createFrame().element, { id: A, kind: 'instance', mode: 'live' });
      const { element } = createFrame();
      registerPreviewFrame(element, { id: B, kind: 'instance', mode: 'live' });
      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnRequested'), {});
      deliverToPreviewFrame(B, turnEvent('previewInstancePlayTurnRequested'), {});
      element.id = MAIN_FRAME_ID;
      element.setAttribute('data-is-storybook', 'true');

      registerPreviewFrame(element, { id: MAIN_FRAME_ID, kind: 'main', mode: 'live' });
      expect(sender.mock.calls.map(([record]) => record.id)).toEqual([A]);

      deliverToPreviewFrame(A, turnEvent('previewInstancePlayTurnEnded'), {});

      expect(sender.mock.calls.map(([record]) => record.id)).toEqual([A, MAIN_FRAME_ID]);
      expect(sender.mock.calls[1][0].element).toBe(element);
      expect(sender.mock.calls[1][1].args).toEqual([{ token: 't1' }]);
    });
  });
});
