import { getChannel } from 'storybook/internal/channels';

import type { Combo } from 'storybook/manager-api';
import { fn, within } from 'storybook/test';

import { hasPreviewFrameSender } from '../../../channels/postmessage/frames.ts';
import { PostMessageTransport } from '../../../channels/postmessage/index.ts';

// Each story provides only the manager methods its panels and frames can call.
export function mockManager(
  api: Partial<Record<keyof Combo['api'], unknown>>,
  state: Partial<Combo['state']> = {}
): Combo {
  return { api, state } as Combo;
}

export const onGlobalChannel = fn().mockName('global channel');

// Story tests have no channel transport of their own. A running Storybook has the preview's.
export function ensureTransport() {
  if (!hasPreviewFrameSender()) {
    new PostMessageTransport({ page: 'manager' }).setHandler((event) =>
      onGlobalChannel(event.type)
    );
  }
}

export function watchGlobalChannel(events: string[]) {
  onGlobalChannel.mockClear();
  ensureTransport();
  const channel = getChannel();
  const listeners = events.map((type) => [type, () => onGlobalChannel(type)] as const);
  listeners.forEach(([type, listener]) => channel?.on(type, listener));
  return () => listeners.forEach(([type, listener]) => channel?.off(type, listener));
}

export const getInstanceFrame = (canvas: HTMLElement, name: string) =>
  within(canvas).getByTestId(`instance-${name}`).querySelector('iframe') as HTMLIFrameElement;

export const realPreviewHref = (id: string, args?: string) =>
  `iframe.html?id=${id}&viewMode=story${args ? `&args=${args}` : ''}`;

