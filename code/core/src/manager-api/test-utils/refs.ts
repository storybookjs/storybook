import { vi } from 'vitest';
import type { State } from '../root.tsx';
import type Store from '../store.ts';

export const fetchMock = vi.fn<typeof fetch>();
export function setupRefGlobals() {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('REFS', {
    fake: {
      id: 'fake',
      url: 'https://example.com',
      title: 'Fake',
    },
  });
  vi.stubGlobal('location', {
    href: 'https://storybook.js.org/storybook/',
    origin: 'https://storybook.js.org',
    pathname: '/storybook/',
  });
}

export const provider = {
  getConfig: vi.fn().mockReturnValue({}),
};

export function createMockStore(initialState: Partial<State> = {}) {
  let state = initialState;
  return {
    getState: vi.fn(() => state),
    setState: vi.fn((s: typeof state) => {
      state = { ...state, ...s };
      return Promise.resolve(state);
    }),
  } as unknown as Store;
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

export function respond(result: ResponseResult): Promise<Response> {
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

export const setupResponses = ({
  indexPrivate,
  indexPublic,
  storiesPrivate,
  storiesPublic,
  iframe,
  metadata,
}: Partial<Record<ResponseKeys, ResponseResult>>) => {
  fetchMock.mockClear();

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
