import { logger } from 'storybook/internal/client-logger';
import { SET_GLOBALS } from 'storybook/internal/core-events';

import {
  PLAY_TURN_ENDED,
  PLAY_TURN_GRANTED,
  PLAY_TURN_REQUESTED,
  PREVIEW_INSTANCE_ID_PREFIX,
  getPlayTurnToken,
} from '../../shared/constants/preview-instance.ts';
import type { PlayTurnToken } from '../../shared/constants/preview-instance.ts';
import { Channel } from '../main.ts';
import type { ChannelEvent, ChannelHandler } from '../types.ts';

export type PreviewFrameKind = 'main' | 'ref' | 'instance';
export type PreviewFrameMode = 'live' | 'muted';

export interface PreviewFrameRecord {
  readonly id: string;
  readonly element: HTMLIFrameElement;
  readonly kind: PreviewFrameKind;
  readonly mode: PreviewFrameMode;
  readonly refId?: string;
}

export type PreviewFrameInit = Pick<PreviewFrameRecord, 'id' | 'kind' | 'mode' | 'refId'>;

export type PreviewFrameSender = (
  record: PreviewFrameRecord,
  event: ChannelEvent,
  options?: unknown
) => void;

export interface InstanceChannel {
  channel: Channel;
  dispose: () => void;
}

/** The realm's one registry. Its state is closed over, so only these functions reach it. */
interface FrameRegistry {
  createId: () => string;
  register: (element: HTMLIFrameElement, init: PreviewFrameInit) => () => void;
  unregister: (id: string) => void;
  get: (id: string) => PreviewFrameRecord | undefined;
  list: () => PreviewFrameRecord[];
  getByWindow: (source: unknown) => PreviewFrameRecord | undefined;
  isRetiredWindow: (source: unknown) => boolean;
  subscribe: (id: string, handler: ChannelHandler) => () => void;
  deliver: (id: string, event: ChannelEvent, message: object) => void;
  setSender: (sender: PreviewFrameSender | undefined) => void;
  hasSender: () => boolean;
  send: (id: string, event: ChannelEvent, options?: unknown) => void;
  broadcast: (event: ChannelEvent) => void;
}

export const MAIN_FRAME_ID = 'storybook-preview-iframe';
export const REF_FRAME_ID_PREFIX = 'storybook-ref-';

/** How long one preview instance may keep the play turn while others wait. */
export const PLAY_TURN_LIMIT_MS = 10_000;

/** How many requests for the play turn one frame can have waiting. */
export const PLAY_TURN_WAITING_LIMIT = 8;

const REGISTRY_SYMBOL = Symbol.for('storybook.channels.preview-frames');
const INSTANCE_ID_PREFIX = PREVIEW_INSTANCE_ID_PREFIX;

export function isPreviewFrameId(id: unknown): id is string {
  return typeof id === 'string' && id.startsWith(INSTANCE_ID_PREFIX);
}

/** Events that settle whose turn it is to play. They never reach the global channel. */
export const isPlayTurnEvent = (type: unknown): boolean =>
  type === PLAY_TURN_REQUESTED || type === PLAY_TURN_ENDED;

/** A scoped frame talks to its own subscribers only, never to the global channel. */
export const isScopedPreviewFrame = (record: PreviewFrameRecord): boolean =>
  record.kind === 'instance';

const getCanvasFrameProblem = (
  element: HTMLIFrameElement,
  { id, kind, mode }: PreviewFrameInit
): string | undefined => {
  if (kind === 'main' && id !== MAIN_FRAME_ID) {
    return `the main preview frame must have the id "${MAIN_FRAME_ID}"`;
  }
  if (kind === 'ref' && (!id.startsWith(REF_FRAME_ID_PREFIX) || id === REF_FRAME_ID_PREFIX)) {
    return `the id of a ref frame must start with "${REF_FRAME_ID_PREFIX}"`;
  }
  if (element.id !== id) {
    return `the iframe has the id "${element.id}"`;
  }
  if (mode !== 'live') {
    return `its mode must be "live"`;
  }
  return undefined;
};

interface PlayTurn {
  id: string;
  readonly token: PlayTurnToken;
}

interface PlayTurns {
  request: (id: string, token: PlayTurnToken) => void;
  end: (id: string, token: PlayTurnToken) => void;
  release: (id: string) => void;
  move: (from: string, to: string) => void;
  /** Grants the turn of a frame again: a document that does not know it gives it back. */
  confirm: (id: string) => void;
  /** Grants the next turn if none is played, for when a frame can be told again. */
  resume: () => void;
}

