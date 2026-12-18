import { describe, expect, it } from 'vitest';

import type { ChannelEvent } from 'storybook/internal/channels';
import {
  CURRENT_STORY_WAS_SET,
  DOCS_PREPARED,
  DOCS_RENDERED,
  GLOBALS_UPDATED,
  SELECT_STORY,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_CHANGED,
  STORY_FINISHED,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
} from 'storybook/internal/core-events';

import { FACTS_LOG_LIMIT, createFrameFacts, isSameState } from './frameFacts.ts';

const SOURCE = 'http://localhost:6006/iframe.html';
const STORY = 'button--primary';
const OTHER = 'button--secondary';
const CALL = 'storybook/instrumenter/call';
const SYNC = 'storybook/instrumenter/sync';
const ACTION = 'storybook/actions/action-event';
const SNIPPET = 'storybook/docs/snippet-rendered';

const event = (type: string, payload?: unknown): ChannelEvent =>
  ({
    type,
    args: [payload],
    from: 'preview',
    source: SOURCE,
    instanceId: 'storybook-instance-1',
  }) as ChannelEvent;

const phase = (newPhase: string, storyId = STORY) =>
  event(STORY_RENDER_PHASE_CHANGED, { storyId, newPhase });

const prepared = (storyId = STORY, args: object = { label: 'Button' }) =>
  event(STORY_PREPARED, {
    id: storyId,
    parameters: {},
    argTypes: {},
    initialArgs: { label: 'Button' },
    args,
  });

const boot = (storyId = STORY) => [
  event(SET_GLOBALS, { globals: { theme: 'light' }, globalTypes: { theme: { name: 'Theme' } } }),
  event(CURRENT_STORY_WAS_SET, { storyId, viewMode: 'story' }),
  phase('preparing', storyId),
  prepared(storyId),
  event(GLOBALS_UPDATED, { userGlobals: { theme: 'light' }, globals: { theme: 'light' } }),
];

const render = (storyId = STORY) => [
  phase('loading', storyId),
  phase('rendering', storyId),
  phase('completed', storyId),
  event(STORY_RENDERED, storyId),
  phase('finished', storyId),
  event(STORY_FINISHED, { storyId, status: 'success' }),
];

const play = (storyId = STORY) => [
  phase('loading', storyId),
  phase('rendering', storyId),
  phase('playing', storyId),
  event(CALL, { id: 'call-1', storyId }),
  event(SYNC, { storyId, logItems: [{ callId: 'call-1' }] }),
  phase('played', storyId),
  phase('completed', storyId),
  event(STORY_RENDERED, storyId),
  phase('finished', storyId),
];

const track = (events: ChannelEvent[]) => {
  const facts = createFrameFacts();
  events.forEach(facts.record);
  return facts;
};

const types = (events: ChannelEvent[] | undefined) => events?.map(({ type }) => type);

describe('isSameState', () => {
  it.each([
    [{ theme: 'dark' }, { theme: 'dark', vision: undefined }],
    [{ backgrounds: { grid: false } }, { backgrounds: { grid: false, value: undefined } }],
    [{ onClick: () => {} }, { onClick: () => {} }],
    [{ items: [{ label: 'a', hint: undefined }] }, { items: [{ label: 'a' }] }],
    [undefined, {}],
  ])('takes %o and %o for the same', (a, b) => {
    expect(isSameState(a, b)).toBe(true);
  });

  it.each([
    [{ theme: 'dark' }, { theme: 'light' }],
    [{ theme: 'dark' }, {}],
    [{ theme: null }, {}],
    [{ onClick: () => {} }, { onClick: 'click' }],
    [{ items: [1, 2] }, { items: [1] }],
  ])('tells %o and %o apart', (a, b) => {
    expect(isSameState(a, b)).toBe(false);
  });
});

