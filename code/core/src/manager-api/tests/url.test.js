import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  GLOBALS_UPDATED,
  SET_CURRENT_STORY,
  UPDATE_QUERY_PARAMS,
} from 'storybook/internal/core-events';

import EventEmitter from 'events';

import getInitialState from '../initial-state';
import { getDefaultLayoutState } from '../modules/layout';
import { init as initURL } from '../modules/url';
import { createCommitLaggingStore } from '../test-utils/store';

vi.mock('storybook/internal/client-logger');

beforeEach(() => {
  vi.stubGlobal('window', {
    location: {
      hash: '',
      href: 'http://localhost:6006',
      origin: 'http://localhost:6006',
    },
  });
  vi.stubGlobal('document', {
    baseURI: 'http://localhost:6006/',
  });
  vi.stubGlobal('STORYBOOK_NETWORK_ADDRESS', 'http://192.168.1.1:6006/');
});

const storyState = (storyId) => ({
  path: `/story/${storyId}`,
  storyId,
  viewMode: 'story',
});

describe('initial state', () => {
  describe('config query parameters', () => {
    it('handles full parameter', () => {
      const navigate = vi.fn();
      const location = { search: '?' + new URLSearchParams({ full: '1' }).toString() };

      const store = {
        state: { ...storyState('test--story'), location },
        getState() {
          return this.state;
        },
        setState(value) {
          this.state = { ...this.state, ...value };
        },
      };

      const {
        state: { layout },
      } = initURL(
        { navigate, state: { location }, provider: { channel: new EventEmitter() } },
        store
      );

      expect(layout).toMatchObject({
        bottomPanelHeight: 0,
        navSize: 0,
        rightPanelWidth: 0,
      });
    });

    it('handles nav parameter', () => {
      const navigate = vi.fn();
      const location = { search: '?' + new URLSearchParams({ nav: '0' }).toString() };

      const {
        state: { layout },
      } = initURL({ navigate, state: { location }, provider: { channel: new EventEmitter() } });

      expect(layout).toMatchObject({ navSize: 0 });
    });

    it.each([
      ['0', false],
      ['1', true],
      ['false', false],
      ['true', true],
      ['unknown', true],
      [undefined, true],
    ])('handles toolbar parameter %s', (value, expected) => {
      const navigate = vi.fn();
      const location = {
        search: value === undefined ? '' : '?' + new URLSearchParams({ toolbar: value }).toString(),
      };

      const {
        state: { layout },
      } = initURL({ navigate, state: { location }, provider: { channel: new EventEmitter() } });

      expect(getInitialState(getDefaultLayoutState(), { layout }).layout.showToolbar).toBe(
        expected
      );
      expect(
        getInitialState(getDefaultLayoutState(), { layout: { showToolbar: false } }, { layout })
          .layout.showToolbar
      ).toBe(value === 'true' || value === '1');
    });

    it('handles shortcuts parameter', () => {
      const navigate = vi.fn();
      const location = { search: '?' + new URLSearchParams({ shortcuts: '0' }).toString() };

      const {
        state: { ui },
      } = initURL({ navigate, state: { location }, provider: { channel: new EventEmitter() } });

      expect(ui).toEqual({ enableShortcuts: false });
    });

    it('handles panel parameter, bottom', () => {
      const navigate = vi.fn();
      const location = { search: '?' + new URLSearchParams({ panel: 'bottom' }).toString() };

      const {
        state: { layout },
      } = initURL({ navigate, state: { location }, provider: { channel: new EventEmitter() } });

      expect(layout).toMatchObject({ panelPosition: 'bottom' });
    });

    it('handles panel parameter, right', () => {
      const navigate = vi.fn();
      const location = { search: '?' + new URLSearchParams({ panel: 'right' }).toString() };

      const {
        state: { layout },
      } = initURL({ navigate, state: { location }, provider: { channel: new EventEmitter() } });

      expect(layout).toMatchObject({ panelPosition: 'right' });
    });

    it('handles panel parameter, 0', () => {
      const navigate = vi.fn();
      const location = { search: '?' + new URLSearchParams({ panel: '0' }).toString() };

      const {
        state: { layout },
      } = initURL({ navigate, state: { location }, provider: { channel: new EventEmitter() } });

      expect(layout).toMatchObject({
        bottomPanelHeight: 0,
        rightPanelWidth: 0,
      });
    });

    it('keeps layout params out of customQueryParams, passing through only custom params', () => {
      const navigate = vi.fn();
      const location = {
        search:
          '?' +
          new URLSearchParams({
            // every layout key consumed by the manager (the full LAYOUT_QUERY_PARAM_KEYS set)
            full: '1',
            panel: 'right',
            nav: '0',
            shortcuts: '0',
            addonPanel: 'controls',
            tabs: '0',
            toolbar: '0',
            path: '/story/button--primary',
            // genuinely custom params that must survive
            tab: 'my-addon',
            collection: '2',
            tags: 'a11y',
          }).toString(),
      };

      const {
        state: { customQueryParams },
      } = initURL({ navigate, state: { location }, provider: { channel: new EventEmitter() } });

      // Layout params (full/panel/nav/...) are consumed by the manager and must not leak into the
      // params forwarded to the preview iframe; only genuinely custom params remain.
      expect(customQueryParams).toEqual({ tab: 'my-addon', collection: '2', tags: 'a11y' });
    });
  });
});

