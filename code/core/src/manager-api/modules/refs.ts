import { ComposedIndexError } from 'storybook/internal/manager-errors';
import type {
  API_ComposedRef,
  API_ComposedRefUpdate,
  API_IndexHash,
  API_RefStoryRuntimeData,
  API_Refs,
  API_SetRefData,
  StoryIndex,
} from 'storybook/internal/types';

import { transformStoryIndexToStoriesHash } from '../lib/stories.ts';
import type { ModuleFn } from '../lib/types.tsx';

export interface SubState {
  refs: API_Refs;
}

export interface SubAPI {
  /**
   * Finds a composed ref by its source.
   *
   * @param {string} source - The source/URL of the composed ref.
   * @returns {API_ComposedRef} - The composed ref object.
   */
  findRef: (source: string) => API_ComposedRef;
  /**
   * Sets a composed ref by its ID and data.
   *
   * @param {string} id - The ID of the composed ref.
   * @param {API_SetRefData} data - The data to set for the composed ref.
   * @param {boolean} [ready] - Whether the composed ref is ready.
   */
  setRef: (id: string, data: API_SetRefData, ready?: boolean) => void;
  /**
   * Updates a composed ref by its ID and update object.
   *
   * @param {string} id - The ID of the composed ref.
   * @param {API_ComposedRefUpdate} ref - The update object for the composed ref.
   */
  updateRef: (id: string, ref: API_ComposedRefUpdate) => Promise<void>;
  /**
   * Gets all composed refs.
   *
   * @returns {API_Refs} - The composed refs object.
   */
  getRefs: () => API_Refs;
  /**
   * Checks if a composed ref is valid.
   *
   * @param {API_SetRefData} ref - The composed ref to check.
   * @returns {Promise<void>} - A promise that resolves when the check is complete.
   */
  checkRef: (ref: API_SetRefData) => Promise<void>;
  /** Reloads the selected version using the original request credentials. */
  retryRef: (id: string) => Promise<void>;
  /**
   * Changes the version of a composed ref by its ID and URL.
   *
   * @param {string} id - The ID of the composed ref.
   * @param {string} url - The new URL for the composed ref.
   */
  changeRefVersion: (id: string, url: string) => Promise<void>;
  /**
   * Changes the state of a composed ref by its ID and previewInitialized flag.
   *
   * @param {string} id - The ID of the composed ref.
   * @param {boolean} previewInitialized - The new previewInitialized flag for the composed ref.
   */
  changeRefState: (id: string, previewInitialized: boolean) => void;
}

export const getSourceType = (source: string, refId?: string) => {
  const { origin: localOrigin, pathname: localPathname } = location;
  const { origin: sourceOrigin, pathname: sourcePathname } = new URL(source);

  const localFull = `${localOrigin + localPathname}`.replace(/\/[^\/]*$/, '');
  const sourceFull = `${sourceOrigin + sourcePathname}`.replace(/\/[^\/]*$/, '');

  if (localFull === sourceFull) {
    return ['local', sourceFull];
  }
  if (refId || source) {
    return ['external', sourceFull];
  }
  return [null, null];
};

const addRefIds = (input: API_IndexHash, ref: API_ComposedRef): API_IndexHash => {
  return Object.entries(input).reduce((acc, [id, item]) => {
    return { ...acc, [id]: { ...item!, refId: ref.id } };
  }, {} as API_IndexHash);
};

// A composed ref's story/docs entries are enriched at runtime from the preview's STORY_PREPARED /
// DOCS_PREPARED events (args, argTypes, parameters, prepared) — data that is NOT in the ref's static
// story index. That enrichment is cached per ref (`ref.storyUpdates`) and re-applied here whenever
// `setRef` rebuilds the hash from the static index, so it is not wiped by re-composition and is
// applied even when it arrives before the index is first composed (the deep-link race in #34553).
const applyRefStoryUpdates = (
  index: API_IndexHash,
  storyUpdates: API_RefStoryRuntimeData | undefined
): API_IndexHash => {
  if (!storyUpdates) {
    return index;
  }
  Object.entries(storyUpdates).forEach(([id, update]) => {
    const entry = index[id];
    if (entry && (entry.type === 'story' || entry.type === 'docs')) {
      index[id] = { ...entry, ...update } as API_IndexHash[string];
    }
  });
  return index;
};

const MAX_CONCURRENT_REFS = 4;
const REF_TIMEOUT_MS = 15_000;
const LEGACY_FALLBACK_RESERVE_MS = 5_000;

async function handleRequest(
  request: Promise<Response>
): Promise<API_SetRefData & { denied?: boolean; responseUrl?: string }> {
  try {
    const response = await request;
    if (!response.ok) {
      // Check for 401 responses that may contain loginUrl
      if (response.status === 401 || response.status === 403) {
        try {
          const json = await response.json();
          if (json.loginUrl) {
            return { loginUrl: json.loginUrl };
          }
        } catch {
          // Fall through to error handling if JSON parsing fails
        }
      }
      return {
        denied: response.status === 401 || response.status === 403,
        indexError: new ComposedIndexError(`Unexpected response: ${response.status}`),
      };
    }

    const json = await response.json();

    if (json.entries || json.stories) {
      return { storyIndex: json, responseUrl: response.url };
    }

    return { loginUrl: json.loginUrl, versions: json.versions, sourceUrl: json.sourceUrl };
  } catch (err) {
    return { indexError: err instanceof Error ? err : new ComposedIndexError(String(err)) };
  }
}

