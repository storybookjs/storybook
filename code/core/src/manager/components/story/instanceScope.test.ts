// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/client-logger';
import {
  GLOBALS_UPDATED,
  RESET_STORY_ARGS,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_CHANGED,
  STORY_PREPARED,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';

import type { API, State } from 'storybook/manager-api';

import {
  type PreviewFrameSender,
  deliverToPreviewFrame,
  registerPreviewFrame,
  setPreviewFrameSender,
} from '../../../channels/postmessage/frames.ts';
import { isNewHolderEvent } from '../../../shared/constants/preview-instance.ts';
import { createInstanceScope, createScopedApi, createScopedState } from './instanceScope.ts';
import { createStoryInstance } from './storyInstance.ts';

const STORY_ID = 'button-component--base';
const OTHER_STORY_ID = 'button-component--variants';
const A = 'storybook-instance-a';
const B = 'storybook-instance-b';

const PREPARED = {
  id: STORY_ID,
  args: { children: 'Frame' },
  initialArgs: { children: 'Button' },
  argTypes: { children: { name: 'children' } },
  parameters: { layout: 'centered' },
};

const receive = (instanceId: string, type: string, ...args: unknown[]) =>
  deliverToPreviewFrame(instanceId, { type, args, from: 'preview', instanceId }, {});

const connect = (instanceId: string) => {
  registerPreviewFrame(document.createElement('iframe'), {
    id: instanceId,
    kind: 'instance',
    mode: 'live',
  });
  const instance = createStoryInstance({ instanceId, storyId: STORY_ID });
  instance.connect();
  return instance;
};

const CANVAS_ENTRY = {
  type: 'story',
  id: STORY_ID,
  title: 'Button',
  name: 'Base',
  prepared: true,
  args: { children: 'Canvas' },
  initialArgs: { children: 'Button' },
  argTypes: {},
  parameters: { layout: 'padded' },
};

const createHost = () => {
  const host = {
    on: vi.fn(),
    off: vi.fn(),
    once: vi.fn(),
    emit: vi.fn(),
    getData: vi.fn((id: string) =>
      id === STORY_ID ? CANVAS_ENTRY : { type: 'story', id, args: { children: 'Other' } }
    ),
    isPrepared: vi.fn(() => true),
    getParameters: vi.fn(() => 'from the page'),
    updateStoryArgs: vi.fn(),
    resetStoryArgs: vi.fn(),
    updateGlobals: vi.fn(),
    getUrlState: () => ({ path: '/settings/about', viewMode: 'settings', queryParams: { a: '1' } }),
    setAddonShortcut: vi.fn(),
    selectStory: vi.fn(),
  };
  return { host, api: host as unknown as API };
};

describe('a preview instance scope', () => {
  let sender: ReturnType<typeof vi.fn<PreviewFrameSender>>;

  const sent = () =>
    sender.mock.calls.map(([record, event]) => [record.id, event.type, event.args[0]]);

  beforeEach(() => {
    vi.stubGlobal(Symbol.for('storybook.channels.preview-frames'), undefined);
    sender = vi.fn<PreviewFrameSender>();
    setPreviewFrameSender(sender);
  });

  it('answers nothing about a story while it holds no instance', () => {
    const { api } = createHost();
    const scoped = createScopedApi(api, createInstanceScope());

    expect(scoped.getCurrentStoryData()).toBeUndefined();
    expect(scoped.getCurrentParameter('layout')).toBeUndefined();
    expect(scoped.getGlobals()).toEqual({});
  });

  it('tells its subscribers what its instance reports', () => {
    const scope = createInstanceScope();
    const instance = connect(A);
    const subscriber = vi.fn();
    scope.subscribe(subscriber);

    scope.attach(instance);
    receive(A, STORY_PREPARED, PREPARED);

    expect(subscriber).toHaveBeenCalledTimes(2);
    expect(scope.getSnapshot()).toEqual({
      instance,
      storyId: STORY_ID,
      refId: undefined,
      state: instance.getState(),
    });
  });

  it('holds one instance and leaves a second one out', () => {
    const scope = createInstanceScope();
    const first = connect(A);
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    scope.attach(first);
    scope.attach(connect(B))();

    expect(scope.getSnapshot().instance).toBe(first);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('gives the story of its frame with the args, arg types and parameters of that frame', () => {
    const { api } = createHost();
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);
    scope.attach(connect(A));

    receive(A, STORY_PREPARED, PREPARED);

    expect(scoped.getCurrentStoryData()).toEqual({
      ...CANVAS_ENTRY,
      ...PREPARED,
      parameters: { layout: 'centered', controls: { disableSaveFromUI: true } },
      prepared: true,
    });
    expect(scoped.getData(STORY_ID)).toBe(scoped.getCurrentStoryData());
    expect(scoped.getCurrentParameter('layout')).toBe('centered');
    expect(scoped.getParameters(STORY_ID, 'layout')).toBe('centered');
    expect(scoped.isPrepared(STORY_ID)).toBe(true);
  });

  it('turns saving from the Controls panel off, and keeps what else the story says of controls', () => {
    const { api } = createHost();
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);
    scope.attach(connect(A));

    receive(A, STORY_PREPARED, { ...PREPARED, parameters: { controls: { expanded: true } } });

    const controls = { expanded: true, disableSaveFromUI: true };
    expect(scoped.getCurrentParameter('controls')).toEqual(controls);
    expect(scoped.getParameters(STORY_ID, 'controls')).toEqual(controls);
    expect(scoped.getCurrentStoryData().parameters).toEqual({ controls });
    expect(scoped.getCurrentParameter('controls')).toBe(scoped.getCurrentParameter('controls'));
  });

  it('keeps the args of the page out of a frame that has not prepared its story', () => {
    const { api } = createHost();
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);

    scope.attach(connect(A));

    expect(scoped.getCurrentStoryData()).toMatchObject({ prepared: false, args: undefined });
    expect(scoped.isPrepared(STORY_ID)).toBe(false);
  });

  it('gives the same story object until its frame reports something new', () => {
    const { api } = createHost();
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);
    scope.attach(connect(A));
    receive(A, STORY_PREPARED, PREPARED);
    const before = scoped.getCurrentStoryData();

    expect(scoped.getCurrentStoryData()).toBe(before);
    receive(A, STORY_ARGS_UPDATED, { storyId: STORY_ID, args: { children: 'Changed' } });

    expect(scoped.getCurrentStoryData()).toMatchObject({ args: { children: 'Changed' } });
  });

  it('describes a story the page has no entry for', () => {
    const { host, api } = createHost();
    host.getData.mockReturnValue(undefined as never);
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);
    scope.attach(connect(A), { refId: 'docs' });

    receive(A, STORY_PREPARED, PREPARED);

    expect(scoped.getCurrentStoryData()).toMatchObject({
      type: 'story',
      id: STORY_ID,
      refId: 'docs',
      args: PREPARED.args,
    });
  });

  it('leaves the stories of the page to the page', () => {
    const { host, api } = createHost();
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);
    scope.attach(connect(A));
    const other = { id: OTHER_STORY_ID } as Parameters<API['updateStoryArgs']>[0];

    expect(scoped.getData(OTHER_STORY_ID)).toMatchObject({ args: { children: 'Other' } });
    expect(scoped.getParameters(OTHER_STORY_ID, 'layout')).toBe('from the page');
    scoped.updateStoryArgs(other, { children: 'New' });
    scoped.resetStoryArgs(other);
    scoped.selectStory(OTHER_STORY_ID);

    expect(host.updateStoryArgs).toHaveBeenCalledWith(other, { children: 'New' });
    expect(host.resetStoryArgs).toHaveBeenCalledWith(other, undefined);
    expect(host.selectStory).toHaveBeenCalledWith(OTHER_STORY_ID);
    expect(sender).not.toHaveBeenCalled();
  });

  it.each(['detached', 'replaced', 'retargeted'])(
    'drops a delayed control edit or reset after the original holder is %s',
    (state) => {
      const { host, api } = createHost();
      const scope = createInstanceScope();
      const scoped = createScopedApi(api, scope);
      const instance = connect(A);
      const detach = scope.attach(instance);
      receive(A, STORY_PREPARED, PREPARED);
      const story = scoped.getCurrentStoryData() as Parameters<API['updateStoryArgs']>[0];

      if (state === 'retargeted') {
        instance.setStory(OTHER_STORY_ID);
        receive(A, STORY_PREPARED, { ...PREPARED, id: OTHER_STORY_ID });
        sender.mockClear();
      } else {
        detach();
      }
      if (state === 'replaced') {
        scope.attach(connect(B));
        receive(B, STORY_PREPARED, PREPARED);
      }
      scoped.updateStoryArgs(story, { color: '#fff' });
      scoped.resetStoryArgs(story);

      expect(host.updateStoryArgs).not.toHaveBeenCalled();
      expect(host.resetStoryArgs).not.toHaveBeenCalled();
      expect(sender).not.toHaveBeenCalled();
    }
  );

  it('sends args and globals to its own frame and not through the page', () => {
    const { host, api } = createHost();
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);
    connect(B);
    scope.attach(connect(A));
    receive(A, SET_GLOBALS, { globals: { theme: 'light' }, globalTypes: {} });
    receive(A, STORY_PREPARED, PREPARED);
    const story = scoped.getCurrentStoryData() as Parameters<API['updateStoryArgs']>[0];

    scoped.updateStoryArgs(story, { children: 'Panel' });
    scoped.resetStoryArgs(story, ['children']);
    scoped.updateGlobals({ theme: 'dark' });
    scoped.emit('addon/event', { step: 1 });

    expect(sent()).toEqual([
      [A, UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: { children: 'Panel' } }],
      [A, RESET_STORY_ARGS, { storyId: STORY_ID, argNames: ['children'] }],
      [A, UPDATE_GLOBALS, { globals: { theme: 'dark' } }],
      [A, 'addon/event', { step: 1 }],
    ]);
    expect(host.updateStoryArgs).not.toHaveBeenCalled();
    expect(host.resetStoryArgs).not.toHaveBeenCalled();
    expect(host.updateGlobals).not.toHaveBeenCalled();
    expect(host.emit).not.toHaveBeenCalled();
  });

  it('hears the events of its own frame only, and not through the page', () => {
    const { host, api } = createHost();
    const scope = createInstanceScope();
    const scoped = createScopedApi(api, scope);
    connect(B);
    scope.attach(connect(A));
    const heard = vi.fn(() => scoped.getCurrentParameter('layout'));
    scoped.on(STORY_PREPARED, heard);

    receive(B, STORY_PREPARED, PREPARED);
    receive(A, STORY_PREPARED, PREPARED);

    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveReturnedWith('centered');
    expect(host.on).not.toHaveBeenCalled();
  });

  it('stops hearing for a listener that is taken off, and after one event for a single one', () => {
    const scope = createInstanceScope();
    const scoped = createScopedApi(createHost().api, scope);
    scope.attach(connect(A));
    const removed = vi.fn();
    const single = vi.fn();
    scoped.on('addon/event', removed);
    scoped.off('addon/event', removed);
    scoped.once('addon/event', single);

    receive(A, 'addon/event', 1);
    receive(A, 'addon/event', 2);

    expect(removed).not.toHaveBeenCalled();
    expect(single.mock.calls).toEqual([[1]]);
  });

  it('moves its listeners to the instance that replaces the one it held', () => {
    const scope = createInstanceScope();
    const scoped = createScopedApi(createHost().api, scope);
    const heard = vi.fn();
    const unsubscribe = scoped.on('addon/event', heard);
    const detach = scope.attach(connect(A));
    receive(A, 'addon/event', 'first');

    detach();
    scope.attach(connect(B));
    receive(A, 'addon/event', 'left behind');
    receive(B, 'addon/event', 'second');
    unsubscribe();
    receive(B, 'addon/event', 'after unsubscribe');

    expect(heard.mock.calls).toEqual([['first'], ['second']]);
  });

  it('tells its listeners that the story changed when another instance or story takes over', () => {
    const scope = createInstanceScope();
    const scoped = createScopedApi(createHost().api, scope);
    const changed = vi.fn();
    const newHolders: boolean[] = [];
    scoped.on(STORY_CHANGED, changed);
    scoped.on(STORY_CHANGED, function onChanged(this: unknown) {
      newHolders.push(isNewHolderEvent(this));
    });
    const first = connect(A);

    const detach = scope.attach(first);
    detach();
    scope.attach(first)();
    expect(changed).not.toHaveBeenCalled();

    const second = connect(B);
    scope.attach(second);
    expect(changed.mock.calls).toEqual([[STORY_ID]]);

    second.setStory(OTHER_STORY_ID);
    receive(B, STORY_PREPARED, { ...PREPARED, id: OTHER_STORY_ID });
    expect(changed.mock.calls).toEqual([[STORY_ID], [OTHER_STORY_ID]]);
    expect(newHolders).toEqual([true, false]);
  });

  it('has a channel of its own for each instance, and one that reaches nothing without one', () => {
    const scope = createInstanceScope();
    const scoped = createScopedApi(createHost().api, scope);
    const idle = scoped.getChannel();
    const first = connect(A);

    idle?.emit(UPDATE_STORY_ARGS, { storyId: STORY_ID, updatedArgs: {} });
    expect(sent()).toEqual([]);

    const detach = scope.attach(first);
    expect(scoped.getChannel()).toBe(first.channel);
    detach();
    expect(scoped.getChannel()).toBe(idle);
  });

  it('reads the globals and global types of its frame', () => {
    const scope = createInstanceScope();
    const scoped = createScopedApi(createHost().api, scope);
    scope.attach(connect(A));
    const globalTypes = { theme: { name: 'Theme' } };

    receive(A, SET_GLOBALS, { globals: { theme: 'light', locale: 'en' }, globalTypes });
    receive(A, GLOBALS_UPDATED, {
      userGlobals: { theme: 'light', locale: 'en' },
      storyGlobals: { theme: 'dark' },
      initialGlobals: { theme: 'light', locale: 'en' },
    });

    expect(scoped.getGlobals()).toEqual({ theme: 'dark', locale: 'en' });
    expect(scoped.getUserGlobals()).toEqual({ theme: 'light', locale: 'en' });
    expect(scoped.getStoryGlobals()).toEqual({ theme: 'dark' });
    expect(scoped.getGlobalTypes()).toEqual(globalTypes);
  });

  it('points the address of the page at its story and keeps the rest of it', () => {
    const scope = createInstanceScope();
    const scoped = createScopedApi(createHost().api, scope);

    scope.attach(connect(A), { refId: 'docs' });

    expect(scoped.getUrlState()).toEqual({
      path: `/story/docs_${STORY_ID}`,
      viewMode: 'story',
      storyId: STORY_ID,
      queryParams: { a: '1' },
    });
  });

  it('keeps the shortcut of a tool away from the page', async () => {
    const { host, api } = createHost();
    const scoped = createScopedApi(api, createInstanceScope());
    const shortcut = { label: 'Toggle', defaultShortcut: ['T'], actionName: 't', action: vi.fn() };

    await scoped.setAddonShortcut('addon', shortcut);

    expect(host.setAddonShortcut).not.toHaveBeenCalled();
  });

  it('overlays the state of the page with the story and the globals of its frame', () => {
    const scope = createInstanceScope();
    scope.attach(connect(A));
    receive(A, SET_GLOBALS, { globals: { theme: 'light' }, globalTypes: { theme: {} } });
    const host = {
      storyId: 'page--story',
      viewMode: 'docs',
      path: '/docs/page--story',
      previewInitialized: false,
      globals: { theme: 'page' },
      layout: { showNav: true },
    } as unknown as State;

    expect(createScopedState(host, scope.getSnapshot())).toEqual({
      storyId: STORY_ID,
      refId: undefined,
      viewMode: 'story',
      path: `/story/${STORY_ID}`,
      previewInitialized: true,
      globals: { theme: 'light' },
      userGlobals: { theme: 'light' },
      storyGlobals: {},
      globalTypes: { theme: {} },
      layout: { showNav: true },
    });
  });

  it('says a composed Storybook has initialized when the frame that shows it has', () => {
    const scope = createInstanceScope();
    scope.attach(connect(A), { refId: 'docs' });
    const other = { id: 'other', previewInitialized: false };
    const host = {
      refs: { docs: { id: 'docs', title: 'Docs', previewInitialized: false }, other },
    } as unknown as State;

    expect(createScopedState(host, scope.getSnapshot()).refs.docs.previewInitialized).toBe(false);

    receive(A, SET_GLOBALS, { globals: {}, globalTypes: {} });

    expect(createScopedState(host, scope.getSnapshot()).refs).toEqual({
      docs: { id: 'docs', title: 'Docs', previewInitialized: true },
      other,
    });
  });
});
