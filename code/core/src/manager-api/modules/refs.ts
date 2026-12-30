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

const addRefIds = (input: API_IndexHash, refId: string): API_IndexHash => {
  return Object.entries(input).reduce((acc, [id, item]) => {
    return { ...acc, [id]: { ...item!, refId } };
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
const MODERN_INDEX_TIMEOUT_MS = 10_000;
const METADATA_TIMEOUT_MS = 2_000;

type Source = Pick<API_ComposedRef, 'id' | 'url' | 'version' | 'type' | 'versions'>;
type Metadata = Pick<API_ComposedRef, 'versions' | 'sourceUrl'>;
type Failure = { kind: 'failed'; error: Error };
type Denial = { kind: 'denied'; status: number; error: Error };
type Result<T> =
  | { kind: 'loaded'; data: T; responseUrl: string }
  | { kind: 'login'; loginUrl: string; versions?: Metadata['versions'] }
  | Denial
  | Failure;

function failed(error: unknown): Failure {
  return {
    kind: 'failed',
    error: error instanceof Error ? error : new ComposedIndexError(String(error)),
  };
}

type IndexResult = Result<{ storyIndex: StoryIndex; priorDenial?: Denial }> & Metadata;

interface UrlParseResult {
  url: string;
  authorization: string | undefined;
}

const parseUrl = (url: string): UrlParseResult => {
  const credentialsRegex = /https?:\/\/(.+:.+)@/;
  const [, credentials] = url.match(credentialsRegex) || [];

  return {
    url: credentials ? url.replace(`${credentials}@`, '') : url,
    authorization: credentials,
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

async function fetchIndex(
  source: Source,
  parsed: UrlParseResult,
  cancelled: AbortSignal,
  revalidate: boolean,
  onDenied: (result: IndexResult) => Promise<void>
): Promise<IndexResult | undefined> {
  if (!parsed.url) return failed(new ComposedIndexError('Missing ref URL'));
  const signal = AbortSignal.any([cancelled, AbortSignal.timeout(REF_TIMEOUT_MS)]);
  const modernSignal = AbortSignal.any([signal, AbortSignal.timeout(MODERN_INDEX_TIMEOUT_MS)]);
  const query = source.version ? `?version=${source.version}` : '';
  const headers: HeadersInit = { Accept: 'application/json' };
  if (parsed.authorization) {
    headers.Authorization = `Basic ${btoa(parsed.authorization)}`;
  }

  const defaultCredentials: RequestCredentials =
    source.type === 'server-checked' ? 'omit' : 'include';
  async function request<T>(
    file: 'index' | 'stories' | 'metadata',
    refresh: boolean,
    credentials: RequestCredentials = defaultCredentials
  ): Promise<Result<T>> {
    try {
      const response = await fetch(`${parsed.url}/${file}.json${query}`, {
        headers,
        signal:
          file === 'metadata'
            ? AbortSignal.any([signal, AbortSignal.timeout(METADATA_TIMEOUT_MS)])
            : file === 'index'
              ? modernSignal
              : signal,
        credentials,
        ...(refresh && { cache: 'no-cache' }),
      });
      const { status } = response;
      if (!response.ok) {
        const error = new ComposedIndexError(`Unexpected response: ${status}`);
        if (status !== 401 && status !== 403) return failed(error);
        try {
          const { loginUrl, versions } = await response.json();
          if (loginUrl) return { kind: 'login', loginUrl, versions };
        } catch {
          // Keep the HTTP denial even when there is no JSON body.
        }
        return { kind: 'denied', status, error };
      }
      const json = await response.json();
      if (json.loginUrl) return { kind: 'login', loginUrl: json.loginUrl, versions: json.versions };
      if (file !== 'metadata' && !json.entries && !json.stories)
        return failed(new ComposedIndexError('Missing story index'));
      return { kind: 'loaded', data: json, responseUrl: response.url };
    } catch (error) {
      return failed(error);
    }
  }

  async function requestIndex(file: 'index' | 'stories', refresh: boolean) {
    const result = await request<StoryIndex>(file, refresh);
    if (
      defaultCredentials === 'omit' &&
      !signal.aborted &&
      (result.kind === 'denied' || result.kind === 'login')
    ) {
      // The server checks iframe.html, which may be public even when the index needs cookies.
      const authenticated = await request<StoryIndex>(file, true, 'include');
      if (
        authenticated.kind !== 'failed' &&
        !(result.kind === 'login' && authenticated.kind === 'denied')
      )
        return { ...authenticated, credentials: 'include' as const };
    }
    return { ...result, credentials: defaultCredentials };
  }

  const modern = await requestIndex('index', revalidate);
  let result = modern;
  // Some static hosts return 403 for missing files. Only trust a revalidated legacy index.
  const forbidden = modern.kind === 'denied' && modern.status === 403;
  if (!signal.aborted && (modern.kind === 'failed' || forbidden)) {
    const legacy = await requestIndex('stories', forbidden || revalidate);
    if (legacy.kind !== 'failed') result = legacy;
  }
  if (result.kind === 'failed') return result;
  // Optional metadata must not extend access to a previously loaded index.
  if (result.kind !== 'loaded') await onDenied(result);
  const metadata = await request<Metadata>('metadata', true, result.credentials);
  if (metadata.kind === 'login') return metadata;
  const { versions, sourceUrl } = metadata.kind === 'loaded' ? metadata.data : {};
  if (result.kind !== 'loaded') return versions ? { ...result, versions } : undefined;
  return {
    kind: 'loaded',
    responseUrl: result.responseUrl,
    versions,
    sourceUrl,
    data: { storyIndex: result.data, priorDenial: forbidden ? modern : undefined },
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
  const requests = new Map<string, { source: Source; controller: AbortController }>();
  const runCheckInQueue = createRefQueue();

  const schedule = async (ref: API_SetRefData, mode: 'startup' | 'retry' | 'check') => {
    const { id, url, version, type, versions } = ref;
    if (!id || url === undefined) return;
    const source = { id, url, version, type, versions };
    const last = requests.get(id);
    const original = last?.source ?? refs[id];
    const sameSource = original?.url === url && original.version === version;
    last?.controller.abort();
    const controller = new AbortController();
    requests.set(id, { source, controller });
    const previous = api.getRefs()[id];
    if (previous) {
      void api.updateRef(id, {
        indexLoading: true,
        ...(!sameSource && { indexAccessDenied: false, storyUpdates: undefined }),
      });
    }

    const parsed = parseUrl(url);
    const settle = async (result: IndexResult) => {
      if (controller.signal.aborted) return;
      const reset = {
        indexLoading: false,
        loginUrl: undefined,
        indexError: undefined,
      };
      const available = versions && Object.keys(versions).length ? versions : result.versions;
      const links = available ? { versions: available } : {};
      switch (result.kind) {
        case 'login':
        case 'denied':
          return api.setRef(id, {
            ...reset,
            url: parsed.url,
            type: 'lazy',
            ...links,
            indexAccessDenied: true,
            storyUpdates: undefined,
            ...(result.kind === 'login'
              ? { loginUrl: result.loginUrl }
              : { indexError: result.error }),
          });
        case 'loaded': {
          const { storyIndex } = result.data;
          return api.setRef(id, {
            ...reset,
            id,
            type: 'lazy',
            indexAccessDenied: false,
            storyIndex,
            url:
              globalThis.CONFIG_TYPE === 'DEVELOPMENT'
                ? getRedirectedRefUrl(parsed.url, result.responseUrl)
                : parsed.url,
            ...(result.sourceUrl && { sourceUrl: result.sourceUrl }),
            ...links,
          });
        }
        case 'failed': {
          const current = api.getRefs()[id];
          // A legacy preview can supply a fresh index while discovery is in flight.
          const fromPreview = current?.internal_index !== previous?.internal_index;
          if (current?.internal_index && (fromPreview || sameSource)) {
            return api.updateRef(id, {
              ...reset,
              ...(fromPreview ? { type: 'auto-inject' } : { indexError: result.error }),
            });
          }
          return api.setRef(id, {
            ...reset,
            url: parsed.url,
            type: !url || current?.indexAccessDenied ? 'lazy' : 'auto-inject',
            indexError: result.error,
          });
        }
      }
    };

    await runCheckInQueue(async () => {
      if (controller.signal.aborted) return;
      const revalidate = mode === 'retry' || !!previous?.indexError || !!previous?.internal_index;
      const result = await fetchIndex(source, parsed, controller.signal, revalidate, settle).catch(
        failed
      );
      if (!result) return; // The denial was already published and metadata added nothing.
      // Transforming an unsupported index version can also fail.
      if (result.kind !== 'loaded') return settle(result);
      await settle(result).catch((error) => settle(result.data.priorDenial ?? failed(error)));
    }, mode !== 'startup');
  };

  const api: SubAPI = {
    findRef: (source): any => {
      const refs = api.getRefs();

      return Object.values(refs).find(({ url }: any) => url.match(source));
    },
    changeRefVersion: async (id, url) => {
      const { versions, title, url: currentUrl } = api.getRefs()[id];
      const original = requests.get(id)?.source ?? refs[id];
      if (!original?.version && (original?.url ?? currentUrl) === url) return;
      const ref: API_SetRefData = {
        id,
        url,
        versions,
        title,
        expanded: true,
      };

      void api.setRef(id, {
        ...ref,
        type: 'unknown',
        storyUpdates: undefined,
        indexError: undefined,
        loginUrl: undefined,
        version: undefined,
        previewInitialized: false,
        sourceUrl: refs[id]?.sourceUrl,
      });
      await api.checkRef(ref);
    },
    changeRefState: (id, previewInitialized) => {
      void api.updateRef(id, { previewInitialized });
    },
    retryRef: async (id) => {
      const source = requests.get(id)?.source ?? refs[id];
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
      const ref = api.getRefs()[id];
      const updates = 'storyUpdates' in rest ? rest.storyUpdates : ref?.storyUpdates;
      const { filters } = store.getState();
      const buildIndex = (activeFilters: typeof filters) => {
        if (!storyIndex) return undefined;
        const index = transformStoryIndexToStoriesHash(storyIndex, {
          provider,
          docsOptions,
          filters: activeFilters,
          allStatuses: {},
        });
        return applyRefStoryUpdates(addRefIds(index, id), updates);
      };
      await api.updateRef(id, {
        ...rest,
        filteredIndex: buildIndex(filters),
        index: buildIndex({}),
        internal_index: storyIndex,
      });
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
