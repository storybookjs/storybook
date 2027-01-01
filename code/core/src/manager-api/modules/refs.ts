import type {
  API_ComposedRef,
  API_ComposedRefUpdate,
  API_Refs,
  API_SetRefData,
} from 'storybook/internal/types';

import {
  failed,
  fetchIndex,
  parseUrl,
  type Source,
  type AccessDenied,
} from '../lib/ref-discovery.ts';
import { createRefQueue } from '../lib/ref-queue.ts';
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
    const parsed = parseUrl(url);
    if (!sameSource && previous) {
      // Publish the replacement source together with its empty cache before accepting preview events.
      void api.setRef(id, {
        url: parsed.url,
        version,
        type: 'unknown',
        expanded: true,
        indexLoading: true,
        indexAccessDenied: false,
        storyUpdates: undefined,
        indexError: undefined,
        loginUrl: undefined,
        previewInitialized: false,
        ...(previous?.previewFailed && { previewFailed: false }),
        sourceUrl: refs[id]?.sourceUrl,
      });
    } else if (previous) {
      // The failed frame is removed during discovery. Only its replacement can signal readiness.
      void api.updateRef(id, {
        indexLoading: true,
        ...(previous.previewFailed && { previewInitialized: false }),
      });
    }

    const reset = { indexLoading: false, loginUrl: undefined, indexError: undefined };
    const versionLinks = (links?: Source['versions']) => {
      const available = versions && Object.keys(versions).length ? versions : links;
      return available ? { versions: available } : {};
    };
    const deny = (result: AccessDenied) =>
      api.setRef(id, {
        ...reset,
        url: parsed.url,
        type: 'lazy',
        previewInitialized: false,
        ...(api.getRefs()[id]?.previewFailed && { previewFailed: false }),
        indexAccessDenied: true,
        storyUpdates: undefined,
        ...(result.kind === 'login'
          ? { loginUrl: result.loginUrl, ...versionLinks(result.versions) }
          : { indexError: result.error, ...versionLinks() }),
      });
    const fail = (error: Error) => {
      const current = api.getRefs()[id];
      // A legacy preview can supply a fresh index while discovery is in flight.
      const fromPreview = current?.internal_index !== previous?.internal_index;
      if (current?.internal_index && (fromPreview || sameSource)) {
        return api.updateRef(id, {
          ...reset,
          ...(fromPreview ? { type: 'auto-inject' } : { indexError: error }),
        });
      }
      return api.setRef(id, {
        ...reset,
        url: parsed.url,
        type: !url || current?.indexAccessDenied ? 'lazy' : 'auto-inject',
        indexError: error,
      });
    };

    await runCheckInQueue(async () => {
      const { signal } = controller;
      if (signal.aborted) return;
      const revalidate = mode === 'retry' || !!previous?.indexError || !!previous?.internal_index;
      const result = await fetchIndex(source, parsed, signal, revalidate).catch(failed);
      if (signal.aborted) return;
      if (result.kind === 'failed') return fail(result.error);

      // Revoke immediately. Metadata can refine the sign-in link but cannot restore access.
      if (result.kind !== 'loaded') await deny(result);
      const metadata = await result.metadata;
      if (signal.aborted) return;
      if (result.kind !== 'loaded') {
        if (metadata.kind === 'login') {
          if (
            result.kind === 'login' &&
            result.loginUrl === metadata.loginUrl &&
            !metadata.versions
          )
            return;
          return api.updateRef(id, {
            loginUrl: metadata.loginUrl,
            indexError: undefined,
            ...versionLinks(metadata.versions),
          });
        }
        if (metadata.kind === 'loaded' && metadata.data.versions) {
          return api.updateRef(id, versionLinks(metadata.data.versions));
        }
        return;
      }
      if (metadata.kind === 'login') return deny(metadata);
      const links = metadata.kind === 'loaded' ? metadata.data : {};
      try {
        await api.setRef(id, {
          ...reset,
          id,
          type: 'lazy',
          indexAccessDenied: false,
          storyIndex: result.data,
          url:
            globalThis.CONFIG_TYPE === 'DEVELOPMENT'
              ? getRedirectedRefUrl(parsed.url, result.responseUrl)
              : parsed.url,
          ...(links.sourceUrl && { sourceUrl: links.sourceUrl }),
          ...versionLinks(links.versions),
        });
      } catch (error) {
        // A malformed legacy fallback cannot override a denial.
        if (!signal.aborted)
          return result.priorDenial ? deny(result.priorDenial) : fail(failed(error).error);
      }
    }, mode !== 'startup');
  };

  const api: SubAPI = {
    findRef: (source): any => {
      const refs = api.getRefs();

      return Object.values(refs).find(({ url }: any) => url.match(source));
    },
    changeRefVersion: async (id, url) => {
      const { versions, url: currentUrl } = api.getRefs()[id];
      const original = requests.get(id)?.source ?? refs[id];
      if (!original?.version && (original?.url ?? currentUrl) === url) return;
      await api.checkRef({ id, url, versions });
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
        // Merge early STORY_PREPARED / DOCS_PREPARED data as we tag each fresh entry.
        for (const [key, entry] of Object.entries(index)) {
          if (!entry) continue;
          const update =
            entry.type === 'story' || entry.type === 'docs' ? updates?.[key] : undefined;
          index[key] = { ...entry, ...update, refId: id };
        }
        return index;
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
