// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/client-logger';
import { PREVIEW_KEYDOWN } from 'storybook/internal/core-events';

import { init as initLayout } from '../modules/layout';
import { controlOrMetaKey, init as initShortcuts } from '../modules/shortcuts';

vi.mock('storybook/internal/client-logger');

function createMockStore() {
  let state = {};
  const store = {
    persisted: {},
    legacyShortcuts: undefined,
    takeLegacyShortcuts: () => {
      const { legacyShortcuts } = store;
      store.legacyShortcuts = undefined;
      return legacyShortcuts;
    },
    getState: vi.fn().mockImplementation(() => state),
    setState: vi.fn().mockImplementation((update, options) => {
      const s = typeof update === 'function' ? update(state) : update;
      state = { ...state, ...s };
      if (options?.persistence === 'permanent') {
        store.persisted = { ...store.persisted, ...s };
      }
      return state;
    }),
  };
  return store;
}

const mockAddonShortcut = {
  addon: 'my-addon',
  shortcut: {
    label: 'Do something',
    defaultShortcut: ['O'],
    actionName: 'doSomething',
    action: () => {
      //
    },
  },
};

const mockAddonSecondShortcut = {
  addon: 'my-addon',
  shortcut: {
    label: 'Do something else',
    defaultShortcut: ['P'],
    actionName: 'doSomethingElse',
    action: () => {
      //
    },
  },
};

const mockSecondAddonShortcut = {
  addon: 'my-other-addon',
  shortcut: {
    label: 'Create issue',
    defaultShortcut: ['N'],
    actionName: 'createIssue',
    action: () => {
      //
    },
  },
};