// One preview instance of the page plays at a time; `grant` returns false when it cannot be told.
function createPlayTurns(grant: (id: string, token: PlayTurnToken) => boolean): PlayTurns {
  const waiting: PlayTurn[] = [];
  let playing: PlayTurn | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const isTurn = (turn: PlayTurn | undefined, id: string, token: PlayTurnToken) =>
    turn?.id === id && turn.token === token;

  const finish = (turn: PlayTurn | undefined) => {
    if (turn && playing === turn) {
      clearTimeout(limit);
      playing = undefined;
      next();
    }
  };

  // A request that cannot be granted now keeps its place.
  function next() {
    for (let index = 0; playing === undefined && index < waiting.length; index += 1) {
      const turn = waiting[index];
      if (grant(turn.id, turn.token)) {
        waiting.splice(index, 1);
        playing = turn;
        limit = setTimeout(() => finish(turn), PLAY_TURN_LIMIT_MS);
      }
    }
  }

  const stopWaiting = (isGone: (turn: PlayTurn) => boolean) => {
    for (let index = waiting.length - 1; index >= 0; index -= 1) {
      if (isGone(waiting[index])) {
        waiting.splice(index, 1);
      }
    }
  };

  const confirm = (id: string) => {
    if (playing?.id === id) {
      grant(id, playing.token);
    }
  };

  return {
    request: (id, token) => {
      confirm(id);
      if (isTurn(playing, id, token) || waiting.some((turn) => isTurn(turn, id, token))) {
        return;
      }
      const ofFrame = waiting.filter((turn) => turn.id === id);
      if (ofFrame.length >= PLAY_TURN_WAITING_LIMIT) {
        waiting.splice(waiting.indexOf(ofFrame[0]), 1);
      }
      waiting.push({ id, token });
      next();
    },
    end: (id, token) => {
      stopWaiting((turn) => isTurn(turn, id, token));
      if (isTurn(playing, id, token)) {
        finish(playing);
      }
    },
    release: (id) => {
      stopWaiting((turn) => turn.id === id);
      if (playing?.id === id) {
        finish(playing);
      }
    },
    // The document goes on under its new id: what it plays and waits for stays as it is.
    move: (from, to) => {
      [playing, ...waiting].forEach((turn) => {
        if (turn?.id === from) {
          turn.id = to;
        }
      });
    },
    confirm,
    resume: next,
  };
}

function createRegistry(): FrameRegistry {
  const records = new Map<string, PreviewFrameRecord>();
  const handlers = new Map<string, Set<ChannelHandler>>();
  const retiredWindows = new WeakSet<object>();
  const deliveredMessages = new WeakSet<object>();
  let sender: PreviewFrameSender | undefined;
  let lastId = 0;

  const playTurns = createPlayTurns((id, token) => {
    const record = records.get(id);
    if (!record || !sender) {
      return false;
    }
    sender(record, { type: PLAY_TURN_GRANTED, args: [{ token }], from: 'manager' });
    return true;
  });

  const retire = (record: PreviewFrameRecord) => {
    const { contentWindow } = record.element;
    if (contentWindow) {
      retiredWindows.add(contentWindow);
    }
  };

  const unregister = (id: string) => {
    const record = records.get(id);
    if (record) {
      if (isScopedPreviewFrame(record)) {
        retire(record);
      }
      records.delete(id);
      playTurns.release(id);
    }
  };

  return Object.freeze<FrameRegistry>({
    createId: () => {
      lastId += 1;
      return `${INSTANCE_ID_PREFIX}${lastId}`;
    },
    register: (element, init) => {
      const { id, kind, mode } = init;
      let record: PreviewFrameRecord;

      if (kind === 'instance') {
        if (!isPreviewFrameId(id)) {
          throw new Error(
            `A preview frame id must start with "${INSTANCE_ID_PREFIX}", got "${id}"`
          );
        }
        if (element.hasAttribute('data-is-storybook')) {
          throw new Error(
            'An iframe with data-is-storybook cannot be registered as a preview frame'
          );
        }

        const replaced = records.get(id);
        if (replaced && replaced.element !== element) {
          retire(replaced);
        }
        record = Object.freeze({
          id,
          element,
          kind,
          mode,
          ...(init.refId && { refId: init.refId }),
        });
      } else {
        const problem = getCanvasFrameProblem(element, init);
        if (problem) {
          logger.warn(`Did not register "${id}" as a ${kind} preview frame: ${problem}`);
          return () => {};
        }
        record = Object.freeze({
          id,
          element,
          kind,
          mode,
          ...(kind === 'ref' && { refId: init.refId ?? id.slice(REF_FRAME_ID_PREFIX.length) }),
        });
      }

      // The turns of an id belong to the document of the iframe that had it.
      if (records.has(id) && records.get(id)?.element !== element) {
        playTurns.release(id);
      }
      // An element has one record: registering it under another id moves it, window and all.
      for (const [otherId, other] of records) {
        if (other.element === element && otherId !== id) {
          records.delete(otherId);
          playTurns.move(otherId, id);
        }
      }
      records.set(id, record);

      return () => {
        if (records.get(id) === record) {
          unregister(id);
        }
      };
    },
    unregister,
    get: (id) => records.get(id),
    list: () => Array.from(records.values()),
    getByWindow: (source) => {
      if (!source) {
        return undefined;
      }
      for (const record of records.values()) {
        if (record.element.contentWindow === source) {
          return record;
        }
      }
      return undefined;
    },
    isRetiredWindow: (source) =>
      typeof source === 'object' && source !== null && retiredWindows.has(source),
    subscribe: (id, handler) => {
      if (!isPreviewFrameId(id) && id !== MAIN_FRAME_ID) {
        return () => {};
      }
      const subscribed = handlers.get(id) ?? new Set();
      handlers.set(id, subscribed);
      subscribed.add(handler);

      return () => {
        subscribed.delete(handler);
        if (!subscribed.size && handlers.get(id) === subscribed) {
          handlers.delete(id);
        }
      };
    },
    deliver: (id, event, message) => {
      if (deliveredMessages.has(message)) {
        return;
      }
      deliveredMessages.add(message);
      if (isPlayTurnEvent(event.type)) {
        const token = getPlayTurnToken(Array.isArray(event.args) ? event.args[0] : undefined);
        // What a frame sends is untrusted: an event that names no turn is dropped.
        if (token === undefined) {
          return;
        }
        if (event.type === PLAY_TURN_REQUESTED) {
          playTurns.request(id, token);
        } else {
          playTurns.end(id, token);
        }
      } else if (event.type === SET_GLOBALS) {
        // A preview sends this when it boots, and also later: only a new document gives the turn back.
        playTurns.confirm(id);
      }
      Array.from(handlers.get(id) ?? []).forEach((handler) => handler(event));
    },
    setSender: (next) => {
      sender = next;
      playTurns.resume();
    },
    hasSender: () => !!sender,
    send: (id, event, options) => {
      const record = records.get(id);
      if (record && isScopedPreviewFrame(record)) {
        sender?.(record, event, options);
      }
    },
    broadcast: (event) => {
      Array.from(records.values())
        .filter((record) => isScopedPreviewFrame(record) && record.mode === 'live')
        .forEach((record) => sender?.(record, event));
    },
  });
}