// A stand-in preview document. URL options: `hold=<ms>` keeps renders in their rendering phase,
// `legacy=1` acts as an older preview (no user globals, unselect or play turns), `play=<ms>` adds
// a play function, `deaf=<event>` ignores that event, `steps=<n>` adds a play of n steppable
// calls, and `only=<story>` keeps play functions to that story.
const SCRIPT = `(() => {
  const KEY = 'storybook-channel';
  const INITIAL_ARGS = { children: 'Button', size: 'medium' };
  const INITIAL_GLOBALS = { theme: 'light', locale: 'en' };

  const parseParam = (value) =>
    Object.fromEntries(
      (value ?? '')
        .split(';')
        .filter(Boolean)
        .map((pair) => [pair.slice(0, pair.indexOf(':')), pair.slice(pair.indexOf(':') + 1)])
    );

  const params = new URLSearchParams(window.location.hash.slice(1));
  const hold = Number(params.get('hold') ?? 0);
  const steps = Number(params.get('steps') ?? 0);
  const play = Number(params.get('play') ?? 0) || (steps ? 1 : 0);
  const deaf = params.get('deaf');
  const only = params.get('only');
  const isLegacy = params.get('legacy') === '1';
  const urlGlobals = Object.entries(parseParam(params.get('globals'))).filter(
    ([key]) => !isLegacy || key in INITIAL_GLOBALS
  );
  const userGlobals = { ...INITIAL_GLOBALS, ...Object.fromEntries(urlGlobals) };
  const argsByStory = {};
  let current;
  let mounts = 0;
  let renders = 0;
  let held;
  let startPlay;
  let turn;
  let turns = 0;
  let clicks = 0;
  // How many calls the paused play has made, while the debugger steps through it.
  let stepped;
  // Gives up the turn it has or waits for, as a preview does when a render is replaced.
  const endTurn = () => {
    if (turn !== undefined) {
      emit('previewInstancePlayTurnEnded', { token: turn });
      turn = undefined;
    }
    startPlay = undefined;
  };

  const emit = (type, ...args) =>
    window.parent.postMessage({ key: KEY, event: { type, args, from: 'preview' } }, '*');
  const phase = (storyId, newPhase) =>
    emit('storyRenderPhaseChanged', { storyId, newPhase });
  const load = (storyId) => {
    argsByStory[storyId] ??= { ...INITIAL_ARGS };
    return argsByStory[storyId];
  };

  const finish = (storyId) => {
    pending = undefined;
    if (!isLegacy) {
      phase(storyId, 'completing');
    }
    phase(storyId, 'completed');
    emit('storyRendered', storyId);
    if (!isLegacy) {
      phase(storyId, 'afterEach');
      phase(storyId, 'finished');
      emit('storyFinished', { storyId, status: 'success', reporters: [] });
    }
  };

  let pending;

  const isStep = (index) => params.has('nested') && index === 0;
  const callId = (storyId, index) => storyId + ' [' + index + '] ' + (isStep(index) ? 'step' : 'click');
  const ancestors = (storyId, index) => params.has('nested') && index ? [callId(storyId, 0)] : [];
  const sync = (storyId, done, isPaused) =>
    emit('storybook/instrumenter/sync', {
      storyId,
      logItems: Array.from({ length: steps }, (_, index) => ({
        callId: callId(storyId, index),
        status: index < done ? 'done' : 'waiting',
        ancestors: ancestors(storyId, index),
      })),
      controlStates: {
        detached: false,
        start: !isPaused || done > 0,
        back: !isPaused || done > 0,
        goto: true,
        next: isPaused,
        end: isPaused,
      },
      pausedAt: isPaused ? callId(storyId, done) : undefined,
    });
  const endPlay = (storyId) => {
    stepped = undefined;
    if (steps) {
      sync(storyId, steps, false);
    }
    document.getElementById('storybook-root').dataset.playEnded = String(
      performance.timeOrigin + performance.now()
    );
    phase(storyId, 'played');
    endTurn();
    finish(storyId);
  };

  const render = (storyId) => {
    renders += 1;
    // A render that is replaced ends, as every render of a preview does.
    if (pending) {
      clearTimeout(held);
      endTurn();
      phase(pending, 'aborted');
    }
    pending = storyId;
    phase(storyId, 'loading');
    phase(storyId, 'rendering');
    const root = document.getElementById('storybook-root');
    root.dataset.story = storyId;
    root.dataset.args = JSON.stringify(argsByStory[storyId]);
    root.dataset.globals = JSON.stringify(userGlobals);
    root.dataset.mounts = String(mounts);
    root.dataset.renders = String(renders);
    root.textContent = storyId + ': ' + String(argsByStory[storyId].children);
    if (play && (!only || only === storyId)) {
      startPlay = () => {
        startPlay = undefined;
        phase(storyId, 'playing');
        root.dataset.playStarted = String(performance.timeOrigin + performance.now());
        for (let index = 0; index < steps; index += 1) {
          emit('storybook/instrumenter/call', {
            id: callId(storyId, index),
            cursor: index,
            storyId,
            ancestors: ancestors(storyId, index),
            path: [],
            method: isStep(index) ? 'step' : 'click',
            args: isStep(index) ? ['Setup'] : [],
            interceptable: true,
            retain: false,
          });
        }
        if (stepped === undefined) {
          held = setTimeout(() => endPlay(storyId), play);
        } else {
          sync(storyId, stepped, true);
        }
      };
      if (isLegacy) {
        startPlay();
      } else {
        turns += 1;
        turn = Math.random().toString(36).slice(2, 10) + '-' + turns;
        emit('previewInstancePlayTurnRequested', { storyId, token: turn });
      }
    } else if (hold) {
      held = setTimeout(() => finish(storyId), hold);
    } else {
      finish(storyId);
    }
  };

  const select = (storyId, persistedArgs = {}) => {
    phase(storyId, 'preparing');
    if (current === storyId) {
      emit('storyUnchanged', storyId);
      return;
    }
    Object.assign(load(storyId), persistedArgs);
    current = storyId;
    mounts += 1;
    emit('storyPrepared', {
      id: storyId,
      initialArgs: INITIAL_ARGS,
      args: argsByStory[storyId],
      argTypes: { children: { name: 'children' }, size: { name: 'size' } },
      parameters: { layout: 'centered', __isArgsStory: true },
    });
    render(storyId);
  };

  const updateArgs = (storyId, updatedArgs) => {
    Object.assign(argsByStory[storyId], updatedArgs);
    if (current === storyId) {
      render(storyId);
    }
    emit('storyArgsUpdated', { storyId, args: argsByStory[storyId] });
  };

  window.addEventListener('message', (message) => {
    const data = typeof message.data === 'string' ? JSON.parse(message.data) : message.data;
    if (data?.key !== KEY) {
      return;
    }
    const { type } = data.event;
    const payload = data.event.args[0] ?? {};
    if (type === deaf) {
      return;
    }

    if (type === 'updateGlobals') {
      Object.entries(payload.globals ?? {}).forEach(([key, value]) => {
        if (isLegacy && !(key in INITIAL_GLOBALS)) {
          return;
        }
        userGlobals[key] = value === undefined || value === '_undefined_' ? INITIAL_GLOBALS[key] : value;
      });
      emit(
        'globalsUpdated',
        isLegacy
          ? { initialGlobals: INITIAL_GLOBALS, globals: userGlobals }
          : { initialGlobals: INITIAL_GLOBALS, userGlobals, storyGlobals: {}, globals: userGlobals }
      );
      if (current) {
        render(current);
      }
    } else if (type === 'resetStoryArgs') {
      const args = load(payload.storyId);
      const names = Array.isArray(payload.argNames)
        ? payload.argNames
        : Object.keys({ ...INITIAL_ARGS, ...args });
      const reset = Object.fromEntries(names.map((name) => [name, INITIAL_ARGS[name]]));
      updateArgs(payload.storyId, reset);
    } else if (type === 'updateStoryArgs' && argsByStory[payload.storyId]) {
      updateArgs(payload.storyId, payload.updatedArgs);
    } else if (type === 'setCurrentStory') {
      emit('currentStoryWasSet', payload);
      select(payload.storyId);
    } else if (type === 'forceRemount' && current === payload.storyId) {
      stepped = undefined;
      mounts += 1;
      render(payload.storyId);
    } else if (type === 'storybook/instrumenter/start' && current === payload.storyId) {
      stepped = 0;
      mounts += 1;
      render(payload.storyId);
    } else if (type === 'storybook/instrumenter/next' && stepped !== undefined) {
      stepped += 1;
      if (stepped < steps) {
        sync(payload.storyId, stepped, true);
      } else {
        endPlay(payload.storyId);
      }
    } else if (type === 'storybook/instrumenter/end' && stepped !== undefined) {
      endPlay(payload.storyId);
    } else if (type === 'previewInstancePlayTurnGranted') {
      if (payload.token === turn) {
        startPlay?.();
      } else if (!isLegacy) {
        emit('previewInstancePlayTurnEnded', { token: payload.token });
      }
    } else if (type === 'previewInstanceUnselectStory' && !isLegacy) {
      const root = document.getElementById('storybook-root');
      current = undefined;
      root.dataset.story = '';
      root.textContent = '';
    } else if (type === 'managerInertAttributeChanged') {
      document.getElementById('storybook-root').dataset.inert = String(payload === true);
    }
  });

  document.getElementById('storybook-root').addEventListener('click', () => {
    clicks += 1;
    emit('storybook/actions/action-event', {
      id: 'click-' + clicks,
      count: 0,
      data: { name: 'onClick', args: [clicks] },
      options: { clearOnStoryChange: true, limit: 50 },
    });
  });

  document.addEventListener('keydown', (event) => {
    const { altKey, ctrlKey, metaKey, shiftKey, key, code, keyCode } = event;
    emit('previewKeydown', { event: { altKey, ctrlKey, metaKey, shiftKey, key, code, keyCode } });
  });

  emit('setGlobals', {
    globals: userGlobals,
    globalTypes: {
      theme: {
        name: 'Theme',
        description: 'Global theme for components',
        toolbar: { title: 'Theme', items: ['light', 'dark'] },
      },
      locale: { name: 'Locale' },
    },
  });
  emit('currentStoryWasSet', { storyId: params.get('id') ?? 'missing', viewMode: 'story' });
  select(params.get('id') ?? 'missing', parseParam(params.get('args')));
})();`;