interface UrlParseResult {
  url: string;
  authorization: string | undefined;
}

const parseUrl = (url: string): UrlParseResult => {
  const credentialsRegex = /https?:\/\/(.+:.+)@/;
  let cleanUrl = url;
  let authorization;
  const [, credentials] = url.match(credentialsRegex) || [];

  if (credentials) {
    cleanUrl = url.replace(`${credentials}@`, '');
    authorization = btoa(`${credentials}`);
  }
  return {
    url: cleanUrl,
    authorization,
  };
};

// In dev mode, the manager addresses messages to a ref's iframe by the origin of the ref's URL, so a
// ref whose index is served from another origin after a redirect is composed from that origin.
const getRedirectedRefUrl = (refUrl: string, indexResponseUrl: string | undefined): string => {
  if (!indexResponseUrl) {
    return refUrl;
  }
  const served = new URL(indexResponseUrl);
  if (
    served.origin === new URL(refUrl, location.href).origin ||
    !served.pathname.endsWith('/index.json')
  ) {
    return refUrl;
  }
  return served.origin + served.pathname.slice(0, -'/index.json'.length);
};

type IndexResult =
  | { kind: 'loaded'; storyIndex: StoryIndex; responseUrl?: string; metadata: API_SetRefData }
  | { kind: 'login'; loginUrl: string }
  | { kind: 'denied' | 'failed'; error: Error };

async function fetchIndex(
  source: UrlParseResult,
  ref: API_SetRefData,
  signal: AbortSignal,
  revalidate: boolean
): Promise<IndexResult> {
  const query = ref.version ? `?version=${ref.version}` : '';
  const headers: HeadersInit = { Accept: 'application/json' };
  if (source.authorization) {
    headers.Authorization = `Basic ${source.authorization}`;
  }
  const request = (file: string, requestSignal = signal) =>
    handleRequest(
      fetch(`${source.url}/${file}.json${query}`, {
        headers,
        signal: requestSignal,
        credentials: ref.type === 'server-checked' ? 'omit' : 'include',
        ...((revalidate || file === 'metadata') && { cache: 'no-cache' }),
      })
    );

  const modern = await request(
    'index',
    AbortSignal.any([signal, AbortSignal.timeout(REF_TIMEOUT_MS - LEGACY_FALLBACK_RESERVE_MS)])
  );
  const result =
    modern.storyIndex || modern.loginUrl || modern.denied || signal.aborted
      ? modern
      : await request('stories');
  if (result.loginUrl) {
    return { kind: 'login', loginUrl: result.loginUrl };
  }
  if (result.denied) {
    return { kind: 'denied', error: result.indexError! };
  }
  if (!result.storyIndex || signal.aborted) {
    return {
      kind: 'failed',
      error:
        modern.indexError ?? result.indexError ?? new ComposedIndexError('Missing story index'),
    };
  }
  const metadata = await request('metadata');
  if (metadata.loginUrl) {
    return { kind: 'login', loginUrl: metadata.loginUrl };
  }
  return {
    kind: 'loaded',
    storyIndex: result.storyIndex,
    responseUrl: modern.responseUrl,
    metadata,
  };
}

function createRefQueue() {
  const queue: Array<() => void> = [];
  let active = 0;
  return async (run: () => Promise<void>, priority: boolean) => {
    if (active < MAX_CONCURRENT_REFS) {
      active++;
    } else {
      await new Promise<void>((resolve) => {
        if (priority) {
          queue.unshift(resolve);
        } else {
          queue.push(resolve);
        }
      });
    }
    try {
      await run();
    } finally {
      const next = queue.shift();
      if (next) {
        next();
      } else {
        active--;
      }
    }
  };
}

