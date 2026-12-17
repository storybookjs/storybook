// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChannelEvent } from 'storybook/internal/channels';
import {
  CURRENT_STORY_WAS_SET,
  GLOBALS_UPDATED,
  RESET_STORY_ARGS,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_CHANGED,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
} from 'storybook/internal/core-events';

import {
  MAIN_FRAME_ID,
  createPreviewFrameId,
  deliverToPreviewFrame,
  getPreviewFrame,
  listPreviewFrames,
  registerPreviewFrame,
  subscribeToPreviewFrame,
} from '../../../../channels/postmessage/frames.ts';
import { createFrameFacts, trackFrameFacts } from '../../story/frameFacts.ts';
import {
  CANVAS_KEEPS_ITS_FRAME,
  type CanvasSeatMount,
  MAX_SPARE_CANVAS_FRAMES,
  hasSpareCanvasFrame,
  listSpareCanvasFrames,
  mountCanvasSeat,
  offerFrameToCanvas,
  reseatCanvas,
} from './canvasSeat.ts';

const STORY = 'button--primary';
const OTHER = 'button--secondary';
const SRC = 'iframe.html?id=button--primary&viewMode=story';

const event = (type: string, payload?: unknown): ChannelEvent => ({
  type,
  args: [payload],
  from: 'preview',
});

const bootEvents = (storyId: string, args: object = { label: 'Button' }, theme = 'light') => [
  event(SET_GLOBALS, { globals: { theme }, globalTypes: { theme: { name: 'Theme' } } }),
  event(CURRENT_STORY_WAS_SET, { storyId, viewMode: 'story' }),
  event(STORY_RENDER_PHASE_CHANGED, { storyId, newPhase: 'preparing' }),
  event(STORY_PREPARED, { id: storyId, initialArgs: { label: 'Button' }, args }),
  event(GLOBALS_UPDATED, { userGlobals: { theme }, globals: { theme } }),
  event(STORY_RENDER_PHASE_CHANGED, { storyId, newPhase: 'loading' }),
  event(STORY_RENDERED, storyId),
  event(STORY_RENDER_PHASE_CHANGED, { storyId, newPhase: 'finished' }),
];

const says = (id: string, events: ChannelEvent[]) =>
  events.forEach((item) => deliverToPreviewFrame(id, item, {}));

const getMainFrames = () => document.querySelectorAll(`[id="${MAIN_FRAME_ID}"]`);