describe('shortcuts api', () => {
  it('gets defaults', () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    expect(api.getDefaultShortcuts()).toHaveProperty('fullScreen', ['alt', 'F']);
  });

  it('gets defaults including addon ones', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    await api.setAddonShortcut(mockAddonShortcut.addon, mockAddonShortcut.shortcut);
    await api.setAddonShortcut(mockAddonSecondShortcut.addon, mockAddonSecondShortcut.shortcut);
    await api.setAddonShortcut(mockSecondAddonShortcut.addon, mockSecondAddonShortcut.shortcut);

    expect(api.getDefaultShortcuts()).toHaveProperty('fullScreen', ['alt', 'F']);
    expect(api.getDefaultShortcuts()).toHaveProperty(
      `${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`,
      mockAddonShortcut.shortcut.defaultShortcut
    );
    expect(api.getDefaultShortcuts()).toHaveProperty(
      `${mockAddonSecondShortcut.addon}-${mockAddonSecondShortcut.shortcut.actionName}`,
      mockAddonSecondShortcut.shortcut.defaultShortcut
    );
    expect(api.getDefaultShortcuts()).toHaveProperty(
      `${mockSecondAddonShortcut.addon}-${mockSecondAddonShortcut.shortcut.actionName}`,
      mockSecondAddonShortcut.shortcut.defaultShortcut
    );
  });

  it('gets addons shortcuts', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    await api.setAddonShortcut(mockAddonShortcut.addon, mockAddonShortcut.shortcut);
    await api.setAddonShortcut(mockAddonSecondShortcut.addon, mockAddonSecondShortcut.shortcut);
    await api.setAddonShortcut(mockSecondAddonShortcut.addon, mockSecondAddonShortcut.shortcut);

    expect(api.getAddonsShortcuts()).toStrictEqual({
      [`${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`]:
        mockAddonShortcut.shortcut,
      [`${mockAddonSecondShortcut.addon}-${mockAddonSecondShortcut.shortcut.actionName}`]:
        mockAddonSecondShortcut.shortcut,
      [`${mockSecondAddonShortcut.addon}-${mockSecondAddonShortcut.shortcut.actionName}`]:
        mockSecondAddonShortcut.shortcut,
    });
  });

  it('gets addons shortcut labels', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    await api.setAddonShortcut(mockAddonShortcut.addon, mockAddonShortcut.shortcut);
    await api.setAddonShortcut(mockAddonSecondShortcut.addon, mockAddonSecondShortcut.shortcut);
    await api.setAddonShortcut(mockSecondAddonShortcut.addon, mockSecondAddonShortcut.shortcut);

    expect(api.getAddonsShortcutLabels()).toStrictEqual({
      [`${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`]:
        mockAddonShortcut.shortcut.label,
      [`${mockAddonSecondShortcut.addon}-${mockAddonSecondShortcut.shortcut.actionName}`]:
        mockAddonSecondShortcut.shortcut.label,
      [`${mockSecondAddonShortcut.addon}-${mockSecondAddonShortcut.shortcut.actionName}`]:
        mockSecondAddonShortcut.shortcut.label,
    });
  });

  it('gets addons shortcut defaults', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    await api.setAddonShortcut(mockAddonShortcut.addon, mockAddonShortcut.shortcut);
    await api.setAddonShortcut(mockAddonSecondShortcut.addon, mockAddonSecondShortcut.shortcut);
    await api.setAddonShortcut(mockSecondAddonShortcut.addon, mockSecondAddonShortcut.shortcut);

    expect(api.getAddonsShortcutDefaults()).toStrictEqual({
      [`${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`]:
        mockAddonShortcut.shortcut.defaultShortcut,
      [`${mockAddonSecondShortcut.addon}-${mockAddonSecondShortcut.shortcut.actionName}`]:
        mockAddonSecondShortcut.shortcut.defaultShortcut,
      [`${mockSecondAddonShortcut.addon}-${mockSecondAddonShortcut.shortcut.actionName}`]:
        mockSecondAddonShortcut.shortcut.defaultShortcut,
    });
  });

  it('sets defaults', () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    expect(api.getShortcutKeys().fullScreen).toEqual(['alt', 'F']);
  });

  it('sets addon shortcut with default value', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    await api.setAddonShortcut(mockAddonShortcut.addon, mockAddonShortcut.shortcut);
    await api.setAddonShortcut(mockAddonSecondShortcut.addon, mockAddonSecondShortcut.shortcut);
    await api.setAddonShortcut(mockSecondAddonShortcut.addon, mockSecondAddonShortcut.shortcut);

    expect(api.getDefaultShortcuts()).toHaveProperty('fullScreen', ['alt', 'F']);
    expect(api.getDefaultShortcuts()).toHaveProperty(
      `${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`,
      mockAddonShortcut.shortcut.defaultShortcut
    );
    expect(api.getDefaultShortcuts()).toHaveProperty(
      `${mockAddonSecondShortcut.addon}-${mockAddonSecondShortcut.shortcut.actionName}`,
      mockAddonSecondShortcut.shortcut.defaultShortcut
    );
    expect(api.getDefaultShortcuts()).toHaveProperty(
      `${mockSecondAddonShortcut.addon}-${mockSecondAddonShortcut.shortcut.actionName}`,
      mockSecondAddonShortcut.shortcut.defaultShortcut
    );
  });

  it('sets defaults, augmenting anything that was persisted', () => {
    const store = createMockStore();
    store.setState({ shortcutOverrides: { fullScreen: ['Z'] } });

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    expect(api.getShortcutKeys().fullScreen).toEqual(['Z']);
    expect(api.getShortcutKeys().togglePanel).toEqual(['alt', 'A']);
  });

  it('sets defaults, ignoring anything persisted that is out of date', () => {
    const store = createMockStore();
    store.legacyShortcuts = { randomKey: ['Z'] };

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    expect(api.getShortcutKeys().randomKey).not.toBeDefined();
  });

  it('sets new values', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    await api.setShortcut('fullScreen', ['X']);
    expect(api.getShortcutKeys().fullScreen).toEqual(['X']);
  });

  it('sets new values for addon shortcuts', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    const { addon, shortcut } = mockAddonShortcut;
    await api.setAddonShortcut(addon, shortcut);

    await api.setShortcut(`${addon}-${shortcut.actionName}`, ['I']);
    expect(api.getShortcutKeys()[`${addon}-${shortcut.actionName}`]).toEqual(['I']);
  });

  it('restores all defaults', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    const { addon, shortcut } = mockAddonShortcut;
    await api.setAddonShortcut(addon, shortcut);

    await api.setShortcut('fullScreen', ['X']);
    await api.setShortcut('togglePanel', ['B']);
    await api.setShortcut(`${addon}-${shortcut.actionName}`, ['I']);

    await api.restoreAllDefaultShortcuts();
    expect(api.getShortcutKeys().fullScreen).toEqual(['alt', 'F']);
    expect(api.getShortcutKeys().togglePanel).toEqual(['alt', 'A']);
    expect(api.getShortcutKeys()[`${addon}-${shortcut.actionName}`]).toEqual(
      shortcut.defaultShortcut
    );
  });

  it('restores single default', async () => {
    const store = createMockStore();

    const { api, state } = initShortcuts({ store });
    store.setState(state);

    await api.setAddonShortcut(mockAddonShortcut.addon, mockAddonShortcut.shortcut);
    await api.setAddonShortcut(mockAddonSecondShortcut.addon, mockAddonSecondShortcut.shortcut);
    await api.setAddonShortcut(mockSecondAddonShortcut.addon, mockSecondAddonShortcut.shortcut);

    await api.setShortcut('fullScreen', ['X']);
    await api.setShortcut('togglePanel', ['B']);
    await api.setShortcut(`${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`, [
      'I',
    ]);
    await api.setShortcut(
      `${mockAddonSecondShortcut.addon}-${mockAddonSecondShortcut.shortcut.actionName}`,
      ['H']
    );
    await api.setShortcut(
      `${mockSecondAddonShortcut.addon}-${mockSecondAddonShortcut.shortcut.actionName}`,
      ['G']
    );
    await api.restoreDefaultShortcut('fullScreen');
    await api.restoreDefaultShortcut(
      `${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`
    );

    expect(api.getShortcutKeys().fullScreen).toEqual(['alt', 'F']);
    expect(api.getShortcutKeys().togglePanel).toEqual(['B']);
    expect(
      api.getShortcutKeys()[`${mockAddonShortcut.addon}-${mockAddonShortcut.shortcut.actionName}`]
    ).toEqual(mockAddonShortcut.shortcut.defaultShortcut);
    expect(
      api.getShortcutKeys()[
        `${mockAddonSecondShortcut.addon}-${mockAddonSecondShortcut.shortcut.actionName}`
      ]
    ).toEqual(['H']);
    expect(
      api.getShortcutKeys()[
        `${mockSecondAddonShortcut.addon}-${mockSecondAddonShortcut.shortcut.actionName}`
      ]
    ).toEqual(['G']);
  });
});

