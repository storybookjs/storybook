// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CURRENT_STORY_WAS_SET,
  SET_GLOBALS,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
} from 'storybook/internal/core-events';

import {
  createPreviewFrameId,
  registerPreviewFrame,
} from '../../../../channels/postmessage/frames.ts';
import { createFrameFacts } from '../../story/frameFacts.ts';
import { canCanvasTakeFrames, listSpareCanvasFrames, offerFrameToCanvas } from './canvasSeat.ts';

vi.mock('./canvasFrames.ts', () => ({
  REGISTER_CANVAS_FRAMES: false,
  getCanvasFrameInit: () => undefined,
}));

const STORY = 'button--primary';

describe('a canvas whose frames are not registered', () => {
  beforeEach(() => {
    vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
    vi.stubGlobal(Symbol.for('storybook.manager.canvas-seat'), undefined);
    Object.defineProperty(Element.prototype, 'moveBefore', {
      configurable: true,
      value(this: Element, node: Node, child: Node | null) {
        this.insertBefore(node, child);
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'moveBefore');
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it('takes no frame of a story, and leaves an offered one where it is', () => {
    const id = createPreviewFrameId();
    const element = document.body.appendChild(document.createElement('iframe'));
    element.id = id;
    registerPreviewFrame(element, { id, kind: 'instance', mode: 'live' });
    const facts = createFrameFacts();
    [
      { type: SET_GLOBALS, args: [{ globals: {}, globalTypes: {} }] },
      { type: CURRENT_STORY_WAS_SET, args: [{ storyId: STORY, viewMode: 'story' }] },
      { type: STORY_PREPARED, args: [{ id: STORY, args: {} }] },
      { type: STORY_RENDERED, args: [STORY] },
      { type: STORY_RENDER_PHASE_CHANGED, args: [{ storyId: STORY, newPhase: 'finished' }] },
    ].forEach((event) => facts.record({ ...event, from: 'preview' }));

    expect(canCanvasTakeFrames()).toBe(false);
    expect(offerFrameToCanvas({ id, element, facts })).toBe(false);
    expect(listSpareCanvasFrames()).toEqual([]);
    expect(element.hasAttribute('inert')).toBe(false);
    expect(element.parentElement).toBe(document.body);
  });
});