let url: string | undefined;

// Story, args and globals go in the hash, as in a query.
export function getMockPreviewUrl(): string {
  url ??= URL.createObjectURL(
    new Blob(
      [`<!doctype html><body><div id="storybook-root"></div><script>${SCRIPT}</script></body>`],
      { type: 'text/html' }
    )
  );
  return url;
}

export interface MockPreviewRender {
  // Empty once the document was told to unselect its story.
  story?: string;
  // Epoch ms.
  playStarted?: number;
  playEnded?: number;
  args?: Record<string, unknown>;
  globals?: Record<string, unknown>;
  mounts?: number;
  renders?: number;
  inert?: boolean;
}

export function readMockPreview(frame: HTMLIFrameElement): MockPreviewRender {
  const { story, args, globals, mounts, renders, inert, playStarted, playEnded } =
    frame.contentDocument?.getElementById('storybook-root')?.dataset ?? {};
  return {
    ...(inert && { inert: inert === 'true' }),
    ...(playStarted && { playStarted: Number(playStarted) }),
    ...(playEnded && { playEnded: Number(playEnded) }),
    story,
    args: args ? JSON.parse(args) : undefined,
    globals: globals ? JSON.parse(globals) : undefined,
    mounts: mounts ? Number(mounts) : undefined,
    renders: renders ? Number(renders) : undefined,
  };
}
