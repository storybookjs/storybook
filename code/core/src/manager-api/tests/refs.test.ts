import { onTestFinished, beforeEach, describe, expect, it, vi } from 'vitest';

import { FEDERATION_INDEX_INVALIDATED } from 'storybook/internal/core-events';
import type { API_Refs, StoryIndex } from 'storybook/internal/types';

import { transformStoryIndexToStoriesHash } from '../lib/stories.ts';
import { getSourceType, init as initRefs } from '../modules/refs.ts';
import type { State } from '../root.tsx';
import type Store from '../store.ts';
import { createCommitLaggingStore } from '../test-utils/store.ts';

const fetchMock = vi.fn(() => Promise.resolve({})) as unknown as ReturnType<
  typeof vi.fn<typeof fetch>
>;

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
      await vi.waitFor(() => fetchMock.mock.calls.length > 0);

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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
      await vi.waitFor(() => fetchMock.mock.calls.length > 0);

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "indexError": {
                "message": "Error: Loading of ref failed
          at fetch (lib/api/src/modules/refs.ts)

        URL: https://example.com

        We weren't able to load the above URL,
        it's possible a CORS error happened.

        Please check your dev-tools network tab.",
              },
              "internal_index": undefined,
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "indexError": {
                "message": "Error: Loading of ref failed
          at fetch (lib/api/src/modules/refs.ts)

        URL: https://example.com

        We weren't able to load the above URL,
        it's possible a CORS error happened.

        Please check your dev-tools network tab.",
              },
              "internal_index": undefined,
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "internal_index": {
                "entries": {},
                "v": 5,
              },
              "title": "Fake",
              "type": "lazy",
              "url": "https://example.com",
            },
          },
        }
      `);

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "internal_index": {
                "entries": {},
                "v": 5,
              },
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "internal_index": {
                "entries": {},
                "v": 5,
              },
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

        return store.setState.mock.calls[0][0].refs.fake.url;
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "internal_index": {
                "entries": {},
                "v": 5,
              },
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "internal_index": undefined,
              "loginUrl": "https://example.com/login",
              "title": "Fake",
              "type": "auto-inject",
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "internal_index": undefined,
              "loginUrl": "https://example.com/login",
              "title": "Fake",
              "type": "auto-inject",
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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
            "https://example.com/stories.json",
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": undefined,
              "id": "fake",
              "index": undefined,
              "internal_index": undefined,
              "loginUrl": "https://example.com/login",
              "title": "Fake",
              "type": "auto-inject",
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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
            "https://example.com/stories.json",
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "internal_index": {
                "entries": {},
                "v": 5,
              },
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

      expect(fetchMock.mock.calls).toMatchInlineSnapshot(`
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

      expect(store.setState.mock.calls[0][0]).toMatchInlineSnapshot(`
        {
          "refs": {
            "fake": {
              "filteredIndex": {},
              "id": "fake",
              "index": {},
              "internal_index": {
                "entries": {},
                "v": 5,
              },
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

        const { refs } = store.setState.mock.calls[0][0];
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

        const { refs } = store.setState.mock.calls[0][0];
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

    await expect(
      api.checkRef({
        id: 'fake',
        url: 'https://example.com',
        title: 'Fake',
      })
    ).rejects.toThrow('Composition: Missing stories.json version');
  });
  it('adds late projects in configuration order without replacing a running preview', async () => {
    vi.stubGlobal('REFS', {});
    vi.stubGlobal('STORYBOOK_PROJECTS_URL', './projects.json');
    const store = createMockStore({ refs: {}, filters: {} });
    const on = vi.fn();
    const shop = {
      id: 'shop',
      title: 'Shop',
      url: './indexes/shop',
      project: { kind: 'local', indexBase: './indexes/shop', startUrl: './start/shop' },
    };
    const docs = {
      id: 'docs',
      title: 'Docs',
      url: './indexes/docs',
      project: { kind: 'local', indexBase: './indexes/docs', startUrl: './start/docs' },
    };
    const index = { v: 5, entries: {} };
    const last = Promise.withResolvers<Response>();
    fetchMock
      .mockReset()
      .mockReturnValueOnce(respond({ response: () => ({ refs: [shop], complete: false }) }))
      .mockReturnValueOnce(respond({ response: () => index }))
      .mockReturnValueOnce(last.promise)
      .mockReturnValueOnce(respond({ response: () => index }));
    try {
      const { api } = initRefs({
        refId: 'shop',
        provider: { ...provider, channel: { on } },
        store,
      } as unknown as Parameters<typeof initRefs>[0]);
      await vi.waitFor(() => expect(api.getRefs().shop?.internal_index).toBe(index));
      await api.updateRef('shop', {
        url: 'http://localhost:6011',
        project: { ...shop.project, kind: 'local', started: true },
      });
      last.resolve(await respond({ response: () => ({ refs: [docs, shop], complete: true }) }));
      await vi.waitFor(() => expect(api.getRefs().docs?.internal_index).toBe(index));
      expect(Object.keys(api.getRefs())).toEqual(['docs', 'shop']);
      expect(api.getRefs().shop.url).toBe('http://localhost:6011');
      expect(api.getRefs().shop.project).toEqual({ ...shop.project, started: true });
      expect(fetchMock.mock.calls).toEqual([
        ['./projects.json?target=shop'],
        [shop.url + '/index.json'],
        ['./projects.json'],
        [docs.url + '/index.json'],
      ]);
      await api.updateRef('docs', { previewInitialized: true });
      expect(Object.keys(api.getRefs())).toEqual(['docs', 'shop']);
    } finally {
      vi.stubGlobal('STORYBOOK_PROJECTS_URL', undefined);
    }
  });
  function discoverLocal(refs: API_Refs) {
    onTestFinished(() => {
      vi.stubGlobal('STORYBOOK_PROJECTS_URL', undefined);
    });
    vi.stubGlobal('REFS', {});
    vi.stubGlobal('STORYBOOK_PROJECTS_URL', './projects.json');
    const projects = Object.values(refs).map(({ id, url }) => ({
      id,
      url,
      project: { kind: 'local', indexBase: url, startUrl: url + '/start' },
    }));
    fetchMock
      .mockReset()
      .mockReturnValueOnce(respond({ response: () => ({ refs: projects, complete: true }) }));
    return createMockStore({ refs: {}, filters: {} });
  }
  it('resumes discovery after network and server failures', async () => {
    const store = discoverLocal({});
    fetchMock
      .mockReset()
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValueOnce(respond({ ok: false, status: 503 }))
      .mockReturnValueOnce(
        respond({
          response: () => ({
            refs: [{ id: 'shop', url: './shop', project: { kind: 'error' } }],
            complete: true,
          }),
        })
      )
      .mockReturnValueOnce(
        respond({ response: () => ({ indexError: { message: 'broken project' } }) })
      );
    const { api } = initRefs({ provider, store } as unknown as Parameters<typeof initRefs>[0]);
    await vi.waitFor(() => expect(api.getRefs().shop?.indexError?.message).toBe('broken project'), {
      timeout: 2500,
    });
    expect(fetchMock.mock.calls).toEqual([
      ['./projects.json'],
      ['./projects.json'],
      ['./projects.json'],
      ['./shop/index.json'],
    ]);
  });

  it('publishes local indexes in bounded groups, including failed requests', async () => {
    const refs: API_Refs = {};
    for (let i = 0; i < 18; i++) {
      const id = 'app' + i;
      refs[id] = { id, url: './__federation/local/' + id, previewInitialized: false };
    }
    const store = discoverLocal(refs);
    const index = { v: 5, entries: {} };
    fetchMock
      .mockResolvedValue(await respond({ response: () => index }))
      .mockRejectedValueOnce(new Error('offline'));
    const { api } = initRefs({ provider, store, refId: 'app17' } as unknown as Parameters<
      typeof initRefs
    >[0]);

    await vi.waitFor(() => expect(api.getRefs().app16.internal_index).toEqual(index));
    expect(api.getRefs().app17.indexError).toMatchObject({ message: 'offline' });
    expect(api.getRefs().app1.internal_index).toEqual(index);
    expect(Object.keys(api.getRefs())).toEqual(Object.keys(refs));
    expect(fetchMock.mock.calls.slice(0, 2)).toEqual([
      ['./projects.json?target=app17'],
      ['./__federation/local/app17/index.json'],
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(19);
    expect(store.setState).toHaveBeenCalledTimes(4);
  });

  it('keeps a newer index and started preview when a slow sibling finishes', async () => {
    const refs: API_Refs = {};
    for (const id of ['first', 'shop', 'slow']) {
      refs[id] = { id, url: './__federation/local/' + id, previewInitialized: false };
    }
    const store = discoverLocal(refs);
    const on = vi.fn();
    const slow = Promise.withResolvers<Response>();
    const initial = { v: 5, entries: {} };
    const fresh = { v: 5, entries: {} };
    fetchMock
      .mockReturnValueOnce(respond({ response: () => initial }))
      .mockReturnValueOnce(respond({ response: () => initial }))
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(respond({ response: () => fresh }));
    const { api } = initRefs({
      provider: { ...provider, channel: { on } },
      store,
    } as unknown as Parameters<typeof initRefs>[0]);
    const refresh = on.mock.calls.find(([event]) => event === FEDERATION_INDEX_INVALIDATED)![1];
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    refresh('shop');
    await vi.waitFor(() => expect(api.getRefs().shop.internal_index).toBe(fresh));
    const url = 'http://127.0.0.1:6009';
    await api.updateRef('slow', { url });
    slow.resolve(await respond({ response: () => initial }));
    await vi.waitFor(() => expect(api.getRefs().slow.internal_index).toBe(initial));
    expect(api.getRefs().slow.url).toBe(url);
    expect(api.getRefs().shop.internal_index).toBe(fresh);
  });

  it('refreshes only the local index and preserves an already started preview', async () => {
    const url = './__federation/local/shop';
    const refs: API_Refs = { shop: { id: 'shop', url, title: 'Shop', previewInitialized: false } };
    const store = discoverLocal(refs);
    const on = vi.fn();
    const initial = { v: 5, entries: {} };
    const next = {
      v: 5,
      entries: {
        'shop--new': {
          id: 'shop--new',
          type: 'story',
          subtype: 'story',
          title: 'Shop',
          name: 'New',
          importPath: './shop.stories.ts',
        },
      },
    };
    fetchMock
      .mockReturnValueOnce(respond({ response: () => initial }))
      .mockReturnValueOnce(respond({ response: () => next }));
    const { api } = initRefs({
      provider: { ...provider, channel: { on } },
      store,
    } as unknown as Parameters<typeof initRefs>[0]);
    await vi.waitFor(() => expect(api.getRefs().shop.internal_index).toEqual(initial));
    const origin = 'http://127.0.0.1:6009';
    const project = api.getRefs().shop.project;
    if (project?.kind !== 'local') throw new TypeError('Expected local project');
    await api.updateRef('shop', {
      url: origin,
      project: { ...project, started: true },
      type: 'auto-inject',
    });
    const refresh = on.mock.calls.find(([event]) => event === FEDERATION_INDEX_INVALIDATED)![1];
    refresh('other');
    refresh('shop');
    await vi.waitFor(() => expect(api.getRefs().shop.index?.['shop--new']).toBeDefined());
    expect(api.getRefs().shop).toMatchObject({
      url: origin,
      type: 'auto-inject',
      project: { started: true },
    });
    expect(fetchMock.mock.calls).toEqual([
      ['./projects.json'],
      [url + '/index.json'],
      [url + '/index.json'],
    ]);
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

describe('ensurePreview', () => {
  function setup() {
    const refs: API_Refs = {
      shop: {
        id: 'shop',
        previewInitialized: false,
        title: 'Shop',
        url: './indexes/shop',
        project: { kind: 'local', indexBase: './indexes/shop', startUrl: './start/shop' },
      },
      docs: {
        id: 'docs',
        previewInitialized: false,
        title: 'Docs',
        url: 'https://docs.example.com',
        project: { kind: 'static' },
      },
      ui: { id: 'ui', previewInitialized: false, title: 'UI', url: 'https://ui.example.com' },
    };
    vi.stubGlobal('REFS', refs);
    const store = createMockStore({ refs });
    fetchMock.mockReset();
    return initRefs({ provider, store } as any, { runCheck: false }).api;
  }

  it('shares startup across callers and exposes the preview URL when it resolves', async () => {
    const api = setup();
    const url = 'http://localhost:6011';
    fetchMock.mockReturnValueOnce(respond({ response: () => ({ url }) }));
    await Promise.all([api.ensurePreview('shop'), api.ensurePreview('shop')]);
    expect(api.getRefs().shop).toMatchObject({ url, project: { started: true } });
    await api.ensurePreview('shop');
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('./start/shop', {
      method: 'POST',
      headers: { 'X-Storybook-Project': 'shop' },
    });
  });

  it('skips static projects and ordinary Composition refs', async () => {
    const api = setup();
    await api.ensurePreview('ui');
    await api.ensurePreview('docs');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('allows a failed start to be retried', async () => {
    const api = setup();
    fetchMock
      .mockReturnValueOnce(respond({ ok: false }))
      .mockReturnValueOnce(respond({ response: () => ({ url: 'http://localhost:6012' }) }));
    await expect(api.ensurePreview('shop')).rejects.toThrow('Failed to start preview');
    await api.ensurePreview('shop');
    expect(api.getRefs().shop.url).toBe('http://localhost:6012');
  });

  it('does not overwrite a replacement project with a stale preview URL', async () => {
    const api = setup();
    const pending = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(pending.promise);
    const start = api.ensurePreview('shop');
    await api.updateRef('shop', { project: { kind: 'static' }, url: 'https://shop.example.com' });
    pending.resolve(await respond({ response: () => ({ url: 'http://localhost:6011' }) }));
    await expect(start).rejects.toThrow('changed during preview startup');
    expect(api.getRefs().shop.url).toBe('https://shop.example.com');
  });
});
