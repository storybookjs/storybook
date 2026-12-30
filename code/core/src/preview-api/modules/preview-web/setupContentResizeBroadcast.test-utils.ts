import { expect, vi } from 'vitest';

import { setupContentResizeBroadcast } from './setupContentResizeBroadcast.ts';

export const createResizeTestHarness = () => {
  let previousHref: string;
  let activeCleanup: (() => void) | undefined;
  let bodyOffsetWidth: PropertyDescriptor | undefined;
  let bodyOffsetHeight: PropertyDescriptor | undefined;
  let bodyRect: PropertyDescriptor | undefined;
  let postMessageSpy = vi.fn();

  const installBroadcast = () => {
    activeCleanup?.();
    const result = setupContentResizeBroadcast();
    activeCleanup = result.cleanup;
    return result;
  };

  const mockRect = (
    element: HTMLElement,
    rect: {
      top: number;
      left: number;
      bottom: number;
      right: number;
      width: number;
      height: number;
    }
  ) => {
    Object.defineProperty(element, 'getBoundingClientRect', {
      configurable: true,
      value: () => rect,
    });
  };

  const measureAfterFreeze = async (setupBody?: () => void) => {
    window.history.replaceState(
      {},
      '',
      '/iframe.html?id=example--story&viewMode=story&embed=true&freeze=finished'
    );
    setupBody?.();
    const { onContentFrozen } = installBroadcast();
    onContentFrozen?.();
    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalled();
    });
    const [message] = postMessageSpy.mock.calls.at(-1) ?? [];
    return JSON.parse(message as string) as {
      context: string;
      width: number;
      height: number;
      src: string;
    };
  };

  const measureDocs = async (setupBody?: () => void) => {
    window.history.replaceState(
      {},
      '',
      '/iframe.html?id=example--story&viewMode=story&docsResize=true'
    );
    setupBody?.();
    installBroadcast();
    await vi.waitFor(() => expect(postMessageSpy).toHaveBeenCalled());
    const [message] = postMessageSpy.mock.calls.at(-1) ?? [];
    return JSON.parse(message as string) as { width: number; height: number };
  };

  const beforeEach = () => {
    bodyOffsetWidth = Object.getOwnPropertyDescriptor(document.body, 'offsetWidth');
    bodyOffsetHeight = Object.getOwnPropertyDescriptor(document.body, 'offsetHeight');
    bodyRect = Object.getOwnPropertyDescriptor(document.body, 'getBoundingClientRect');
    previousHref = window.location.href;
    window.history.replaceState({}, '', '/iframe.html?id=example--story&viewMode=story&embed=true');
    document.body.style.cssText = '';
    document.body.innerHTML = '<div id="storybook-root"><div id="content">Hello</div></div>';
    postMessageSpy = vi.fn();
    vi.stubGlobal('parent', { postMessage: postMessageSpy });
  };

  const afterEach = () => {
    activeCleanup?.();
    activeCleanup = undefined;
    window.history.replaceState({}, '', previousHref);
    document.body.innerHTML = '';
    if (bodyOffsetWidth) {
      Object.defineProperty(document.body, 'offsetWidth', bodyOffsetWidth);
    } else {
      Reflect.deleteProperty(document.body, 'offsetWidth');
    }
    if (bodyOffsetHeight) {
      Object.defineProperty(document.body, 'offsetHeight', bodyOffsetHeight);
    } else {
      Reflect.deleteProperty(document.body, 'offsetHeight');
    }
    if (bodyRect) {
      Object.defineProperty(document.body, 'getBoundingClientRect', bodyRect);
    } else {
      Reflect.deleteProperty(document.body, 'getBoundingClientRect');
    }
    document.head.querySelector('#storybook-embed-sizing')?.remove();
    document.head.querySelector('#storybook-embed-ui')?.remove();
  };

  return {
    beforeEach,
    afterEach,
    installBroadcast,
    measureAfterFreeze,
    measureDocs,
    mockRect,
    get postMessageSpy() {
      return postMessageSpy;
    },
  };
};
