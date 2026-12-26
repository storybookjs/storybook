// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Mock } from 'vitest';

import { createStoryInstance } from '../../manager/components/story/storyInstance.ts';
import { InvalidChannelPageError } from '../../preview-errors.ts';
import { serializationCases } from '../serialization-test-fixtures.ts';
import type { ChannelHandler, Config } from '../types.ts';
import {
  broadcastToPreviewFrames,
  registerPreviewFrame,
  subscribeToPreviewFrame,
} from './frames.ts';
import type { PreviewFrameMode } from './frames.ts';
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

  const connectInstance = (instanceId: string) => {
    const instance = createStoryInstance({ instanceId, storyId: 'a--b' });
    instance.connect();
    return instance;
  };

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

  const receiveChannelMessage = (origin: string, type = 'someEvent') => {
    messageListener(
      new MessageEvent('message', { data: { key: KEY, event: { type, args: [] } }, origin })
    );
  };

  beforeEach(() => {
    handler = vi.fn<ChannelHandler>();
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
        })
      );

      expect(handler).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('does not warn about non-channel messages from unknown origins', () => {
      createTransport('preview');

      messageListener(
        new MessageEvent('message', { data: { source: 'react-devtools' }, origin: EVIL_ORIGIN })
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
    it('accepts channel messages from any origin', () => {
      createTransport('preview', { configType: 'PRODUCTION' });

      receiveChannelMessage(EVIL_ORIGIN);

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
      expect(logger.warn).not.toHaveBeenCalled();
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
      src = `${OWN_ORIGIN}/iframe.html`
    ) => {
      const iframe = document.createElement('iframe');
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

    it.each(serializationCases)('$name', ({ event }) => {
      const parent = { postMessage: vi.fn<(data: string, origin: string) => void>() };
      vi.stubGlobal('parent', parent);
      const sender = createTransport('preview');
      const contentWindow = registerStorybookIframe();
      createTransport('manager');

      sender.send(event);
      expect(parent.postMessage).toHaveBeenCalledTimes(1);
      const [data] = parent.postMessage.mock.calls[0];
      receiveFrom(contentWindow, OWN_ORIGIN, data);

      expect(handler).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(event));
    });

    it('accepts a channel message from a registered preview iframe', () => {
      const contentWindow = registerStorybookIframe();
      createTransport('manager');

      receiveFrom(contentWindow, OWN_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
      expect(logger.warn).not.toHaveBeenCalled();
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

    it('accepts a channel message from a registered iframe on another origin in a built Storybook', () => {
      const contentWindow = registerStorybookIframe();
      createTransport('manager', { configType: 'PRODUCTION' });

      receiveFrom(contentWindow, EVIL_ORIGIN, { key: KEY, event: { type: 'someEvent', args: [] } });

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ type: 'someEvent' }));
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

    it('sends to a preview iframe with "*" in a built Storybook', () => {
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

      const transport = createTransport('manager', { configType: 'PRODUCTION' });
      transport.send(
        { type: 'someEvent', args: [], from: 'manager' },
        { target: 'storybook-preview-iframe' }
      );

      expect(postMessage).toHaveBeenCalledWith(expect.any(String), '*');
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

    describe('registered frames', () => {
      const SRC = `${OWN_ORIGIN}/iframe.html`;
      const A = 'storybook-instance-a';
      const B = 'storybook-instance-b';
      const createMessage = () => ({ key: KEY, event: { type: 'someEvent', args: [] } });

      const registerFrame = (
        id: string,
        { mode = 'live', src = SRC }: { mode?: PreviewFrameMode; src?: string } = {}
      ) => {
        const iframe = document.createElement('iframe');
        iframe.setAttribute('src', src);
        const postMessage = vi.fn<(data: string, origin: string) => void>();
        const contentWindow = { postMessage };
        Object.defineProperty(iframe, 'contentWindow', { value: contentWindow });
        const unregister = registerPreviewFrame(iframe, { id, kind: 'instance', mode });
        const listener = vi.fn<ChannelHandler>();
        subscribeToPreviewFrame(id, listener);
        return { contentWindow, postMessage, unregister, listener };
      };

      // A main-canvas frame as the transport finds it today, through the DOM.
      const renderUnregisteredFrame = () => {
        const iframe = document.createElement('iframe');
        iframe.setAttribute('data-is-storybook', 'true');
        iframe.setAttribute('data-is-loaded', 'true');
        iframe.id = 'storybook-preview-iframe';
        iframe.setAttribute('src', SRC);
        const postMessage = vi.fn<(data: string, origin: string) => void>();
        const contentWindow = { postMessage };
        Object.defineProperty(iframe, 'contentWindow', { value: contentWindow });
        vi.spyOn(document, 'querySelectorAll').mockReturnValue([iframe] as unknown as ReturnType<
          typeof document.querySelectorAll
        >);
        return { contentWindow, postMessage };
      };

      beforeEach(() => {
        // The registry lives on globalThis; stubbing its slot gives every test an empty one.
        vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
      });

      it('sends an addressed event to the one frame it names, of two with the same src', () => {
        const a = registerFrame(A);
        const b = registerFrame(B);
        const main = renderUnregisteredFrame();
        const transport = createTransport('manager');

        transport.send({ type: 'someEvent', args: [], from: 'manager' }, { target: B });

        expect(b.postMessage).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining('someEvent'),
          OWN_ORIGIN
        );
        expect(a.postMessage).not.toHaveBeenCalled();
        expect(main.postMessage).not.toHaveBeenCalled();
      });

      it('sends to a registered frame with "*" in a built Storybook', () => {
        const a = registerFrame(A);
        const transport = createTransport('manager', { configType: 'PRODUCTION' });

        transport.send({ type: 'someEvent', args: [], from: 'manager' }, { target: A });

        expect(a.postMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), '*');
      });

      it('skips a registered frame that is still on its initial about:blank document', () => {
        const a = registerFrame(A);
        Object.assign(a.contentWindow, { location: { href: 'about:blank' } });
        const main = renderUnregisteredFrame();
        const transport = createTransport('manager');

        transport.send({ type: 'someEvent', args: [], from: 'manager' }, { target: A });

        expect(a.postMessage).not.toHaveBeenCalled();
        expect(main.postMessage).not.toHaveBeenCalled();
      });

      it('does not send an event without a target to a registered frame', () => {
        const a = registerFrame(A);
        const main = renderUnregisteredFrame();
        const transport = createTransport('manager');

        transport.send({ type: 'someEvent', args: [], from: 'manager' });

        expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), OWN_ORIGIN);
        expect(a.postMessage).not.toHaveBeenCalled();
      });

      it('sends a target that is not a registered id to the unregistered frame', () => {
        const a = registerFrame(A);
        const main = renderUnregisteredFrame();
        const transport = createTransport('manager');

        transport.send(
          { type: 'someEvent', args: [], from: 'manager' },
          { target: 'storybook-preview-iframe' }
        );
        transport.send({ type: 'someEvent', args: [], from: 'manager' }, { target: 'unknown' });

        expect(main.postMessage).toHaveBeenCalledTimes(2);
        expect(a.postMessage).not.toHaveBeenCalled();
      });

      it('attributes a message to the frame that sent it, of two with the same src', () => {
        const a = registerFrame(A);
        const b = registerFrame(B);
        createTransport('manager');

        receiveFrom(b.contentWindow, OWN_ORIGIN, createMessage());

        expect(b.listener).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ type: 'someEvent', instanceId: B, source: SRC })
        );
        expect(a.listener).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
      });

      it('accepts a stringified message from a registered frame', () => {
        const a = registerFrame(A);
        createTransport('manager');

        receiveFrom(a.contentWindow, OWN_ORIGIN, JSON.stringify(createMessage()));

        expect(a.listener).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ type: 'someEvent', instanceId: A })
        );
      });

      it('does not deliver an instance message to the global handler', () => {
        const a = registerFrame(A);
        renderUnregisteredFrame();
        createTransport('manager');

        receiveFrom(a.contentWindow, OWN_ORIGIN, createMessage());

        expect(a.listener).toHaveBeenCalledTimes(1);
        expect(handler).not.toHaveBeenCalled();
      });

      it('ignores the instance id a frame claims in its own message', () => {
        const a = registerFrame(A);
        const b = registerFrame(B);
        createTransport('manager');

        receiveFrom(a.contentWindow, OWN_ORIGIN, {
          key: KEY,
          event: { type: 'someEvent', args: [], instanceId: B },
        });

        expect(a.listener).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ instanceId: A })
        );
        expect(b.listener).not.toHaveBeenCalled();
      });

      it('removes an instance id that an unregistered frame claims', () => {
        const a = registerFrame(A);
        const main = renderUnregisteredFrame();
        createTransport('manager');

        receiveFrom(main.contentWindow, OWN_ORIGIN, {
          key: KEY,
          event: { type: 'someEvent', args: [], instanceId: A },
        });

        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0][0]).not.toHaveProperty('instanceId');
        expect(a.listener).not.toHaveBeenCalled();
      });

      it('does not revive a symbol in a message from a registered frame', () => {
        const a = registerFrame(A);
        createTransport('manager');

        receiveFrom(
          a.contentWindow,
          OWN_ORIGIN,
          JSON.stringify({
            key: KEY,
            event: { type: 'someEvent', args: [{ $$typeof: '_gsymbol_react.element' }] },
          })
        );

        expect(a.listener).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ args: [{ $$typeof: '_gsymbol_react.element' }] })
        );
      });

      it('ignores a message from a registered frame that is not a channel message', () => {
        const a = registerFrame(A);
        createTransport('manager');

        receiveFrom(a.contentWindow, OWN_ORIGIN, { type: 'iframe.resize', width: 1, height: 1 });
        receiveFrom(a.contentWindow, OWN_ORIGIN, null);

        expect(a.listener).not.toHaveBeenCalled();
        expect(handler).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
      });

      it('drops a message from a muted frame without warning', () => {
        const a = registerFrame(A, { mode: 'muted' });
        createTransport('manager');

        receiveFrom(a.contentWindow, OWN_ORIGIN, createMessage());

        expect(a.listener).not.toHaveBeenCalled();
        expect(handler).not.toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalled();
      });

      it('keeps a frame muted and an instance scoped when insecureIframeMessaging is enabled', () => {
        vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
        const muted = registerFrame(A, { mode: 'muted' });
        const live = registerFrame(B);
        createTransport('manager');

        receiveFrom(muted.contentWindow, OWN_ORIGIN, createMessage());
        receiveFrom(live.contentWindow, EVIL_ORIGIN, createMessage());

        expect(muted.listener).not.toHaveBeenCalled();
        expect(live.listener).toHaveBeenCalledTimes(1);
        expect(handler).not.toHaveBeenCalled();
      });

      it('accepts an unregistered data-is-storybook frame', () => {
        const a = registerFrame(A);
        const main = renderUnregisteredFrame();
        createTransport('manager');

        receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());

        expect(handler).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ type: 'someEvent', source: SRC })
        );
        expect(handler.mock.calls[0][0]).not.toHaveProperty('instanceId');
        expect(a.listener).not.toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalled();
      });

      it('drops and warns on a message from a registered frame on an unexpected origin', () => {
        const a = registerFrame(A);
        createTransport('manager');

        receiveFrom(a.contentWindow, EVIL_ORIGIN, createMessage());

        expect(a.listener).not.toHaveBeenCalled();
        expect(handler).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(EVIL_ORIGIN));
      });

      it('accepts a registered frame on another origin in a built Storybook', () => {
        const a = registerFrame(A);
        createTransport('manager', { configType: 'PRODUCTION' });

        receiveFrom(a.contentWindow, EVIL_ORIGIN, createMessage());

        expect(a.listener).toHaveBeenCalledTimes(1);
        expect(handler).not.toHaveBeenCalled();
      });

      it('stops sending to a frame once it is unregistered', () => {
        const a = registerFrame(A);
        const main = renderUnregisteredFrame();
        const transport = createTransport('manager');
        const { channel } = connectInstance(A);

        a.unregister();
        channel.emit('someEvent');
        transport.send({ type: 'someEvent', args: [], from: 'manager' }, { target: A });

        expect(a.postMessage).not.toHaveBeenCalled();
        expect(main.postMessage).not.toHaveBeenCalled();
      });

      it('drops an event addressed to an unknown instance id instead of buffering it', async () => {
        const transport = createTransport('manager');

        const sent = transport.send(
          { type: 'someEvent', args: [], from: 'manager' },
          { target: 'storybook-instance-gone' }
        );
        await expect(sent).resolves.toBeNull();

        const main = renderUnregisteredFrame();
        transport.send({ type: 'otherEvent', args: [], from: 'manager' });

        expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining('otherEvent'),
          OWN_ORIGIN
        );
      });

      it('stops hearing a frame once it is unregistered, without warning', () => {
        const a = registerFrame(A);
        createTransport('manager');

        a.unregister();
        receiveFrom(a.contentWindow, OWN_ORIGIN, createMessage());

        expect(a.listener).not.toHaveBeenCalled();
        expect(handler).not.toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalled();
      });

      it('hears a registered frame on a preview page too', () => {
        const a = registerFrame(A);
        createTransport('preview');

        receiveFrom(a.contentWindow, OWN_ORIGIN, createMessage());

        expect(a.listener).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ type: 'someEvent', instanceId: A })
        );
        expect(handler).not.toHaveBeenCalled();
      });

      describe('instance channel', () => {
        it('emits to its own frame only and keeps the echo off the global handler', () => {
          const a = registerFrame(A);
          const b = registerFrame(B);
          const main = renderUnregisteredFrame();
          createTransport('manager');
          const { channel } = connectInstance(A);
          const echo = vi.fn();
          channel.on('updateStoryArgs', echo);

          channel.emit('updateStoryArgs', { storyId: 'a--b', updatedArgs: { label: 'A' } });

          expect(a.postMessage).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining('"label":"A"'),
            OWN_ORIGIN
          );
          expect(b.postMessage).not.toHaveBeenCalled();
          expect(main.postMessage).not.toHaveBeenCalled();
          expect(echo).toHaveBeenCalledTimes(1);
          expect(handler).not.toHaveBeenCalled();
        });

        it('hears its own frame only', () => {
          const a = registerFrame(A);
          const b = registerFrame(B);
          createTransport('manager');
          const { channel } = connectInstance(A);
          const listener = vi.fn();
          channel.on('storyArgsUpdated', listener);

          receiveFrom(b.contentWindow, OWN_ORIGIN, {
            key: KEY,
            event: { type: 'storyArgsUpdated', args: [{ args: { label: 'B' } }] },
          });
          receiveFrom(a.contentWindow, OWN_ORIGIN, {
            key: KEY,
            event: { type: 'storyArgsUpdated', args: [{ args: { label: 'A' } }] },
          });

          expect(listener).toHaveBeenCalledExactlyOnceWith({ args: { label: 'A' } });
        });
      });

      describe('events meant for every preview', () => {
        const SERVICE_SYNC_REQUEST = 'services:sync-request';
        const SERVICE_ENTRY = 'services:entry';
        const STORE_EVENT = 'UNIVERSAL_STORE:storybook/status';

        it.each([
          ['the inert state of the manager', 'managerInertAttributeChanged'],
          ['a service entry', SERVICE_ENTRY],
          ['a store event', STORE_EVENT],
          ['an addon event', 'my-addon/event'],
        ])('sends %s without a target to the main frame only', (_, type) => {
          const a = registerFrame(A);
          const muted = registerFrame(B, { mode: 'muted' });
          const main = renderUnregisteredFrame();
          const transport = createTransport('manager');

          transport.send({ type, args: [true], from: 'manager' });

          expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining(type),
            OWN_ORIGIN
          );
          expect(a.postMessage).not.toHaveBeenCalled();
          expect(muted.postMessage).not.toHaveBeenCalled();
        });

        it('broadcasts to live instances only, and not to the main frame', () => {
          const a = registerFrame(A);
          const muted = registerFrame(B, { mode: 'muted' });
          const main = renderUnregisteredFrame();
          createTransport('manager');

          broadcastToPreviewFrames('managerInertAttributeChanged', true);

          expect(a.postMessage).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining('managerInertAttributeChanged'),
            OWN_ORIGIN
          );
          expect(muted.postMessage).not.toHaveBeenCalled();
          expect(main.postMessage).not.toHaveBeenCalled();
          expect(handler).not.toHaveBeenCalled();
        });

        it.each([
          ['a service sync request', SERVICE_SYNC_REQUEST],
          ['a store event', STORE_EVENT],
        ])('keeps %s of an instance off the global handler', (_, type) => {
          const a = registerFrame(A);
          const muted = registerFrame(B, { mode: 'muted' });
          renderUnregisteredFrame();
          createTransport('manager');

          receiveFrom(a.contentWindow, OWN_ORIGIN, { key: KEY, event: { type, args: [{}] } });
          receiveFrom(muted.contentWindow, OWN_ORIGIN, { key: KEY, event: { type, args: [{}] } });

          expect(a.listener).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type, instanceId: A })
          );
          expect(muted.listener).not.toHaveBeenCalled();
          expect(handler).not.toHaveBeenCalled();
        });

        it.each([
          ['a service sync request', SERVICE_SYNC_REQUEST],
          ['a store event', STORE_EVENT],
        ])('does not flush the buffer for %s of an instance', (_, type) => {
          const a = registerFrame(A);
          const transport = createTransport('manager');
          transport.send({ type: 'bufferedEvent', args: [], from: 'manager' });
          const main = renderUnregisteredFrame();

          receiveFrom(a.contentWindow, OWN_ORIGIN, { key: KEY, event: { type, args: [{}] } });

          expect(main.postMessage).not.toHaveBeenCalled();
          expect(a.postMessage).not.toHaveBeenCalled();

          receiveFrom(main.contentWindow, OWN_ORIGIN, { key: KEY, event: { type, args: [{}] } });

          expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining('bufferedEvent'),
            OWN_ORIGIN
          );
          expect(a.postMessage).not.toHaveBeenCalled();
        });
      });
    });

    describe('registered canvas and ref frames', () => {
      const MAIN = 'storybook-preview-iframe';
      const REF = 'storybook-ref-docs';
      const SRC = `${OWN_ORIGIN}/iframe.html`;
      const REF_ORIGIN = 'https://ref.example.com';
      const REF_SRC = `${REF_ORIGIN}/sub/iframe.html?id=a--b&refId=docs`;
      const INSTANCE = 'storybook-instance-a';
      const createMessage = (refId?: string) => ({
        key: KEY,
        event: { type: 'someEvent', args: [] },
        ...(refId && { refId }),
      });
      const managerEvent = (type = 'someEvent') => ({ type, args: [], from: 'manager' });

      type FrameOptions = { src?: string; active?: boolean; loaded?: boolean; location?: object };

      const createCanvasFrame = (
        id: string,
        { src = SRC, active = true, loaded = true, location }: FrameOptions = {}
      ) => {
        const iframe = document.createElement('iframe');
        iframe.id = id;
        iframe.setAttribute('data-is-storybook', active ? 'true' : 'false');
        if (loaded) {
          iframe.setAttribute('data-is-loaded', 'true');
        }
        iframe.setAttribute('src', src);
        const postMessage = vi.fn<(data: string, origin: string) => void>();
        const contentWindow = { postMessage, ...(location && { location }) };
        Object.defineProperty(iframe, 'contentWindow', { value: contentWindow });
        const register = () =>
          registerPreviewFrame(iframe, { id, kind: id === MAIN ? 'main' : 'ref', mode: 'live' });
        return { iframe, contentWindow, postMessage, register };
      };

      const createRegisteredFrame = (id: string, options?: FrameOptions) => {
        const frame = createCanvasFrame(id, options);
        return { ...frame, unregister: frame.register() };
      };

      const createInstanceFrame = (id: string) => {
        const iframe = document.createElement('iframe');
        iframe.setAttribute('src', SRC);
        const postMessage = vi.fn<(data: string, origin: string) => void>();
        const contentWindow = { postMessage };
        Object.defineProperty(iframe, 'contentWindow', { value: contentWindow });
        registerPreviewFrame(iframe, { id, kind: 'instance', mode: 'live' });
        const listener = vi.fn<ChannelHandler>();
        subscribeToPreviewFrame(id, listener);
        return { iframe, contentWindow, postMessage, listener };
      };

      // The frames stay detached; the transport's DOM queries select among them.
      const renderFrames = (...frames: { iframe: HTMLIFrameElement }[]) => {
        vi.spyOn(document, 'querySelectorAll').mockImplementation(((selector: string) =>
          frames
            .map(({ iframe }) => iframe)
            .filter((iframe) =>
              iframe.matches(selector)
            )) as unknown as Document['querySelectorAll']);
      };

      beforeEach(() => {
        vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
      });

      describe('inbound', () => {
        it('hands an event of the main frame to the global handler, with the source of its src', () => {
          const main = createRegisteredFrame(MAIN, { src: '/iframe.html?id=a--b&viewMode=story' });
          renderFrames(main);
          createTransport('manager');

          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'someEvent', source: SRC })
          );
          expect(handler.mock.calls[0][0]).not.toHaveProperty('instanceId');
          expect(handler.mock.calls[0][0]).not.toHaveProperty('refId');
          expect(logger.warn).not.toHaveBeenCalled();
        });

        it('finds the main frame by its window when the DOM does not list it', () => {
          const main = createRegisteredFrame(MAIN);
          renderFrames();
          createTransport('manager');

          receiveFrom(main.contentWindow, OWN_ORIGIN, JSON.stringify(createMessage()));

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'someEvent', source: SRC })
          );
        });

        it('hands an event of a ref frame to the global handler, with the ref id of the message', () => {
          const main = createRegisteredFrame(MAIN, { active: false });
          const ref = createRegisteredFrame(REF, { src: REF_SRC });
          renderFrames(main, ref);
          createTransport('manager');

          receiveFrom(ref.contentWindow, REF_ORIGIN, createMessage('docs'));

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
              type: 'someEvent',
              refId: 'docs',
              source: `${REF_ORIGIN}/sub/iframe.html`,
            })
          );
          expect(handler.mock.calls[0][0]).not.toHaveProperty('instanceId');
        });

        it('gives an event of a ref frame the ref id of its record when the message lacks one', () => {
          const ref = createRegisteredFrame(REF, { src: REF_SRC });
          renderFrames(ref);
          createTransport('manager');

          receiveFrom(ref.contentWindow, REF_ORIGIN, createMessage());

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'someEvent', refId: 'docs' })
          );
        });

        it('gives an event of a ref frame the ref id of its record when the message states another', () => {
          const ref = createRegisteredFrame(REF, { src: REF_SRC });
          renderFrames(ref);
          createTransport('manager');

          receiveFrom(ref.contentWindow, REF_ORIGIN, createMessage('other'));

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'someEvent', refId: 'docs' })
          );
        });

        it('keeps the ref id a frame states when it is not a registered ref frame', () => {
          const ref = createCanvasFrame(REF, { src: REF_SRC });
          renderFrames(ref);
          createTransport('manager');

          receiveFrom(ref.contentWindow, REF_ORIGIN, createMessage('other'));

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'someEvent', refId: 'other' })
          );
        });

        it('removes an instance id that the main frame claims', () => {
          const main = createRegisteredFrame(MAIN);
          const instance = createInstanceFrame(INSTANCE);
          renderFrames(main);
          createTransport('manager');

          receiveFrom(main.contentWindow, OWN_ORIGIN, {
            key: KEY,
            event: { type: 'someEvent', args: [], instanceId: INSTANCE },
          });

          expect(handler).toHaveBeenCalledTimes(1);
          expect(handler.mock.calls[0][0]).not.toHaveProperty('instanceId');
          expect(instance.listener).not.toHaveBeenCalled();
        });

        it('attributes each of two frames on the same origin and path by its window', () => {
          const location = { origin: OWN_ORIGIN, pathname: '/iframe.html' };
          const main = createRegisteredFrame(MAIN, { location, active: false });
          const ref = createRegisteredFrame(REF, { location, src: `${SRC}?refId=docs` });
          renderFrames(main, ref);
          createTransport('manager');

          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());
          receiveFrom(ref.contentWindow, OWN_ORIGIN, createMessage());

          expect(handler).toHaveBeenCalledTimes(2);
          expect(handler).toHaveBeenCalledWith(expect.objectContaining({ source: SRC }));
          expect(logger.error).not.toHaveBeenCalled();
        });

        it('drops an event of the main frame from another origin, with the same warning', () => {
          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          createTransport('manager');

          receiveFrom(main.contentWindow, EVIL_ORIGIN, createMessage());
          receiveFrom(main.contentWindow, EVIL_ORIGIN, createMessage());

          expect(handler).not.toHaveBeenCalled();
          expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining(
              `from a registered preview iframe that is on origin "${EVIL_ORIGIN}" instead of "${OWN_ORIGIN}"`
            )
          );
        });

        it('drops an event of a ref frame from another origin than its src', () => {
          const ref = createRegisteredFrame(REF, { src: REF_SRC });
          renderFrames(ref);
          createTransport('manager');

          receiveFrom(ref.contentWindow, OWN_ORIGIN, createMessage('docs'));

          expect(handler).not.toHaveBeenCalled();
          expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining(`instead of "${REF_ORIGIN}"`)
          );
        });

        it('accepts the main frame on another origin when insecureIframeMessaging is enabled', () => {
          vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          createTransport('manager');

          receiveFrom(main.contentWindow, EVIL_ORIGIN, createMessage());

          expect(handler).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ source: SRC }));
          expect(logger.warn).not.toHaveBeenCalled();
        });

        it('accepts the main frame on another origin in a built Storybook', () => {
          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          createTransport('manager', { configType: 'PRODUCTION' });

          receiveFrom(main.contentWindow, EVIL_ORIGIN, createMessage());

          expect(handler).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ source: SRC }));
        });

        it('lets a subscriber of the main frame hear its events too', () => {
          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          createTransport('manager');
          const listener = vi.fn<ChannelHandler>();
          subscribeToPreviewFrame(MAIN, listener);

          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());

          expect(listener).toHaveBeenCalledExactlyOnceWith(handler.mock.calls[0][0]);
          expect(handler).toHaveBeenCalledTimes(1);
        });

        it('settles the play turn of the main frame without telling the global handler', () => {
          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          createTransport('manager');
          const turn = (type: string) => ({ key: KEY, event: { type, args: [{ token: 't1' }] } });

          receiveFrom(main.contentWindow, OWN_ORIGIN, turn('previewInstancePlayTurnRequested'));
          receiveFrom(main.contentWindow, OWN_ORIGIN, turn('previewInstancePlayTurnEnded'));

          expect(handler).not.toHaveBeenCalled();
          expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining('previewInstancePlayTurnGranted'),
            OWN_ORIGIN
          );
        });

        it('keeps an instance event off the global handler while a main frame is registered', () => {
          const main = createRegisteredFrame(MAIN);
          const instance = createInstanceFrame(INSTANCE);
          renderFrames(main);
          createTransport('manager');

          receiveFrom(instance.contentWindow, OWN_ORIGIN, createMessage());

          expect(instance.listener).toHaveBeenCalledTimes(1);
          expect(handler).not.toHaveBeenCalled();
        });

        it('treats a registered main frame as any other window on a preview page', () => {
          const main = createRegisteredFrame(MAIN, { src: REF_SRC });
          renderFrames(main);
          createTransport('preview');

          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());
          receiveFrom(main.contentWindow, EVIL_ORIGIN, createMessage());

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'someEvent', source: OWN_ORIGIN })
          );
        });

        it('treats a registered frame without data-is-storybook as an unknown window', () => {
          const main = createRegisteredFrame(MAIN);
          main.iframe.removeAttribute('data-is-storybook');
          renderFrames(main);
          createTransport('manager');

          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());

          expect(handler).not.toHaveBeenCalled();
          expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining('from a window that is not a registered preview iframe')
          );
        });

        it('hears an unregistered main frame through the DOM again, without retiring it', () => {
          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          createTransport('manager');

          main.unregister();
          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());

          expect(handler).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ type: 'someEvent', source: SRC })
          );
          expect(logger.warn).not.toHaveBeenCalled();
        });

        it('hears the older of two main frames through the DOM', () => {
          const older = createRegisteredFrame(MAIN, { src: `${OWN_ORIGIN}/older/iframe.html` });
          const newer = createRegisteredFrame(MAIN);
          renderFrames(older, newer);
          createTransport('manager');

          receiveFrom(older.contentWindow, OWN_ORIGIN, createMessage());
          receiveFrom(newer.contentWindow, OWN_ORIGIN, createMessage());

          expect(handler).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ source: `${OWN_ORIGIN}/older/iframe.html` })
          );
          expect(handler).toHaveBeenNthCalledWith(2, expect.objectContaining({ source: SRC }));
        });

        it('cannot tell two unregistered frames on the same origin and path apart', () => {
          const location = { origin: OWN_ORIGIN, pathname: '/iframe.html' };
          const main = createCanvasFrame(MAIN, { location, active: false });
          const ref = createCanvasFrame(REF, { location, src: `${SRC}?refId=docs` });
          renderFrames(main, ref);
          createTransport('manager');

          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());

          expect(handler).not.toHaveBeenCalled();
          expect(logger.error).toHaveBeenCalledWith('found multiple candidates for event source');
        });
      });

      describe('outbound', () => {
        it('sends an event addressed to the loaded main frame to it alone, also while it is hidden', () => {
          const main = createRegisteredFrame(MAIN, { active: false });
          const ref = createRegisteredFrame(REF, { src: REF_SRC });
          const instance = createInstanceFrame(INSTANCE);
          renderFrames(main, ref);
          const transport = createTransport('manager');

          transport.send(managerEvent(), { target: MAIN });

          expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining('someEvent'),
            OWN_ORIGIN
          );
          expect(ref.postMessage).not.toHaveBeenCalled();
          expect(instance.postMessage).not.toHaveBeenCalled();
        });

        it('sends an event addressed to a loaded ref frame to it alone', () => {
          const main = createRegisteredFrame(MAIN);
          const ref = createRegisteredFrame(REF, { src: REF_SRC, active: false });
          renderFrames(main, ref);
          const transport = createTransport('manager');

          transport.send(managerEvent(), { target: REF });

          expect(ref.postMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), REF_ORIGIN);
          expect(main.postMessage).not.toHaveBeenCalled();
        });

        it('sends an event addressed to a main frame that has not loaded to the active frame', () => {
          const main = createRegisteredFrame(MAIN, { active: false, loaded: false });
          const ref = createRegisteredFrame(REF, { src: REF_SRC });
          renderFrames(main, ref);
          const transport = createTransport('manager');

          transport.send(managerEvent(), { target: MAIN });

          expect(ref.postMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), REF_ORIGIN);
          expect(main.postMessage).not.toHaveBeenCalled();
        });

        it('sends an event addressed to an unknown target to the active frame', () => {
          const main = createRegisteredFrame(MAIN, { active: false });
          const ref = createRegisteredFrame(REF, { src: REF_SRC });
          const instance = createInstanceFrame(INSTANCE);
          renderFrames(main, ref);
          const transport = createTransport('manager');

          transport.send(managerEvent(), { target: 'docs' });

          expect(ref.postMessage).toHaveBeenCalledTimes(1);
          expect(main.postMessage).not.toHaveBeenCalled();
          expect(instance.postMessage).not.toHaveBeenCalled();
        });

        it('sends an event without a target to the active frame and never to an instance', () => {
          const main = createRegisteredFrame(MAIN);
          const ref = createRegisteredFrame(REF, { src: REF_SRC, active: false });
          const instance = createInstanceFrame(INSTANCE);
          renderFrames(main, ref);
          const transport = createTransport('manager');

          transport.send(managerEvent());

          expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), OWN_ORIGIN);
          expect(ref.postMessage).not.toHaveBeenCalled();
          expect(instance.postMessage).not.toHaveBeenCalled();
        });

        it('sends nothing to the main frame through an instance channel on its id', () => {
          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          createTransport('manager');
          const { channel } = connectInstance(MAIN);

          channel.emit('someEvent');

          expect(main.postMessage).not.toHaveBeenCalled();
          expect(handler).not.toHaveBeenCalled();
        });

        it('buffers until a main frame appears, then sends in order', async () => {
          renderFrames();
          const transport = createTransport('manager');
          const first = transport.send(managerEvent('firstEvent'), { target: MAIN });
          const instance = createInstanceFrame(INSTANCE);

          const main = createRegisteredFrame(MAIN);
          renderFrames(main);
          transport.send(managerEvent('secondEvent'));

          await expect(first).resolves.toBeNull();
          expect(main.postMessage).toHaveBeenCalledTimes(2);
          expect(main.postMessage.mock.calls[0][0]).toContain('firstEvent');
          expect(main.postMessage.mock.calls[1][0]).toContain('secondEvent');
          expect(instance.postMessage).not.toHaveBeenCalled();
        });

        it('flushes the buffer on the first event of the main frame, not on one of an instance', () => {
          renderFrames();
          const transport = createTransport('manager');
          transport.send(managerEvent('bufferedEvent'));
          const main = createRegisteredFrame(MAIN);
          const instance = createInstanceFrame(INSTANCE);
          renderFrames(main);

          receiveFrom(instance.contentWindow, OWN_ORIGIN, createMessage());

          expect(main.postMessage).not.toHaveBeenCalled();

          receiveFrom(main.contentWindow, OWN_ORIGIN, createMessage());

          expect(main.postMessage).toHaveBeenCalledExactlyOnceWith(
            expect.stringContaining('bufferedEvent'),
            OWN_ORIGIN
          );
          expect(instance.postMessage).not.toHaveBeenCalled();
          expect(handler).toHaveBeenCalledTimes(1);
        });
      });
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