describe('createFrameFacts', () => {
  it('waits for the last overlapping pass before handing a frame to the canvas', () => {
    const facts = track([
      ...boot(),
      phase('loading'),
      phase('rendering'),
      phase('completing'),
      phase('loading'),
      phase('rendering'),
      phase('completing'),
      phase('completed'),
      phase('afterEach'),
      phase('finished'),
    ]);

    expect(facts.isIdle()).toBe(false);
    [phase('completed'), phase('afterEach'), phase('finished')].forEach(facts.record);
    expect(facts.isIdle()).toBe(true);
  });

  it('knows nothing of a frame that said nothing', () => {
    const facts = createFrameFacts();

    expect(facts.get()).toEqual({ connected: false, documents: 0, overflowed: false });
    expect(facts.isIdle()).toBe(false);
    expect(facts.getReplay('boot')).toBeUndefined();
    expect(facts.getAnnouncement()).toBeUndefined();
  });

  it('cannot replay the previous story after a selection without an ID', () => {
    const facts = track([...boot(), ...render()]);
    expect(facts.canReplay()).toBe(true);
    facts.record(event(CURRENT_STORY_WAS_SET, { viewMode: 'story' }));
    expect(facts.canReplay()).toBe(false);
    expect(facts.getReplay('navigate')).toBeUndefined();
  });

  it('tells what the document shows once its story rendered', () => {
    const facts = track([...boot(), ...render()]);

    expect(facts.get()).toEqual({
      connected: true,
      documents: 1,
      shows: { storyId: STORY, viewMode: 'story' },
      phase: 'finished',
      args: { label: 'Button' },
      initialArgs: { label: 'Button' },
      userGlobals: { theme: 'light' },
      overflowed: false,
    });
    expect(facts.isIdle()).toBe(true);
  });

  it('blocks canvas adoption if a rerender finishes during play', () => {
    const facts = track([
      ...boot(),
      phase('loading'),
      phase('rendering'),
      event('previewInstancePlayTurnRequested', { storyId: STORY, token: 't1' }),
      phase('playing'),
      ...render(),
    ]);

    expect(facts.isIdle()).toBe(false);
  });

  it('is not idle while the story renders', () => {
    const facts = track([...boot(), phase('loading'), phase('rendering')]);

    expect(facts.isIdle()).toBe(false);
  });

  it('follows the args and the globals the document reports', () => {
    const facts = track([
      ...boot(),
      ...render(),
      event(STORY_ARGS_UPDATED, { storyId: STORY, args: { label: 'Edited' } }),
      event(GLOBALS_UPDATED, { userGlobals: { theme: 'dark' }, globals: { theme: 'dark' } }),
    ]);

    expect(facts.get()).toMatchObject({
      args: { label: 'Edited' },
      userGlobals: { theme: 'dark' },
    });
  });

  it('takes the globals of a preview that does not tell the user globals apart', () => {
    const facts = track([...boot(), event(GLOBALS_UPDATED, { globals: { theme: 'dark' } })]);

    expect(facts.get().userGlobals).toEqual({ theme: 'dark' });
  });

  it('forgets everything about a document that was replaced', () => {
    const facts = track([...boot(), ...render(), boot()[0]]);

    expect(facts.get()).toEqual({
      connected: true,
      documents: 2,
      userGlobals: { theme: 'light' },
      overflowed: false,
    });
    expect(facts.getReplay('boot')).toBeUndefined();
  });

  describe('a frame whose document can be read', () => {
    const announce = (theme = 'light') =>
      event(SET_GLOBALS, { globals: { theme }, globalTypes: { theme: { name: 'Theme' } } });

    it('keeps what the document shows when its preview announces itself again', () => {
      const document = {};
      const facts = createFrameFacts({ getDocument: () => document });
      [...boot(), ...render()].forEach(facts.record);

      [announce('dark'), phase('preparing'), prepared(), ...render()].forEach(facts.record);

      expect(facts.get()).toMatchObject({
        documents: 1,
        shows: { storyId: STORY, viewMode: 'story' },
        userGlobals: { theme: 'dark' },
      });
      expect(facts.isIdle()).toBe(true);
      expect(types(facts.getReplay('boot'))?.slice(0, 2)).toEqual([
        CURRENT_STORY_WAS_SET,
        STORY_PREPARED,
      ]);
      expect(facts.getAnnouncement()?.args).toEqual([
        { globals: { theme: 'dark' }, globalTypes: { theme: { name: 'Theme' } } },
      ]);
    });

    it('forgets everything when another document announces itself', () => {
      let document = {};
      const facts = createFrameFacts({ getDocument: () => document });
      [...boot(), ...render()].forEach(facts.record);

      document = {};
      facts.record(announce());

      expect(facts.get()).toMatchObject({ documents: 2 });
      expect(facts.get().shows).toBeUndefined();
    });

    it('tells when the frame holds another document than the one that announced itself', () => {
      let document = {};
      const facts = createFrameFacts({ getDocument: () => document });
      [...boot(), ...render()].forEach(facts.record);
      expect(facts.isCurrentDocument()).toBe(true);

      document = {};

      expect(facts.isCurrentDocument()).toBe(false);
    });

    it('takes every announcement for a new document while the document cannot be read', () => {
      const facts = createFrameFacts({ getDocument: () => undefined });
      [...boot(), ...render(), announce()].forEach(facts.record);

      expect(facts.get()).toMatchObject({ documents: 2 });
      expect(facts.isCurrentDocument()).toBe(true);
    });
  });

  it('lists the other stories whose args were edited in the document', () => {
    const facts = track([
      ...boot(),
      ...render(),
      event(STORY_ARGS_UPDATED, { storyId: STORY, args: { label: 'Edited' } }),
      event(CURRENT_STORY_WAS_SET, { storyId: OTHER, viewMode: 'story' }),
      prepared(OTHER),
    ]);

    expect(facts.getEditedStories()).toEqual([STORY]);
  });

  it('gives what the document said when it prepared a story, until another document comes', () => {
    const facts = track([
      ...boot(),
      event(CURRENT_STORY_WAS_SET, { storyId: OTHER, viewMode: 'story' }),
      prepared(OTHER),
      event(DOCS_PREPARED, { id: 'button--docs', parameters: {} }),
    ]);

    expect(facts.getPrepared(STORY)).toEqual(prepared(STORY).args[0]);
    expect(facts.getPrepared(OTHER)).toEqual(prepared(OTHER).args[0]);
    expect(facts.getPrepared('button--docs')).toBeUndefined();

    facts.record(event(SET_GLOBALS, { globals: {} }));

    expect(facts.getPrepared(STORY)).toBeUndefined();
  });

  describe('getReplay', () => {
    it('repeats a boot as the document would announce a selection it loaded with', () => {
      const facts = track([...boot(), ...render()]);

      const replay = facts.getReplay('boot');

      expect(types(replay)).toEqual([
        CURRENT_STORY_WAS_SET,
        STORY_PREPARED,
        STORY_ARGS_UPDATED,
        GLOBALS_UPDATED,
        STORY_RENDER_PHASE_CHANGED,
        ...types(render())!,
      ]);
      expect(replay?.[0].args).toEqual([{ storyId: STORY, viewMode: 'story' }]);
      expect(replay?.every((item) => (item as { source?: string }).source === SOURCE)).toBe(true);
      expect(replay?.some((item) => 'instanceId' in item)).toBe(false);
    });

    it('adds the change of story for a navigation', () => {
      const facts = track([...boot(), ...render()]);

      expect(types(facts.getReplay('navigate'))?.slice(0, 3)).toEqual([
        CURRENT_STORY_WAS_SET,
        STORY_CHANGED,
        STORY_PREPARED,
      ]);
    });

    it('repeats the args the story has now', () => {
      const facts = track([
        ...boot(),
        ...render(),
        event(STORY_ARGS_UPDATED, { storyId: STORY, args: { label: 'Edited' } }),
      ]);

      const replay = facts.getReplay('boot');
      const updated = replay?.find(({ type }) => type === STORY_ARGS_UPDATED);
      const [preparedPayload] = replay?.find(({ type }) => type === STORY_PREPARED)?.args ?? [];

      expect(updated?.args).toEqual([{ storyId: STORY, args: { label: 'Edited' } }]);
      expect(preparedPayload).toMatchObject({
        id: STORY,
        initialArgs: { label: 'Button' },
        args: { label: 'Edited' },
      });
    });

    it('announces the document with the globals it has now, when asked to', () => {
      const facts = track([
        ...boot(),
        ...render(),
        event(GLOBALS_UPDATED, { userGlobals: { theme: 'dark' }, globals: { theme: 'dark' } }),
      ]);

      expect(facts.getAnnouncement()).toMatchObject({
        type: SET_GLOBALS,
        args: [{ globals: { theme: 'dark' }, globalTypes: { theme: { name: 'Theme' } } }],
      });
    });

    it('keeps the last play and the last render, and drops the renders between', () => {
      const facts = track([...boot(), ...play(), ...render(), ...render()]);

      const replay = types(facts.getReplay('boot'))!;

      expect(replay.filter((type) => type === CALL || type === SYNC)).toEqual([CALL, SYNC]);
      expect(replay.filter((type) => type === STORY_RENDERED)).toHaveLength(2);
    });

    it('drops an earlier play when the story plays again', () => {
      const facts = track([...boot(), ...play(), ...play()]);

      const replay = types(facts.getReplay('boot'))!;

      expect(replay.filter((type) => type === CALL)).toHaveLength(1);
      expect(replay.filter((type) => type === STORY_RENDERED)).toHaveLength(1);
    });

    it('starts over when the document shows another story', () => {
      const facts = track([
        ...boot(),
        ...play(),
        event(CURRENT_STORY_WAS_SET, { storyId: OTHER, viewMode: 'story' }),
        phase('preparing', OTHER),
        prepared(OTHER),
        ...render(OTHER),
      ]);

      const replay = facts.getReplay('navigate')!;

      expect(types(replay)).not.toContain(CALL);
      expect(replay[0].args).toEqual([{ storyId: OTHER, viewMode: 'story' }]);
    });

    it('does not repeat what a story asked of the manager, nor its actions', () => {
      const facts = track([
        ...boot(),
        ...render(),
        event(SELECT_STORY, { storyId: OTHER }),
        event(ACTION, { id: 'action-1' }),
      ]);

      const replay = types(facts.getReplay('boot'));

      expect(replay).not.toContain(SELECT_STORY);
      expect(replay).not.toContain(ACTION);
    });

    it('ends with the last source snippet of the shown story', () => {
      const snippet = (id: string, source: string) => event(SNIPPET, { id, source, args: {} });
      const facts = track([
        ...boot(OTHER),
        snippet(OTHER, '<Other />'),
        ...render(OTHER),
        event(CURRENT_STORY_WAS_SET, { storyId: STORY, viewMode: 'story' }),
        phase('preparing'),
        prepared(),
        snippet(STORY, '<Button />'),
        ...render(),
        snippet(STORY, '<Button label="Edited" />'),
      ]);

      const replay = facts.getReplay('navigate') ?? [];

      expect(replay.filter(({ type }) => type === SNIPPET)).toHaveLength(1);
      expect(replay.at(-1)).toMatchObject({
        type: SNIPPET,
        args: [{ id: STORY, source: '<Button label="Edited" />', args: {} }],
      });
      expect(replay.at(-1)).not.toHaveProperty('instanceId');
    });

    it('describes a docs entry', () => {
      const facts = track([
        boot()[0],
        event(CURRENT_STORY_WAS_SET, { storyId: 'button--docs', viewMode: 'docs' }),
        event(DOCS_PREPARED, { id: 'button--docs', parameters: {} }),
        event(DOCS_RENDERED, 'button--docs'),
      ]);

      expect(facts.isIdle()).toBe(true);
      expect(types(facts.getReplay('boot'))).toEqual([
        CURRENT_STORY_WAS_SET,
        DOCS_PREPARED,
        DOCS_RENDERED,
      ]);
    });

    it('gives nothing for a story that sent more than it keeps', () => {
      const facts = track([...boot(), phase('loading')]);
      Array.from({ length: FACTS_LOG_LIMIT }).forEach(() => facts.record(event(CALL, {})));

      expect(facts.get().overflowed).toBe(true);
      expect(facts.canReplay()).toBe(false);
      expect(facts.getReplay('boot')).toBeUndefined();
    });

    it('can repeat again once the story renders anew after it sent too much', () => {
      const facts = track([...boot(), phase('loading')]);
      Array.from({ length: FACTS_LOG_LIMIT }).forEach(() => facts.record(event(CALL, {})));

      [phase('preparing'), ...render()].forEach(facts.record);

      expect(facts.get().overflowed).toBe(false);
      expect(facts.canReplay()).toBe(true);
      expect(facts.getReplay('boot')).toBeDefined();
    });
  });
});
