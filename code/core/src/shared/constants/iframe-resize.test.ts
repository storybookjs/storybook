import { describe, expect, it, vi } from 'vitest';

import { RESPONSIVE_VIEWPORT_VALUE } from '../../viewport/constants.ts';
import {
  hasFixedViewportDimensions,
  IFRAME_RESIZE_CONTEXT,
  iframeResizeDimensionsEqual,
  observeIframeResize,
  parseIframeResizeMessage,
} from './iframe-resize.ts';

describe('parseIframeResizeMessage', () => {
  it('accepts valid resize payloads', () => {
    expect(
      parseIframeResizeMessage(
        JSON.stringify({ context: IFRAME_RESIZE_CONTEXT, width: 320, height: 240 })
      )
    ).toEqual({ width: 320, height: 240 });
    expect(
      parseIframeResizeMessage({ context: IFRAME_RESIZE_CONTEXT, width: 320, height: 240 })
    ).toEqual({ width: 320, height: 240 });
    expect(
      parseIframeResizeMessage({
        context: IFRAME_RESIZE_CONTEXT,
        width: 320,
        height: 240,
        viewport: { name: 'Small mobile', value: 'mobile1', width: 320, height: 568 },
      })
    ).toEqual({
      width: 320,
      height: 240,
      viewport: { name: 'Small mobile', value: 'mobile1', width: 320, height: 568 },
    });
  });

  it('rejects malformed payloads', () => {
    expect(parseIframeResizeMessage('{')).toBeNull();
    expect(parseIframeResizeMessage({ context: 'other', width: 320, height: 240 })).toBeNull();
    expect(
      parseIframeResizeMessage({ context: IFRAME_RESIZE_CONTEXT, width: -1, height: 240 })
    ).toBeNull();
    expect(
      parseIframeResizeMessage({ context: IFRAME_RESIZE_CONTEXT, width: 0, height: 240 })
    ).toBeNull();
    expect(
      parseIframeResizeMessage({ context: IFRAME_RESIZE_CONTEXT, width: NaN, height: 240 })
    ).toBeNull();
    expect(
      parseIframeResizeMessage({
        context: IFRAME_RESIZE_CONTEXT,
        width: 320,
        height: 240,
        viewport: { name: 'Small mobile', value: 'mobile1' },
      })
    ).toEqual({
      width: 320,
      height: 240,
      viewport: { name: 'Small mobile', value: 'mobile1' },
    });
    expect(
      parseIframeResizeMessage({
        context: IFRAME_RESIZE_CONTEXT,
        width: 320,
        height: 240,
        viewport: { value: 'mobile1', width: 320, height: 568 },
      })
    ).toBeNull();
  });
});

describe('hasFixedViewportDimensions', () => {
  it('accepts named viewports with pixel dimensions', () => {
    expect(
      hasFixedViewportDimensions({
        name: 'Small mobile',
        value: 'mobile1',
        width: 320,
        height: 568,
      })
    ).toBe(true);
  });

  it('rejects the responsive viewport value', () => {
    expect(
      hasFixedViewportDimensions({
        name: 'Responsive',
        value: RESPONSIVE_VIEWPORT_VALUE,
        width: 800,
        height: 600,
      })
    ).toBe(false);
  });
});

describe('iframeResizeDimensionsEqual', () => {
  it('compares viewport metadata', () => {
    expect(
      iframeResizeDimensionsEqual(
        {
          width: 120,
          height: 48,
          viewport: { name: 'Small mobile', value: 'mobile1', width: 320, height: 568 },
        },
        {
          width: 120,
          height: 48,
          viewport: { name: 'Small mobile', value: 'mobile1', width: 320, height: 568 },
        }
      )
    ).toBe(true);
    expect(
      iframeResizeDimensionsEqual(
        { width: 120, height: 48 },
        {
          width: 120,
          height: 48,
          viewport: { name: 'Small mobile', value: 'mobile1', width: 320, height: 568 },
        }
      )
    ).toBe(false);
  });
});


