/// <reference path="../../typings.d.ts" />
import { logger, pretty } from 'storybook/internal/client-logger';
import * as EVENTS from 'storybook/internal/core-events';

import { isJSON, parse, stringify } from 'telejson';
import invariant from 'tiny-invariant';

import { InvalidChannelPageError } from '../../preview-errors.ts';
import { LOOPBACK_HOSTNAMES, matchesHostname } from '../../shared/utils/local-hosts.ts';
import type {
  BufferedEvent,
  ChannelEvent,
  ChannelHandler,
  ChannelTransport,
  Config,
} from '../types.ts';
import { getEventSourceUrl } from './getEventSourceUrl.ts';

const { document, location } = globalThis;

export const KEY = 'storybook-channel';

const CHANNEL_OPTIONS = globalThis.CHANNEL_OPTIONS || {};

const defaultEventOptions = { maxDepth: 25 };

interface FrameTarget {
  contentWindow: Window;
  targetOrigin: string;
}

const getReferrerOrigin = (): string | null => {
  try {
    const origin = document?.referrer && new URL(document.referrer).origin;
    return origin && origin !== 'null' ? origin : null;
  } catch {
    return null;
  }
};

// A frame still on its initial about:blank document has no listener yet. It also shares our origin,
// so the browser rejects a message addressed to the preview's origin and logs an error.
const isOnInitialBlankDocument = (frame: Window): boolean => {
  try {
    return frame.location.href === 'about:blank';
  } catch {
    return false;
  }
};

// The frame of this page a message was posted from. `event.source` is set by the browser and cannot
// be forged.
const findSenderFrame = (rawEvent: MessageEvent): HTMLIFrameElement | undefined =>
  rawEvent.source
    ? Array.from(document.querySelectorAll('iframe')).find(
        (frame) => frame.contentWindow === rawEvent.source
      )
    : undefined;

/**
 * The id of the frame the manager draws a composed Storybook's preview in starts with this. The
 * channel knows a composed Storybook by it, so the manager names its frames with it.
 */
export const REF_FRAME_ID_PREFIX = 'storybook-ref-';

// Only a dev-mode preview is wired to a dev server on the developer's machine, so only there is the
// embedding manager's origin restricted. A built preview is static and may be composed by any host,
// and a page served from an opaque origin (e.g. file://) has no origin to check against.
const getOriginValidator = (): ((origin: string) => boolean) | null => {
  const own = location?.origin;
  if (globalThis.CONFIG_TYPE !== 'DEVELOPMENT' || !own || own === 'null') {
    return null;
  }
  return (origin) => {
    if (origin === own) {
      return true;
    }
    try {
      return matchesHostname(new URL(origin).hostname, LOOPBACK_HOSTNAMES);
    } catch {
      return false;
    }
  };
};

// TODO: we should export a method for opening child windows here and keep track of em.
// that way we can send postMessage to child windows as well, not just iframe
// https://stackoverflow.com/questions/6340160/how-to-get-the-references-of-all-already-opened-child-windows

export class PostMessageTransport implements ChannelTransport {
  private buffer: BufferedEvent[];

  private handler?: ChannelHandler;

  private connected = false;

  private readonly originValidator: ((origin: string) => boolean) | null;

  private readonly insecureIframeMessaging: boolean;

  private readonly pinsTargetOrigin: boolean;

  private readonly rejectedOrigins = new Set<string>();

  constructor(private readonly config: Config) {
    this.buffer = [];
    this.originValidator = getOriginValidator();
    this.insecureIframeMessaging = globalThis.INSECURE_IFRAME_MESSAGING === true;
    // A built preview may be composed by any host, so it addresses its messages to any origin.
    this.pinsTargetOrigin =
      globalThis.CONFIG_TYPE === 'DEVELOPMENT' && !this.insecureIframeMessaging;

    if (typeof globalThis.addEventListener === 'function') {
      globalThis.addEventListener('message', this.handleEvent.bind(this), false);
    }

    // Check whether the config.page parameter has a valid value
    if (config.page !== 'manager' && config.page !== 'preview') {
      throw new InvalidChannelPageError({ page: config.page });
    }
  }