describe('queryParams', () => {
  it('removes a key from customQueryParams when null is passed', () => {
    let state = { customQueryParams: { tags: 'a11y', args: 'foo:bar' } };
    const store = {
      setState: (change) => {
        state = { ...state, ...change };
      },
      getState: () => state,
    };
    const channel = new EventEmitter();
    const navigate = vi.fn();
    const { api } = initURL({
      state: { location: { search: '?tags=a11y&args=foo:bar', path: '/', hash: '' } },
      navigate,
      store,
      provider: { channel },
    });

    api.applyQueryParams({ tags: null }, { replace: true });

    // tags key must be absent from stored customQueryParams
    expect(state.customQueryParams).not.toHaveProperty('tags');
    expect(state.customQueryParams).toHaveProperty('args', 'foo:bar');

    // subsequent URL updates must not reintroduce tags
    api.applyQueryParams({ args: 'foo:baz' }, { replace: true });
    expect(navigate).toHaveBeenLastCalledWith(
      expect.not.stringContaining('tags='),
      expect.anything()
    );
    expect(state.customQueryParams).not.toHaveProperty('tags');
  });

  it('lets your read out parameters you set previously', () => {
    let state = {};
    const store = {
      setState: (change) => {
        state = { ...state, ...change };
      },
      getState: () => state,
    };
    const channel = new EventEmitter();
    const { api } = initURL({
      state: { location: { search: '' } },
      navigate: vi.fn(),
      store,
      provider: { channel },
    });

    const listener = vi.fn();

    channel.on(UPDATE_QUERY_PARAMS, listener);

    api.setQueryParams({ foo: 'bar' });

    expect(api.getQueryParam('foo')).toEqual('bar');

    expect(listener).toHaveBeenCalledWith({ foo: 'bar' });
  });

  it('keeps query params set in the same tick before the store commits them', async () => {
    const store = createCommitLaggingStore({ customQueryParams: {} });
    const { api } = initURL({
      state: { location: { search: '' } },
      navigate: vi.fn(),
      store,
      provider: { channel: new EventEmitter() },
    });

    api.setQueryParams({ foo: 'bar' });
    api.setQueryParams({ baz: 'qux' });
    await new Promise((resolve) => setTimeout(resolve));

    expect(store.getState().customQueryParams).toEqual({ foo: 'bar', baz: 'qux' });
  });
});

