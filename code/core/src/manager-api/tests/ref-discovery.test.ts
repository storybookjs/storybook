import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoryIndex } from 'storybook/internal/types';
import type { ModuleArgs } from '../lib/types.tsx';
import { init as initRefs } from '../modules/refs.ts';
import {
  createMockStore,
  fetchMock,
  provider,
  respond,
  setupRefGlobals,
  setupResponses,
} from '../test-utils/refs.ts';
beforeEach(setupRefGlobals);
describe('index discovery', () => {
  const source = { id: 'fake', url: 'https://example.com', previewInitialized: false };
  const index = { v: 5, entries: {} };
  function setup() {
    const store = createMockStore({ refs: { fake: source }, filters: {} });
    return initRefs({ provider, store } as unknown as ModuleArgs, { runCheck: false }).api;
  }

  it.each([401, 403])(
    'rechecks a server-checked ref with cookies after HTTP %i',
    async (status) => {
      const api = setup();
      setupResponses({
        indexPublic: { status },
        indexPrivate: { response: () => index },
        metadata: { ok: false },
      });
      await api.checkRef({ ...source, type: 'server-checked' });
      expect(fetchMock.mock.calls[1]).toMatchObject([
        source.url + '/index.json',
        { credentials: 'include', cache: 'no-cache' },
      ]);
      expect(api.getRefs().fake.index).toEqual({});
    }
  );

  it('loads public legacy files when the credentialed index retry is blocked by CORS', async () => {
    const api = setup();
    setupResponses({
      indexPublic: { status: 403 },
      indexPrivate: { err: new TypeError('CORS') },
      storiesPublic: { response: () => index },
      metadata: { response: () => ({ versions: { latest: source.url } }) },
    });
    await api.checkRef({ ...source, type: 'server-checked' });
    expect(fetchMock.mock.calls.map(([, options]) => options?.credentials)).toEqual([
      'omit',
      'include',
      'omit',
      'omit',
    ]);
    expect(api.getRefs().fake.index).toEqual({});
  });

  it('reports an empty configured URL without fetching the host index', async () => {
    const refs = { fake: { ...source, url: '' } };
    vi.stubGlobal('REFS', refs);
    setupResponses({});
    const store = createMockStore({ refs, filters: {} });
    const { api, state } = initRefs({ provider, store } as unknown as ModuleArgs);
    await store.setState(state);
    await vi.waitFor(() => expect(api.getRefs().fake.indexError?.message).toMatch(/URL/));
    expect(api.getRefs().fake.indexLoading).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the preview ready when reselecting the original URL after a redirect', async () => {
    vi.stubGlobal('CONFIG_TYPE', 'DEVELOPMENT');
    const api = setup();
    setupResponses({
      indexPrivate: { url: 'https://cdn.example.com/index.json', response: () => index },
      metadata: { ok: false },
    });
    await api.checkRef(source);
    expect(api.getRefs().fake.url).toBe('https://cdn.example.com');
    await api.updateRef('fake', { previewInitialized: true });
    await api.changeRefVersion('fake', source.url);
    expect(api.getRefs().fake.previewInitialized).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  function useRequestClock() {
    vi.useFakeTimers();
    const timer = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    return () => {
      timer.mockRestore();
      vi.useRealTimers();
    };
  }

  function stall(signal: AbortSignal) {
    return new Promise<Response>((_, reject) => {
      signal.throwIfAborted();
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }

  it('can load a legacy index after a slow public denial and a stalled cookie retry', async () => {
    const restore = useRequestClock();
    try {
      const api = setup();
      fetchMock.mockImplementation(async (url, options) => {
        options!.signal!.throwIfAborted();
        if (String(url).endsWith('/index.json')) {
          if (options?.credentials === 'include') return stall(options.signal!);
          await new Promise((resolve) => setTimeout(resolve, 6000));
          return respond({ status: 403 });
        }
        return respond({ response: () => (String(url).endsWith('/stories.json') ? index : {}) });
      });
      const check = api.checkRef({ ...source, type: 'server-checked' });
      await vi.advanceTimersByTimeAsync(15000);
      await check;
      expect(api.getRefs().fake.index).toEqual({});
    } finally {
      restore();
    }
  });

  it('ignores malformed version links before exposing the version menu', async () => {
    const api = setup();
    setupResponses({
      indexPrivate: { response: () => index },
      metadata: {
        response: () => ({
          versions: {
            invalid: { url: source.url },
            empty: '',
            script: 'javascript:void(0)',
            valid: source.url,
          },
        }),
      },
    });
    await api.checkRef(source);
    expect(api.getRefs().fake.versions).toEqual({ valid: source.url });
  });

  it('updates the login link without restoring denied preview state', async () => {
    const api = setup();
    await api.updateRef('fake', {
      previewInitialized: true,
      storyUpdates: { story: { prepared: true } },
    });
    setupResponses({
      indexPrivate: { response: () => ({ loginUrl: source.url + '/old' }) },
      metadata: { response: () => ({ loginUrl: source.url + '/new' }) },
    });
    await api.checkRef(source);
    expect(api.getRefs().fake).toMatchObject({
      loginUrl: source.url + '/new',
      previewInitialized: false,
      indexAccessDenied: true,
      storyUpdates: undefined,
    });
  });

  it.each([200, 401])('keeps metadata versions alongside a login link (%i)', async (status) => {
    const api = setup();
    const versions = { other: source.url + '/other' };
    const loginUrl = source.url + '/login';
    setupResponses({
      indexPrivate: { response: () => index },
      metadata: { ok: status === 200, status, response: () => ({ loginUrl, versions }) },
    });
    await api.checkRef(source);
    expect(api.getRefs().fake).toMatchObject({ loginUrl, versions, indexAccessDenied: true });
  });

  it.each([403, 404])(
    'revalidates legacy stories with cookies after anonymous login and a credentialed %i',
    async (status) => {
      const api = setup();
      setupResponses({
        indexPublic: { response: () => ({ loginUrl: source.url + '/login' }) },
        indexPrivate: { status },
        storiesPrivate: { response: () => index },
        metadata: { status: 404 },
      });
      await api.checkRef({ ...source, type: 'server-checked' });
      expect(fetchMock.mock.calls[2]).toMatchObject([
        source.url + '/stories.json',
        { credentials: 'include', cache: 'no-cache' },
      ]);
      expect(api.getRefs().fake).toMatchObject({
        index: {},
        indexAccessDenied: false,
        loginUrl: undefined,
      });
    }
  );

  it.each([{ status: 403 }, { status: 404 }, { response: () => ({ v: 2, stories: {} }) }])(
    'preserves the sign-in link when legacy discovery fails (%o)',
    async (storiesPrivate) => {
      const api = setup();
      const loginUrl = source.url + '/login';
      setupResponses({
        indexPublic: { response: () => ({ loginUrl }) },
        indexPrivate: { status: 403 },
        storiesPrivate,
        metadata: { status: 404 },
      });
      await api.checkRef({ ...source, type: 'server-checked' });
      expect(api.getRefs().fake).toMatchObject({
        indexAccessDenied: true,
        loginUrl,
        index: undefined,
      });
    }
  );

  it.each([401, 403])(
    'revokes access immediately and refines the anonymous sign-in link from a legacy %i',
    async (status) => {
      const api = setup();
      await api.setRef('fake', { storyIndex: index as StoryIndex });
      const loginUrl = source.url + '/login';
      const versions = { other: source.url + '/other' };
      let finish!: (body: object) => void;
      const body = new Promise<object>((resolve) => {
        finish = resolve;
      });
      setupResponses({
        indexPublic: { response: () => ({ loginUrl }) },
        indexPrivate: { status: 404 },
        storiesPrivate: { ok: false, status, response: () => body },
        metadata: { status: 404 },
      });
      const check = api.checkRef({ ...source, type: 'server-checked' });
      await vi.waitFor(() => expect(api.getRefs().fake.indexAccessDenied).toBe(true));
      expect(api.getRefs().fake).toMatchObject({ loginUrl, index: undefined });
      finish({ loginUrl: '/signin', versions });
      await check;
      expect(api.getRefs().fake).toMatchObject({
        loginUrl: '/signin',
        versions,
        indexAccessDenied: true,
        index: undefined,
      });
    }
  );

  it('keeps an anonymous login link and public metadata after a credentialed 401', async () => {
    const api = setup();
    const loginUrl = source.url + '/login';
    setupResponses({
      indexPublic: { response: () => ({ loginUrl }) },
      indexPrivate: { status: 401 },
      metadata: { response: () => ({ versions: { other: source.url + '/other' } }) },
    });
    await api.checkRef({ ...source, type: 'server-checked' });
    expect(fetchMock.mock.calls.at(-1)?.[1]?.credentials).toBe('omit');
    expect(api.getRefs().fake.versions).toEqual({ other: source.url + '/other' });
    expect(api.getRefs().fake.loginUrl).toBe(loginUrl);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/stories.json'))).toBe(false);
  });

  it.each(['javascript:void(0)', 'data:text/plain,invalid', '   ', {}])(
    'rejects invalid sign-in links (%j)',
    async (loginUrl) => {
      const api = setup();
      setupResponses({
        indexPrivate: { response: () => index },
        metadata: { response: () => ({ loginUrl }) },
      });
      await api.checkRef(source);
      expect(api.getRefs().fake.index).toEqual({});
      setupResponses({
        indexPrivate: { ok: false, status: 401, response: () => ({ loginUrl }) },
        metadata: { status: 404 },
      });
      await api.retryRef('fake');
      expect(api.getRefs().fake).toMatchObject({
        loginUrl: undefined,
        indexAccessDenied: true,
        indexError: expect.any(Error),
      });
    }
  );

  it.each([401, 403])(
    'revokes cached entries before a final credentialed %i body arrives',
    async (status) => {
      const api = setup();
      await api.setRef('fake', { storyIndex: index as StoryIndex });
      let finish!: (body: object) => void;
      const body = new Promise<object>((resolve) => {
        finish = resolve;
      });
      setupResponses({
        indexPrivate:
          status === 401 ? { ok: false, status, response: () => body } : { status: 404 },
        storiesPrivate: { ok: false, status, response: () => body },
        metadata: { status: 404 },
      });
      const check = api.retryRef('fake');
      await vi.waitFor(() => expect(api.getRefs().fake.indexAccessDenied).toBe(true));
      expect(api.getRefs().fake.index).toBeUndefined();
      finish({ loginUrl: '/signin' });
      await check;
      expect(api.getRefs().fake.loginUrl).toBe('/signin');
    }
  );

  it('clears a preview failure reported during discovery when access is revoked', async () => {
    const api = setup();
    setupResponses({ indexPrivate: { status: 401 }, metadata: { status: 404 } });
    const check = api.retryRef('fake');
    await api.updateRef('fake', { previewInitialized: true, previewFailed: true });
    await check;
    expect(api.getRefs().fake).toMatchObject({
      indexAccessDenied: true,
      previewInitialized: false,
      previewFailed: false,
    });
  });

  it('clears a denied index before optional metadata resolves', async () => {
    const api = setup();
    await api.setRef('fake', { storyIndex: index as StoryIndex });
    let release!: (value: object) => void;
    const pending = new Promise<object>((resolve) => {
      release = resolve;
    });
    const metadata = vi.fn(() => pending);
    setupResponses({ indexPrivate: { status: 401 }, metadata: { response: metadata } });
    const check = api.retryRef('fake');
    await vi.waitFor(() => expect(metadata).toHaveBeenCalled());
    const during = api.getRefs().fake;
    release({});
    await check;
    expect(during.index).toBeUndefined();
    expect(during.indexAccessDenied).toBe(true);
  });

  it('releases discovery slots when metadata stalls on all active refs', async () => {
    const restore = useRequestClock();
    try {
      const refs = Object.fromEntries(
        ['a', 'b', 'c', 'd', 'e'].map((id) => [
          id,
          { ...source, id, url: 'https://' + id + '.example.com' },
        ])
      );
      vi.stubGlobal('REFS', refs);
      const store = createMockStore({ refs, filters: {} });
      fetchMock.mockImplementation(async (url, options) => {
        if (String(url).endsWith('/metadata.json') && !String(url).startsWith(refs.e.url))
          return stall(options!.signal!);
        return respond({ response: () => index });
      });
      const { api } = initRefs({ provider, store } as unknown as ModuleArgs);
      await vi.advanceTimersByTimeAsync(0);
      expect(api.getRefs().e.index).toBeUndefined();
      await vi.advanceTimersByTimeAsync(2500);
      for (const ref of Object.values(api.getRefs())) expect(ref.index).toEqual({});
    } finally {
      restore();
    }
  });

  it('removes a package pin when choosing the original branch after a redirect', async () => {
    vi.stubGlobal('CONFIG_TYPE', 'DEVELOPMENT');
    const api = setup();
    setupResponses({
      indexPrivate: { url: 'https://cdn.example.com/index.json', response: () => index },
      metadata: { status: 404 },
    });
    await api.checkRef({ ...source, version: '1.0.0' });
    setupResponses({ indexPrivate: { response: () => index }, metadata: { status: 404 } });
    await api.changeRefVersion('fake', source.url);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(source.url + '/index.json');
    expect(api.getRefs().fake.url).toBe(source.url);
  });

  it.each([true, false])(
    'tracks preview readiness through an index retry (failed preview: %s)',
    async (previewFailed) => {
      const api = setup();
      await api.setRef('fake', {
        storyIndex: index as StoryIndex,
        previewInitialized: true,
        previewFailed,
      });
      setupResponses({ indexPrivate: { response: () => index }, metadata: { status: 404 } });
      const retry = api.retryRef('fake');
      expect(api.getRefs().fake).toMatchObject({
        indexLoading: true,
        previewInitialized: !previewFailed,
      });
      await retry;
      expect(api.getRefs().fake).toMatchObject({
        indexLoading: false,
        previewInitialized: !previewFailed,
      });
    }
  );

  it('keeps the redirected iframe when a preview index wins a failed retry', async () => {
    vi.stubGlobal('CONFIG_TYPE', 'DEVELOPMENT');
    const api = setup();
    setupResponses({
      indexPrivate: { url: 'https://cdn.example.com/index.json', response: () => index },
      metadata: { status: 404 },
    });
    await api.checkRef(source);
    setupResponses({ indexPrivate: { status: 500 }, storiesPrivate: { status: 500 } });
    const retry = api.retryRef('fake');
    await api.setRef('fake', { storyIndex: { ...index } as StoryIndex });
    await retry;
    expect(api.getRefs().fake.url).toBe('https://cdn.example.com');
  });

  it('keeps only the new preview updates when version discovery fails', async () => {
    const api = setup();
    await api.updateRef('fake', { storyUpdates: { old: { prepared: true } } });
    setupResponses({ indexPrivate: { status: 500 }, storiesPrivate: { status: 500 } });
    const change = api.changeRefVersion('fake', source.url + '/next');
    const storyUpdates = { next: { prepared: true } };
    await api.updateRef('fake', { storyUpdates });
    await change;
    expect(api.getRefs().fake.storyUpdates).toEqual(storyUpdates);
  });

  it('keeps access denied when the credentialed check fails', async () => {
    const api = setup();
    await api.setRef('fake', { storyIndex: index as StoryIndex });
    setupResponses({
      indexPublic: { status: 401 },
      indexPrivate: { err: new Error('CORS') },
      metadata: { ok: false },
    });
    await api.checkRef({ ...source, type: 'server-checked' });
    expect(fetchMock.mock.calls[1][1]?.credentials).toBe('include');
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
    expect(api.getRefs().fake.index).toBeUndefined();
  });

  it('keeps version links available while sign-in is required', async () => {
    const api = setup();
    const versions = { other: source.url + '/other' };
    setupResponses({
      indexPrivate: { response: () => ({ loginUrl: source.url + '/login' }) },
      metadata: { response: () => ({ versions }) },
    });
    await api.checkRef(source);
    expect(api.getRefs().fake.versions).toEqual(versions);
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
  });

  it('retains early preview data through an initial outage and retry', async () => {
    const api = setup();
    setupResponses({ indexPrivate: { ok: false }, storiesPrivate: { ok: false } });
    const check = api.checkRef(source);
    await api.updateRef('fake', {
      storyUpdates: { 'a--1': { prepared: true, args: { count: 2 } } },
    });
    await check;
    setupResponses({
      indexPrivate: {
        response: () => ({
          v: 5,
          entries: {
            'a--1': {
              id: 'a--1',
              title: 'A',
              name: '1',
              type: 'story',
              subtype: 'story',
              importPath: './a.ts',
            },
          },
        }),
      },
      metadata: { ok: false },
    });
    await api.retryRef('fake');
    expect(api.getRefs().fake.index?.['a--1']).toMatchObject({
      prepared: true,
      args: { count: 2 },
    });
  });

  it('keeps an initialized preview when two labels use the same URL', async () => {
    const api = setup();
    await api.updateRef('fake', {
      previewInitialized: true,
      versions: { latest: source.url, pinned: source.url },
    });
    await api.changeRefVersion('fake', source.url);
    expect(api.getRefs().fake.previewInitialized).toBe(true);
  });

  it('starts the linked ref first, limits parallel checks and preserves sidebar order', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const refs = Object.fromEntries(
      ids.map((id) => [id, { ...source, id, url: `https://${id}.example.com` }])
    );
    vi.stubGlobal('REFS', refs);
    const store = createMockStore({ refs, filters: {} });
    const started: string[] = [];
    const pending = new Map<string, () => void>();
    fetchMock.mockImplementation(async (url) => {
      const { hostname, pathname } = new URL(String(url));
      if (pathname !== '/index.json') {
        return respond({ ok: false });
      }
      const id = hostname[0];
      started.push(id);
      await new Promise<void>((resolve) => pending.set(id, resolve));
      return respond({ response: () => index });
    });
    const { api, state } = initRefs({ provider, store, refId: 'f' } as unknown as ModuleArgs);
    expect(started).toEqual(['f', 'a', 'b', 'c']);
    expect(state.refs.d.indexLoading).toBe(true);
    pending.get('f')!();
    await vi.waitFor(() => expect(started).toContain('d'));
    expect(api.getRefs().f.index).toEqual({});
    expect(api.getRefs().a.index).toBeUndefined();
    pending.get('d')!();
    await vi.waitFor(() => expect(started).toContain('e'));
    pending.forEach((resolve) => resolve());
    await vi.waitFor(() =>
      expect(Object.values(api.getRefs()).every((ref) => ref.index)).toBe(true)
    );
    api.changeRefState('a', true);
    expect(Object.keys(api.getRefs())).toEqual(ids);
  });

  it.each(['retry', 'version'])(
    'queues a %s ahead of startup work without exceeding the limit',
    async (mode) => {
      const refs = Object.fromEntries(
        ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => [
          id,
          { ...source, id, url: 'https://' + id + '.example.com' },
        ])
      );
      vi.stubGlobal('REFS', refs);
      const store = createMockStore({ refs, filters: {} });
      const started: string[] = [];
      const pending: Array<() => void> = [];
      fetchMock.mockImplementation(async (url) => {
        const { hostname, pathname } = new URL(String(url));
        if (pathname !== '/index.json') return respond({ ok: false });
        started.push(hostname[0]);
        await new Promise<void>((resolve) => pending.push(resolve));
        return respond({ response: () => index });
      });
      const { api } = initRefs({ provider, store } as unknown as ModuleArgs);
      pending[0]();
      await vi.waitFor(() => expect(started).toEqual(['a', 'b', 'c', 'd', 'e']));
      const action =
        mode === 'retry' ? api.retryRef('a') : api.changeRefVersion('a', 'https://v.example.com');
      expect(started).toHaveLength(5);
      pending[1]();
      await vi.waitFor(() => expect(started[5]).toBe(mode === 'retry' ? 'a' : 'v'));
      pending[5]();
      await action;
      await vi.waitFor(() => expect(started[6]).toBe('f'));
      pending.forEach((resolve) => resolve());
      await vi.waitFor(() =>
        expect(Object.values(api.getRefs()).every((ref) => ref.index)).toBe(true)
      );
    }
  );

  it.each([401, 403])(
    'keeps an accessible index when optional metadata returns %i',
    async (status) => {
      const api = setup();
      setupResponses({ indexPrivate: { response: () => index }, metadata: { status } });
      await api.checkRef(source);
      expect(api.getRefs().fake.index).toEqual({});
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        source.url + '/index.json',
        source.url + '/metadata.json',
      ]);
    }
  );

  it('blocks preview indexes through failed retries until access is restored', async () => {
    const api = setup();
    setupResponses({
      indexPrivate: { response: () => index },
      metadata: { status: 401, response: () => ({ loginUrl: 'https://example.com/login' }) },
    });
    await api.checkRef(source);
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
    expect(api.getRefs().fake.index).toBeUndefined();
    setupResponses({ indexPrivate: { ok: false }, storiesPrivate: { ok: false } });
    await api.retryRef('fake');
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
    setupResponses({ indexPrivate: { response: () => index }, metadata: { ok: false } });
    await api.retryRef('fake');
    expect(api.getRefs().fake.indexAccessDenied).toBe(false);
  });

  it('replaces a denied source before enabling preview events for a direct check', async () => {
    const api = setup();
    setupResponses({ indexPrivate: { status: 401 }, metadata: { status: 404 } });
    await api.checkRef(source);
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
    setupResponses({ indexPrivate: { status: 404 }, storiesPrivate: { status: 404 } });
    const url = source.url + '/new';
    const check = api.checkRef({ ...source, url, version: '2' });
    expect(api.getRefs().fake).toMatchObject({
      url,
      version: '2',
      indexAccessDenied: false,
      previewInitialized: false,
      index: undefined,
      indexLoading: true,
    });
    await check;
    expect(api.getRefs().fake.url).toBe(url);
  });

  it('allows legacy preview fallback on a different version after denial', async () => {
    const api = setup();
    setupResponses({ indexPrivate: { status: 403 }, storiesPrivate: { status: 403 } });
    await api.checkRef(source);
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
    setupResponses({ indexPrivate: { status: 404 }, storiesPrivate: { status: 404 } });
    await api.changeRefVersion('fake', source.url + '/legacy');
    expect(api.getRefs().fake.indexAccessDenied).toBe(false);
    expect(api.getRefs().fake.type).toBe('auto-inject');
  });

  it('can still fetch stories.json after the modern endpoint times out', async () => {
    const api = setup();
    const timeouts: AbortController[] = [];
    const timer = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const controller = new AbortController();
      timeouts.push(controller);
      return controller.signal;
    });
    try {
      fetchMock.mockImplementation(async (url, options) => {
        const signal = options!.signal!;
        signal.throwIfAborted();
        if (String(url).endsWith('/index.json')) {
          return new Promise<Response>((_, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
          });
        }
        return respond({ response: () => (String(url).endsWith('/stories.json') ? index : {}) });
      });
      const check = api.checkRef(source);
      timeouts.at(-1)!.abort();
      await check;
      expect(api.getRefs().fake.index).toEqual({});
    } finally {
      timer.mockRestore();
    }
  });

  it('uses the configured source link after changing versions', async () => {
    vi.stubGlobal('REFS', { fake: { ...source, sourceUrl: 'https://configured.example.com' } });
    const api = setup();
    setupResponses({
      indexPrivate: { response: () => index },
      metadata: { response: () => ({ sourceUrl: 'https://v1.example.com' }) },
    });
    await api.checkRef(source);
    expect(api.getRefs().fake.sourceUrl).toBe('https://v1.example.com');
    setupResponses({ indexPrivate: { response: () => index }, metadata: { ok: false } });
    await api.changeRefVersion('fake', source.url + '/v2');
    expect(api.getRefs().fake.sourceUrl).toBe('https://configured.example.com');
  });

  it('keeps a stale index during an outage and clears the error on retry', async () => {
    const api = setup();
    setupResponses({
      indexPrivate: { response: () => index },
      storiesPrivate: { ok: false },
      metadata: { ok: false },
    });
    await api.checkRef(source);
    const original = api.getRefs().fake.index;
    expect(original).toEqual({});
    setupResponses({
      indexPrivate: { err: new Error('offline') },
      storiesPrivate: { ok: false },
    });
    const refresh = api.retryRef('fake');
    expect(api.getRefs().fake.indexLoading).toBe(true);
    await refresh;
    expect(fetchMock.mock.calls.map(([, opts]) => opts?.cache)).toEqual(['no-cache', 'no-cache']);
    expect(api.getRefs().fake.index).toBe(original);
    expect(api.getRefs().fake.indexError?.message).toBe('offline');
    expect(api.getRefs().fake.indexLoading).toBe(false);
    setupResponses({
      indexPrivate: { response: () => index },
      storiesPrivate: { ok: false },
      metadata: { ok: false },
    });
    await api.retryRef('fake');
    expect(api.getRefs().fake.indexError).toBeUndefined();
    expect(api.getRefs().fake.index).toEqual({});
  });

  it.each([401, 403])('drops cached entries when access is denied (%i)', async (status) => {
    const api = setup();
    await api.setRef('fake', { storyIndex: index as StoryIndex, storyUpdates: {} });
    setupResponses({ indexPrivate: { status }, storiesPrivate: { status: 404 } });
    await api.checkRef(source);
    expect(
      fetchMock.mock.calls.filter(([url]) => !String(url).endsWith('/metadata.json'))
    ).toHaveLength(status === 401 ? 1 : 2);
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
    expect(api.getRefs().fake.index).toBeUndefined();
    expect(api.getRefs().fake.internal_index).toBeUndefined();
    expect(api.getRefs().fake.storyUpdates).toBeUndefined();
  });

  it('revalidates the legacy endpoint when a missing index returns 403', async () => {
    const api = setup();
    setupResponses({
      indexPrivate: { status: 403 },
      storiesPrivate: { response: () => index },
      metadata: { status: 404 },
    });
    const check = api.checkRef(source);
    const storyUpdates = { current: { prepared: true, args: { count: 1 } } };
    await api.updateRef('fake', { storyUpdates });
    await check;
    expect(api.getRefs().fake.storyUpdates).toEqual(storyUpdates);
    expect(api.getRefs().fake.index).toEqual({});
    expect(fetchMock.mock.calls[1]).toMatchObject([
      source.url + '/stories.json',
      { cache: 'no-cache' },
    ]);
  });

  it('clears a cached index if a 403 fallback cannot be transformed', async () => {
    const api = setup();
    await api.setRef('fake', { storyIndex: index as StoryIndex });
    setupResponses({
      indexPrivate: { status: 403 },
      storiesPrivate: { response: () => ({ stories: {} }) },
      metadata: { status: 404 },
    });
    await api.retryRef('fake');
    expect(api.getRefs().fake.indexAccessDenied).toBe(true);
    expect(api.getRefs().fake.index).toBeUndefined();
  });

  it('does not try a legacy index when a 403 explicitly requests login', async () => {
    const api = setup();
    const loginUrl = source.url + '/login';
    setupResponses({ indexPrivate: { ok: false, status: 403, response: () => ({ loginUrl }) } });
    await api.checkRef(source);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/stories.json'))).toBe(false);
    expect(api.getRefs().fake.loginUrl).toBe(loginUrl);
  });

  it.each([true, false])(
    'accepts a preview index regardless of discovery order (preview first: %s)',
    async (previewFirst) => {
      const api = setup();
      setupResponses({ indexPrivate: { status: 404 }, storiesPrivate: { status: 404 } });
      const check = api.checkRef(source);
      if (!previewFirst) await check;
      await api.setRef('fake', {
        storyIndex: index as StoryIndex,
        indexError: undefined,
        loginUrl: undefined,
      });
      await check;
      expect(api.getRefs().fake).toMatchObject({
        type: 'auto-inject',
        index: {},
        indexLoading: false,
        indexError: undefined,
      });
    }
  );

  it('retries the selected version without restoring the old index', async () => {
    const api = setup();
    await api.setRef('fake', { storyIndex: index as StoryIndex });
    setupResponses({ indexPrivate: { ok: false }, storiesPrivate: { ok: false } });
    await api.changeRefVersion('fake', 'https://example.com/v2');
    expect(api.getRefs().fake.index).toBeUndefined();
    setupResponses({
      indexPrivate: { response: () => index },
      storiesPrivate: { ok: false },
      metadata: { ok: false },
    });
    await api.retryRef('fake');
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.com/v2/index.json');
    expect(api.getRefs().fake.index).toEqual({});
  });

  it('retains Basic auth and public request mode when retrying a sanitized URL', async () => {
    const api = setup();
    setupResponses({
      indexPublic: { response: () => index },
      storiesPublic: { ok: false },
      metadata: { ok: false },
    });
    await api.checkRef({
      ...source,
      url: 'https://user:pass@example.com',
      type: 'server-checked',
    });
    expect(api.getRefs().fake.url).toBe(source.url);
    fetchMock.mockClear();
    await api.retryRef('fake');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      credentials: 'omit',
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    });
  });

  it('ignores a late response after retry', async () => {
    const api = setup();
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    setupResponses({
      indexPrivate: {
        response: async () => {
          await pending;
          return { loginUrl: 'https://example.com/login' };
        },
      },
      storiesPrivate: { ok: false },
    });
    const first = api.checkRef(source);
    setupResponses({
      indexPrivate: { response: () => index },
      storiesPrivate: { ok: false },
      metadata: { ok: false },
    });
    await api.retryRef('fake');
    finish();
    await first;
    expect(api.getRefs().fake.index).toEqual({});
    expect(api.getRefs().fake.loginUrl).toBeUndefined();
  });
});