  setHandler(handler: ChannelHandler): void {
    this.handler = (...args) => {
      handler.apply(this, args);

      if (!this.connected && this.getLocalFrame().length) {
        this.flush();
        this.connected = true;
      }
    };
  }

  /**
   * Sends `event` to the associated window. If the window does not yet exist the event will be
   * stored in a buffer and sent when the window exists.
   *
   * @param event
   */
  send(event: ChannelEvent, options?: any): Promise<any> {
    const {
      target,

      // telejson options
      allowRegExp,
      allowSymbol,
      allowDate,
      allowError,
      allowUndefined,
      maxDepth,
      space,
    } = options || {};

    const eventOptions = Object.fromEntries(
      Object.entries({
        allowRegExp,
        allowSymbol,
        allowDate,
        allowError,
        allowUndefined,
        maxDepth,
        space,
      }).filter(([k, v]) => typeof v !== 'undefined')
    );

    const stringifyOptions = {
      ...defaultEventOptions,
      ...CHANNEL_OPTIONS,
      ...eventOptions,
    };

    const frames = this.getFrames(target);

    const query = new URLSearchParams(location?.search || '');

    const data = stringify(
      {
        key: KEY,
        event,
        // An older manager that composes this preview knows it by this.
        refId: query.get('refId'),
      },
      stringifyOptions
    );

    if (!frames.length) {
      return new Promise((resolve, reject) => {
        this.buffer.push({ event, resolve, reject });
      });
    }
    if (this.buffer.length) {
      this.flush();
    }

    frames.forEach(({ contentWindow, targetOrigin }) => {
      if (this.config.page === 'manager' && isOnInitialBlankDocument(contentWindow)) {
        return;
      }
      try {
        contentWindow.postMessage(data, targetOrigin);
      } catch (e) {
        logger.error('sending over postmessage fail');
      }
    });

    return Promise.resolve(null);
  }

  private flush(): void {
    const { buffer } = this;
    this.buffer = [];
    buffer.forEach((item) => {
      this.send(item.event).then(item.resolve).catch(item.reject);
    });
  }

  private getFrames(target?: string): FrameTarget[] {
    // Manager implementation.
    if (this.config.page === 'manager') {
      const nodes: HTMLIFrameElement[] = Array.from(
        document.querySelectorAll('iframe[data-is-storybook][data-is-loaded]')
      );

      const list = nodes.flatMap((e) => {
        try {
          if (!!e.contentWindow && e.dataset.isStorybook !== undefined && e.id === target) {
            return [
              { contentWindow: e.contentWindow, targetOrigin: this.getIframeTargetOrigin(e) },
            ];
          }
          return [];
        } catch (er) {
          return [];
        }
      });

      return list?.length ? list : this.getCurrentFrames();
    }

    // Preview implementation.
    if (globalThis.parent && globalThis.parent !== globalThis.self) {
      return [{ contentWindow: globalThis.parent, targetOrigin: this.getManagerTargetOrigin() }];
    }

    return [];
  }

  private getCurrentFrames(): FrameTarget[] {
    // Manager implementation.
    if (this.config.page === 'manager') {
      const list: HTMLIFrameElement[] = Array.from(
        document.querySelectorAll('[data-is-storybook="true"]')
      );
      return list.flatMap((e) =>
        e.contentWindow
          ? [{ contentWindow: e.contentWindow, targetOrigin: this.getIframeTargetOrigin(e) }]
          : []
      );
    }

    // Preview implementation.
    if (globalThis.parent) {
      return [{ contentWindow: globalThis.parent, targetOrigin: this.getManagerTargetOrigin() }];
    }

    return [];
  }

