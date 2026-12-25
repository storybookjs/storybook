// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { pauseAnimations, waitForAnimations } from './animation-utils.ts';

class TestDocumentTimeline {}
class TestScrollTimeline {}
class TestKeyframeEffect {
  iterations: number;
  constructor(iterations = 1) {
    this.iterations = iterations;
  }
  getTiming() {
    return { iterations: this.iterations };
  }
}
class TestCSSAnimation {
  playState: AnimationPlayState = 'running';
  timeline: object = new TestDocumentTimeline();
  effect: TestKeyframeEffect = new TestKeyframeEffect();
  currentTime: number | null = 0;
  finished: Promise<void> = Promise.resolve();
  finish = vi.fn(() => {
    this.playState = 'finished';
  });
  pause = vi.fn(() => {
    this.playState = 'paused';
  });
  play = vi.fn(() => {
    this.playState = 'running';
  });
  cancel = vi.fn();
}
class TestCSSTransition extends TestCSSAnimation {}

type AnimationRoot = { getAnimations?: () => object[] };

function stubAnimations(root: Document | ShadowRoot, animations: object[]) {
  (root as unknown as AnimationRoot).getAnimations = vi.fn(() => animations);
}

const originalGetAnimations = (globalThis.document as unknown as AnimationRoot).getAnimations;

let restore = () => {};

beforeEach(() => {
  vi.stubGlobal('CSSAnimation', TestCSSAnimation);
  vi.stubGlobal('CSSTransition', TestCSSTransition);
  vi.stubGlobal('DocumentTimeline', TestDocumentTimeline);
  vi.stubGlobal('KeyframeEffect', TestKeyframeEffect);
  stubAnimations(globalThis.document, []);
});

