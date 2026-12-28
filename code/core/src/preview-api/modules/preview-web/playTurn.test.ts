import { describe, expect, it, vi } from 'vitest';

import { EventEmitter } from 'events';

import {
  PLAY_TURN_ENDED,
  PLAY_TURN_GRANTED,
  PLAY_TURN_REQUESTED,
} from '../../../shared/constants/preview-instance.ts';
import { listenForPlayTurns, takePlayTurn } from './playTurn.ts';

const STORY_ID = 'component-one--a';

const createChannel = () => {
  const emitter = new EventEmitter();
  const channel = {
    on: emitter.on.bind(emitter),
    off: emitter.off.bind(emitter),
    emit: vi.fn(emitter.emit.bind(emitter)),
  };
  const sent = () => channel.emit.mock.calls.map(([type, payload]) => [type, payload]);
  const tokens = () =>
    channel.emit.mock.calls
      .filter(([type]) => type === PLAY_TURN_REQUESTED)
      .map(([, payload]) => payload.token);
  const grant = (token: unknown) => emitter.emit(PLAY_TURN_GRANTED, { token });
  return { emitter, channel, sent, tokens, grant };
};

const take = (channel: ReturnType<typeof createChannel>['channel'], storyId = STORY_ID) => {
  const controller = new AbortController();
  const resolved = vi.fn<(end: () => void) => void>();
  const turn = takePlayTurn(channel, storyId, controller.signal);
  turn.then(resolved);
  return { controller, resolved, turn };
};

const setup = () => {
  const created = createChannel();
  const taken = take(created.channel);
  const [token] = created.tokens();
  return { ...created, ...taken, token };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('takePlayTurn', () => {
  it('asks for the turn with a token and waits until that token is granted', async () => {
    const { grant, resolved, turn, sent, token } = setup();
    await settle();

    expect(token).toEqual(expect.any(String));
    expect(sent()).toEqual([[PLAY_TURN_REQUESTED, { storyId: STORY_ID, token }]]);
    expect(resolved).not.toHaveBeenCalled();

    grant(token);

    await expect(turn).resolves.toBeTypeOf('function');
  });

  it('asks with another token every time', () => {
    const { channel, tokens } = createChannel();

    take(channel);
    take(channel);

    const [first, second] = tokens();
    expect(second).not.toBe(first);
  });

  it('ends the turn once, however often it is asked to', async () => {
    const { grant, turn, sent, token } = setup();
    grant(token);
    const end = await turn;

    end();
    end();

    expect(sent()).toEqual([
      [PLAY_TURN_REQUESTED, { storyId: STORY_ID, token }],
      [PLAY_TURN_ENDED, { storyId: STORY_ID, token }],
    ]);
  });

  it('keeps waiting when a turn is granted that it did not ask for', async () => {
    const { emitter, grant, resolved, sent, token } = setup();

    emitter.emit(PLAY_TURN_GRANTED);
    emitter.emit(PLAY_TURN_GRANTED, {});
    emitter.emit(PLAY_TURN_GRANTED, { token: { toString: () => token } });
    await settle();

    expect(resolved).not.toHaveBeenCalled();
    expect(sent()).toHaveLength(1);

    grant(token);
    await settle();

    expect(resolved).toHaveBeenCalledTimes(1);
  });

  it('gives back a turn that no request of this document waits for', async () => {
    const { grant, resolved, sent, token } = setup();

    grant('of-another-document');
    await settle();

    expect(resolved).not.toHaveBeenCalled();
    expect(sent()).toEqual([
      [PLAY_TURN_REQUESTED, { storyId: STORY_ID, token }],
      [PLAY_TURN_ENDED, { token: 'of-another-document' }],
    ]);
  });

  it('gives back a turn that is granted before it asked for any', () => {
    const { channel, grant, sent } = createChannel();

    listenForPlayTurns(channel);
    listenForPlayTurns(channel);
    grant('of-the-document-before');

    expect(sent()).toEqual([[PLAY_TURN_ENDED, { token: 'of-the-document-before' }]]);
  });

  it('stops waiting and gives the turn up when the render is aborted', async () => {
    const { controller, turn, sent, token } = setup();

    controller.abort();
    const end = await turn;
    end();

    expect(sent()).toEqual([
      [PLAY_TURN_REQUESTED, { storyId: STORY_ID, token }],
      [PLAY_TURN_ENDED, { storyId: STORY_ID, token }],
    ]);
  });

  it('gives a turn back at once when it is granted after the render was aborted', async () => {
    const { controller, grant, turn, sent, token } = setup();
    controller.abort();
    await turn;

    grant(token);

    expect(sent().slice(2)).toEqual([[PLAY_TURN_ENDED, { token }]]);
  });

  it('does not take the turn that was granted to an earlier request', async () => {
    const { channel, grant, sent, tokens } = createChannel();
    const first = take(channel);
    first.controller.abort();
    const second = take(channel);
    const [firstToken, secondToken] = tokens();
    channel.emit.mockClear();

    grant(firstToken);
    await settle();

    expect(second.resolved).not.toHaveBeenCalled();
    expect(sent()).toEqual([[PLAY_TURN_ENDED, { token: firstToken }]]);

    grant(secondToken);
    await settle();

    expect(second.resolved).toHaveBeenCalledTimes(1);
  });

  it('keeps its turn when it is granted a second time', async () => {
    const { grant, turn, sent, token } = setup();
    grant(token);
    await turn;

    grant(token);

    expect(sent().filter(([type]) => type === PLAY_TURN_ENDED)).toEqual([]);
  });

  it('hears a grant after the listeners of the channel were removed', async () => {
    const { channel, emitter, grant, tokens } = createChannel();
    take(channel).controller.abort();
    emitter.removeAllListeners();
    const { resolved } = take(channel);

    grant(tokens()[1]);
    await settle();

    expect(resolved).toHaveBeenCalledTimes(1);
    expect(emitter.listenerCount(PLAY_TURN_GRANTED)).toBe(1);
  });

  it('asks for nothing when the render is aborted already', async () => {
    const { channel } = createChannel();
    const controller = new AbortController();
    controller.abort();

    const end = await takePlayTurn(channel, STORY_ID, controller.signal);
    end();

    expect(channel.emit).not.toHaveBeenCalled();
  });

  it('keeps a turn that was granted when the render is aborted afterwards', async () => {
    const { controller, grant, turn, sent, token } = setup();
    grant(token);
    const end = await turn;

    controller.abort();
    expect(sent()).toHaveLength(1);

    end();
    expect(sent()).toHaveLength(2);
  });
});