describe('addon shortcut matching', () => {
  const initWithUi = () => {
    const store = createMockStore();
    const fullAPI = { getNavAvailability: () => 'shown' };
    const { api, state } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: true }, storyId: 'a', refId: undefined });
    return api;
  };

  it('addon shortcuts match and fire', async () => {
    const api = initWithUi();
    const action = vi.fn();
    await api.setAddonShortcut('my-addon', {
      label: 'Do it',
      defaultShortcut: ['O'],
      actionName: 'doIt',
      action,
    });

    expect(api.handleKeydownEvent({ key: 'O', code: 'KeyO' })).toBe('my-addon-doIt');
    expect(action).toHaveBeenCalled();
  });

  it('persisted addon bindings whose addon did not re-register are ignored', () => {
    const store = createMockStore();
    const fullAPI = { getNavAvailability: () => 'shown' };
    const { api, state } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({
      ...state,
      ui: { enableShortcuts: true },
      shortcuts: { ...state.shortcuts, 'stale-addon-gone': ['ArrowUp'] },
    });

    expect(() => api.handleKeydownEvent({ key: 'ArrowUp' })).not.toThrow();
    expect(api.handleKeydownEvent({ key: 'ArrowUp' })).toBeUndefined();
  });

  it('handleShortcutFeature warns instead of throwing for a feature id with no registered action', () => {
    const api = initWithUi();

    expect(() => api.handleShortcutFeature('stale-addon-gone', {})).not.toThrow();
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('stale-addon-gone')
    );
  });
});