// One registry per realm: the first copy of this module to run installs it, later copies use it.
function getRegistry(): FrameRegistry {
  const registryGlobal = globalThis as { [key: symbol]: FrameRegistry | undefined };

  registryGlobal[REGISTRY_SYMBOL] ??= createRegistry();

  return registryGlobal[REGISTRY_SYMBOL];
}

export function createPreviewFrameId(): string {
  return getRegistry().createId();
}

export function registerPreviewFrame(
  element: HTMLIFrameElement,
  init: PreviewFrameInit
): () => void {
  return getRegistry().register(element, init);
}

export function unregisterPreviewFrame(id: string): void {
  getRegistry().unregister(id);
}

export function getPreviewFrame(id: string): PreviewFrameRecord | undefined {
  return getRegistry().get(id);
}

export function listPreviewFrames(): PreviewFrameRecord[] {
  return getRegistry().list();
}

export function getPreviewFrameByWindow(source: unknown): PreviewFrameRecord | undefined {
  return getRegistry().getByWindow(source);
}

export function isRetiredPreviewFrameWindow(source: unknown): boolean {
  return getRegistry().isRetiredWindow(source);
}

/**
 * Hears what one frame sends: a preview instance by its id, or the main preview by `MAIN_FRAME_ID`,
 * whose events reach the global channel as well.
 */
export function subscribeToPreviewFrame(id: string, handler: ChannelHandler): () => void {
  return getRegistry().subscribe(id, handler);
}

// `message` is the MessageEvent: each one is delivered once, however many transports hear it.
export function deliverToPreviewFrame(id: string, event: ChannelEvent, message: object): void {
  getRegistry().deliver(id, event, message);
}

export function setPreviewFrameSender(sender: PreviewFrameSender | undefined): void {
  getRegistry().setSender(sender);
}

/** Whether a transport is installed that sends to preview instances. */
export function hasPreviewFrameSender(): boolean {
  return getRegistry().hasSender();
}

export function sendToPreviewFrame(id: string, event: ChannelEvent, options?: unknown): void {
  getRegistry().send(id, event, options);
}

/** Sends an event to every live preview instance. The main preview and refs are not among them. */
export function broadcastToPreviewFrames(type: string, ...args: unknown[]): void {
  getRegistry().broadcast({ type, args, from: 'manager' });
}

export function createInstanceChannel(id: string): InstanceChannel {
  let unsubscribe: (() => void) | undefined;
  let disposed = false;

  const channel = new Channel({
    transport: {
      send: (event, options) => {
        if (!disposed) {
          sendToPreviewFrame(id, event, options);
        }
      },
      setHandler: (handler) => {
        unsubscribe?.();
        unsubscribe =
          disposed || !isPreviewFrameId(id) ? undefined : subscribeToPreviewFrame(id, handler);
      },
    },
  });

  return {
    channel,
    dispose: () => {
      disposed = true;
      unsubscribe?.();
      unsubscribe = undefined;
    },
  };
}
