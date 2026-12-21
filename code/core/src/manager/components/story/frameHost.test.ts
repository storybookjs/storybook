// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import {
  deliverToPreviewFrame,
  getPreviewFrame,
  isRetiredPreviewFrameWindow,
} from '../../../channels/postmessage/frames.ts';
import { FACTS_LOG_LIMIT } from './frameFacts.ts';
import { type FramePlacement, createFrameHost } from './frameHost.ts';
import type { PoolFrame } from './framePool.ts';

const A = 'storybook-instance-a';
const B = 'storybook-instance-b';

const createPoolFrame = (id: string, overrides: Partial<PoolFrame> = {}): PoolFrame => ({
  id,
  partition: 'host',
  src: `iframe.html?id=${id}`,
  title: `Title of ${id}`,
  ...overrides,
});

describe('createFrameHost', () => {
  let root: HTMLElement;
  let layer: HTMLElement;
  let slot: HTMLElement;

  const setup = (placement: FramePlacement) => {
    const onLoad = vi.fn();
    const host = createFrameHost({
      surfaceId: 'surface',
      placement,
      getRoot: () => root,
      getLayer: () => layer,
      background: 'white',
      onLoad,
    });
    return { host, onLoad };
  };
  const getFrame = (id: string) => document.getElementById(id) as HTMLIFrameElement;
  const getParking = () => document.querySelector<HTMLElement>('[data-preview-frame-parking]');
  // happy-dom has no moveBefore.
  const allowMoving = () => {
    Object.defineProperty(Element.prototype, 'moveBefore', {
      configurable: true,
      value: Element.prototype.insertBefore,
    });
    onTestFinished(() => {
      Reflect.deleteProperty(Element.prototype, 'moveBefore');
    });
  };

  beforeEach(() => {
    vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
    root = document.body.appendChild(document.createElement('div'));
    layer = root.appendChild(document.createElement('div'));
    slot = root.appendChild(document.createElement('div'));
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each([
    { moving: true, refId: undefined, replay: true },
    { moving: true, refId: 'docs', replay: false },
    { moving: false, refId: undefined, replay: false },
  ])(
    'tracks reuse and records only transferable frames (moveBefore $moving, ref $refId)',
    ({ moving, refId, replay }) => {
      if (moving) {
        allowMoving();
      }
      const { host } = setup('layer');
      host.sync([createPoolFrame(A, { src: 'about:blank', refId })]);
      const facts = host.getFacts(A)!;
      const send = (type: string, payload: unknown) =>
        deliverToPreviewFrame(A, { type, args: [payload], from: 'preview' }, {});
      const storyId = 'a--one';
      const story = { id: storyId, args: { label: 'One' } };
      send('setGlobals', { globals: { theme: 'light' } });
      send('currentStoryWasSet', { storyId });
      send('storyPrepared', story);
      send('globalsUpdated', {
        userGlobals: { theme: 'dark' },
        initialGlobals: { theme: 'light' },
      });
      send('storybook/docs/snippet-rendered', { id: storyId, source: '<Button />' });
      expect(facts.getPrepared(storyId)).toEqual(story);
      expect(facts.getAnnouncement()?.from).toBe('preview');
      expect(facts.get()).toMatchObject({
        args: story.args,
        userGlobals: { theme: 'dark' },
        initialGlobals: { theme: 'light' },
      });
      expect(facts.canReplay()).toBe(replay);
      expect(facts.getReplay('boot')?.at(-1)?.type).toBe(
        replay ? 'storybook/docs/snippet-rendered' : undefined
      );

      for (let id = 0; id <= FACTS_LOG_LIMIT; id++) {
        send('storybook/instrumenter/call', { id, storyId });
      }
      expect(facts.get().overflowed).toBe(replay);
    }
  );

  describe.each(['slot', 'layer'] as const)('with %s placement', (placement) => {
    it('creates one registered iframe for each frame of the pool', () => {
      const { host } = setup(placement);

      host.sync([createPoolFrame(A), createPoolFrame(B, { refId: 'docs' })]);

      const frame = getFrame(A);
      expect(frame.getAttribute('src')).toBe(`iframe.html?id=${A}`);
      expect(frame.name).toBe(A);
      expect(frame.title).toBe(`Title of ${A}`);
      expect(frame.getAttribute('allow')).toBe('clipboard-write;');
      expect(frame.hasAttribute('data-is-storybook')).toBe(false);
      expect(getPreviewFrame(A)).toMatchObject({ kind: 'instance', mode: 'live', element: frame });
      expect(getPreviewFrame(B)).toMatchObject({ refId: 'docs' });
    });

    it('tracks what the document of a frame tells about itself', () => {
      const { host } = setup(placement);
      host.sync([createPoolFrame(A)]);

      deliverToPreviewFrame(
        A,
        { type: 'currentStoryWasSet', args: [{ storyId: 'a--one' }], from: 'preview' },
        {}
      );

      expect(host.getFacts(A)?.get()).toMatchObject({
        connected: true,
        shows: { storyId: 'a--one', viewMode: 'story' },
      });
      expect(host.getFacts(B)).toBeUndefined();
    });

    it('gives a frame away as it is, and forgets it', () => {
      const { host } = setup(placement);
      host.sync([createPoolFrame(A), createPoolFrame(B)]);
      const frame = getFrame(A);
      const facts = host.getFacts(A);

      const detached = host.detach(A);
      host.sync([createPoolFrame(B)]);

      expect(detached).toEqual({ id: A, element: frame, facts });
      expect(frame.isConnected).toBe(true);
      expect(getPreviewFrame(A)).toMatchObject({ element: frame });
      expect(host.getFacts(A)).toBeUndefined();
      expect(host.detach(A)).toBeUndefined();
    });

    it('keeps the iframe of a frame that stays, and removes the one of a frame that left', () => {
      const { host } = setup(placement);
      host.sync([createPoolFrame(A), createPoolFrame(B)]);
      const kept = getFrame(B);

      host.sync([createPoolFrame(B)]);

      expect(getFrame(A)).toBeNull();
      expect(getPreviewFrame(A)).toBeUndefined();
      expect(getFrame(B)).toBe(kept);
    });

    it('keeps a spare frame hidden and out of reach', () => {
      const { host } = setup(placement);

      host.sync([createPoolFrame(A)]);

      const frame = getFrame(A);
      expect(frame.getAttribute('data-frame-state')).toBe('parked');
      expect(frame.style.visibility).toBe('hidden');
      expect(frame.style.pointerEvents).toBe('none');
      expect(frame.hasAttribute('inert')).toBe(true);
      expect(frame.getAttribute('aria-hidden')).toBe('true');
      expect(frame.tabIndex).toBe(-1);
    });

    it('hides a frame while it converges and shows it afterwards, with the title of its story', () => {
      const { host } = setup(placement);
      host.sync([createPoolFrame(A)]);
      const stop = host.mount(slot);
      const frame = getFrame(A);

      host.bind(A, slot, 'converging', 'Story');
      expect(frame.getAttribute('data-frame-state')).toBe('converging');
      expect(frame.style.opacity).toBe('0');
      expect(frame.hasAttribute('inert')).toBe(true);
      expect(frame.title).toBe('Story');

      host.bind(A, slot, 'shown', 'Story');
      expect(frame.getAttribute('data-frame-state')).toBe('shown');
      expect(frame.style.opacity).toBe('');
      expect(frame.style.visibility).toBe('');
      expect(frame.hasAttribute('inert')).toBe(false);
      expect(frame.hasAttribute('aria-hidden')).toBe(false);
      expect(frame.hasAttribute('tabindex')).toBe(false);

      host.bind(A, null, 'shown');
      expect(frame.getAttribute('data-frame-state')).toBe('parked');
      expect(frame.title).toBe(`Title of ${A}`);
      stop();
    });

    it('reports the load of a frame and follows a change of background', () => {
      const { host, onLoad } = setup(placement);
      host.sync([createPoolFrame(A)]);

      getFrame(A).dispatchEvent(new Event('load'));
      host.setBackground('black');

      expect(onLoad).toHaveBeenCalledExactlyOnceWith(A);
      expect(getFrame(A).style.background).toBe('black');
    });

    it('removes its frames and what it added to the page when it is disposed', () => {
      const { host } = setup(placement);
      host.sync([createPoolFrame(A)]);

      host.dispose();

      expect(getFrame(A)).toBeNull();
      expect(getPreviewFrame(A)).toBeUndefined();
      expect(getParking()).toBeNull();
    });
  });

  describe('with slot placement', () => {
    it('keeps spare frames in a box of its own at the end of the document', () => {
      const { host } = setup('slot');

      host.sync([createPoolFrame(A)]);

      const parking = getParking();
      expect(parking?.getAttribute('data-preview-frame-parking')).toBe('surface');
      expect(parking).toBe(document.body.lastElementChild);
      expect(parking?.getAttribute('aria-hidden')).toBe('true');
      expect(getFrame(A).parentElement).toBe(parking);
    });

    it('puts a frame in the element of its story once that element is mounted', () => {
      const { host } = setup('slot');
      host.sync([createPoolFrame(A)]);
      const frame = getFrame(A);

      host.bind(A, slot, 'shown');
      expect(frame.parentElement).toBe(getParking());

      const stop = host.mount(slot);
      expect(frame.parentElement).toBe(slot);
      expect(frame.style.width).toBe('100%');
      expect(frame.style.height).toBe('100%');

      stop();
      expect(frame.parentElement).toBe(getParking());
      expect(frame.getAttribute('data-frame-state')).toBe('parked');
    });

    it('takes a frame out of an element before the element leaves the document', () => {
      const { host } = setup('slot');
      host.sync([createPoolFrame(A)]);
      const stop = host.mount(slot);
      host.bind(A, slot, 'shown');

      stop();
      slot.remove();

      expect(getFrame(A).isConnected).toBe(true);
    });

    it('needs no layer', () => {
      layer.remove();
      const { host } = setup('slot');

      host.sync([createPoolFrame(A)]);
      const stop = host.mount(slot);
      host.bind(A, slot, 'shown');

      expect(getFrame(A).parentElement).toBe(slot);
      stop();
    });
  });

  describe('with muted frames', () => {
    const setupMuted = () =>
      createFrameHost({
        surfaceId: 'surface',
        placement: 'slot',
        mode: 'muted',
        getRoot: () => root,
        getLayer: () => layer,
        background: 'white',
        onLoad: vi.fn(),
      });

    it('creates an iframe that takes no pointer, focus or scroll, and has no name', () => {
      allowMoving();
      const host = setupMuted();

      host.sync([createPoolFrame(A)]);

      const frame = getFrame(A);
      expect(frame.getAttribute('src')).toBe(`iframe.html?id=${A}`);
      expect(frame.name).toBe('');
      expect(frame.hasAttribute('allow')).toBe(false);
      expect(frame.getAttribute('scrolling')).toBe('no');
      expect(frame.tabIndex).toBe(-1);
      expect(frame.style.pointerEvents).toBe('none');
      expect(host.getFacts(A)).toBeUndefined();
      expect(host.detach(A)).toBeUndefined();
    });

    it('registers a frame as muted only while an element shows it', () => {
      allowMoving();
      const host = setupMuted();
      host.sync([createPoolFrame(A)]);
      const frame = getFrame(A);
      const stop = host.mount(slot);
      expect(getPreviewFrame(A)).toBeUndefined();

      host.bind(A, slot, 'shown', 'A story');

      expect(frame.parentElement).toBe(slot);
      expect(getPreviewFrame(A)).toMatchObject({ kind: 'instance', mode: 'muted', element: frame });
      expect(frame.title).toBe('A story');
      expect(frame.tabIndex).toBe(-1);
      expect(frame.style.pointerEvents).toBe('none');
      expect(frame.hasAttribute('aria-hidden')).toBe(false);

      host.bind(A, null, 'shown');

      expect(frame.parentElement).toBe(getParking());
      expect(getPreviewFrame(A)).toBeUndefined();

      host.bind(A, slot, 'shown');
      expect(getPreviewFrame(A)).toMatchObject({ mode: 'muted', element: frame });
      stop();
      expect(getPreviewFrame(A)).toBeUndefined();
    });

    it('retires the thumbnail window before detaching its frame without moveBefore', () => {
      const host = setupMuted();
      const stop = host.mount(slot);

      host.sync([createPoolFrame(A, { src: 'about:blank' })]);
      expect(getFrame(A)).toBeNull();

      host.bind(A, slot, 'shown');
      const frame = getFrame(A);
      const source = frame.contentWindow;
      expect(frame.parentElement).toBe(slot);
      expect(getPreviewFrame(A)).toMatchObject({ mode: 'muted', element: frame });

      host.bind(A, null, 'shown');
      expect(frame.isConnected).toBe(false);
      expect(frame.contentWindow).toBeNull();
      expect(isRetiredPreviewFrameWindow(source)).toBe(true);
      expect(getPreviewFrame(A)).toBeUndefined();
      stop();
    });
  });

  describe('with layer placement', () => {
    it('keeps every frame in the layer, whatever it is bound to', () => {
      const { host } = setup('layer');
      host.sync([createPoolFrame(A)]);
      const frame = getFrame(A);
      expect(frame.parentElement).toBe(layer);

      host.bind(A, slot, 'shown');

      expect(frame.parentElement).toBe(layer);
      expect(frame.getAttribute('data-frame-state')).toBe('shown');
      expect(frame.style.pointerEvents).toBe('auto');
      expect(getParking()).toBeNull();
    });
  });
});