describe('addon shortcut re-registration', () => {
  const setup = () => {
    const store = createMockStore();
    const fullAPI = { getNavAvailability: () => 'shown' };
    const { api, state } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: true }, storyId: 'a', refId: undefined });
    store.setState.mockClear();
    return { api, store };
  };
  const shortcut = (overrides) => ({
    label: 'Do it',
    defaultShortcut: ['O'],
    actionName: 'doIt',
    action: vi.fn(),
    ...overrides,
  });

  it('writes the binding to the store once and fires the latest action', async () => {
    const { api, store } = setup();
    const first = shortcut();
    const second = shortcut();

    await api.setAddonShortcut('my-addon', first);
    expect(store.setState).toHaveBeenCalledTimes(1);

    await api.setAddonShortcut('my-addon', second);
    expect(store.setState).toHaveBeenCalledTimes(1);

    expect(api.handleKeydownEvent({ key: 'O', code: 'KeyO' })).toBe('my-addon-doIt');
    expect(first.action).not.toHaveBeenCalled();
    expect(second.action).toHaveBeenCalled();
  });

  it('keeps a binding the user customised when the addon registers again', async () => {
    const { api } = setup();
    await api.setAddonShortcut('my-addon', shortcut());
    await api.setShortcut('my-addon-doIt', ['P']);

    await api.setAddonShortcut('my-addon', shortcut());

    expect(api.getShortcutKeys()['my-addon-doIt']).toEqual(['P']);
    expect(api.handleKeydownEvent({ key: 'P', code: 'KeyP' })).toBe('my-addon-doIt');
  });

  it('writes again when the default binding changes', async () => {
    const { api, store } = setup();
    await api.setAddonShortcut('my-addon', shortcut());
    store.setState.mockClear();

    await api.setAddonShortcut('my-addon', shortcut({ defaultShortcut: ['P'] }));

    expect(store.setState).toHaveBeenCalledTimes(1);
    expect(api.getShortcutKeys()['my-addon-doIt']).toEqual(['P']);
    expect(api.getDefaultShortcuts()['my-addon-doIt']).toEqual(['P']);
  });

  it('writes again when the binding is missing from the store', async () => {
    const { api, store } = setup();
    await api.setAddonShortcut('my-addon', shortcut());
    const { 'my-addon-doIt': _removed, ...rest } = store.getState().shortcuts;
    store.setState({ shortcuts: rest });
    store.setState.mockClear();

    await api.setAddonShortcut('my-addon', shortcut());

    expect(store.setState).toHaveBeenCalledTimes(1);
    expect(api.getShortcutKeys()['my-addon-doIt']).toEqual(['O']);
  });
});

describe('focus region shortcuts', () => {
  const setup = ({ navShown = true, panelShown = true } = {}) => {
    const store = createMockStore();
    const fullAPI = {
      getNavAvailability: () => 'shown',
      getIsFullscreen: () => false,
      getIsNavShown: () => navShown,
      getIsPanelShown: () => panelShown,
      toggleNav: vi.fn(),
      togglePanel: vi.fn(),
      focusOnUIElement: vi.fn(),
    };
    const { api, state } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: true }, storyId: 'a', refId: undefined });
    return { api, fullAPI };
  };

  it.each([
    ['focusNav', 'storybook-sidebar-region'],
    ['focusIframe', 'storybook-preview-region'],
    ['focusPanel', 'storybook-panel-region'],
  ])('%s forces focus onto the landmark region', (feature, regionId) => {
    const { api, fullAPI } = setup();

    api.handleShortcutFeature(feature, {});

    expect(fullAPI.focusOnUIElement).toHaveBeenCalledWith(regionId, {
      forceFocus: true,
      poll: true,
      signal: expect.any(AbortSignal),
    });
  });

  it('supersedes the pending focus of an earlier shortcut', () => {
    const { api, fullAPI } = setup();

    api.handleShortcutFeature('focusNav', {});
    api.handleShortcutFeature('focusIframe', {});

    const [[, first], [, second]] = fullAPI.focusOnUIElement.mock.calls;
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
  });

  it('does not fall back to the body when a superseded focus move gives up', async () => {
    const { api, fullAPI } = setup();
    document.body.innerHTML = '<div id="storybook-panel-region"><button></button></div>';
    document.querySelector('button').focus();
    vi.spyOn(document.body, 'focus');
    fullAPI.focusOnUIElement.mockImplementation(
      (_, { signal }) =>
        new Promise((resolve) => signal.addEventListener('abort', () => resolve(false)))
    );

    api.handleShortcutFeature('togglePanel', {});
    api.handleShortcutFeature('focusNav', {});
    await Promise.resolve();

    expect(fullAPI.focusOnUIElement).toHaveBeenCalledWith(
      'storybook-show-addon-panel',
      expect.objectContaining({ poll: true })
    );
    expect(document.body.focus).not.toHaveBeenCalled();
  });

  it('shows hidden regions before focusing them', () => {
    const { api, fullAPI } = setup({ navShown: false, panelShown: false });

    api.handleShortcutFeature('focusNav', {});
    api.handleShortcutFeature('focusPanel', {});

    expect(fullAPI.toggleNav).toHaveBeenCalledWith(true);
    expect(fullAPI.togglePanel).toHaveBeenCalledWith(true);
  });

  describe('with a region that mounts after the shortcut ran', () => {
    // The real focusOnUIElement, so that forcing focus and polling for the region run against
    // the DOM instead of a mock.
    const setupWithLayout = () => {
      const store = createMockStore();
      const layoutApi = initLayout({
        store,
        provider: { getConfig: () => ({}) },
        singleStory: false,
      }).api;
      const { api, fullAPI } = setup({ panelShown: false });
      fullAPI.focusOnUIElement.mockImplementation(layoutApi.focusOnUIElement);
      return api;
    };

    const mountRegion = (region) => {
      const element = document.createElement('div');
      element.id = `storybook-${region}-region`;
      element.setAttribute('data-sb-landmark', '');
      document.body.appendChild(element);
      return element;
    };

    beforeEach(() => {
      vi.useFakeTimers();
      document.body.innerHTML = '';
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('focuses the region once it appears', async () => {
      const api = setupWithLayout();

      api.handleShortcutFeature('focusPanel', {});
      const panel = mountRegion('panel');
      await vi.advanceTimersByTimeAsync(100);

      expect(document.activeElement).toBe(panel);
    });

    it('leaves focus where a later shortcut put it', async () => {
      const api = setupWithLayout();
      const sidebar = mountRegion('sidebar');

      api.handleShortcutFeature('focusPanel', {});
      api.handleShortcutFeature('focusNav', {});
      expect(document.activeElement).toBe(sidebar);

      mountRegion('panel');
      await vi.advanceTimersByTimeAsync(600);

      expect(document.activeElement).toBe(sidebar);
    });
  });
});