export const init: ModuleFn<SubAPI, SubState> = (
  { store, provider, singleStory, refId, docsOptions = {} },
  { runCheck = true } = {}
) => {
  const refs: API_Refs = (!singleStory && globalThis.REFS) || {};
  const requests = new Map<string, AbortController>();
  const sources = new Map<string, API_SetRefData>(Object.entries(refs));

  const runCheckInQueue = createRefQueue();
  const schedule = async (ref: API_SetRefData, mode: 'startup' | 'retry' | 'check') => {
    const { id, url, version, type } = ref;
    if (!id || !url) {
      return;
    }
    const source = sources.get(id);
    const sameSource = source?.url === url && source.version === version;
    sources.set(id, { id, url, version, type, versions: ref.versions });
    requests.get(id)?.abort();
    const request = new AbortController();
    requests.set(id, request);

    const previous = api.getRefs()[id];
    if (previous && (!previous.indexLoading || !sameSource)) {
      void api.updateRef(id, {
        indexLoading: true,
        ...(!sameSource && { indexAccessDenied: false }),
      });
    }
    const run = async () => {
      if (request.signal.aborted) {
        return;
      }
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(REF_TIMEOUT_MS)]);
      let cleanUrl = previous?.url;
      try {
        const parsed = parseUrl(url);
        cleanUrl = parsed.url;
        const result = await fetchIndex(
          parsed,
          ref,
          signal,
          mode === 'retry' || !!previous?.indexError || !!previous?.internal_index
        );
        if (request.signal.aborted) {
          return;
        }
        if (result.kind === 'failed') {
          throw result.error;
        }
        if (result.kind !== 'loaded') {
          await api.setRef(id, {
            url: cleanUrl,
            type: 'lazy',
            indexAccessDenied: true,
            indexError: result.kind === 'denied' ? result.error : undefined,
            loginUrl: result.kind === 'login' ? result.loginUrl : undefined,
            indexLoading: false,
            storyUpdates: undefined,
          });
          return;
        }
        const { metadata, storyIndex, responseUrl } = result;
        const versions =
          ref.versions && Object.keys(ref.versions).length ? ref.versions : metadata.versions;
        await api.setRef(id, {
          id,
          url:
            globalThis.CONFIG_TYPE === 'DEVELOPMENT'
              ? getRedirectedRefUrl(cleanUrl, responseUrl)
              : cleanUrl,
          ...(metadata.sourceUrl && { sourceUrl: metadata.sourceUrl }),
          storyIndex,
          loginUrl: undefined,
          indexAccessDenied: false,
          indexError: undefined,
          indexLoading: false,
          ...(versions ? { versions } : {}),
          type: 'lazy',
        });
      } catch (error) {
        if (request.signal.aborted) {
          return;
        }
        const current = api.getRefs()[id];
        const indexError = error instanceof Error ? error : new ComposedIndexError(String(error));
        if (current?.internal_index && sameSource) {
          await api.updateRef(id, { indexError, indexLoading: false });
        } else {
          // Legacy previews can send SET_INDEX unless a check explicitly denied access.
          await api.setRef(id, {
            url: cleanUrl,
            type: current?.indexAccessDenied ? 'lazy' : 'auto-inject',
            indexError,
            indexLoading: false,
            loginUrl: undefined,
            storyUpdates: undefined,
          });
        }
      }
    };
    await runCheckInQueue(run, mode !== 'startup');
  };

  const api: SubAPI = {
    findRef: (source): any => {
      const refs = api.getRefs();

      return Object.values(refs).find(({ url }: any) => url.match(source));
    },
    changeRefVersion: async (id, url) => {
      const { versions, title } = api.getRefs()[id];
      const ref: API_SetRefData = {
        id,
        url,
        versions,
        title,
        expanded: true,
      };

      void api.setRef(
        id,
        {
          ...ref,
          type: 'unknown',
          storyUpdates: undefined,
          indexError: undefined,
          loginUrl: undefined,
          version: undefined,
          previewInitialized: false,
          sourceUrl: refs[id]?.sourceUrl,
        },
        false
      );
      await api.checkRef(ref);
    },
    changeRefState: (id, previewInitialized) => {
      void api.updateRef(id, { previewInitialized });
    },
    retryRef: async (id) => {
      const source = sources.get(id);
      if (source) {
        await schedule(source, 'retry');
      }
    },
    checkRef: (ref) => schedule(ref, 'check'),

    getRefs: () => {
      const { refs = {} } = store.getState();

      return refs;
    },

    setRef: async (id, { storyIndex, ...rest }) => {
      if (singleStory) {
        return;
      }
      let internal_index: StoryIndex | undefined;
      let index: API_IndexHash | undefined;
      let filteredIndex: API_IndexHash | undefined;
      const { filters } = store.getState();
      const ref = api.getRefs()[id];

      if (storyIndex) {
        internal_index = storyIndex;

        filteredIndex = transformStoryIndexToStoriesHash(storyIndex, {
          provider,
          docsOptions,
          filters,
          allStatuses: {},
        });
        index = transformStoryIndexToStoriesHash(storyIndex, {
          provider,
          docsOptions,
          filters: {},
          allStatuses: {},
        });
      }

      if (index) {
        index = addRefIds(index, ref);
        index = applyRefStoryUpdates(index, ref?.storyUpdates);
      }
      if (filteredIndex) {
        filteredIndex = addRefIds(filteredIndex, ref);
        filteredIndex = applyRefStoryUpdates(filteredIndex, ref?.storyUpdates);
      }
      await api.updateRef(id, { ...rest, index, filteredIndex, internal_index });
    },

    updateRef: async (id, data) => {
      const current = api.getRefs();
      await store.setState({
        refs: { ...current, [id]: { ...current[id], ...data } },
      });
    },
  };

  const initialState = { ...refs };
  if (runCheck) {
    const ids = Object.keys(refs);
    if (refId && ids.includes(refId)) {
      ids.splice(ids.indexOf(refId), 1);
      ids.unshift(refId);
    }
    for (const id of ids) {
      initialState[id] = { ...refs[id], indexLoading: true };
      void schedule(refs[id], 'startup');
    }
  }

  return {
    api,
    state: {
      refs: initialState,
    },
  };
};
