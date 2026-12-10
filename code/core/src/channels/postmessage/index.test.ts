// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Mock } from 'vitest';

import { InvalidChannelPageError } from '../../preview-errors.ts';
import type { ChannelHandler, Config } from '../types.ts';
import { KEY, PostMessageTransport } from './index.ts';

vi.mock('storybook/internal/client-logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
  pretty: { debug: vi.fn(), error: vi.fn() },
}));

const { logger } = await import('storybook/internal/client-logger');

const OWN_ORIGIN = globalThis.location.origin;
const EVIL_ORIGIN = 'https://evil.example.com';

describe('PostMessageTransport origin validation', () => {
  let handler: Mock<ChannelHandler>;
  let messageListener: (event: MessageEvent) => void;

  const createTransport = (
    page: 'manager' | 'preview',
    { configType = 'DEVELOPMENT' }: { configType?: string } = {}
  ) => {
    vi.stubGlobal('CONFIG_TYPE', configType);
    // The listener is captured instead of dispatched through the window: transports cannot
    // unregister their global listener, so real events would leak between tests.
    vi.stubGlobal(
      'addEventListener',
      vi.fn((type: string, listener: (event: MessageEvent) => void) => {
        if (type === 'message') {
          messageListener = listener;
        }
      })
    );
    const transport = new PostMessageTransport({ page });
    transport.setHandler(handler);
    return transport;
  };

  // The window that frames the preview under test.
  const framer = { postMessage: vi.fn() } as unknown as Window;

  const receiveChannelMessage = (
    origin: string,
    { type = 'someEvent', source = framer }: { type?: string; source?: Window | null } = {}
  ) => {
    messageListener(
      new MessageEvent('message', { data: { key: KEY, event: { type, args: [] } }, origin, source })
    );
  };

  beforeEach(() => {
    handler = vi.fn<ChannelHandler>();
    vi.stubGlobal('parent', framer);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe('dev-mode preview', () => {
    it('accepts channel messages from its own origin', () => {
      createTransport('preview');

      receiveChannelMessage(OWN_ORIGIN);

      expect(handler).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'someEvent', source: OWN_ORIGIN })
      );
    });

    it('drops channel messages from unknown origins and warns once per origin', () => {
      createTransport('preview');

      receiveChannelMessage(EVIL_ORIGIN);
      receiveChannelMessage(EVIL_ORIGIN);

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(EVIL_ORIGIN));
    });

    it('drops stringified channel messages from unknown origins', () => {
      createTransport('preview');

      messageListener(
        new MessageEvent('message', {
          data: JSON.stringify({ key: KEY, event: { type: 'someEvent', args: [] } }),
          origin: EVIL_ORIGIN,
          source: framer,
        })
      );

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('does not warn about non-channel messages from unknown origins', () => {
      createTransport('preview');

      messageListener(
        new MessageEvent('message', {
          data: { source: 'react-devtools' },
          origin: EVIL_ORIGIN,
          source: framer,
        })
      );

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('accepts local hosts on any port', () => {
      createTransport('preview');

      receiveChannelMessage('http://localhost:7007');
      receiveChannelMessage('http://app.localhost:7007');
      receiveChannelMessage('https://127.0.0.1:7007');

      expect(handler).toHaveBeenCalledTimes(3);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('drops channel messages from 0.0.0.0, IPv6 and other 127.x loopback addresses', () => {
      createTransport('preview');

      receiveChannelMessage('http://0.0.0.0:7007');
      receiveChannelMessage('http://[::1]:7007');
      receiveChannelMessage('http://127.0.0.2:7007');

      expect(handler).not.toHaveBeenCalled();
    });

    it('drops channel messages from LAN hosts', () => {
      createTransport('preview');

      receiveChannelMessage('http://192.168.1.20:6006');

      expect(handler).not.toHaveBeenCalled();
    });

    it('accepts any origin when insecureIframeMessaging is enabled', () => {
      vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
      createTransport('preview');

      receiveChannelMessage(EVIL_ORIGIN);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('sends to the parent window with its own origin as target instead of "*"', () => {
      const parent = { postMessage: vi.fn() };
      vi.stubGlobal('parent', parent);
      const transport = createTransport('preview');

      transport.send({ type: 'someEvent', args: [], from: 'preview' });

      expect(parent.postMessage).toHaveBeenCalledWith(expect.any(String), OWN_ORIGIN);
    });

    it('sends to the parent window with the referrer origin when the referrer is an allowed host', () => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('http://127.0.0.1:6006/?path=/story/a');
      const parent = { postMessage: vi.fn() };
      vi.stubGlobal('parent', parent);
      const transport = createTransport('preview');

      transport.send({ type: 'someEvent', args: [], from: 'preview' });

      expect(parent.postMessage).toHaveBeenCalledWith(expect.any(String), 'http://127.0.0.1:6006');
    });

    it('sends to the parent window with its own origin when the referrer is not an allowed host', () => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${EVIL_ORIGIN}/page`);
      const parent = { postMessage: vi.fn() };
      vi.stubGlobal('parent', parent);
      const transport = createTransport('preview');

      transport.send({ type: 'someEvent', args: [], from: 'preview' });

      expect(parent.postMessage).toHaveBeenCalledWith(expect.any(String), OWN_ORIGIN);
    });

    it('sends to the parent window with "*" when insecureIframeMessaging is enabled', () => {
      vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('http://127.0.0.1:6006/');
      const parent = { postMessage: vi.fn() };
      vi.stubGlobal('parent', parent);
      const transport = createTransport('preview');

      transport.send({ type: 'someEvent', args: [], from: 'preview' });

      expect(parent.postMessage).toHaveBeenCalledWith(expect.any(String), '*');
    });
  });

  describe('built preview', () => {
    it('accepts channel messages from the window that frames it, on any origin', () => {
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage(EVIL_ORIGIN);

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
      expect(logger.warn).not.toHaveBeenCalled();
    });

    // A page that opened the preview, or the top of a page that frames the manager, holds the
    // preview's window and can post to it. What it posts must not drive the preview.
    it('drops and warns once on a channel message from a window that does not frame it', () => {
      const opener = { postMessage: vi.fn() } as unknown as Window;
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage(EVIL_ORIGIN, { type: 'services:entry', source: opener });
      receiveChannelMessage(EVIL_ORIGIN, { type: 'services:sync-reply', source: opener });
      receiveChannelMessage(EVIL_ORIGIN, { type: 'services:entry', source: null });

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('does not frame'));
    });

    // A manager whose address has `?refId=` says so in each message; the preview's services would
    // then take it for a composed Storybook and ignore it.
    it('names no composed Storybook from what its manager says', () => {
      createTransport('preview', { configType: 'PRODUCTION' });

      messageListener(
        new MessageEvent('message', {
          data: { key: KEY, refId: 'design-system', event: { type: 'someEvent', args: [] } },
          origin: OWN_ORIGIN,
          source: framer,
        })
      );

      expect(handler).toHaveBeenCalledWith(
        expect.not.objectContaining({ refId: expect.anything() })
      );
    });

    it('accepts no channel message while nothing frames it', () => {
      vi.stubGlobal('parent', globalThis.self);
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage(OWN_ORIGIN, { source: globalThis.self });

      expect(handler).not.toHaveBeenCalled();
    });

    // A docs page hears a story it draws in a frame of its own (`inline: false`), as the story's
    // `useArgs` updates its args there.
    it('accepts a channel message from a frame of its own on its own origin', () => {
      const child = { parent: globalThis.self } as unknown as Window;
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage(OWN_ORIGIN, { type: 'updateStoryArgs', source: child });

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'updateStoryArgs' }));
    });

    it('drops a channel message from a frame of its own on an opaque origin', () => {
      vi.stubGlobal('location', { ...globalThis.location, origin: 'null' });
      const child = { parent: globalThis.self } as unknown as Window;
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage('null', { type: 'services:entry', source: child });

      expect(handler).not.toHaveBeenCalled();
    });

    it('drops a channel message from a frame of its own that went to another origin', () => {
      const child = { parent: globalThis.self } as unknown as Window;
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage(EVIL_ORIGIN, { type: 'services:entry', source: child });

      expect(handler).not.toHaveBeenCalled();
    });

    it('accepts a channel message from any window when insecureIframeMessaging is enabled', () => {
      vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage(EVIL_ORIGIN, { source: null });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('sends to the parent window with "*", whatever the referrer', () => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('http://127.0.0.1:6006/');
      const parent = { postMessage: vi.fn() };
      vi.stubGlobal('parent', parent);
      const transport = createTransport('preview', { configType: 'PRODUCTION' });

      transport.send({ type: 'someEvent', args: [], from: 'preview' });

      expect(parent.postMessage).toHaveBeenCalledWith(expect.any(String), '*');
    });
  });

  describe('manager', () => {
    // Build a storybook preview iframe whose contentWindow is a known object, and make the
    // transport's DOM queries resolve to it. `src` is set so getEventSourceUrl can resolve the
    // event source once the sender passes the frame check.
    const registerStorybookIframe = (
      attribute = 'data-is-storybook',
      src = `${OWN_ORIGIN}/iframe.html`,
      id = 'storybook-preview-iframe'
    ) => {
      const iframe = document.createElement('iframe');
      iframe.id = id;
      iframe.setAttribute(attribute, 'true');
      iframe.setAttribute('src', src);
      const contentWindow = {} as Window;
      Object.defineProperty(iframe, 'contentWindow', { value: contentWindow });
      vi.spyOn(document, 'querySelectorAll').mockReturnValue([iframe] as unknown as ReturnType<
        typeof document.querySelectorAll
      >);
      return contentWindow;
    };

    const receiveFrom = (source: unknown, origin: string, data: unknown) => {
      const event = new MessageEvent('message', { data, origin });
      Object.defineProperty(event, 'source', { value: source });
      messageListener(event);
    };

    it('accepts a channel message from a registered preview iframe', () => {
      const contentWindow = registerStorybookIframe();
      createTransport('manager');

      receiveFrom(contentWindow, OWN_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('names a composed Storybook by its frame, whatever its message says', () => {
      const contentWindow = registerStorybookIframe(
        'data-is-storybook',
        'https://ref.example.com/iframe.html?refId=design-system',
        'storybook-ref-design-system'
      );
      createTransport('manager', { configType: 'PRODUCTION' });

      receiveFrom(contentWindow, 'https://ref.example.com', {
        key: KEY,
        event: { type: 'services:entry', args: [] },
      });
      receiveFrom(contentWindow, 'https://ref.example.com', {
        key: KEY,
        refId: 'another',
        event: { type: 'services:entry', args: [], refId: 'another' },
      });

      expect(handler.mock.calls.map(([event]) => (event as { refId?: string }).refId)).toEqual([
        'design-system',
        'design-system',
      ]);
    });

    it('names no composed Storybook for its own preview, whatever its message says', () => {
      const contentWindow = registerStorybookIframe();
      createTransport('manager');

      receiveFrom(contentWindow, OWN_ORIGIN, {
        key: KEY,
        refId: 'design-system',
        event: { type: 'someEvent', args: [], refId: 'design-system' },
      });

      expect(handler).toHaveBeenCalledWith(
        expect.not.objectContaining({ refId: expect.anything() })
      );
    });

    it('drops and warns on a channel message from a registered iframe on an unexpected origin', () => {
      const contentWindow = registerStorybookIframe();
      createTransport('manager');

      receiveFrom(contentWindow, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(EVIL_ORIGIN));
    });

    it('accepts a channel message from a registered ref iframe on the origin of its src', () => {
      const contentWindow = registerStorybookIframe(
        'data-is-storybook',
        'https://ref.example.com/iframe.html'
      );
      createTransport('manager');

      receiveFrom(contentWindow, 'https://ref.example.com', {
        key: KEY,
        event: { type: 'someEvent', args: [] },
      });

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('accepts a channel message from a ref iframe on another origin in a built Storybook', () => {
      const contentWindow = registerStorybookIframe(
        'data-is-storybook',
        'https://ref.example.com/iframe.html',
        'storybook-ref-design-system'
      );
      createTransport('manager', { configType: 'PRODUCTION' });

      receiveFrom(contentWindow, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
    });

    it('drops a channel message from a ref iframe on another origin in dev mode', () => {
      const contentWindow = registerStorybookIframe(
        'data-is-storybook',
        'https://ref.example.com/iframe.html',
        'storybook-ref-design-system'
      );
      createTransport('manager');

      receiveFrom(contentWindow, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(EVIL_ORIGIN));
    });

    // A browser resolves `src` against a `<base>` too, which the attribute alone does not show.
    it('holds a preview iframe to the origin of its src as the browser resolved it', () => {
      const contentWindow = registerStorybookIframe('data-is-storybook', 'iframe.html');
      const [iframe] = Array.from(document.querySelectorAll('iframe'));
      Object.defineProperty(iframe, 'src', {
        value: 'https://ref.example.com/storybook/iframe.html',
      });
      createTransport('manager', { configType: 'PRODUCTION' });

      receiveFrom(contentWindow, OWN_ORIGIN, { key: KEY, event: { type: 'fromOwn', args: [] } });
      receiveFrom(contentWindow, 'https://ref.example.com', {
        key: KEY,
        event: { type: 'fromBase', args: [] },
      });

      expect(handler.mock.calls.map(([event]) => (event as { type: string }).type)).toEqual([
        'fromBase',
      ]);
    });

    // Story code can take the preview's frame to any page, which could then speak for the preview.
    it('drops a channel message from its preview iframe on another origin in a built Storybook', () => {
      const contentWindow = registerStorybookIframe();
      createTransport('manager', { configType: 'PRODUCTION' });

      receiveFrom(contentWindow, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(EVIL_ORIGIN));
    });

    it('drops and warns once on a channel message whose source is not a registered iframe', () => {
      registerStorybookIframe();
      createTransport('manager');

      const embedder = {} as Window;
      receiveFrom(embedder, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });
      receiveFrom(embedder, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(EVIL_ORIGIN));
    });

    it('drops channel messages from unregistered windows in a built Storybook too', () => {
      registerStorybookIframe();
      createTransport('manager', { configType: 'PRODUCTION' });

      receiveFrom({} as Window, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).not.toHaveBeenCalled();
    });

    it('drops channel messages from a review thumbnail without warning', () => {
      const contentWindow = registerStorybookIframe('data-is-storybook-thumbnail');
      createTransport('manager');

      receiveFrom(contentWindow, OWN_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('accepts channel messages from unregistered windows when insecureIframeMessaging is enabled', () => {
      vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
      const location = { origin: OWN_ORIGIN, pathname: '/iframe.html' };
      const iframe = document.createElement('iframe');
      iframe.setAttribute('data-is-storybook', 'true');
      iframe.setAttribute('src', `${OWN_ORIGIN}/iframe.html`);
      Object.defineProperty(iframe, 'contentWindow', { value: { location } });
      vi.spyOn(document, 'querySelectorAll').mockReturnValue([iframe] as unknown as ReturnType<
        typeof document.querySelectorAll
      >);
      createTransport('manager');

      // A same-origin window at the preview's path that the manager did not render, such as an
      // addon's own preview iframe.
      receiveFrom({ location }, OWN_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
    });

    it('does not warn about non-channel messages from an unknown window', () => {
      registerStorybookIframe();
      createTransport('manager');

      receiveFrom({} as Window, EVIL_ORIGIN, { source: 'react-devtools' });

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('sends to a preview iframe with the origin derived from its src instead of "*"', () => {
      // The iframe stays detached (happy-dom would otherwise try to load its cross-origin src),
      // so the transport's DOM queries are stubbed to return it.
      const iframe = document.createElement('iframe');
      iframe.setAttribute('data-is-storybook', 'true');
      iframe.setAttribute('data-is-loaded', 'true');
      iframe.id = 'storybook-preview-iframe';
      iframe.setAttribute('src', 'https://ref.example.com/iframe.html');
      const postMessage = vi.fn();
      Object.defineProperty(iframe, 'contentWindow', { value: { postMessage } });
      vi.spyOn(document, 'querySelectorAll').mockReturnValue([iframe] as unknown as ReturnType<
        typeof document.querySelectorAll
      >);

      const transport = createTransport('manager');
      transport.send(
        { type: 'someEvent', args: [], from: 'manager' },
        { target: 'storybook-preview-iframe' }
      );

      expect(postMessage).toHaveBeenCalledWith(expect.any(String), 'https://ref.example.com');
    });

    it('skips a preview iframe until it leaves its initial about:blank document', () => {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('data-is-storybook', 'true');
      iframe.setAttribute('src', 'https://ref.example.com/iframe.html');
      const postMessage = vi.fn();
      const contentWindow = { postMessage, location: { href: 'about:blank' } };
      Object.defineProperty(iframe, 'contentWindow', { value: contentWindow });
      vi.spyOn(document, 'querySelectorAll').mockReturnValue([iframe] as unknown as ReturnType<
        typeof document.querySelectorAll
      >);

      const transport = createTransport('manager');
      transport.send({ type: 'someEvent', args: [], from: 'manager' });

      expect(postMessage).not.toHaveBeenCalled();

      contentWindow.location = {
        get href(): string {
          throw new DOMException(
            'Blocked a frame from accessing a cross-origin frame.',
            'SecurityError'
          );
        },
      };
      transport.send({ type: 'someEvent', args: [], from: 'manager' });

      expect(postMessage).toHaveBeenCalledWith(expect.any(String), 'https://ref.example.com');
    });

    it('sends to its own preview iframe with its origin, and to a ref with "*", in a built Storybook', () => {
      const frame = (id: string) => {
        const iframe = document.createElement('iframe');
        iframe.setAttribute('data-is-storybook', 'true');
        iframe.setAttribute('data-is-loaded', 'true');
        iframe.id = id;
        iframe.setAttribute('src', 'https://ref.example.com/iframe.html');
        const postMessage = vi.fn();
        Object.defineProperty(iframe, 'contentWindow', { value: { postMessage } });
        return { iframe, postMessage };
      };
      const own = frame('storybook-preview-iframe');
      const ref = frame('storybook-ref-design-system');
      vi.spyOn(document, 'querySelectorAll').mockReturnValue([
        own.iframe,
        ref.iframe,
      ] as unknown as ReturnType<typeof document.querySelectorAll>);

      const transport = createTransport('manager', { configType: 'PRODUCTION' });
      transport.send({ type: 'someEvent', args: [], from: 'manager' });

      expect(own.postMessage).toHaveBeenCalledWith(expect.any(String), 'https://ref.example.com');
      expect(ref.postMessage).toHaveBeenCalledWith(expect.any(String), '*');
    });

    it('sends to a preview iframe with "*" when insecureIframeMessaging is enabled', () => {
      vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
      const iframe = document.createElement('iframe');
      iframe.setAttribute('data-is-storybook', 'true');
      iframe.setAttribute('data-is-loaded', 'true');
      iframe.id = 'storybook-preview-iframe';
      iframe.setAttribute('src', 'https://ref.example.com/iframe.html');
      const postMessage = vi.fn();
      Object.defineProperty(iframe, 'contentWindow', { value: { postMessage } });
      vi.spyOn(document, 'querySelectorAll').mockReturnValue([iframe] as unknown as ReturnType<
        typeof document.querySelectorAll
      >);

      const transport = createTransport('manager');
      transport.send(
        { type: 'someEvent', args: [], from: 'manager' },
        { target: 'storybook-preview-iframe' }
      );

      expect(postMessage).toHaveBeenCalledWith(expect.any(String), '*');
    });
  });
});

describe('PostMessageTransport configuration', () => {
  it('throws InvalidChannelPageError for a page other than manager or preview', () => {
    vi.stubGlobal('addEventListener', vi.fn());

    expect(() => new PostMessageTransport({ page: 'other' } as unknown as Config)).toThrow(
      InvalidChannelPageError
    );
  });
});
