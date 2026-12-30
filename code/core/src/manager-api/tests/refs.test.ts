import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { API_Refs, StoryIndex } from 'storybook/internal/types';

import type { ModuleArgs } from '../lib/types.tsx';
import { transformStoryIndexToStoriesHash } from '../lib/stories.ts';
import { getSourceType, init as initRefs } from '../modules/refs.ts';
import type { State } from '../root.tsx';
import type Store from '../store.ts';
import { createCommitLaggingStore } from '../test-utils/store.ts';

const fetchMock = vi.fn(() => Promise.resolve({})) as unknown as ReturnType<
  typeof vi.fn<typeof fetch>
>;

function fetchRequests() {
  return fetchMock.mock.calls.map(([url, { signal, ...options } = {}]) => {
    expect(signal).toBeDefined();
    return [url, options];
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('REFS', {
    fake: {
      id: 'fake',
      url: 'https://example.com',
      title: 'Fake',
    },
  });
  vi.stubGlobal('location', { origin: 'https://storybook.js.org', pathname: '/storybook/' });
});

const provider = {
  getConfig: vi.fn().mockReturnValue({}),
};

const store = {
  getState: vi.fn().mockReturnValue({
    filters: {},
    refs: {
      fake: {
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      },
    },
  }),
  setState: vi.fn((a: any) => {}),
};

function createMockStore(initialState: Partial<State> = {}) {
  let state = initialState;
  return {
    getState: vi.fn(() => state),
    setState: vi.fn((s: typeof state) => {
      state = { ...state, ...s };
      return Promise.resolve(state);
    }),
  } as any as Store;
}

interface ResponseResult {
  ok?: boolean;
  status?: number;
  url?: string;
  err?: Error;
  response?: () => never | object | Promise<object>;
}

type ResponseKeys =
  | 'indexPrivate'
  | 'indexPublic'
  | 'storiesPrivate'
  | 'storiesPublic'
  | 'iframe'
  | 'metadata';

function respond(result: ResponseResult): Promise<Response> {
  const { err, ok, status, url, response } = result;
  if (err) {
    return Promise.reject(err);
  }

  return Promise.resolve({
    ok: ok ?? !!response,
    status: status ?? (ok ? 200 : 500),
    url,
    json: response,
  } as Response);
}

const setupResponses = ({
  indexPrivate,
  indexPublic,
  storiesPrivate,
  storiesPublic,
  iframe,
  metadata,
}: Partial<Record<ResponseKeys, ResponseResult>>) => {
  fetchMock.mockClear();
  store.setState.mockClear();

  fetchMock.mockImplementation((l, o) => {
    if (typeof l !== 'string') {
      throw new Error('Wrong request type');
    }

    if (l.includes('index') && o?.credentials === 'include' && indexPrivate) {
      return respond(indexPrivate);
    }
    if (l.includes('index') && o?.credentials === 'omit' && indexPublic) {
      return respond(indexPublic);
    }
    if (l.includes('stories') && o?.credentials === 'include' && storiesPrivate) {
      return respond(storiesPrivate);
    }
    if (l.includes('stories') && o?.credentials === 'omit' && storiesPublic) {
      return respond(storiesPublic);
    }
    if (l.includes('iframe') && iframe) {
      return respond(iframe);
    }
    if (l.includes('metadata') && metadata) {
      return respond(metadata);
    }
    throw new Error(`Called URL ${l} without setting up mock`);
  });
};

describe('Refs API', () => {
  describe('getSourceType(source)', () => {
    describe('edge cases', () => {
      it('returns "local" when source matches location with /index.html in path', () => {
        vi.stubGlobal('location', {
          origin: 'https://storybook.js.org',
          pathname: '/storybook/iframe.html',
        });
        expect(getSourceType('https://storybook.js.org/storybook/iframe.html')).toEqual([
          'local',
          'https://storybook.js.org/storybook',
        ]);
      });
      it('returns "correct url" when source does not match location', () => {
        expect(getSourceType('https://external.com/storybook/')).toEqual([
          'external',
          'https://external.com/storybook',
        ]);
      });
    });
    it('returns "local" when source matches location', () => {
      expect(getSourceType('https://storybook.js.org/storybook/iframe.html')).toEqual([
        'local',
        'https://storybook.js.org/storybook',
      ]);
    });
    it('returns "external" when source does not match location', () => {
      expect(getSourceType('https://external.com/storybook/iframe.html')).toEqual([
        'external',
        'https://external.com/storybook',
      ]);
    });
  });

  describe('checkRef', () => {
    it('on initialization it checks refs', async () => {
      // given
      initRefs({ provider, store } as any);

      // the `runCheck` is async, so we need to wait for it to finish
      await vi.waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2));

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/stories.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);
    });

    it('passes version when set on the ref', async () => {
      // given
      vi.stubGlobal('REFS', {
        fake: {
          id: 'fake',
          url: 'https://example.com',
          title: 'Fake',
          version: '2.1.3-rc.2',
        },
      });
      initRefs({ provider, store } as any);

      // the `runCheck` is async, so we need to wait for it to finish
      await vi.waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2));

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json?version=2.1.3-rc.2",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/stories.json?version=2.1.3-rc.2",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);
    });

    it('checks refs (all fail)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: false,
          response: async () => {
            throw new Error('Failed to fetch');
          },
        },
        storiesPrivate: {
          ok: false,
          response: async () => {
            throw new Error('Failed to fetch');
          },
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/stories.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "indexError": [SB_MANAGER_API_0002 (ComposedIndexError): Could not load the composed Storybook index. Unexpected response: 500],
              "indexLoading": false,
              "internal_index": undefined,
              "loginUrl": undefined,
              "storyUpdates": undefined,
              "title": "Fake",
              "type": "auto-inject",
              "url": "https://example.com",
            },
          },
        }
      `);
    });

    it('checks refs (all throw)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          err: new Error('TypeError: Failed to fetch'),
        },
        storiesPrivate: {
          err: new Error('TypeError: Failed to fetch'),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/stories.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "indexError": [Error: TypeError: Failed to fetch],
              "indexLoading": false,
              "internal_index": undefined,
              "loginUrl": undefined,
              "storyUpdates": undefined,
              "title": "Fake",
              "type": "auto-inject",
              "url": "https://example.com",
            },
          },
        }
      `);
    });

    it('checks refs (index throws)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          err: new Error('TypeError: Failed to fetch'),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ v: 3, stories: {} }),
        },
        metadata: {
          ok: true,
          response: async () => ({
            versions: {},
          }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/stories.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/metadata.json",
            {
              "cache": "no-cache",
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);
    });

    it('checks refs (metadata throws)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: true,
          response: async () => ({ v: 5, entries: {} }),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ v: 3, stories: {} }),
        },
        metadata: {
          err: new Error('TypeError: Failed to fetch'),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/metadata.json",
            {
              "cache": "no-cache",
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "indexAccessDenied": false,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": {
                "entries": {},
                "v": 5,
              },
              "loginUrl": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
            },
          },
        }
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "indexAccessDenied": false,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": {
                "entries": {},
                "v": 5,
              },
              "loginUrl": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
            },
          },
        }
      `);
    });

    it('checks refs (success)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: true,
          response: async () => ({ v: 5, entries: {} }),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ v: 3, stories: {} }),
        },
        metadata: {
          ok: true,
          response: async () => ({
            versions: {},
          }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/metadata.json",
            {
              "cache": "no-cache",
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "indexAccessDenied": false,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": {
                "entries": {},
                "v": 5,
              },
              "loginUrl": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
              "versions": {},
            },
          },
        }
      `);
    });

    describe('when the index is served from another URL after a redirect', () => {
      const checkRedirectedRef = async (indexUrl: string) => {
        const { api } = initRefs({ provider, store } as any, { runCheck: false });
        setupResponses({
          indexPrivate: {
            ok: true,
            url: indexUrl,
            response: async () => ({ v: 5, entries: {} }),
          },
          storiesPrivate: { ok: false },
          metadata: { ok: true, response: async () => ({}) },
        });

        await api.checkRef({ id: 'fake', url: 'https://example.com', title: 'Fake' });

        return store.setState.mock.calls.at(-1)![0].refs.fake.url;
      };

      it('composes the ref from the origin that served its index in dev mode', async () => {
        vi.stubGlobal('CONFIG_TYPE', 'DEVELOPMENT');

        await expect(
          checkRedirectedRef('https://www.example.com/storybook/index.json')
        ).resolves.toBe('https://www.example.com/storybook');
      });

      it('keeps the configured URL when the index is served from the same origin', async () => {
        vi.stubGlobal('CONFIG_TYPE', 'DEVELOPMENT');

        await expect(checkRedirectedRef('https://example.com/storybook/index.json')).resolves.toBe(
          'https://example.com'
        );
      });

      it('keeps the configured URL in a built Storybook', async () => {
        vi.stubGlobal('CONFIG_TYPE', 'PRODUCTION');

        await expect(
          checkRedirectedRef('https://www.example.com/storybook/index.json')
        ).resolves.toBe('https://example.com');
      });
    });

    it('checks refs (not replace versions)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: true,
          response: async () => ({ v: 5, entries: {} }),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ v: 3, stories: {} }),
        },
        metadata: {
          ok: true,
          response: async () => ({
            versions: {},
          }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
        versions: { a: 'http://example.com/a', b: 'http://example.com/b' },
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/metadata.json",
            {
              "cache": "no-cache",
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "indexAccessDenied": false,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": {
                "entries": {},
                "v": 5,
              },
              "loginUrl": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
              "versions": {
                "a": "http://example.com/a",
                "b": "http://example.com/b",
              },
            },
          },
        }
      `);
    });

    it('checks refs (auth)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: true,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
        metadata: {
          ok: true,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "indexAccessDenied": true,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": undefined,
              "loginUrl": "https://example.com/login",
              "storyUpdates": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
            },
          },
        }
      `);
    });

    it('checks refs (auth with 401)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: false,
          status: 401,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
        storiesPrivate: {
          ok: false,
          status: 401,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
        metadata: {
          ok: false,
          status: 401,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "indexAccessDenied": true,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": undefined,
              "loginUrl": "https://example.com/login",
              "storyUpdates": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
            },
          },
        }
      `);
    });

    it('checks refs (basic-auth)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: true,
          response: async () => ({ v: 5, entries: {} }),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ v: 3, stories: {} }),
        },
        metadata: {
          ok: true,
          response: async () => ({ versions: {} }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://user:pass@example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
                "Authorization": "Basic dXNlcjpwYXNz",
              },
            },
          ],
          [
            "https://example.com/metadata.json",
            {
              "cache": "no-cache",
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
                "Authorization": "Basic dXNlcjpwYXNz",
              },
            },
          ],
        ]
      `);
    });

    it('checks refs (mixed)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      fetchMock.mockClear();
      store.setState.mockClear();

      setupResponses({
        indexPrivate: {
          ok: true,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ loginUrl: 'https://example.com/login' }),
        },
        metadata: {
          ok: true,
          response: async () => ({
            versions: { '1.0.0': 'https://example.com/v1', '2.0.0': 'https://example.com' },
          }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "indexAccessDenied": true,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": undefined,
              "loginUrl": "https://example.com/login",
              "storyUpdates": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
            },
          },
        }
      `);
    });

    it('checks refs (serverside-success)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPublic: {
          ok: true,
          response: async () => ({ v: 5, entries: {} }),
        },
        storiesPublic: {
          ok: true,
          response: async () => ({ v: 3, stories: {} }),
        },
        metadata: {
          ok: true,
          response: async () => ({
            versions: {},
          }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
        type: 'server-checked',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "omit",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/metadata.json",
            {
              "cache": "no-cache",
              "credentials": "omit",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "indexAccessDenied": false,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": {
                "entries": {},
                "v": 5,
              },
              "loginUrl": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
              "versions": {},
            },
          },
        }
      `);
    });

    it('checks refs (serverside-fail)', async () => {
      // given
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      setupResponses({
        indexPrivate: {
          ok: true,
          response: async () => ({ v: 5, entries: {} }),
        },
        storiesPrivate: {
          ok: true,
          response: async () => ({ v: 3, stories: {} }),
        },
        metadata: {
          ok: true,
          response: async () => ({
            versions: {},
          }),
        },
      });

      await api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
        type: 'unknown',
      });

      expect(fetchRequests()).toMatchInlineSnapshot(`
        [
          [
            "https://example.com/index.json",
            {
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
          [
            "https://example.com/metadata.json",
            {
              "cache": "no-cache",
              "credentials": "include",
              "headers": {
                "Accept": "application/json",
              },
            },
          ],
        ]
      `);

      expect(store.setState.mock.calls.at(-1)![0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "indexAccessDenied": false,
              "indexError": undefined,
              "indexLoading": false,
              "internal_index": {
                "entries": {},
                "v": 5,
              },
              "loginUrl": undefined,
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
              "versions": {},
            },
          },
        }
      `);
    });

    describe('v3 compatibility', () => {
      it('infers docs only if there is only one story and it has the name "Page"', async () => {
        // given
        const { api } = initRefs({ provider, store } as any, { runCheck: false });

        const index = {
          v: 3,
          stories: {
            'component-a--page': {
              id: 'component-a--page',
              title: 'Component A',
              name: 'Page', // Called "Page" but not only story
              importPath: './path/to/component-a.ts',
            },
            'component-a--story-2': {
              id: 'component-a--story-2',
              title: 'Component A',
              name: 'Story 2',
              importPath: './path/to/component-a.ts',
            },
            'component-b--page': {
              id: 'component-b--page',
              title: 'Component B',
              name: 'Page', // Page and only story
              importPath: './path/to/component-b.ts',
            },
            'component-c--story-4': {
              id: 'component-c--story-4',
              title: 'Component c',
              name: 'Story 4', // Only story but not page
              importPath: './path/to/component-c.ts',
            },
          },
        };

        setupResponses({
          indexPrivate: { ok: false },
          storiesPrivate: {
            ok: true,
            response: async () => index,
          },
          metadata: {
            ok: true,
            response: async () => ({
              versions: {},
            }),
          },
        });

        await api.checkRef({
          id: 'fake',
          url: 'https://example.com',
          title: 'Fake',
        });

        const { refs } = store.setState.mock.calls.at(-1)![0];
        const hash = refs.fake.index;

        // We need exact key ordering, even if in theory JS doesn't guarantee it
        expect(Object.keys(hash)).toEqual([
          'component-a',
          'component-a--page',
          'component-a--story-2',
          'component-b--page',
          'component-c',
          'component-c--story-4',
        ]);
        expect(hash['component-a--page'].type).toBe('story');
        expect(hash['component-a--story-2'].type).toBe('story');
        expect(hash['component-b--page'].type).toBe('docs');
        expect(hash['component-c--story-4'].type).toBe('story');
      });

      it('prefers parameters.docsOnly to inferred docsOnly status', async () => {
        const { api } = initRefs({ provider, store } as any, { runCheck: false });

        const index = {
          v: 3,
          stories: {
            'component-a--docs': {
              id: 'component-a--docs',
              title: 'Component A',
              name: 'Docs', // Called 'Docs' rather than 'Page'
              importPath: './path/to/component-a.ts',
              parameters: {
                docsOnly: true,
              },
            },
          },
        };
        setupResponses({
          indexPrivate: { ok: false },
          storiesPrivate: {
            ok: true,
            response: async () => index,
          },
          metadata: {
            ok: true,
            response: async () => ({
              versions: {},
            }),
          },
        });

        await api.checkRef({
          id: 'fake',
          url: 'https://example.com',
          title: 'Fake',
        });

        const { refs } = store.setState.mock.calls.at(-1)![0];
        const hash = refs.fake.index;

        // We need exact key ordering, even if in theory JS doesn't guarantee it
        expect(Object.keys(hash)).toEqual(['component-a--docs']);
        expect(hash['component-a--docs'].type).toBe('docs');
      });
    });
  });

  describe('setRef', () => {
    it('can filter', async () => {
      const index: StoryIndex = {
        v: 5,
        entries: {
          'a--1': {
            id: 'a--1',
            title: 'A',
            name: '1',
            importPath: './path/to/a1.ts',
            type: 'story',
            subtype: 'story',
          },
          'a--2': {
            id: 'a--2',
            title: 'A',
            name: '2',
            importPath: './path/to/a2.ts',
            type: 'story',
            subtype: 'story',
          },
        },
      };

      const transformOptions = {
        provider: provider as any,
        docsOptions: {},
        filters: {},
        allStatuses: {},
      };
      const initialState: Partial<State> = {
        refs: {
          fake: {
            id: 'fake',
            url: 'https://example.com',
            previewInitialized: true,
            index: transformStoryIndexToStoriesHash(index, transformOptions),
            filteredIndex: transformStoryIndexToStoriesHash(index, transformOptions),
            internal_index: index,
          },
        },
      };

      const store = createMockStore(initialState);
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      await expect(api.getRefs().fake.index).toEqual(
        expect.objectContaining({ 'a--2': expect.anything() })
      );

      const stateWithFilters: Partial<State> = {
        filters: {
          fake: (a) => a.name.includes('1'),
        },
      };

      await store.setState(stateWithFilters);

      await api.setRef('fake', { storyIndex: index });

      await expect(api.getRefs().fake.filteredIndex).toEqual(
        expect.objectContaining({ 'a--1': expect.anything() })
      );
      await expect(api.getRefs().fake.filteredIndex).not.toEqual(
        expect.objectContaining({ 'a--2': expect.anything() })
      );
    });

    it('re-applies cached runtime story enrichment when rebuilding the index (#34553)', async () => {
      const index: StoryIndex = {
        v: 5,
        entries: {
          'a--1': {
            id: 'a--1',
            title: 'A',
            name: '1',
            importPath: './path/to/a1.ts',
            type: 'story',
            subtype: 'story',
          },
        },
      };

      // Simulate a ref whose story got enriched at runtime (via STORY_PREPARED) before/independent of
      // its static index being (re)composed. The enrichment is cached on `storyUpdates`.
      const initialState: Partial<State> = {
        filters: {},
        refs: {
          fake: {
            id: 'fake',
            url: 'https://example.com',
            previewInitialized: true,
            storyUpdates: {
              'a--1': { prepared: true, argTypes: { label: { name: 'label' } } as any },
            },
          },
        },
      };

      const store = createMockStore(initialState);
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      // The incoming static index has no argTypes; the cached enrichment must survive the rebuild.
      await api.setRef('fake', { storyIndex: index });

      const rebuilt = api.getRefs().fake.index?.['a--1'] as any;
      expect(rebuilt.argTypes).toEqual({ label: { name: 'label' } });
      expect(rebuilt.prepared).toBe(true);
    });
  });

  it('errors on unknown version', async () => {
    // given
    const { api } = initRefs({ provider, store } as any, { runCheck: false });

    setupResponses({
      indexPrivate: {
        ok: false,
      },
      storiesPrivate: {
        ok: true,
        response: async () => ({ stories: {} }),
      },
      metadata: {
        ok: true,
        response: async () => ({
          versions: {},
        }),
      },
    });

    await api.checkRef({ id: 'fake', url: 'https://example.com' });
    expect(store.setState.mock.calls.at(-1)![0].refs.fake.indexError.message).toContain(
      'Composition: Missing stories.json version'
    );
  });
  describe('index discovery', () => {
    const source = { id: 'fake', url: 'https://example.com', previewInitialized: false };
    const index = { v: 5, entries: {} };
    function setup() {
      const store = createMockStore({ refs: { fake: source }, filters: {} });
      return initRefs({ provider, store } as unknown as ModuleArgs, { runCheck: false }).api;
    }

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

    it('allows legacy preview fallback on a different version after denial', async () => {
      const api = setup();
      setupResponses({ indexPrivate: { status: 403 } });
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

    it.each([401, 403])(
      'drops cached entries on HTTP %i even when the legacy endpoint succeeds',
      async (status) => {
        const api = setup();
        await api.setRef('fake', { storyIndex: index as StoryIndex, storyUpdates: {} });
        setupResponses({ indexPrivate: { status }, storiesPrivate: { response: () => index } });
        await api.checkRef(source);
        expect(api.getRefs().fake.indexError).toBeDefined();
        expect(api.getRefs().fake.index).toBeUndefined();
        expect(api.getRefs().fake.internal_index).toBeUndefined();
        expect(api.getRefs().fake.storyUpdates).toBeUndefined();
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

  describe('updateRef', () => {
    it('keeps an update to another ref that is not committed yet', async () => {
      const refs: API_Refs = {
        a: { id: 'a', url: 'https://a.example.com', title: 'A', previewInitialized: false },
        b: { id: 'b', url: 'https://b.example.com', title: 'B', previewInitialized: false },
      };
      vi.stubGlobal('REFS', refs);
      const store = createCommitLaggingStore({ refs });
      const { api } = initRefs({ provider, store } as any, { runCheck: false });

      await Promise.all([
        api.updateRef('a', { previewInitialized: true }),
        api.updateRef('b', { previewInitialized: true }),
      ]);

      expect(api.getRefs().a.previewInitialized).toBe(true);
      expect(api.getRefs().b.previewInitialized).toBe(true);
    });
  });
});