describe('observeIframeResize', () => {
  const createFixture = () => {
    let messageHandler: ((event: MessageEvent) => void) | undefined;
    let loadHandler: (() => void) | undefined;
    const contentWindow = { postMessage: vi.fn() } as unknown as Window;
    const iframe = {
      contentWindow,
      addEventListener: vi.fn((_type: string, listener: () => void) => {
        loadHandler = listener;
      }),
      removeEventListener: vi.fn(),
    } as unknown as HTMLIFrameElement;
    const targetWindow = {
      location: { origin: 'https://storybook.test' },
      addEventListener: vi.fn((_type: string, listener: (event: MessageEvent) => void) => {
        messageHandler = listener;
      }),
      removeEventListener: vi.fn(),
    } as unknown as Window;

    return {
      contentWindow,
      iframe,
      targetWindow,
      dispatchMessage: (event: Partial<MessageEvent>) => messageHandler?.(event as MessageEvent),
      dispatchLoad: () => loadHandler?.(),
    };
  };

  it('requests a measurement on mount and iframe load', () => {
    const fixture = createFixture();
    const cleanup = observeIframeResize({
      ...fixture,
      onResize: vi.fn(),
      requestTargetOrigin: 'https://storybook.test',
      requireSameOrigin: true,
    });

    expect(fixture.contentWindow.postMessage).toHaveBeenNthCalledWith(
      1,
      JSON.stringify({ context: 'iframe.resize.request' }),
      'https://storybook.test'
    );

    fixture.dispatchLoad();

    expect(fixture.contentWindow.postMessage).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it('accepts valid dimensions only from its iframe and the required origin', () => {
    const fixture = createFixture();
    const onResize = vi.fn();
    const cleanup = observeIframeResize({
      ...fixture,
      onResize,
      requireSameOrigin: true,
    });

    const data = JSON.stringify({ context: IFRAME_RESIZE_CONTEXT, width: 320, height: 240 });
    fixture.dispatchMessage({
      data,
      source: {} as MessageEventSource,
      origin: 'https://storybook.test',
    });
    fixture.dispatchMessage({
      data,
      source: fixture.contentWindow as unknown as MessageEventSource,
      origin: 'https://untrusted.test',
    });

    expect(onResize).not.toHaveBeenCalled();

    fixture.dispatchMessage({
      data,
      source: fixture.contentWindow as unknown as MessageEventSource,
      origin: 'https://storybook.test',
    });

    expect(onResize).toHaveBeenCalledWith({ width: 320, height: 240 });
    cleanup();
  });

  it('preserves source-only validation for review thumbnail iframes by default', () => {
    const fixture = createFixture();
    const onResize = vi.fn();
    const cleanup = observeIframeResize({
      ...fixture,
      onResize,
    });

    expect(fixture.contentWindow.postMessage).toHaveBeenCalledWith(
      JSON.stringify({ context: 'iframe.resize.request' }),
      '*'
    );

    fixture.dispatchMessage({
      data: JSON.stringify({ context: IFRAME_RESIZE_CONTEXT, width: 320, height: 240 }),
      source: fixture.contentWindow as unknown as MessageEventSource,
      origin: 'https://preview-origin.example',
    });

    expect(onResize).toHaveBeenCalledWith({ width: 320, height: 240 });
    cleanup();
  });

  it('does not retain a cancellation callback when a scheduler runs immediately', () => {
    const fixture = createFixture();
    const cancelScheduledRequest = vi.fn();
    const scheduleRequest = vi.fn((callback: () => void) => {
      callback();
      return cancelScheduledRequest;
    });
    const cleanup = observeIframeResize({
      ...fixture,
      onResize: vi.fn(),
      scheduleRequest,
    });

    expect(fixture.contentWindow.postMessage).toHaveBeenCalledTimes(1);
    cleanup();
    expect(cancelScheduledRequest).not.toHaveBeenCalled();
  });

  it('cancels a pending scheduled request and removes both listeners on cleanup', () => {
    const fixture = createFixture();
    const cancelScheduledRequest = vi.fn();
    const scheduleRequest = vi.fn(() => cancelScheduledRequest);
    const cleanup = observeIframeResize({
      ...fixture,
      onResize: vi.fn(),
      scheduleRequest,
    });

    expect(scheduleRequest).toHaveBeenCalledTimes(1);
    cleanup();

    expect(cancelScheduledRequest).toHaveBeenCalledTimes(1);
    expect(fixture.targetWindow.removeEventListener).toHaveBeenCalledWith(
      'message',
      expect.any(Function)
    );
    expect(fixture.iframe.removeEventListener).toHaveBeenCalledWith('load', expect.any(Function));
  });
});
