/**
 * A stand-in for a preview document, for stories of the frame pool: it answers the channel events a
 * manager sends to a frame the way a preview does, and renders what it holds as data attributes.
 * `hold=<ms>` in its URL keeps every render in its rendering phase that long; `legacy=1` makes it
 * report globals as previews did before they told the user's apart, drop globals it lacks, keep its
 * story when told to unselect it, and play without asking for a turn. `play=<ms>` gives every story
 * a play function that takes that long. `deaf=<event>` makes it ignore that event. `steps=<n>` gives
 * every story a play function of that many instrumented calls, which the debugger events `start`,
 * `next` and `end` step through without loading the document again. `only=<story>` leaves every
 * other story without a play function. A click on its root is logged as an action, and its `theme`
 * global has a toolbar menu.
 */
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
    phase(storyId, 'completing');
    phase(storyId, 'completed');
    emit('storyRendered', storyId);
    if (!isLegacy) {
      phase(storyId, 'afterEach');
      phase(storyId, 'finished');
      emit('storyFinished', { storyId, status: 'success', reporters: [] });
    }
  };

  let pending;

  const callId = (storyId, index) => storyId + ' [' + index + '] click';
  const sync = (storyId, done, isPaused) =>
    emit('storybook/instrumenter/sync', {
      storyId,
      logItems: Array.from({ length: steps }, (_, index) => ({
        callId: callId(storyId, index),
        status: index < done ? 'done' : 'waiting',
        ancestors: [],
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
            ancestors: [],
            path: [],
            method: 'click',
            args: [],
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

/** The URL of the stand-in document. Story, args and globals go in the hash, as in a query. */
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
  /** Empty once the document was told to unselect its story. */
  story?: string;
  /** When the play function of the story started and ended, in ms since the epoch. */
  playStarted?: number;
  playEnded?: number;
  args?: Record<string, unknown>;
  globals?: Record<string, unknown>;
  mounts?: number;
  renders?: number;
  /** What the manager last said about being inert, if it said anything. */
  inert?: boolean;
}

/** What the stand-in document in `frame` last rendered. */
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