describe('initModule', () => {
  const store = {
    state: {},
    getState() {
      return this.state;
    },
    setState(value) {
      this.state = { ...this.state, ...value };
    },
  };

  const fullAPI = {
    showReleaseNotesOnLaunch: vi.fn(),
  };

  beforeEach(() => {
    store.state = {};
    fullAPI.callbacks = {};
  });

  it('updates args param on SET_CURRENT_STORY', async () => {
    const location = {};
    store.setState({ ...storyState('test--story'), location });

    const navigate = vi.fn();
    const channel = new EventEmitter();
    initURL({
      store,
      provider: { channel },
      state: { location },
      navigate,
      fullAPI: Object.assign(fullAPI, {
        getCurrentStoryData: () => ({
          type: 'story',
          subtype: 'story',
          args: { a: 1, b: 2 },
          initialArgs: { a: 1, b: 1 },
        }),
      }),
    });
    channel.emit(SET_CURRENT_STORY);
    expect(navigate).toHaveBeenCalledWith(
      '/story/test--story&args=b:2',
      expect.objectContaining({ replace: true })
    );
    expect(store.getState().customQueryParams).toEqual({ args: 'b:2' });
  });

  it('updates globals param on GLOBALS_UPDATED', async () => {
    const location = {};
    store.setState({ ...storyState('test--story'), location });

    const navigate = vi.fn();
    const channel = new EventEmitter();
    initURL({ store, provider: { channel }, state: { location }, navigate, fullAPI });

    channel.emit(GLOBALS_UPDATED, {
      userGlobals: { a: 2 },
      storyGlobals: {},
      globals: { a: 2 },
      initialGlobals: { a: 1, b: 1 },
    });
    expect(navigate).toHaveBeenCalledWith(
      '/story/test--story&globals=a:2',
      expect.objectContaining({ replace: true })
    );
    expect(store.getState().customQueryParams).toEqual({ globals: 'a:2' });
  });

  it('keeps custom query params intact on GLOBALS_UPDATED', async () => {
    const location = {};
    store.setState({
      ...storyState('test--story'),
      location,
      // Decoded, as queryFromLocation parses them from the URL
      customQueryParams: {
        base64: 'aW1wb3J0+IHs=',
        cfg: { mode: 'dark' },
        hashed: 'a#b',
        split: 'a&b',
        tags: 'a11y;!dev',
      },
    });

    const navigate = vi.fn();
    const channel = new EventEmitter();
    initURL({ store, provider: { channel }, state: { location }, navigate, fullAPI });

    channel.emit(GLOBALS_UPDATED, {
      userGlobals: { a: 2 },
      storyGlobals: {},
      globals: { a: 2 },
      initialGlobals: { a: 1 },
    });
    expect(navigate).toHaveBeenCalledWith(
      '/story/test--story&base64=aW1wb3J0%2BIHs%3D&cfg.mode=dark&globals=a:2&hashed=a%23b&split=a%26b&tags=a11y;!dev',
      expect.objectContaining({ replace: true })
    );
  });

  it('keeps the location hash after the query params on GLOBALS_UPDATED', async () => {
    const location = { hash: '#primary' };
    store.setState({ ...storyState('test--story'), location, customQueryParams: { foo: 'bar' } });

    const navigate = vi.fn();
    const channel = new EventEmitter();
    initURL({ store, provider: { channel }, state: { location }, navigate, fullAPI });

    channel.emit(GLOBALS_UPDATED, {
      userGlobals: { a: 2 },
      storyGlobals: {},
      globals: { a: 2 },
      initialGlobals: { a: 1 },
    });
    expect(navigate).toHaveBeenCalledWith(
      '/story/test--story&foo=bar&globals=a:2#primary',
      expect.objectContaining({ replace: true })
    );
  });

  it('drops an empty nested custom query param on GLOBALS_UPDATED', async () => {
    const location = {};
    store.setState({
      ...storyState('test--story'),
      location,
      customQueryParams: { cfg: {}, foo: 'bar' },
    });

    const navigate = vi.fn();
    const channel = new EventEmitter();
    initURL({ store, provider: { channel }, state: { location }, navigate, fullAPI });

    channel.emit(GLOBALS_UPDATED, {
      userGlobals: { a: 2 },
      storyGlobals: {},
      globals: { a: 2 },
      initialGlobals: { a: 1 },
    });
    expect(navigate).toHaveBeenCalledWith(
      '/story/test--story&foo=bar&globals=a:2',
      expect.objectContaining({ replace: true })
    );
  });

  it('adds url params alphabetically', async () => {
    const location = {};
    store.setState({ ...storyState('test--story'), customQueryParams: { full: 1 }, location });
    const navigate = vi.fn();
    const channel = new EventEmitter();
    const { api } = initURL({
      store,
      provider: { channel },
      state: { location },
      navigate,
      fullAPI: Object.assign(fullAPI, {
        getCurrentStoryData: () => ({ type: 'story', subtype: 'story', args: { a: 1 } }),
      }),
    });

    channel.emit(GLOBALS_UPDATED, {
      userGlobals: { g: 2 },
      storyGlobals: {},
      globals: { g: 2 },
      initialGlobals: {},
    });
    expect(navigate).toHaveBeenCalledWith(
      '/story/test--story&full=1&globals=g:2',
      expect.objectContaining({ replace: true })
    );

    channel.emit(SET_CURRENT_STORY);
    expect(navigate).toHaveBeenCalledWith(
      '/story/test--story&args=a:1&full=1&globals=g:2',
      expect.objectContaining({ replace: true })
    );
  });
});