describe('canvas seat', () => {
  let wrapper: HTMLElement;
  let received: ChannelEvent[];
  let api: {
    emit: ReturnType<typeof vi.fn>;
    getChannel: () => { receive: (item: ChannelEvent) => void };
    getUserGlobals: () => Record<string, unknown>;
    getData: ReturnType<typeof vi.fn>;
  };

  const getMount = (storyId: string | undefined = STORY, refId?: string): CanvasSeatMount => ({
    api: api as unknown as CanvasSeatMount['api'],
    selection: { storyId, viewMode: 'story', ...(refId && { refId }) },
  });

  // A moved iframe keeps its document, as with `moveBefore`; `replace` is a page that navigates it.
  const documents = new WeakMap<HTMLIFrameElement, object>();
  const holdDocument = (element: HTMLIFrameElement) => {
    documents.set(element, {});
    Object.defineProperty(element, 'contentDocument', {
      configurable: true,
      get: () => documents.get(element),
    });
  };
  const replaceDocument = (element: HTMLIFrameElement) => documents.set(element, {});

  // What `IFrame` does: renders an iframe, without a URL when a frame waits for the canvas.
  const mountCanvas = (storyId: string | undefined = STORY, refId?: string, keep = true) => {
    const mount = getMount(storyId, refId);
    const element = document.createElement('iframe');
    element.id = MAIN_FRAME_ID;
    element.title = MAIN_FRAME_ID;
    element.className = 'canvas';
    element.setAttribute('data-is-storybook', refId ? 'false' : 'true');
    holdDocument(element);
    if (!hasSpareCanvasFrame(mount)) {
      element.setAttribute('src', SRC);
    }
    wrapper.appendChild(element);
    const onElement = vi.fn();
    const handle = mountCanvasSeat(element, {
      ...mount,
      active: !refId,
      src: SRC,
      onElement,
      keep,
    });
    handle.afterMount();
    vi.runAllTimers();
    return { element, handle, onElement };
  };

  const getCanvas = () => document.getElementById(MAIN_FRAME_ID) as HTMLIFrameElement;

  const offerStoryFrame = (storyId: string, events = bootEvents(storyId)) => {
    const id = createPreviewFrameId();
    const element = document.createElement('iframe');
    element.id = id;
    element.name = id;
    element.setAttribute('src', `iframe.html?id=${storyId}`);
    document.body.appendChild(element);
    holdDocument(element);
    registerPreviewFrame(element, { id, kind: 'instance', mode: 'live' });
    const facts = trackFrameFacts(element);
    const stop = subscribeToPreviewFrame(id, facts.record);
    says(id, events);
    stop();
    return { id, element, facts, kept: offerFrameToCanvas({ id, element, facts }) };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
    vi.stubGlobal(Symbol.for('storybook.manager.canvas-seat'), undefined);
    Object.defineProperty(Element.prototype, 'moveBefore', {
      configurable: true,
      value(this: Element, node: Node, child: Node | null) {
        this.insertBefore(node, child);
      },
    });
    wrapper = document.body.appendChild(document.createElement('div'));
    received = [];
    api = {
      emit: vi.fn(),
      getChannel: () => ({ receive: (item) => received.push(item) }),
      getUserGlobals: () => ({ theme: 'light' }),
      getData: vi.fn(),
    };
  });

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'moveBefore');
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('registers the iframe React made as the main preview when no frame waits', () => {
    const { element, onElement } = mountCanvas();

    expect(getPreviewFrame(MAIN_FRAME_ID)).toMatchObject({ element, kind: 'main', mode: 'live' });
    expect(element.getAttribute('src')).toBe(SRC);
    expect(onElement).not.toHaveBeenCalled();
    expect(received).toEqual([]);
    expect(api.emit).not.toHaveBeenCalled();
  });

  it('asks nothing of the manager while no frame waits', () => {
    const bare = {} as CanvasSeatMount['api'];
    const mount: CanvasSeatMount = { api: bare, selection: { storyId: STORY, viewMode: 'story' } };
    const element = wrapper.appendChild(document.createElement('iframe'));
    element.id = MAIN_FRAME_ID;
    element.setAttribute('data-is-storybook', 'true');

    expect(hasSpareCanvasFrame(mount)).toBe(false);
    const handle = mountCanvasSeat(element, {
      ...mount,
      active: true,
      src: SRC,
      onElement: vi.fn(),
    });
    handle.afterMount();
    vi.runAllTimers();

    expect(reseatCanvas({ storyId: OTHER, viewMode: 'story' })).toBe(false);
    expect(getPreviewFrame(MAIN_FRAME_ID)?.element).toBe(element);
  });

  it('removes a canvas that never said a word with its registration', () => {
    const { element, handle } = mountCanvas();

    handle.unmount();

    expect(listPreviewFrames()).toEqual([]);
    expect(listSpareCanvasFrames()).toEqual([]);
    expect(element.parentNode).toBe(wrapper);
  });

  describe('a canvas that unmounts', () => {
    const leave = () => {
      const canvas = mountCanvas();
      says(MAIN_FRAME_ID, bootEvents(STORY, { label: 'Edited' }));
      canvas.handle.unmount();
      return canvas;
    };

    it('keeps its frame aside, where nothing addressed to the canvas reaches it', () => {
      const { element } = leave();

      const [spare] = listSpareCanvasFrames();
      expect(spare).toEqual({
        id: element.id,
        origin: 'canvas',
        storyId: STORY,
        viewMode: 'story',
      });
      expect(element.id).toMatch(/^storybook-instance-/);
      expect(element.hasAttribute('data-is-storybook')).toBe(false);
      expect(element.hasAttribute('data-is-loaded')).toBe(false);
      expect(element.hasAttribute('inert')).toBe(true);
      expect(element.getAttribute('aria-hidden')).toBe('true');
      expect(element.style.visibility).toBe('hidden');
      expect(element.contentWindow?.name).toBe(element.id);
      expect(element.parentElement?.hasAttribute('data-canvas-frame-parking')).toBe(true);
      expect(getPreviewFrame(MAIN_FRAME_ID)).toBeUndefined();
      expect(getPreviewFrame(element.id)).toMatchObject({ kind: 'instance', mode: 'live' });
      expect(getMainFrames()).toHaveLength(0);
    });

    it('gives the frame back to the next canvas and tells the manager what it shows', () => {
      const { element: kept } = leave();

      const { element: made, onElement } = mountCanvas();

      expect(getCanvas()).toBe(kept);
      expect(getMainFrames()).toHaveLength(1);
      expect(kept.parentNode).toBe(wrapper);
      expect(made.isConnected).toBe(false);
      expect(made.hasAttribute('src')).toBe(false);
      expect(kept.className).toBe('canvas');
      expect(kept.title).toBe(MAIN_FRAME_ID);
      expect(kept.getAttribute('data-is-storybook')).toBe('true');
      expect(kept.getAttribute('data-is-loaded')).toBe('true');
      expect(kept.hasAttribute('inert')).toBe(false);
      expect(kept.hasAttribute('style')).toBe(false);
      expect(kept.contentWindow?.name).toBe('');
      expect(onElement).toHaveBeenCalledWith(kept);
      expect(getPreviewFrame(MAIN_FRAME_ID)).toMatchObject({ element: kept, kind: 'main' });
      expect(listPreviewFrames()).toHaveLength(1);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(received.map(({ type }) => type)).toEqual([
        CURRENT_STORY_WAS_SET,
        STORY_PREPARED,
        STORY_ARGS_UPDATED,
        GLOBALS_UPDATED,
        STORY_RENDER_PHASE_CHANGED,
        STORY_RENDER_PHASE_CHANGED,
        STORY_RENDERED,
        STORY_RENDER_PHASE_CHANGED,
      ]);
      expect(received[2].args).toEqual([{ storyId: STORY, args: { label: 'Edited' } }]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it('holds back what the frame says until the manager heard what it shows', () => {
      const { element: kept } = leave();
      const heldAs = kept.id;
      const mount = getMount();
      const made = wrapper.appendChild(document.createElement('iframe'));
      made.id = MAIN_FRAME_ID;
      holdDocument(made);

      const handle = mountCanvasSeat(made, {
        ...mount,
        active: true,
        src: SRC,
        onElement: vi.fn(),
      });
      says(heldAs, [event(STORY_ARGS_UPDATED, { storyId: STORY, args: { label: 'Late' } })]);

      expect(getPreviewFrame(heldAs)).toMatchObject({ element: kept, kind: 'instance' });
      expect(received).toEqual([]);

      handle.afterMount();
      vi.runAllTimers();

      expect(received[2].args).toEqual([{ storyId: STORY, args: { label: 'Late' } }]);
    });

    it('boots a new document for a canvas that shows another story, and drops the kept frame', () => {
      const { element: kept } = leave();

      const { element: made } = mountCanvas(OTHER);

      expect(getCanvas()).toBe(made);
      expect(made.getAttribute('src')).toBe(SRC);
      expect(kept.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(listPreviewFrames()).toHaveLength(1);
      expect(received).toEqual([]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it('boots a new document for a canvas that shows a composed Storybook', () => {
      const { element: kept } = leave();

      const { element: made } = mountCanvas(STORY, 'docs');

      expect(getCanvas()).toBe(made);
      expect(made.getAttribute('src')).toBe(SRC);
      expect(kept.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(received).toEqual([]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it('drops the kept frame for a canvas without a selection', () => {
      leave();

      const { element: made } = mountCanvas('');

      expect(getCanvas()).toBe(made);
      expect(made.getAttribute('src')).toBe(SRC);
      expect(listSpareCanvasFrames()).toEqual([]);
    });

    it('puts the iframe React made back before React removes it', () => {
      leave();
      const { element: made, handle } = mountCanvas();
      const kept = getCanvas();

      handle.unmount();

      expect(made.parentNode).toBe(wrapper);
      expect(kept.parentElement?.hasAttribute('data-canvas-frame-parking')).toBe(true);
      expect(getMainFrames()).toHaveLength(0);
    });

    it('drops a frame that announces a new document while it waits', () => {
      const { element } = leave();

      says(element.id, bootEvents(STORY));

      expect(listSpareCanvasFrames()).toEqual([]);
      expect(element.isConnected).toBe(false);
      expect(listPreviewFrames()).toEqual([]);
    });

    it('drops a frame that starts to render again while it waits', () => {
      const { element } = leave();

      says(element.id, [
        event(STORY_RENDER_PHASE_CHANGED, { storyId: STORY, newPhase: 'loading' }),
      ]);

      expect(listSpareCanvasFrames()).toEqual([]);
      expect(element.isConnected).toBe(false);
      expect(listPreviewFrames()).toEqual([]);
    });

    it('drops the kept frame when the channel cannot repeat events', () => {
      const { element: kept } = leave();
      api.getChannel = () => ({}) as ReturnType<typeof api.getChannel>;

      const { element: made } = mountCanvas();

      expect(getCanvas()).toBe(made);
      expect(kept.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
    });

    it.each([
      ['was told its story and never prepared it', bootEvents(STORY).slice(0, 3)],
      ['still renders its story', bootEvents(STORY).slice(0, -1)],
      [
        'plays its story',
        [
          ...bootEvents(STORY).slice(0, -1),
          event(STORY_RENDER_PHASE_CHANGED, { storyId: STORY, newPhase: 'playing' }),
        ],
      ],
    ])('does not keep a frame that %s', (_, events) => {
      const { element, handle } = mountCanvas();
      says(MAIN_FRAME_ID, events);

      handle.unmount();

      expect(listSpareCanvasFrames()).toEqual([]);
      expect(listPreviewFrames()).toEqual([]);
      expect(element.parentNode).toBe(wrapper);
      expect(element.id).toBe(MAIN_FRAME_ID);
    });

    it('keeps what a frame shows when its preview announces itself again in the same document', () => {
      const { element, handle } = mountCanvas();
      says(MAIN_FRAME_ID, [
        ...bootEvents(STORY),
        bootEvents(STORY)[0],
        ...bootEvents(STORY).slice(2),
      ]);
      handle.unmount();

      mountCanvas();

      expect(getCanvas()).toBe(element);
      expect(received.map(({ type }) => type).slice(0, 2)).toEqual([
        CURRENT_STORY_WAS_SET,
        STORY_PREPARED,
      ]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it('does not keep a frame whose document was replaced by another page', () => {
      const { element, handle } = mountCanvas();
      says(MAIN_FRAME_ID, bootEvents(STORY));
      replaceDocument(element);

      handle.unmount();

      expect(listSpareCanvasFrames()).toEqual([]);
      expect(listPreviewFrames()).toEqual([]);
    });

    it('drops a kept frame whose document was replaced by another page while it waited', () => {
      const { element: kept, handle } = mountCanvas();
      says(MAIN_FRAME_ID, bootEvents(STORY));
      handle.unmount();
      replaceDocument(kept);

      const { element: made } = mountCanvas();

      expect(getCanvas()).toBe(made);
      expect(made.getAttribute('src')).toBe(SRC);
      expect(kept.isConnected).toBe(false);
      expect(received).toEqual([]);
    });

    it('removes a waiting frame that takes the focus of the page, and hands the focus back', () => {
      const field = document.body.appendChild(document.createElement('input'));
      const { element } = leave();
      field.focus();
      field.blur();
      const focus = vi.spyOn(field, 'focus');

      // What a page sees once a script in the frame focused an element of its document.
      vi.spyOn(document, 'activeElement', 'get').mockReturnValue(element);
      window.dispatchEvent(new Event('blur'));

      expect(element.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(listPreviewFrames()).toEqual([]);
      expect(focus).toHaveBeenCalledOnce();
    });

    it('leaves a waiting frame alone when the page loses the focus to something else', () => {
      const { element } = leave();

      window.dispatchEvent(new Event('blur'));
      vi.runAllTimers();

      expect(element.isConnected).toBe(true);
      expect(listSpareCanvasFrames()).toHaveLength(1);
    });

    it('gives the frame in its place the class React sets on the iframe it made', async () => {
      const { element: kept } = leave();
      const { element: made } = mountCanvas();
      expect(getCanvas()).toBe(kept);

      vi.useRealTimers();
      made.className = 'canvas dark';

      await vi.waitFor(() => expect(kept.className).toBe('canvas dark'));
    });
  });

  it('removes the frame of a canvas that unmounts, as long as keeping it is not asked for', () => {
    const element = wrapper.appendChild(document.createElement('iframe'));
    element.id = MAIN_FRAME_ID;
    element.setAttribute('data-is-storybook', 'true');
    const handle = mountCanvasSeat(element, {
      ...getMount(),
      active: true,
      src: SRC,
      onElement: vi.fn(),
    });
    says(MAIN_FRAME_ID, bootEvents(STORY));

    handle.unmount();

    expect(CANVAS_KEEPS_ITS_FRAME).toBe(false);
    expect(listSpareCanvasFrames()).toEqual([]);
    expect(listPreviewFrames()).toEqual([]);
    expect(element.parentNode).toBe(wrapper);
    expect(element.id).toBe(MAIN_FRAME_ID);
  });

  describe('a frame a story gives', () => {
    it('becomes the canvas, announced to a manager that never heard a document', () => {
      const { element, kept } = offerStoryFrame(STORY);
      expect(kept).toBe(true);
      expect(element.hasAttribute('inert')).toBe(true);

      mountCanvas();

      expect(getCanvas()).toBe(element);
      expect(element.hasAttribute('data-preview-frame')).toBe(false);
      expect(received.map(({ type }) => type).slice(0, 3)).toEqual([
        SET_GLOBALS,
        CURRENT_STORY_WAS_SET,
        STORY_PREPARED,
      ]);
      expect(received.some((item) => 'instanceId' in item)).toBe(false);
    });

    it('is not announced to a manager that heard a document before', () => {
      const first = mountCanvas(OTHER);
      says(MAIN_FRAME_ID, bootEvents(OTHER));
      first.handle.unmount();
      const { element } = offerStoryFrame(STORY);

      mountCanvas();

      expect(getCanvas()).toBe(element);
      expect(received.map(({ type }) => type)).not.toContain(SET_GLOBALS);
    });

    it('has the args of its other stories reset', () => {
      offerStoryFrame(STORY, [
        ...bootEvents(OTHER, { label: 'Left behind' }),
        ...bootEvents(STORY).slice(1),
      ]);

      mountCanvas();

      expect(api.emit).toHaveBeenCalledExactlyOnceWith(RESET_STORY_ARGS, {
        storyId: OTHER,
        options: { target: MAIN_FRAME_ID },
      });
    });

    it('is preferred over a frame that shows another story', () => {
      const other = offerStoryFrame(OTHER);
      const wanted = offerStoryFrame(STORY);
      offerStoryFrame(OTHER);

      mountCanvas();

      expect(getCanvas()).toBe(wanted.element);
      expect(other.element.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
    });

    it.each([
      ['is muted', { mode: 'muted' as const }],
      ['is of a composed Storybook', { mode: 'live' as const, refId: 'docs' }],
    ])('is refused when it %s', (_, init) => {
      const id = createPreviewFrameId();
      const element = document.body.appendChild(document.createElement('iframe'));
      element.id = id;
      registerPreviewFrame(element, { id, kind: 'instance', ...init });
      const facts = createFrameFacts();
      bootEvents(STORY).forEach(facts.record);

      expect(offerFrameToCanvas({ id, element, facts })).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(element.hasAttribute('inert')).toBe(false);
    });

    it('is refused under an id that is registered for another iframe', () => {
      const { id, facts } = offerStoryFrame(STORY);
      const other = document.body.appendChild(document.createElement('iframe'));

      expect(offerFrameToCanvas({ id, element: other, facts })).toBe(false);
    });

    it('is refused while its story renders', () => {
      expect(offerStoryFrame(STORY, bootEvents(STORY).slice(0, -1)).kept).toBe(false);
    });

    it('is refused when it is not in the document', () => {
      const id = createPreviewFrameId();
      const element = document.createElement('iframe');

      expect(offerFrameToCanvas({ id, element, facts: createFrameFacts() })).toBe(false);
    });

    it('pushes out the frame that waited longest', () => {
      const frames = Array.from({ length: MAX_SPARE_CANVAS_FRAMES + 1 }, () =>
        offerStoryFrame(STORY)
      );

      expect(frames[0].element.isConnected).toBe(false);
      expect(getPreviewFrame(frames[0].id)).toBeUndefined();
      expect(listSpareCanvasFrames().map(({ id }) => id)).toEqual(
        frames.slice(1).map(({ id }) => id)
      );
    });
  });

  describe('reseatCanvas', () => {
    const show = () => {
      const canvas = mountCanvas(OTHER);
      says(MAIN_FRAME_ID, bootEvents(OTHER));
      return canvas;
    };

    it('swaps in a waiting frame that shows the story with the manager state', () => {
      const { element: previous, onElement } = show();
      const { element } = offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(true);

      expect(getCanvas()).toBe(element);
      expect(getMainFrames()).toHaveLength(1);
      expect(element.parentNode).toBe(wrapper);
      expect(previous.id).toMatch(/^storybook-instance-/);
      expect(listSpareCanvasFrames()).toEqual([
        { id: previous.id, origin: 'canvas', storyId: OTHER, viewMode: 'story' },
      ]);
      expect(onElement).toHaveBeenCalledWith(element);
      expect(received).toEqual([]);

      vi.runAllTimers();

      expect(getPreviewFrame(MAIN_FRAME_ID)).toMatchObject({ element, kind: 'main' });
      expect(received.map(({ type }) => type).slice(0, 3)).toEqual([
        CURRENT_STORY_WAS_SET,
        STORY_CHANGED,
        STORY_PREPARED,
      ]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it.each([
      ['shows another story', () => offerStoryFrame(OTHER)],
      ['has other globals', () => offerStoryFrame(STORY, bootEvents(STORY, undefined, 'dark'))],
      ['still renders', () => offerStoryFrame(STORY, bootEvents(STORY).slice(0, -1))],
    ])('leaves the canvas alone when the waiting frame %s', (_, offer) => {
      const { element: previous } = show();
      offer();

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(false);
      expect(getCanvas()).toBe(previous);
    });

    it('swaps when the manager state differs only in keys without a value', () => {
      show();
      const { element } = offerStoryFrame(STORY);
      api.getUserGlobals = () => ({ theme: 'light', vision: undefined });
      api.getData.mockReturnValue({
        type: 'story',
        prepared: true,
        args: { label: 'Button', onClick: undefined },
      });

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(true);
      expect(getCanvas()).toBe(element);
    });

    it('leaves the canvas alone when the manager holds other args for the story', () => {
      const { element: previous } = show();
      offerStoryFrame(STORY);
      api.getData.mockReturnValue({ type: 'story', prepared: true, args: { label: 'Other' } });

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(false);
      expect(getCanvas()).toBe(previous);
    });

    it('lets a frame a story gave wait for the next selection only', () => {
      const { element: previous } = show();
      const { element } = offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: 'button--large', viewMode: 'story' })).toBe(false);

      expect(element.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(false);
      expect(getCanvas()).toBe(previous);
    });

    it('removes the frame it replaces when that one still renders', () => {
      const { element: previous } = mountCanvas(OTHER);
      says(MAIN_FRAME_ID, bootEvents(OTHER).slice(0, -1));
      const { element } = offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(true);
      vi.runAllTimers();

      expect(getCanvas()).toBe(element);
      expect(previous.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(listPreviewFrames()).toEqual([
        expect.objectContaining({ id: MAIN_FRAME_ID, element, kind: 'main' }),
      ]);
    });

    it('removes the frame it replaces, as long as keeping it is not asked for', () => {
      const { element: previous } = mountCanvas(OTHER, undefined, false);
      says(MAIN_FRAME_ID, bootEvents(OTHER));
      const { element } = offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(true);
      vi.runAllTimers();

      expect(getCanvas()).toBe(element);
      expect(previous.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(document.querySelectorAll('iframe')).toHaveLength(1);
    });

    it('keeps the frame it replaced, and swaps back to it', () => {
      const { element: previous } = show();
      const { element } = offerStoryFrame(STORY);
      reseatCanvas({ storyId: STORY, viewMode: 'story' });
      vi.runAllTimers();

      expect(reseatCanvas({ storyId: OTHER, viewMode: 'story' })).toBe(true);

      expect(getCanvas()).toBe(previous);
      expect(listSpareCanvasFrames()).toEqual([
        { id: element.id, origin: 'canvas', storyId: STORY, viewMode: 'story' },
      ]);
    });

    it('leaves the canvas alone for a story of a composed Storybook', () => {
      show();
      offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story', refId: 'docs' })).toBe(false);
    });

    it('does nothing without a canvas', () => {
      offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(false);
    });
  });
});