  // The origin a preview iframe must be on to get and send channel messages, or '*'. Story code, or
  // a page that frames the manager, can take the frame to any page. A built Storybook holds a composed Storybook's frame to no
  // origin, as its URL may redirect to another one.
  private getIframeTargetOrigin(element: HTMLIFrameElement): string {
    if (
      this.insecureIframeMessaging ||
      (globalThis.CONFIG_TYPE !== 'DEVELOPMENT' && element.id.startsWith(REF_FRAME_ID_PREFIX))
    ) {
      return '*';
    }
    try {
      // As the browser resolved it, also against a `<base>`.
      const { origin } = new URL(element.src);
      if (origin !== 'null') {
        return origin;
      }
    } catch {
      // fall through
    }
    return location?.origin && location.origin !== 'null' ? location.origin : '*';
  }

  // In composition the manager lives on a different origin than this preview; the referrer
  // identifies which host embedded it.
  private getManagerTargetOrigin(): string {
    if (!this.pinsTargetOrigin) {
      return '*';
    }
    const referrerOrigin = getReferrerOrigin();

    if (this.originValidator) {
      const isAllowedReferrer = referrerOrigin !== null && this.originValidator(referrerOrigin);
      // A foreign embedder never receives messages addressed to this preview's own origin.
      return isAllowedReferrer ? referrerOrigin : location.origin;
    }

    return referrerOrigin ?? '*';
  }

  private getLocalFrame(): Window[] {
    // Manager implementation.
    if (this.config.page === 'manager') {
      const list: HTMLIFrameElement[] = Array.from(
        document.querySelectorAll('#storybook-preview-iframe')
      );
      return list.flatMap((e) => (e.contentWindow ? [e.contentWindow] : []));
    }

    // Preview implementation.
    if (globalThis.parent) {
      return [globalThis.parent];
    }

    return [];
  }

  private isAllowedSender(rawEvent: MessageEvent): boolean {
    if (this.insecureIframeMessaging) {
      return true;
    }

    if (this.config.page === 'manager') {
      return this.isAllowedToContactManager(rawEvent);
    } else if (this.config.page === 'preview') {
      return this.isAllowedToContactPreview(rawEvent);
    }

    return false;
  }

  // A preview only accepts messages from the window that frames it, the manager or the host that
  // composes it, and from a frame of its own on its own origin: a story a docs page draws in a frame
  // of its own (`inline: false`). Not on an opaque origin, which every opaque page has. Another
  // window that holds the preview, such as a page that opened it or the top of a page that frames
  // the manager, could otherwise drive the preview: pick its story, or set args that the address
  // only takes when they are safe. A dev-mode preview also checks the framing window's origin: its
  // own or a local host. A built preview, or one served from an opaque origin, may be framed by any
  // host.
  private isAllowedToContactPreview(rawEvent: MessageEvent): boolean {
    if (
      rawEvent.source !== globalThis.self &&
      (rawEvent.source as Window | null)?.parent === globalThis.self &&
      rawEvent.origin !== 'null' &&
      rawEvent.origin === globalThis.location?.origin
    ) {
      return true;
    }
    if (globalThis.parent === globalThis.self || rawEvent.source !== globalThis.parent) {
      this.warnOnceAboutRejectedSender(
        rawEvent,
        `Ignored Storybook channel message from a window that does not frame this preview ` +
          `(origin "${rawEvent.origin}"). A preview only accepts channel messages from the window ` +
          `that frames it and from its own frames on its origin. To accept messages from any ` +
          `window, set "security.insecureIframeMessaging" to true in the main config of the ` +
          `Storybook serving this preview.`
      );
      return false;
    }
    if (!this.originValidator || this.originValidator(rawEvent.origin)) {
      return true;
    }
    this.warnOnceAboutRejectedSender(
      rawEvent,
      `Ignored Storybook channel message from unexpected origin "${rawEvent.origin}". ` +
        `While it runs in dev mode, this preview only accepts messages from local hosts and its own origin. ` +
        `To accept messages from any origin, set "security.insecureIframeMessaging" to true ` +
        `in the main config of the Storybook serving this preview.`
    );
    return false;
  }

