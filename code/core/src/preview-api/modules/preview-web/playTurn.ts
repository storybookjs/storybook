import type { Channel } from 'storybook/internal/channels';
import type { StoryId } from 'storybook/internal/types';

import {
  PLAY_TURN_ENDED,
  PLAY_TURN_GRANTED,
  PLAY_TURN_REQUESTED,
  getPlayTurnToken,
} from '../../../shared/constants/preview-instance.ts';
import type { PlayTurnToken } from '../../../shared/constants/preview-instance.ts';

type TurnChannel = Pick<Channel, 'on' | 'off' | 'emit'>;

interface Requests {
  /** The requests that wait, each with what to do once it is granted. */
  waiting: Map<PlayTurnToken, () => void>;
  holding: Set<PlayTurnToken>;
  onGranted: (payload: unknown) => void;
}

// Tokens start with what differs per document, so a reload cannot repeat one of the old document.
const documentKey = Math.random().toString(36).slice(2, 10);
let lastRequest = 0;

const requestsByChannel = new WeakMap<TurnChannel, Requests>();

const getRequests = (channel: TurnChannel): Requests => {
  let requests = requestsByChannel.get(channel);
  if (!requests) {
    const waiting: Requests['waiting'] = new Map();
    const holding: Requests['holding'] = new Set();
    requests = {
      waiting,
      holding,
      onGranted: (payload) => {
        const token = getPlayTurnToken(payload);
        if (token === undefined || holding.has(token)) {
          return;
        }
        const take = waiting.get(token);
        if (take) {
          take();
        } else {
          // Nothing here waits for this turn: give it back, so the next frame can play.
          channel.emit(PLAY_TURN_ENDED, { token });
        }
      },
    };
    requestsByChannel.set(channel, requests);
  }
  // Listens once, also after the listeners of the channel were removed.
  channel.off(PLAY_TURN_GRANTED, requests.onGranted);
  channel.on(PLAY_TURN_GRANTED, requests.onGranted);
  return requests;
};

/** Lets a document that just booted give back a turn that was granted to the one before it. */
export function listenForPlayTurns(channel: TurnChannel): void {
  getRequests(channel);
}

/**
 * A page has one focused element, so play functions of previews that share a page take turns.
 * Resolves once the manager grants the turn of this request, or the render is aborted, with the
 * function that ends the turn.
 */
export function takePlayTurn(
  channel: TurnChannel,
  storyId: StoryId,
  signal: AbortSignal
): Promise<() => void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(() => {});
      return;
    }

    const { waiting, holding } = getRequests(channel);
    lastRequest += 1;
    const token = `${documentKey}-${lastRequest}`;
    let ended = false;

    const end = () => {
      if (ended) {
        return;
      }
      ended = true;
      waiting.delete(token);
      holding.delete(token);
      signal.removeEventListener('abort', onAbort);
      channel.emit(PLAY_TURN_ENDED, { storyId, token });
    };
    function onAbort() {
      end();
      resolve(end);
    }

    waiting.set(token, () => {
      waiting.delete(token);
      holding.add(token);
      signal.removeEventListener('abort', onAbort);
      resolve(end);
    });
    signal.addEventListener('abort', onAbort);
    channel.emit(PLAY_TURN_REQUESTED, { storyId, token });
  });
}
