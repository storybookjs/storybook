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
              "versions": {
                "1.0.0": "https://example.com/v1",
                "2.0.0": "https://example.com",
              },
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

    it('shares the modern timeout across credential attempts and reserves time for legacy discovery', async () => {
      const api = setup();
      setupResponses({
        indexPublic: { status: 403 },
        indexPrivate: { err: new TypeError('Timeout') },
        storiesPublic: { response: () => index },
        metadata: { status: 404 },
      });
      await api.checkRef({ ...source, type: 'server-checked' });
      const signals = fetchMock.mock.calls.map(([, options]) => options?.signal);
      expect(signals[1]).toBe(signals[0]);
      expect(signals[2]).not.toBe(signals[0]);
      expect(api.getRefs().fake.index).toEqual({});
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

    it('keeps an anonymous login link when cookies yield a bare denial', async () => {
      const api = setup();
      const loginUrl = source.url + '/login';
      setupResponses({
        indexPublic: { response: () => ({ loginUrl }) },
        indexPrivate: { status: 403 },
        metadata: { status: 404 },
      });
      await api.checkRef({ ...source, type: 'server-checked' });
      expect(api.getRefs().fake.loginUrl).toBe(loginUrl);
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

    it('bounds optional metadata separately from index discovery', async () => {
      const api = setup();
      const timeout = vi.spyOn(AbortSignal, 'timeout');
      try {
        setupResponses({ indexPrivate: { response: () => index }, metadata: { status: 404 } });
        await api.checkRef(source);
        expect(timeout.mock.calls.some(([ms]) => ms < 10000)).toBe(true);
      } finally {
        timeout.mockRestore();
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
      expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/stories.json'))).toBe(
        false
      );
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