describe('landmark navigation relayed from the preview', () => {
  const setup = () => {
    document.body.innerHTML = '<div id="storybook-preview-region" data-sb-landmark></div>';
    const store = createMockStore();
    const channel = { on: vi.fn() };
    const fullAPI = {
      getNavAvailability: () => 'shown',
      getIsFullscreen: () => false,
      toggleFullscreen: vi.fn(),
    };
    const { state, init } = initShortcuts({ store, provider: { channel }, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: true }, storyId: 'a' });
    init();

    const [, onPreviewKeydown] = channel.on.mock.calls.find(([name]) => name === PREVIEW_KEYDOWN);
    const replayed = [];
    const listener = (event) => replayed.push(event);
    document.addEventListener('keydown', listener, { capture: true });
    return {
      fullAPI,
      replayed,
      region: document.getElementById('storybook-preview-region'),
      pressInPreview: (event) => {
        onPreviewKeydown({ event: { altKey: false, ctrlKey: false, metaKey: false, ...event } });
        document.removeEventListener('keydown', listener, { capture: true });
      },
    };
  };

  it('replays F6 on the preview landmark for React Aria to navigate from', () => {
    const { pressInPreview, replayed, region } = setup();

    pressInPreview({ key: 'F6', code: 'F6', shiftKey: true });

    expect(replayed).toHaveLength(1);
    expect(replayed[0].target).toBe(region);
    expect(replayed[0].key).toBe('F6');
    expect(replayed[0].shiftKey).toBe(true);
  });

  it('does not replay other keys', () => {
    const { pressInPreview, replayed } = setup();

    pressInPreview({ key: 'F', code: 'KeyF', altKey: true, shiftKey: false });

    expect(replayed).toHaveLength(0);
  });
});