describe('getStoryHrefs', () => {
  let state = {};
  const store = {
    setState: (change) => {
      state = { ...state, ...change };
    },
    getState: () => state,
  };

  beforeEach(() => {
    globalThis.document.baseURI = 'http://localhost:6006/';
  });

  it('returns manager and preview URLs for a story', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toEqual('/?path=/story/test--story');
    expect(previewHref).toEqual('/iframe.html?id=test--story&viewMode=story');
  });

  it('retains args and globals from the URL', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:1&globals=b:2' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toContain('&args=a:1&globals=b:2');
    expect(previewHref).toContain('&args=a:1&globals=b:2');
  });

  it('retains args with special values', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:!null;b:!hex(f00);c:!undefined' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toContain('&args=a:!null;b:!hex(f00);c:!undefined');
    expect(previewHref).toContain('&args=a:!null;b:!hex(f00);c:!undefined');
  });

  it('drops args but retains globals when changing stories', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:1&globals=b:2' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--another-story');
    expect(managerHref).toEqual('/?path=/story/test--another-story&globals=b:2');
    expect(previewHref).toEqual('/iframe.html?id=test--another-story&viewMode=story&globals=b:2');
  });

  it('supports disabling inheritance of args and globals', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:1&globals=b:2' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', {
      inheritArgs: false,
      inheritGlobals: false,
    });
    expect(managerHref).toEqual('/?path=/story/test--story');
    expect(previewHref).toEqual('/iframe.html?id=test--story&viewMode=story');
  });

  it('supports extra args and globals with merging', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:1;b:2&globals=c:3;d:4' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', {
      queryParams: { args: 'a:2;c:3', globals: 'd:5' },
    });
    expect(managerHref).toContain('&args=a:2;b:2;c:3&globals=c:3;d:5');
    expect(previewHref).toContain('&args=a:2;b:2;c:3&globals=c:3;d:5');
  });

  it('keeps empty string values when merging args and globals', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:;b:2&globals=c:' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', {
      queryParams: { args: 'd:', globals: 'e:' },
    });
    expect(managerHref).toContain('&args=a:;b:2;d:&globals=c:;e:');
    expect(previewHref).toContain('&args=a:;b:2;d:&globals=c:;e:');
  });

  it('drops args and globals without a key or without a value separator', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:1' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { previewHref } = api.getStoryHrefs('test--story', {
      queryParams: { args: 'foo;:bar;b:2' },
    });
    expect(previewHref).toContain('&args=a:1;b:2');
  });

  it('supports additional query params, including nested objects', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:1&globals=b:2' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', {
      queryParams: {
        one: 1,
        foo: { bar: 'baz' },
        id: 'not-allowed-in-preview',
        viewMode: 'not-allowed-in-preview',
      },
    });
    expect(managerHref).toContain('&args=a:1&globals=b:2&one=1&foo.bar=baz');
    expect(previewHref).toContain('&args=a:1&globals=b:2&one=1&foo.bar=baz');

    expect(managerHref).toContain('id=not-allowed-in-preview');
    expect(previewHref).not.toContain('id=not-allowed-in-preview');

    expect(managerHref).toContain('viewMode=not-allowed-in-preview');
    expect(previewHref).not.toContain('viewMode=not-allowed-in-preview');
  });

  it('retains layout params like toolbar in managerHref but strips them from previewHref', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', {
      queryParams: {
        toolbar: 'false',
        nav: '0',
        panel: 'right',
        full: '0',
        shortcuts: '1',
        addonPanel: 'controls',
        tabs: '0',
        collection: '2',
      },
    });

    const managerParams = new URL(managerHref, 'http://localhost:6006').searchParams;
    const previewParams = new URL(previewHref, 'http://localhost:6006').searchParams;
    for (const [key, value] of Object.entries({
      toolbar: 'false',
      nav: '0',
      panel: 'right',
      full: '0',
      shortcuts: '1',
      addonPanel: 'controls',
      tabs: '0',
    })) {
      expect(managerParams.get(key)).toBe(value);
      expect(previewParams.has(key)).toBe(false);
    }
    expect(managerParams.get('collection')).toBe('2');
    expect(previewParams.get('collection')).toBe('2');
  });

  it('correctly preserves args and globals encoding', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=equal:g%3Dh&globals=ampersand:c%26d' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toContain('&args=equal:g%3Dh&globals=ampersand:c%26d');
    expect(previewHref).toContain('&args=equal:g%3Dh&globals=ampersand:c%26d');
  });

  it('correctly encodes query params', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', {
      queryParams: { equal: 'a=b', ampersand: 'c&d' },
    });
    expect(managerHref).toContain('&equal=a%3Db&ampersand=c%26d');
    expect(previewHref).toContain('&equal=a%3Db&ampersand=c%26d');
  });

  it('supports returning absolute URLs using the base option', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const origin = api.getStoryHrefs('test--story', { base: 'origin' });
    expect(origin.managerHref).toContain('http://localhost:6006/?path=');
    expect(origin.previewHref).toContain('http://localhost:6006/iframe.html');

    const network = api.getStoryHrefs('test--story', { base: 'network' });
    expect(network.managerHref).toContain('http://192.168.1.1:6006/?path=');
    expect(network.previewHref).toContain('http://192.168.1.1:6006/iframe.html');
  });

  it('supports linking to a ref, dropping globals in preview', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '?args=a:1&globals=b:2' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    store.setState({ refs: { external: { url: 'https://sb.example.com' } } });

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', { refId: 'external' });
    expect(managerHref).toEqual('/?path=/story/external_test--story&globals=b:2');
    expect(previewHref).toEqual(
      'https://sb.example.com/iframe.html?id=test--story&viewMode=story&refId=external'
    );
  });

  it('correctly links from /index.html', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/index.html', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    globalThis.document.baseURI = 'http://localhost:6006/index.html';

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toEqual('/index.html?path=/story/test--story');
    expect(previewHref).toEqual('/iframe.html?id=test--story&viewMode=story');
  });

  it('honors a custom <base href> for subpath hosting, independent of the router pathname (#33848)', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    globalThis.document.baseURI = 'http://localhost:6006/design-system/';

    const { previewHref } = api.getStoryHrefs('test--story');
    expect(previewHref).toEqual('/design-system/iframe.html?id=test--story&viewMode=story');
  });

  it('resolves to the parent directory at a subpath without a trailing slash', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/storybook', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    globalThis.document.baseURI = 'http://localhost:6006/storybook';

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toEqual('/storybook?path=/story/test--story');
    expect(previewHref).toEqual('/iframe.html?id=test--story&viewMode=story');
  });

  it('correctly links when hosted at a subpath with a trailing slash', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/design-system/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    globalThis.document.baseURI = 'http://localhost:6006/design-system/';

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toEqual('/design-system/?path=/story/test--story');
    expect(previewHref).toEqual('/design-system/iframe.html?id=test--story&viewMode=story');
  });

  it('correctly links when hosted at a subpath served via index.html', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/design-system/index.html', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    globalThis.document.baseURI = 'http://localhost:6006/design-system/index.html';

    const { managerHref, previewHref } = api.getStoryHrefs('test--story');
    expect(managerHref).toEqual('/design-system/index.html?path=/story/test--story');
    expect(previewHref).toEqual('/design-system/iframe.html?id=test--story&viewMode=story');
  });

  it('keeps the full prefix for a nested subpath with a trailing slash', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/a/b/c/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    globalThis.document.baseURI = 'http://localhost:6006/a/b/c/';

    const { previewHref } = api.getStoryHrefs('test--story');
    expect(previewHref).toEqual('/a/b/c/iframe.html?id=test--story&viewMode=story');
  });

  it('drops only the last segment for a nested subpath without a trailing slash', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/a/b/c', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);
    globalThis.document.baseURI = 'http://localhost:6006/a/b/c';

    const { previewHref } = api.getStoryHrefs('test--story');
    expect(previewHref).toEqual('/a/b/iframe.html?id=test--story&viewMode=story');
  });

  it('resolves absolute base URLs at a subpath', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/design-system/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const origin = api.getStoryHrefs('test--story', { base: 'origin' });
    expect(origin.previewHref).toContain('http://localhost:6006/design-system/iframe.html');

    const network = api.getStoryHrefs('test--story', { base: 'network' });
    expect(network.previewHref).toContain('http://192.168.1.1:6006/iframe.html');
  });

  it('stays interactive by default (no freeze contract)', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { previewHref } = api.getStoryHrefs('test--story');
    expect(previewHref).toEqual('/iframe.html?id=test--story&viewMode=story');
    expect(previewHref).not.toContain('freeze');
  });

  it('opts the preview into the freeze contract when freeze is set', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { managerHref, previewHref } = api.getStoryHrefs('test--story', { freeze: true });
    expect(previewHref).toEqual('/iframe.html?id=test--story&viewMode=story&freeze=finished');
    // Freezing is a preview-only contract; the manager href must be unaffected.
    expect(managerHref).toEqual('/?path=/story/test--story');
  });

  it('opts the preview into embed mode when embed is set', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { previewHref } = api.getStoryHrefs('test--story', { embed: true });
    expect(previewHref).toEqual('/iframe.html?id=test--story&viewMode=story&embed=true');
  });

  it('includes both embed and freeze when both are set', () => {
    const { api, state } = initURL({
      store,
      provider: { channel: new EventEmitter() },
      state: { location: { pathname: '/', search: '' } },
      navigate: vi.fn(),
      fullAPI: { getCurrentStoryData: () => ({ id: 'test--story' }) },
    });
    store.setState(state);

    const { previewHref } = api.getStoryHrefs('test--story', { embed: true, freeze: true });
    const url = new URL(previewHref, 'http://localhost');
    expect(url.pathname).toBe('/iframe.html');
    expect(url.searchParams.get('id')).toBe('test--story');
    expect(url.searchParams.get('viewMode')).toBe('story');
    expect(url.searchParams.get('embed')).toBe('true');
    expect(url.searchParams.get('freeze')).toBe('finished');
  });
});