  // A channel message reaches the manager only from a preview iframe it rendered itself: the local
  // preview or a composed ref. `event.source` is set by the browser and cannot be forged, but it
  // survives navigation, so the message must also come from the origin the iframe was given, except
  // from a composed Storybook's frame in a built Storybook.
  private isAllowedToContactManager(rawEvent: MessageEvent): boolean {
    const senderFrame = findSenderFrame(rawEvent);
    if (senderFrame?.hasAttribute('data-is-storybook')) {
      const expectedOrigin = this.getIframeTargetOrigin(senderFrame);
      if (expectedOrigin === '*' || expectedOrigin === rawEvent.origin) {
        return true;
      }
      this.warnOnceAboutRejectedSender(
        rawEvent,
        `Ignored Storybook channel message from a registered preview iframe that is on origin ` +
          `"${rawEvent.origin}" instead of "${expectedOrigin}". The manager only accepts channel ` +
          `messages from the origin its preview iframe was given, and in dev mode each composed ` +
          `Storybook's, so a page the iframe navigated to cannot send them. To accept messages from ` +
          `any origin, set "security.insecureIframeMessaging" to true.`
      );
      return false;
    }
    // Review thumbnails are previews the manager renders without listening to them.
    if (!senderFrame?.hasAttribute('data-is-storybook-thumbnail')) {
      this.warnOnceAboutRejectedSender(
        rawEvent,
        `Ignored Storybook channel message from a window that is not a registered preview iframe ` +
          `(origin "${rawEvent.origin}"). The manager only accepts channel messages from its own ` +
          `preview and composed Storybook iframes, never from a page that embeds it. ` +
          `To accept messages from any window, set "security.insecureIframeMessaging" to true.`
      );
    }
    return false;
  }

  private warnOnceAboutRejectedSender(rawEvent: MessageEvent, message: string): void {
    const looksLikeChannelMessage =
      typeof rawEvent.data === 'string' ? rawEvent.data.includes(KEY) : rawEvent.data?.key === KEY;
    if (looksLikeChannelMessage && !this.rejectedOrigins.has(rawEvent.origin)) {
      this.rejectedOrigins.add(rawEvent.origin);
      logger.warn(message);
    }
  }

  private handleEvent(rawEvent: MessageEvent): void {
    try {
      if (!this.isAllowedSender(rawEvent)) {
        return;
      }

      const { data } = rawEvent;
      const { key, event } =
        typeof data === 'string' && isJSON(data) ? parse(data, CHANNEL_OPTIONS) : data;

      if (key === KEY) {
        const pageString =
          this.config.page === 'manager'
            ? `<span style="color: #37D5D3; background: black"> manager </span>`
            : `<span style="color: #1EA7FD; background: black"> preview </span>`;

        const eventString = Object.values(EVENTS).includes(event.type)
          ? `<span style="color: #FF4785">${event.type}</span>`
          : `<span style="color: #FFAE00">${event.type}</span>`;

        // The manager knows a composed Storybook by the frame it posts from, not by what it says.
        // A preview hears no composed Storybook: a `refId` in the manager's address is not one.
        const frameId = this.config.page === 'manager' ? (findSenderFrame(rawEvent)?.id ?? '') : '';
        delete event.refId;
        if (frameId.startsWith(REF_FRAME_ID_PREFIX)) {
          event.refId = frameId.slice(REF_FRAME_ID_PREFIX.length);
        }

        event.source =
          this.config.page === 'preview'
            ? rawEvent.origin
            : getEventSourceUrl(rawEvent, event.refId);

        if (!event.source) {
          pretty.error(
            `${pageString} received ${eventString} but was unable to determine the source of the event`
          );

          return;
        }
        const message = `${pageString} received ${eventString} (${data.length})`;
        pretty.debug(
          location.origin !== event.source
            ? message
            : `${message} <span style="color: gray">(on ${location.origin} from ${event.source})</span>`,
          ...event.args
        );

        invariant(this.handler, 'ChannelHandler should be set');

        // Preview channel bootstraps after the iframe document loads. When the preview sends its
        // first postMessage (e.g. open-service sync-request), flush any outbound events that
        // were buffered while the iframe was not yet a postMessage target.
        if (this.config.page === 'manager' && this.buffer.length) {
          this.flush();
        }

        this.handler(event);
      }
    } catch (error) {
      logger.error(error);
    }
  }
}