afterEach(() => {
  restore();
  restore = () => {};
  (globalThis.document as unknown as AnimationRoot).getAnimations = originalGetAnimations;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('pauseAnimations', () => {
  test('calls finish() on finite document-timeline CSS animations by default', () => {
    const animation = new TestCSSAnimation();
    stubAnimations(document, [animation]);

    restore = pauseAnimations();

    expect(animation.finish).toHaveBeenCalledTimes(1);
    expect(animation.pause).not.toHaveBeenCalled();
    expect(animation.cancel).not.toHaveBeenCalled();
  });

  test('finishes finite document-timeline CSS transitions by default', () => {
    const transition = new TestCSSTransition();
    stubAnimations(document, [transition]);

    restore = pauseAnimations();

    expect(transition.finish).toHaveBeenCalledTimes(1);
    expect(transition.cancel).not.toHaveBeenCalled();
  });

  test('does not process an animation again after handling its start event', () => {
    const animation = new TestCSSAnimation();
    stubAnimations(document, [animation]);

    restore = pauseAnimations();
    dispatchEvent(new Event('animationstart'));

    expect(animation.finish).toHaveBeenCalledTimes(1);
  });

  test('pauses at t=0 when atEnd is false, without cancel()', () => {
    const animation = new TestCSSAnimation();
    animation.currentTime = 120;
    stubAnimations(document, [animation]);

    restore = pauseAnimations(false);

    expect(animation.pause).toHaveBeenCalledTimes(1);
    expect(animation.currentTime).toBe(0);
    expect(animation.finish).not.toHaveBeenCalled();
    expect(animation.cancel).not.toHaveBeenCalled();
  });

  test('pauses infinite document-timeline CSS animations at t=0 instead of finish()', () => {
    const animation = new TestCSSAnimation();
    animation.effect = new TestKeyframeEffect(Infinity);
    animation.currentTime = 80;
    stubAnimations(document, [animation]);

    restore = pauseAnimations();

    expect(animation.pause).toHaveBeenCalledTimes(1);
    expect(animation.currentTime).toBe(0);
    expect(animation.finish).not.toHaveBeenCalled();
    expect(animation.cancel).not.toHaveBeenCalled();
  });

  test('leaves scroll/view-timeline CSS animations running', () => {
    const animation = new TestCSSAnimation();
    animation.timeline = new TestScrollTimeline();
    stubAnimations(document, [animation]);

    restore = pauseAnimations();

    expect(animation.finish).not.toHaveBeenCalled();
    expect(animation.pause).not.toHaveBeenCalled();
    expect(animation.cancel).not.toHaveBeenCalled();
  });

  test('leaves non-CSS Web Animations untouched', () => {
    const animation = {
      playState: 'running' as const,
      finish: vi.fn(),
      pause: vi.fn(),
      cancel: vi.fn(),
      currentTime: 10,
    };
    stubAnimations(document, [animation]);

    restore = pauseAnimations();

    expect(animation.finish).not.toHaveBeenCalled();
    expect(animation.pause).not.toHaveBeenCalled();
    expect(animation.cancel).not.toHaveBeenCalled();
  });

  test('swallows errors from finish() and continues with remaining animations', () => {
    const throwing = new TestCSSAnimation();
    throwing.finish.mockImplementation(() => {
      throw new Error('InvalidStateError');
    });
    const next = new TestCSSAnimation();
    stubAnimations(document, [throwing, next]);

    expect(() => {
      restore = pauseAnimations();
    }).not.toThrow();
    expect(throwing.finish).toHaveBeenCalledTimes(1);
    expect(throwing.pause).toHaveBeenCalledTimes(1);
    expect(throwing.currentTime).toBe(0);
    expect(next.finish).toHaveBeenCalledTimes(1);
  });

  test('snaps animations inside shadow roots', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const shadowAnim = new TestCSSAnimation();
    stubAnimations(shadow, [shadowAnim]);

    const docAnim = new TestCSSAnimation();
    stubAnimations(document, [docAnim]);

    restore = pauseAnimations();

    expect(docAnim.finish).toHaveBeenCalledTimes(1);
    expect(shadowAnim.finish).toHaveBeenCalledTimes(1);

    document.body.removeChild(host);
  });

  test('is a no-op when getAnimations is unavailable (e.g. React Native)', () => {
    delete (document as unknown as AnimationRoot).getAnimations;
    expect(() => {
      restore = pauseAnimations();
    }).not.toThrow();
  });

  test('restores previous playState and currentTime', () => {
    const animation = new TestCSSAnimation();
    animation.currentTime = 40;
    stubAnimations(document, [animation]);

    restore = pauseAnimations();
    expect(animation.playState).toBe('finished');

    restore();
    restore = () => {};

    expect(animation.currentTime).toBe(40);
    expect(animation.play).toHaveBeenCalledTimes(1);
    expect(animation.playState).toBe('running');
  });

  test('does not restart CSS transitions that pauseAnimations finished', () => {
    const transition = new TestCSSTransition();
    transition.currentTime = 40;
    stubAnimations(document, [transition]);

    restore = pauseAnimations(true);
    expect(transition.finish).toHaveBeenCalledTimes(1);
    expect(transition.playState).toBe('finished');
    const timeAfterFinish = transition.currentTime;

    restore();
    restore = () => {};

    expect(transition.play).not.toHaveBeenCalled();
    expect(transition.playState).toBe('finished');
    expect(transition.currentTime).toBe(timeAfterFinish);
  });

  test('does not restart idle animations during cleanup', () => {
    const animation = new TestCSSAnimation();
    animation.currentTime = 40;
    stubAnimations(document, [animation]);

    restore = pauseAnimations();
    animation.playState = 'idle';

    restore();
    restore = () => {};

    expect(animation.play).not.toHaveBeenCalled();
    expect(animation.playState).toBe('idle');
  });

  test('restores CSS transitions that were only paused, not finished', () => {
    const transition = new TestCSSTransition();
    transition.currentTime = 40;
    stubAnimations(document, [transition]);

    restore = pauseAnimations(false);
    expect(transition.playState).toBe('paused');
    expect(transition.currentTime).toBe(0);

    restore();
    restore = () => {};

    expect(transition.currentTime).toBe(40);
    expect(transition.play).toHaveBeenCalledTimes(1);
    expect(transition.playState).toBe('running');
  });

  test('makes CSS transitions instant until cleanup', () => {
    const sheets = () =>
      document.querySelectorAll('style[data-storybook-pause-transitions]').length;

    restore = pauseAnimations();
    const whilePaused = sheets();
    restore();
    restore = () => {};

    expect(whilePaused).toBe(1);
    expect(sheets()).toBe(0);
  });

  test('snaps animations started by DOM changes until cleanup', async () => {
    const animations: TestCSSAnimation[] = [];
    stubAnimations(document, animations);
    restore = pauseAnimations();

    const started = new TestCSSAnimation();
    animations.push(started);
    document.body.appendChild(document.createElement('div'));
    await vi.waitFor(() => expect(started.finish).toHaveBeenCalledTimes(1));

    const text = document.body.appendChild(document.createTextNode(''));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const fromText = new TestCSSAnimation();
    animations.push(fromText);
    text.data = 'Loaded';
    await vi.waitFor(() => expect(fromText.finish).toHaveBeenCalledTimes(1));

    restore();
    restore = () => {};
    const late = new TestCSSAnimation();
    animations.push(late);
    document.body.appendChild(document.createElement('div'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(late.finish).not.toHaveBeenCalled();
  });

  test('keeps the sheet of a nested pause until its own cleanup', () => {
    const sheets = () =>
      document.querySelectorAll('style[data-storybook-pause-transitions]').length;

    const outer = pauseAnimations();
    const inner = pauseAnimations();
    inner();
    const afterInner = sheets();
    outer();

    expect(afterInner).toBe(1);
    expect(sheets()).toBe(0);
  });
});

describe('waitForAnimations', () => {
  test('does not wait for scroll-timeline or infinite document-timeline animations', async () => {
    vi.useFakeTimers();
    const infinite = new TestCSSAnimation();
    infinite.effect = new TestKeyframeEffect(Infinity);
    infinite.finished = new Promise(() => {});
    const scroll = new TestCSSAnimation();
    scroll.timeline = new TestScrollTimeline();
    scroll.finished = new Promise(() => {});
    stubAnimations(document, [infinite, scroll]);

    const pending = waitForAnimations();
    await vi.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toBeUndefined();
  });

  test('waits for finite document-timeline CSS animations to finish', async () => {
    vi.useFakeTimers();
    let resolveFinished!: () => void;
    const animation = new TestCSSAnimation();
    animation.finished = new Promise<void>((resolve) => {
      resolveFinished = resolve;
    });
    stubAnimations(document, [animation]);

    const pending = waitForAnimations();
    await vi.advanceTimersByTimeAsync(100);

    animation.playState = 'finished';
    resolveFinished();
    await vi.advanceTimersByTimeAsync(0);
    await expect(pending).resolves.toBeUndefined();
  });

  test('waits for finite plain WAAPI animations on a document timeline', async () => {
    vi.useFakeTimers();
    let resolveFinished!: () => void;
    const animation = {
      playState: 'running' as AnimationPlayState,
      timeline: new TestDocumentTimeline(),
      effect: new TestKeyframeEffect(),
      finished: new Promise<void>((resolve) => {
        resolveFinished = resolve;
      }),
    };
    stubAnimations(document, [animation]);

    const pending = waitForAnimations();
    await vi.advanceTimersByTimeAsync(100);

    // Must still be pending while the animation runs; the 100 ms check cycle alone must not
    // resolve the wait.
    let resolved = false;
    void pending.then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBe(false);

    animation.playState = 'finished';
    resolveFinished();
    await vi.advanceTimersByTimeAsync(0);
    await expect(pending).resolves.toBeUndefined();
  });

  test('does not wait for infinite plain WAAPI animations', async () => {
    vi.useFakeTimers();
    const animation = {
      playState: 'running' as AnimationPlayState,
      timeline: new TestDocumentTimeline(),
      effect: new TestKeyframeEffect(Infinity),
      finished: new Promise(() => {}),
    };
    stubAnimations(document, [animation]);

    const pending = waitForAnimations();
    await vi.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toBeUndefined();
  });
});