describe('keydown match gating', () => {
  it('reports no match when shortcuts are disabled, so the key is not swallowed', () => {
    const store = createMockStore();
    const fullAPI = { getNavAvailability: () => 'shown', toggleFullscreen: vi.fn() };
    const { api, state } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: false }, storyId: 'a' });

    expect(api.handleKeydownEvent({ key: 'F', altKey: true })).toBeUndefined();
    expect(fullAPI.toggleFullscreen).not.toHaveBeenCalled();
  });

  it('reports no match for sidebar shortcuts while the nav is unavailable', () => {
    const store = createMockStore();
    const fullAPI = { getNavAvailability: () => 'unavailable', toggleFullscreen: vi.fn() };
    const { api, state } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: true }, storyId: 'a' });

    expect(api.handleKeydownEvent({ key: 'S', code: 'KeyS', altKey: true })).toBeUndefined();
    expect(api.handleKeydownEvent({ key: 'F', altKey: true })).toBe('fullScreen');
  });

  it('reports no match for an escape binding persisted by an older Storybook, so overlays receive the key', () => {
    const store = createMockStore();
    const fullAPI = { getNavAvailability: () => 'shown' };
    const { api, state } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({
      ...state,
      ui: { enableShortcuts: true },
      shortcuts: { ...state.shortcuts, escape: ['escape'] },
    });

    expect(api.handleKeydownEvent({ key: 'Escape' })).toBeUndefined();
  });
});

