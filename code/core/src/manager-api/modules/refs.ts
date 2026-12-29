import { logger } from 'storybook/internal/client-logger';
import { FEDERATION_INDEX_INVALIDATED } from 'storybook/internal/core-events';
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
   * Start a local project's preview if needed. Composition refs and static projects are already served.
   *
   * Addons such as CoLab can embed stories from several projects without opening them in the canvas.
   * Await this before calling getStoryHrefs, since a lazy project's initial URL only serves its index.
   *
   * @throws If the preview fails to start or the project changes during startup.
   */
  ensurePreview: (refId: string) => Promise<void>;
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
  { store, provider, singleStory, refId, docsOptions = {} },
  { runCheck = true } = {}
) => {
  const starts = new WeakMap<object, Promise<void>>();
  const requests = new Map<string, number>();
  function composeRef(
    ref: API_ComposedRef,
    { storyIndex, ...rest }: API_SetRefData
  ): API_ComposedRef {
    let internal_index: StoryIndex | undefined;
    let index: API_IndexHash | undefined;
    let filteredIndex: API_IndexHash | undefined;
    const { filters } = store.getState();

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

    return { ...ref, ...rest, index, filteredIndex, internal_index };
  }

  async function loadLocalIndexes(batch: [string, string][]) {
    const results = await Promise.all(
      batch.map(async ([id, url]) => {
        const request = (requests.get(id) ?? 0) + 1;
        requests.set(id, request);
        const result = await handleRequest(fetch(url + '/index.json'));
        return { id, request, result };
      })
    );
    // Read once after fetching so preview starts and invalidations during the batch win.
    const updated = { ...api.getRefs() };
    let changed = false;
    for (const { id, request, result } of results) {
      const current = updated[id];
      if (
        requests.get(id) !== request ||
        !current ||
        (!result.storyIndex && current.internal_index)
      )
        continue;
      updated[id] = composeRef(current, {
        indexError: undefined,
        ...result,
        ...(current.project?.kind !== 'local' || !current.project.started
          ? { type: 'lazy' as const }
          : {}),
      });
      changed = true;
    }
    if (changed) await store.setState({ refs: updated });
  }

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
      // we then make a request for stories.json
      //
      // if this request fails when storybook is server-checked we mark the ref as "auto-inject", this is a fallback mechanism for local storybook, legacy storybooks, and storybooks that lack stories.json
      // if the request fails with type "unknown" we give up and show an error
      // if the request succeeds we set the ref to 'lazy' type, and show the stories in the sidebar without injecting the iframe first
      //
      // then we fetch metadata if the above fetch succeeded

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

      const [indexRequest, storiesRequest] = ['index.json', 'stories.json'].map((file) =>
        fetch(`${urlParseResult.url}/${file}${query}`, {
          headers,
          credentials,
        })
      );
      const [indexResult, storiesResult] = await Promise.all([
        handleRequest(indexRequest),
        handleRequest(storiesRequest),
      ]);
      const refUrl =
        globalThis.CONFIG_TYPE === 'DEVELOPMENT' && indexResult.storyIndex
          ? getRedirectedRefUrl(urlParseResult.url, (await indexRequest).url)
          : urlParseResult.url;

      if (!indexResult.indexError || !storiesResult.indexError) {
        const metadata = await handleRequest(
          fetch(`${urlParseResult.url}/metadata.json${query}`, {
            headers,
            credentials,
            cache: 'no-cache',
          }).catch(() => false)
        );

        Object.assign(loadedData, {
          ...(indexResult.indexError ? storiesResult : indexResult),
          ...(!metadata.indexError && metadata),
        });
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

      const versions =
        ref.versions && Object.keys(ref.versions).length ? ref.versions : loadedData.versions;

      await api.setRef(id!, {
        id,
        url: refUrl,
        ...loadedData,
        ...(versions ? { versions } : {}),
        type: !loadedData.storyIndex ? 'auto-inject' : 'lazy',
      });
    },

    ensurePreview: async (id) => {
      const project = api.getRefs()[id]?.project;
      if (project?.kind !== 'local' || project.started) return;

      const pending = starts.get(project);
      if (pending) return pending;

      const start = fetch(project.startUrl, {
        method: 'POST',
        headers: { 'X-Storybook-Project': id },
      })
        .then(async (response) => {
          if (!response.ok)
            throw new Error(`Failed to start preview for ${id} (${response.status})`);
          const { url } = await response.json();
          if (api.getRefs()[id]?.project !== project) {
            throw new Error(`Project ${id} changed during preview startup`);
          }
          await api.updateRef(id, { url, project: { ...project, started: true } });
        })
        .finally(() => starts.delete(project));
      starts.set(project, start);
      return start;
    },

    getRefs: () => {
      const { refs = {} } = store.getState();

      return refs;
    },

    setRef: async (id, data) => {
      if (!singleStory) await api.updateRef(id, composeRef(api.getRefs()[id], data));
    },

    updateRef: async (id, data) => {
      const { [id]: ref, ...updated } = api.getRefs();

      updated[id] = { ...ref, ...data };

      const ordered = refOrder.reduce((obj: any, key) => {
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
  let refOrder = Object.keys(initialState);

  if (runCheck) {
    const endpoint = !singleStory && globalThis.STORYBOOK_PROJECTS_URL;
    if (endpoint) {
      provider.channel?.on(FEDERATION_INDEX_INVALIDATED, (id: string) => {
        const project = api.getRefs()[id]?.project;
        if (project?.kind === 'local') void loadLocalIndexes([[id, project.indexBase]]);
      });
    }
    // Each store commit renders the sidebar. Publish a bounded group of local indexes per
    // commit while keeping ordinary composition checks in their original order.
    async function checkRefs(pending: API_ComposedRef[]) {
      // Make a deep link usable without waiting for the preceding projects.
      const target = pending.find((ref) => ref.id === refId && ref.project?.kind === 'local');
      if (target) await loadLocalIndexes([[target.id, target.url]]);
      let showFirst = !target;
      const batch: [string, string][] = [];
      for (const ref of pending) {
        if (ref.project?.kind === 'local' || ref.project?.kind === 'error') {
          if (ref === target) continue;
          if (showFirst) {
            showFirst = false;
            await loadLocalIndexes([[ref.id, ref.url]]);
            continue;
          }
          batch.push([ref.id, ref.url]);
          if (batch.length === 16) await loadLocalIndexes(batch.splice(0));
        } else {
          if (batch.length) await loadLocalIndexes(batch.splice(0));
          await api.checkRef({ ...ref, stories: {} } as API_SetRefData);
        }
      }
      if (batch.length) await loadLocalIndexes(batch);
    }
    void checkRefs(Object.values(refs));
    async function discover(url: string) {
      // Do not replace the live ref when its preview starts or an earlier batch is refreshed.
      const configured = new Set(Object.keys(refs));
      let next = refId ? url + '?target=' + encodeURIComponent(refId) : url;
      let retries = 0;
      for (;;) {
        const response = await fetch(next).catch(() => undefined);
        if (!response?.ok) {
          if (retries < 3 && (!response || response.status >= 500)) {
            retries++;
            await new Promise((resolve) => setTimeout(resolve, 250));
            continue;
          }
          logger.error('Workspace discovery failed: ' + (response?.status ?? 'network error'));
          return;
        }
        retries = 0;
        next = url;
        const snapshot: {
          refs: Pick<API_ComposedRef, 'id' | 'title' | 'url' | 'project'>[];
          complete: boolean;
          failure?: string;
        } = await response.json();
        const current = api.getRefs();
        const pending: API_ComposedRef[] = [];
        const ordered = { ...current };
        for (const project of snapshot.refs) {
          const { id } = project;
          if (Object.hasOwn(current, id)) {
            if (configured.has(id)) {
              logger.error(`Duplicate project ID "${id}"`);
              continue;
            }
            if (current[id].title !== project.title) {
              ordered[id] = { ...current[id], title: project.title };
            }
            continue;
          }
          const ref: API_ComposedRef = {
            ...project,
            type: 'server-checked',
            previewInitialized: false,
          };
          pending.push(ref);
          ordered[id] = ref;
        }
        const nextOrder = [...new Set([...configured, ...snapshot.refs.map((ref) => ref.id)])];
        if (
          pending.length ||
          nextOrder.some((id, i) => refOrder[i] !== id || ordered[id] !== current[id])
        ) {
          refOrder = nextOrder;
          await store.setState({
            refs: Object.fromEntries(refOrder.map((id) => [id, ordered[id]])),
          });
          await checkRefs(pending);
        }
        if (snapshot.failure) logger.error(snapshot.failure);
        if (snapshot.complete) return;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    if (endpoint) void discover(endpoint).catch((error) => logger.error(error));
  }

  return {
    api,
    state: {
      refs: initialState,
    },
  };
};
