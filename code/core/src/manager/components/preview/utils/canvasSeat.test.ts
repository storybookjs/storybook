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
  unregisterPreviewFrame,
} from '../../../../channels/postmessage/frames.ts';
import { createFrameFacts, trackFrameFacts } from '../../story/frameFacts.ts';
import { OPEN_IN_CANVAS_TIMEOUT_MS, openStoryInCanvas } from '../../story/openInCanvas.ts';
import {
  type CanvasSeatMount,
  MAX_SPARE_CANVAS_FRAMES,
  canCanvasTakeFrames,
  clearSpareCanvasFrames,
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
  const mountCanvas = (storyId: string | undefined = STORY, refId?: string) => {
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
    });
    handle.afterMount();
    vi.runAllTimers();
    return { element, handle, onElement };
  };

  const getCanvas = () => document.getElementById(MAIN_FRAME_ID) as HTMLIFrameElement;

  const prepareStoryFrame = (storyId: string, events = bootEvents(storyId)) => {
    const id = createPreviewFrameId();
    const element = document.createElement('iframe');
    element.id = id;
    element.name = id;
    element.setAttribute('data-preview-frame', '');
    element.setAttribute('src', `iframe.html?id=${storyId}`);
    document.body.appendChild(element);
    holdDocument(element);
    registerPreviewFrame(element, { id, kind: 'instance', mode: 'live' });
    const facts = trackFrameFacts(element);
    const stop = subscribeToPreviewFrame(id, facts.record);
    says(id, events);
    stop();
    return { id, element, facts };
  };

  const offerStoryFrame = (storyId: string, events?: ChannelEvent[]) => {
    const frame = prepareStoryFrame(storyId, events);
    return { ...frame, kept: !!offerFrameToCanvas(frame) };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
    vi.stubGlobal(Symbol.for('storybook.manager.canvas-seat'), undefined);
    wrapper = document.body.appendChild(document.createElement('div'));
    received = [];
    api = {
      emit: vi.fn(),
      getChannel: () => ({ receive: (item) => received.push(item) }),
      getUserGlobals: () => ({ theme: 'light' }),
      getData: vi.fn(),
    };
  });

  beforeEach(() => {
    if (canCanvasTakeFrames()) {
      return;
    }
    const prototype = Element.prototype;
    Object.defineProperty(prototype, 'moveBefore', {
      configurable: true,
      value: prototype.insertBefore,
    });
    return () => {
      Reflect.deleteProperty(prototype, 'moveBefore');
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearSpareCanvasFrames();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('leaves the offered frame in place without moveBefore', () => {
    vi.stubGlobal('Element', class {});
    const { element, kept } = offerStoryFrame(STORY);

    expect(canCanvasTakeFrames()).toBe(false);
    expect(kept).toBe(false);
    expect(listSpareCanvasFrames()).toEqual([]);
    expect(element.hasAttribute('inert')).toBe(false);
    expect(element.parentElement).toBe(document.body);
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

  describe('a waiting story frame', () => {
    const navigate = (frame: ReturnType<typeof prepareStoryFrame>) =>
      openStoryInCanvas(
        {
          getData: vi.fn().mockReturnValue({ type: 'story', id: STORY }),
          getUserGlobals: vi.fn(),
          getCurrentStoryData: vi.fn(),
          getChannel: vi.fn(),
          getUrlState: vi.fn(),
          selectStory: vi.fn(),
          setQueryParams: vi.fn(),
          updateGlobals: vi.fn(),
          updateStoryArgs: vi.fn(),
        },
        { storyId: STORY },
        () => offerFrameToCanvas(frame)
      );

    it('retires an unclaimed frame when navigation times out', () => {
      const frame = prepareStoryFrame(STORY);
      const { id, element } = frame;
      navigate(frame);
      expect(hasSpareCanvasFrame(getMount())).toBe(true);
      vi.advanceTimersByTime(OPEN_IN_CANVAS_TIMEOUT_MS);

      expect(element.isConnected).toBe(false);
      expect(getPreviewFrame(id)).toBeUndefined();
      expect(hasSpareCanvasFrame(getMount())).toBe(false);
    });

    it('a superseded navigation releases only its own offer, even for the same story', () => {
      const first = prepareStoryFrame(STORY);
      const cancelFirst = navigate(first);
      const second = prepareStoryFrame(STORY);
      const cancelSecond = navigate(second);
      cancelFirst?.();
      expect(first.element.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([expect.objectContaining({ id: second.id })]);

      mountCanvas();
      cancelSecond?.();
      expect(getCanvas()).toBe(second.element);
    });

    it('gives the frame to the next canvas and tells the manager what it shows', () => {
      const { element: kept } = offerStoryFrame(STORY, bootEvents(STORY, { label: 'Edited' }));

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
        SET_GLOBALS,
        CURRENT_STORY_WAS_SET,
        STORY_PREPARED,
        STORY_ARGS_UPDATED,
        GLOBALS_UPDATED,
        STORY_RENDER_PHASE_CHANGED,
        STORY_RENDER_PHASE_CHANGED,
        STORY_RENDERED,
        STORY_RENDER_PHASE_CHANGED,
      ]);
      expect(received[3].args).toEqual([{ storyId: STORY, args: { label: 'Edited' } }]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it('holds back what the frame says until the manager heard what it shows', () => {
      const { element: kept } = offerStoryFrame(STORY);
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

      expect(received[3].args).toEqual([{ storyId: STORY, args: { label: 'Late' } }]);
    });

    it.each([
      ['another story', OTHER, undefined],
      ['a composed Storybook', STORY, 'docs'],
      ['no selection', '', undefined],
    ])('boots a new document for %s and drops the waiting frame', (_, storyId, refId) => {
      const { element: kept } = offerStoryFrame(STORY);

      const { element: made } = mountCanvas(storyId, refId);

      expect(getCanvas()).toBe(made);
      expect(made.getAttribute('src')).toBe(SRC);
      expect(kept.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(listPreviewFrames()).toHaveLength(1);
      expect(received).toEqual([]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it('puts the iframe React made back before React removes it', () => {
      offerStoryFrame(STORY);
      const { element: made, handle } = mountCanvas();
      const kept = getCanvas();

      handle.unmount();

      expect(made.parentNode).toBe(wrapper);
      expect(kept.isConnected).toBe(false);
      expect(getMainFrames()).toHaveLength(0);
    });

    it('drops a frame that announces a new document while it waits', () => {
      const { element } = offerStoryFrame(STORY);

      replaceDocument(element);
      says(element.id, [bootEvents(STORY)[0]]);

      expect(listSpareCanvasFrames()).toEqual([]);
      expect(element.isConnected).toBe(false);
      expect(listPreviewFrames()).toEqual([]);
    });

    it('drops a frame that starts to render again while it waits', () => {
      const { element } = offerStoryFrame(STORY);

      says(element.id, [
        event(STORY_RENDER_PHASE_CHANGED, { storyId: STORY, newPhase: 'loading' }),
      ]);

      expect(listSpareCanvasFrames()).toEqual([]);
      expect(element.isConnected).toBe(false);
      expect(listPreviewFrames()).toEqual([]);
    });

    it('drops the kept frame when the channel cannot repeat events', () => {
      const { element: kept } = offerStoryFrame(STORY);
      api.getChannel = () => ({}) as ReturnType<typeof api.getChannel>;

      const { element: made } = mountCanvas();

      expect(getCanvas()).toBe(made);
      expect(kept.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
    });

    it.each([
      [
        'has no prepared story to replay',
        bootEvents(STORY).filter(({ type }) => type !== STORY_PREPARED),
      ],
      ['is preparing the story', bootEvents(STORY).slice(0, 3)],
      ['still renders its story', bootEvents(STORY).slice(0, -1)],
      [
        'plays its story',
        [
          ...bootEvents(STORY).slice(0, -1),
          event(STORY_RENDER_PHASE_CHANGED, { storyId: STORY, newPhase: 'playing' }),
        ],
      ],
    ])('does not keep a frame that %s', (_, events) => {
      expect(offerStoryFrame(STORY, events).kept).toBe(false);
    });

    it('accepts a frame after the preview announced itself again in the same document', () => {
      const events = bootEvents(STORY);
      const { element } = offerStoryFrame(STORY, [...events, events[0], ...events.slice(2)]);
      mountCanvas();
      expect(getCanvas()).toBe(element);
      expect(received.map(({ type }) => type).slice(0, 3)).toEqual([
        SET_GLOBALS,
        CURRENT_STORY_WAS_SET,
        STORY_PREPARED,
      ]);
      expect(api.emit).not.toHaveBeenCalled();
    });

    it('refuses a frame whose document changed before the offer', () => {
      const frame = prepareStoryFrame(STORY);
      replaceDocument(frame.element);

      expect(offerFrameToCanvas(frame)).toBeUndefined();
    });

    it('drops a frame whose document was replaced while it waited', () => {
      const { element: kept } = offerStoryFrame(STORY);
      replaceDocument(kept);

      const { element: made } = mountCanvas();

      expect(getCanvas()).toBe(made);
      expect(made.getAttribute('src')).toBe(SRC);
      expect(kept.isConnected).toBe(false);
      expect(received).toEqual([]);
    });

    it('removes a waiting frame that takes the focus of the page, and hands the focus back', () => {
      const field = document.body.appendChild(document.createElement('input'));
      const { element } = offerStoryFrame(STORY);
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
      const { element } = offerStoryFrame(STORY);

      window.dispatchEvent(new Event('blur'));
      vi.runAllTimers();

      expect(element.isConnected).toBe(true);
      expect(listSpareCanvasFrames()).toHaveLength(1);
    });

    it('gives the frame in its place the class React sets on the iframe it made', async () => {
      const { element: kept } = offerStoryFrame(STORY);
      const { element: made } = mountCanvas();
      expect(getCanvas()).toBe(kept);

      vi.useRealTimers();
      made.className = 'canvas dark';

      await vi.waitFor(() => expect(kept.className).toBe('canvas dark'));
    });
  });

  it('loads a fresh document without replaying prior edits when the same story reopens', () => {
    const { element, handle } = mountCanvas();
    says(MAIN_FRAME_ID, bootEvents(STORY, { label: 'Edited' }));
    handle.unmount();

    expect(listSpareCanvasFrames()).toEqual([]);
    expect(listPreviewFrames()).toEqual([]);
    expect(element.parentNode).toBe(wrapper);
    expect(element.id).toBe(MAIN_FRAME_ID);

    element.remove();
    const next = mountCanvas();
    expect(getCanvas()).toBe(next.element);
    expect(next.element.getAttribute('src')).toBe(SRC);
    expect(received).toEqual([]);
  });

  describe('a frame a story gives', () => {
    it('becomes the canvas, announced to a manager that never heard a document', () => {
      const { element, kept } = offerStoryFrame(STORY);
      expect(kept).toBe(true);
      expect(element.hasAttribute('inert')).toBe(true);
      expect(element.getAttribute('aria-hidden')).toBe('true');
      expect(element.style.visibility).toBe('hidden');
      expect(element.parentElement?.hasAttribute('data-canvas-frame-parking')).toBe(true);
      expect(getPreviewFrame(element.id)).toMatchObject({ kind: 'instance', mode: 'live' });
      expect(getMainFrames()).toHaveLength(0);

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
      first.element.remove();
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

      expect(offerFrameToCanvas({ id, element, facts })).toBeUndefined();
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(element.hasAttribute('inert')).toBe(false);
    });

    it('is refused under an id that is registered for another iframe', () => {
      const { id, facts } = offerStoryFrame(STORY);
      const other = document.body.appendChild(document.createElement('iframe'));

      expect(offerFrameToCanvas({ id, element: other, facts })).toBeUndefined();
    });

    it('requires a registered iframe', () => {
      const frame = prepareStoryFrame(STORY);
      unregisterPreviewFrame(frame.id);

      expect(offerFrameToCanvas(frame)).toBeUndefined();
    });

    it('requires an attached iframe', () => {
      const frame = prepareStoryFrame(STORY);
      frame.element.remove();

      expect(offerFrameToCanvas(frame)).toBeUndefined();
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
      previous.focus();

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(true);

      expect(getCanvas()).toBe(element);
      expect(document.activeElement).toBe(element);
      expect(getMainFrames()).toHaveLength(1);
      expect(element.parentNode).toBe(wrapper);
      expect(previous.isConnected).toBe(false);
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

    it.each([
      ['before it announces itself', []],
      ['after it announces itself', [event(SET_GLOBALS, { globals: {} })]],
      ['after it prepares another story', bootEvents(OTHER)],
    ] as const)('reloads a replacement document %s during handoff', (_, events) => {
      show();
      const { id, element } = offerStoryFrame(STORY);
      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(true);
      const reload = vi
        .spyOn(element.contentWindow!.location, 'reload')
        .mockImplementation(() => {});
      replaceDocument(element);
      says(id, [...events]);
      vi.runAllTimers();

      expect(reload).toHaveBeenCalledOnce();
      expect(received).toEqual([]);
    });

    it('cancels the pending replay when the canvas unmounts', () => {
      const { handle } = show();
      const { element } = offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: STORY })).toBe(true);
      handle.unmount();
      vi.runAllTimers();

      expect(element.isConnected).toBe(false);
      expect(listPreviewFrames()).toEqual([]);
      expect(received).toEqual([]);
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

    it.each([
      ['rendering', bootEvents(OTHER).slice(0, -1)],
      ['idle', bootEvents(OTHER)],
    ])('removes the %s frame it replaces', (_, events) => {
      const { element: previous } = mountCanvas(OTHER);
      says(MAIN_FRAME_ID, events);
      const { element } = offerStoryFrame(STORY);

      expect(reseatCanvas({ storyId: STORY, viewMode: 'story' })).toBe(true);
      vi.runAllTimers();

      expect(getCanvas()).toBe(element);
      expect(previous.isConnected).toBe(false);
      expect(listSpareCanvasFrames()).toEqual([]);
      expect(listPreviewFrames()).toEqual([
        expect.objectContaining({ id: MAIN_FRAME_ID, element, kind: 'main' }),
      ]);
      expect(document.querySelectorAll('iframe')).toHaveLength(1);
      expect(reseatCanvas({ storyId: OTHER, viewMode: 'story' })).toBe(false);
      expect(getCanvas()).toBe(element);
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