describe('keydown listeners registered by init', () => {
  let fullAPI;

  const dispatch = (eventInit, target = document.body) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...eventInit });
    vi.spyOn(event, 'stopPropagation');
    target.dispatchEvent(event);
    return event;
  };

  beforeAll(() => {
    const store = createMockStore();
    fullAPI = {
      getNavAvailability: () => 'shown',
      toggleFullscreen: vi.fn(),
      getIsFullscreen: vi.fn().mockReturnValue(false),
      jumpToSubtree: vi.fn(),
    };
    const { state, init } = initShortcuts({ store, provider: {}, fullAPI });
    store.setState({
      ...state,
      ui: { enableShortcuts: true },
      storyId: 'a',
      shortcuts: { ...state.shortcuts, 'stale-addon-gone': ['alt', 'shift', 'Q'] },
    });
    init();
  });

  it('stops propagation of a matched shortcut at the capture phase and runs its action', () => {
    const event = dispatch({ key: 'F', code: 'KeyF', altKey: true });

    expect(fullAPI.toggleFullscreen).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it('lets landmark navigation keys through to react-aria', () => {
    const event = dispatch({ key: 'F6', code: 'F6' });

    expect(event.stopPropagation).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves events untouched when they only match an orphaned persisted addon binding', () => {
    const event = dispatch({ key: 'Q', code: 'KeyQ', altKey: true, shiftKey: true });

    expect(event.stopPropagation).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('exits fullscreen on a bubbled Escape that no overlay consumed', () => {
    fullAPI.getIsFullscreen.mockReturnValue(true);

    const event = dispatch({ key: 'Escape' });

    expect(fullAPI.toggleFullscreen).toHaveBeenCalledWith(false);
    expect(event.defaultPrevented).toBe(true);
  });

  it.each(['input', 'textarea', 'select'])('ignores shortcuts while a %s has focus', (tagName) => {
    const element = document.createElement(tagName);
    document.body.append(element);

    dispatch({ key: 'ArrowDown', code: 'ArrowDown', altKey: true }, element);
    element.remove();

    expect(fullAPI.jumpToSubtree).not.toHaveBeenCalled();
  });

  it('does not exit fullscreen when an overlay already consumed Escape', () => {
    fullAPI.getIsFullscreen.mockReturnValue(true);

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    event.preventDefault();
    document.body.dispatchEvent(event);

    expect(fullAPI.toggleFullscreen).not.toHaveBeenCalled();
  });
});

describe('shortcuts configured in addons.setConfig ui.shortcuts', () => {
  const setup = (shortcuts, persisted = {}) => {
    const store = createMockStore();
    store.setState(persisted);
    const fullAPI = { getNavAvailability: () => 'shown', toggleToolbar: vi.fn() };
    const provider = { getConfig: () => ({ ui: { shortcuts } }) };
    const { api, state } = initShortcuts({ store, provider, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: true } });
    store.setState.mockClear();
    return { api, store };
  };

  it('replaces the default binding', () => {
    const { api } = setup({ toolbar: ['alt', 'P'] });

    expect(api.getShortcutKeys().toolbar).toEqual(['alt', 'P']);
    expect(api.getDefaultShortcuts().toolbar).toEqual(['alt', 'P']);
    expect(api.handleKeydownEvent({ key: 'P', code: 'KeyP', altKey: true })).toBe('toolbar');
    expect(api.handleKeydownEvent({ key: 'T', code: 'KeyT', altKey: true })).toBeUndefined();
  });

  it('leaves an action set to false without a binding', () => {
    const { api } = setup({ focusNav: false });

    expect(api.getShortcutKeys().focusNav).toEqual([]);
    expect(api.handleKeydownEvent({ key: '1', code: 'Digit1' })).toBeUndefined();
  });

  it('keeps a binding the user set over the configured one', () => {
    const { api } = setup(
      { togglePanel: ['alt', 'P'] },
      { shortcutOverrides: { togglePanel: ['B'] } }
    );

    expect(api.getShortcutKeys().togglePanel).toEqual(['B']);
  });

  it('restores the configured binding, not the built-in one', async () => {
    const { api } = setup({ togglePanel: ['alt', 'P'], fullScreen: false });
    await api.setShortcut('togglePanel', ['B']);
    await api.setShortcut('fullScreen', ['X']);

    await api.restoreDefaultShortcut('togglePanel');
    expect(api.getShortcutKeys().togglePanel).toEqual(['alt', 'P']);

    await api.restoreAllDefaultShortcuts();
    expect(api.getShortcutKeys().fullScreen).toEqual([]);
  });

  it('applies to an addon shortcut once the addon registers', async () => {
    const { api } = setup({ 'my-addon-configured': ['alt', 'Q'] });

    await api.setAddonShortcut('my-addon', {
      label: 'Configured',
      defaultShortcut: ['O'],
      actionName: 'configured',
      action: vi.fn(),
    });

    expect(api.getShortcutKeys()['my-addon-configured']).toEqual(['alt', 'Q']);
    expect(api.getAddonsShortcutDefaults()['my-addon-configured']).toEqual(['alt', 'Q']);
  });

  it('warns about and ignores values that are not bindings, and the reserved Escape', () => {
    const { api } = setup({ search: '/', toolbar: true, fullScreen: ['escape'], remount: [] });

    for (const id of ['search', 'toolbar', 'fullScreen', 'remount']) {
      expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(expect.stringContaining(`.${id} `));
    }
    expect(api.getShortcutKeys().search).toEqual([controlOrMetaKey(), 'K']);
    expect(api.getShortcutKeys().toolbar).toEqual(['alt', 'T']);
    expect(api.getShortcutKeys().fullScreen).toEqual(['alt', 'F']);
    expect(api.getShortcutKeys().remount).toEqual(['alt', 'R']);
  });

  it('orders modifiers and upper-cases keys the way key presses are matched', () => {
    const { api } = setup({ toolbar: ['shift', 'Alt', 'p'] });

    expect(api.getShortcutKeys().toolbar).toEqual(['alt', 'shift', 'P']);
    expect(api.handleKeydownEvent({ key: 'P', code: 'KeyP', altKey: true, shiftKey: true })).toBe(
      'toolbar'
    );
  });

  it('warns when two shortcuts get the same keys', () => {
    setup({ toolbar: ['alt', 'F'] });

    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('fullScreen and toolbar')
    );
  });

  it('warns about and ignores names that are not shortcut actions or addon shortcut ids', () => {
    const { api } = setup({ notAnAction: ['X'], goToNextLandmark: ['X'], toString: ['X'] });

    for (const id of ['notAnAction', 'goToNextLandmark', 'toString']) {
      expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(expect.stringContaining(`.${id} `));
    }
    expect(api.getShortcutKeys().goToNextLandmark).toEqual(['F6']);
    expect(api.getShortcutKeys().notAnAction).toBeUndefined();
  });
});

