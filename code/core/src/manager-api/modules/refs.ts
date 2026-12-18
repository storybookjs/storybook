import type {
  API_ComposedRef,
  API_ComposedRefUpdate,
  API_IndexHash,
  API_RefStoryRuntimeData,
  API_Refs,
  API_SetRefData,
  StoryIndex,
} from 'storybook/internal/types';

import { dedent } from 'ts-dedent';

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

const addRefIds = (input: API_IndexHash, ref: API_ComposedRef): API_IndexHash =>
  Object.fromEntries(
    Object.entries(input).map(([id, item]) => [id, { ...item!, refId: ref.id }])
  ) as API_IndexHash;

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

async function handleRequest(
  request: Response | Promise<Response | boolean> | boolean
): Promise<API_SetRefData> {
  if (!request) {
    return {};
  }

  try {
    const response = await request;
    if (response === false || response === true) {
      throw new Error('Unexpected boolean response');
    }
    if (!response.ok) {
      // Check for 401 responses that may contain loginUrl
      if (response.status === 401) {
        try {
          const json = await response.json();
          if (json.loginUrl) {
            return { loginUrl: json.loginUrl };
          }
        } catch {
          // Fall through to error handling if JSON parsing fails
        }
      }
      throw new Error(`Unexpected response not OK: ${response.statusText}`);
    }

    const json = await response.json();

    if (json.entries || json.stories) {
      return { storyIndex: json };
    }

    return json as API_SetRefData;
  } catch (err: any) {
    return { indexError: err };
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

export const init: ModuleFn<SubAPI, SubState> = (
  { store, provider, singleStory, docsOptions = {} },
  { runCheck = true } = {}
) => {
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
        index: {},
        filteredIndex: {},
        expanded: true,
      };

      await api.setRef(id, { ...ref, type: 'unknown' }, false);
      await api.checkRef(ref);
    },
    changeRefState: (id, previewInitialized) => {
      const { [id]: ref, ...updated } = api.getRefs();

      updated[id] = { ...ref, previewInitialized };

      store.setState({
        refs: updated,
      });
    },
    checkRef: async (ref) => {
      const { id, url, version, type } = ref;
      const isPublic = type === 'server-checked';

      // ref's type starts as either 'unknown' or 'server-checked'
      // "server-checked" happens when we were able to verify the storybook is accessible from node (without cookies)
      // "unknown" happens if the request was declined of failed (this can happen because the storybook doesn't exists or authentication is required)
      //
      // we then request index.json, stories.json and metadata.json, all at once
      //
      // if the index requests fail when storybook is server-checked we mark the ref as "auto-inject", this is a fallback mechanism for local storybook, legacy storybooks, and storybooks that lack stories.json
      // if they fail with type "unknown" we give up and show an error
      // if one succeeds we set the ref to 'lazy' type, and show the stories in the sidebar without injecting the iframe first
      //
      // then we add the metadata, when it is back, if an index request succeeded

      const loadedData: API_SetRefData = {};
      const query = version ? `?version=${version}` : '';
      const credentials = isPublic ? 'omit' : 'include';
      const urlParseResult = parseUrl(url!);

      const headers: HeadersInit = {
        Accept: 'application/json',
      };

      if (urlParseResult.authorization) {
        Object.assign(headers, {
          Authorization: `Basic ${urlParseResult.authorization}`,
        });
      }

      const request = (file: string, init?: RequestInit) =>
        fetch(`${urlParseResult.url}/${file}${query}`, { headers, credentials, ...init });

      // All three at once. `stories.json` is the index of a Storybook older than 7.0, which serves
      // no `index.json`: its answer only counts, and is only waited for, when `index.json` fails.
      const indexRequest = request('index.json');
      const storiesResult = handleRequest(request('stories.json'));
      const metadataResult = handleRequest(request('metadata.json', { cache: 'no-cache' }));

      const indexResult = await handleRequest(indexRequest);
      const loaded = indexResult.indexError ? await storiesResult : indexResult;
      const refUrl =
        globalThis.CONFIG_TYPE === 'DEVELOPMENT' && indexResult.storyIndex
          ? getRedirectedRefUrl(urlParseResult.url, (await indexRequest).url)
          : urlParseResult.url;

      if (!loaded.indexError) {
        Object.assign(loadedData, loaded);
      } else if (!isPublic) {
        // In theory the `/iframe.html` could be private and the `stories.json` could not exist, but in practice
        // the only private servers we know about (Chromatic) always include `stories.json`. So we can tell
        // if the ref actually exists by simply checking `stories.json` w/ credentials.
        loadedData.indexError = {
          message: dedent`
            Error: Loading of ref failed
              at fetch (lib/api/src/modules/refs.ts)

            URL: ${urlParseResult.url}

            We weren't able to load the above URL,
            it's possible a CORS error happened.

            Please check your dev-tools network tab.
          `,
        } as Error;
      }

      // Versions set on the ref win over the ones in `metadata.json`.
      const configuredVersions =
        ref.versions && Object.keys(ref.versions).length ? { versions: ref.versions } : {};

      await api.setRef(id!, {
        id,
        url: refUrl,
        ...loadedData,
        ...configuredVersions,
        type: !loadedData.storyIndex ? 'auto-inject' : 'lazy',
      });

      // The entries do not wait for `metadata.json`, which holds the versions of the ref: a host
      // can take much longer to answer it than the index. It is merged into the ref when it is back.
      const metadata = await metadataResult;
      if (!loaded.indexError && !metadata.indexError) {
        await api.updateRef(id!, { ...metadata, ...configuredVersions });
      }
    },

    getRefs: () => {
      const { refs = {} } = store.getState();

      return refs;
    },

    setRef: async (id, { storyIndex, ...rest }, ready = false) => {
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
      await api.updateRef(id, { ...ref, ...rest, index, filteredIndex, internal_index });
    },

    updateRef: async (id, data) => {
      const { [id]: ref, ...updated } = api.getRefs();

      updated[id] = { ...ref, ...data };

      const ordered = Object.keys(initialState).reduce((obj: any, key) => {
        obj[key] = updated[key];
        return obj;
      }, {});

      await store.setState({
        refs: ordered,
      });
    },
  };

  const refs: API_Refs = (!singleStory && globalThis.REFS) || {};

  const initialState: SubState['refs'] = refs;

  if (runCheck) {
    Object.values(refs).forEach((ref) => {
      api.checkRef({ ...ref!, stories: {} } as API_SetRefData);
    });
  }

  return {
    api,
    state: {
      refs: initialState,
    },
  };
};