describe('shortcut persistence', () => {
  const setup = ({ legacyShortcuts, persisted = {}, config } = {}) => {
    const store = createMockStore();
    store.setState(persisted);
    store.legacyShortcuts = legacyShortcuts;
    const fullAPI = { getNavAvailability: () => 'shown' };
    const provider = { getConfig: () => ({ ui: { shortcuts: config } }) };
    const { api, state } = initShortcuts({ store, provider, fullAPI });
    store.setState({ ...state, ui: { enableShortcuts: true } });
    return { api, store };
  };

  it('persists only the bindings that differ from the default', async () => {
    const { api, store } = setup({ config: { togglePanel: ['alt', 'P'] } });

    await api.setShortcut('fullScreen', ['X']);
    await api.setShortcut('togglePanel', ['alt', 'P']);

    expect(store.persisted.shortcutOverrides).toEqual({ fullScreen: ['X'] });
    expect(store.persisted).not.toHaveProperty('shortcuts');
  });

  it('keeps both bindings when two are set before either update completes', async () => {
    const { api, store } = setup();

    await Promise.all([
      api.setShortcut('fullScreen', ['X']),
      api.setShortcut('togglePanel', ['B']),
    ]);

    expect(api.getShortcutKeys().fullScreen).toEqual(['X']);
    expect(api.getShortcutKeys().togglePanel).toEqual(['B']);
    expect(store.persisted.shortcutOverrides).toEqual({ fullScreen: ['X'], togglePanel: ['B'] });
  });

  it('forgets a binding once the user sets it back to the default', async () => {
    const { api, store } = setup();
    await api.setShortcut('fullScreen', ['X']);

    await api.setShortcut('fullScreen', ['alt', 'F']);

    expect(store.getState().shortcutOverrides).toEqual({});
  });

  it('does not persist anything when an addon registers', async () => {
    const { api, store } = setup();

    await api.setAddonShortcut('my-addon', {
      label: 'Do it',
      defaultShortcut: ['O'],
      actionName: 'doIt',
      action: vi.fn(),
    });

    expect(store.persisted).toEqual({});
  });

  it('keeps the overrides of addons that have not registered yet', async () => {
    const { api, store } = setup({
      persisted: { shortcutOverrides: { 'later-addon-doIt': ['Q'] } },
    });

    await api.setShortcut('fullScreen', ['X']);

    expect(store.getState().shortcutOverrides).toEqual({
      'later-addon-doIt': ['Q'],
      fullScreen: ['X'],
    });
  });

  describe('migrating the full map persisted by Storybook 11 and earlier', () => {
    it('drops bindings equal to the current or a pre-8.0 default, so configured defaults apply', () => {
      const { api, store } = setup({
        legacyShortcuts: { fullScreen: ['F'], toggleNav: ['alt', 'S'], togglePanel: ['B'] },
        config: { fullScreen: ['alt', 'shift', 'F'], toggleNav: false },
      });

      expect(api.getShortcutKeys().fullScreen).toEqual(['alt', 'shift', 'F']);
      expect(api.getShortcutKeys().toggleNav).toEqual([]);
      expect(api.getShortcutKeys().togglePanel).toEqual(['B']);
      expect(store.persisted).toEqual({
        shortcutOverrides: { togglePanel: ['B'] },
        legacyAddonShortcuts: {},
      });
    });

    it('drops bindings of actions that no longer exist, and stored values that are not bindings', () => {
      const { store } = setup({
        legacyShortcuts: {
          escape: ['escape'],
          toolbar: 'T',
          'my-addon-doIt': [1],
          toString: ['X'],
        },
      });

      expect(store.getState().shortcutOverrides).toEqual({});
      expect(store.getState().legacyAddonShortcuts).toEqual({});
    });

    it('keeps an addon binding the user customised once the addon registers', async () => {
      const { api, store } = setup({ legacyShortcuts: { 'my-addon-doIt': ['Q'] } });

      await api.setAddonShortcut('my-addon', {
        label: 'Do it',
        defaultShortcut: ['O'],
        actionName: 'doIt',
        action: vi.fn(),
      });

      expect(api.getShortcutKeys()['my-addon-doIt']).toEqual(['Q']);
      expect(store.getState().shortcutOverrides).toEqual({ 'my-addon-doIt': ['Q'] });
      expect(store.getState().legacyAddonShortcuts).toEqual({});
    });

    it('drops an addon binding equal to its default, so a configured binding applies', async () => {
      const { api, store } = setup({
        legacyShortcuts: { 'my-addon-doIt': ['O'] },
        config: { 'my-addon-doIt': ['alt', 'O'] },
      });

      await api.setAddonShortcut('my-addon', {
        label: 'Do it',
        defaultShortcut: ['O'],
        actionName: 'doIt',
        action: vi.fn(),
      });

      expect(api.getShortcutKeys()['my-addon-doIt']).toEqual(['alt', 'O']);
      expect(store.getState().shortcutOverrides).toEqual({});
    });
  });
});
