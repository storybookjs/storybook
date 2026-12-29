import {
  GLOBALS_UPDATED,
  NAVIGATE_URL,
  SET_CURRENT_STORY,
  STORY_ARGS_UPDATED,
  UPDATE_QUERY_PARAMS,
} from 'storybook/internal/core-events';
import { buildArgsParam, formatStoryPath, queryFromLocation } from 'storybook/internal/router';
import type { NavigateOptions } from 'storybook/internal/router';
import type { API_Layout, API_UI, API_ViewMode, Args } from 'storybook/internal/types';

import { dequal as deepEqual } from 'dequal';
import { omit } from 'es-toolkit/object';
import { stringify } from 'picoquery';

import merge from '../lib/merge.ts';
import type { ModuleArgs, ModuleFn } from '../lib/types.tsx';
import { buildNavigationUrl } from '../lib/url.ts';
import {
  DEFAULT_BOTTOM_PANEL_HEIGHT,
  DEFAULT_NAV_SIZE,
  DEFAULT_RIGHT_PANEL_WIDTH,
} from './layout.ts';

export interface SubState {
  customQueryParams: QueryParams;
}

const parseBoolean = (value: string) => {
  if (value === 'true' || value === '1') {
    return true;
  }

  if (value === 'false' || value === '0') {
    return false;
  }
  return undefined;
};

const parseSerializedParam = (param: string) =>
  Object.fromEntries(
    param
      .split(';')
      .map((pair) => pair.split(':'))
      // Drop pairs without a key or without a `:` separator. An empty value (`key:`) is valid: it is
      // how an empty string arg or global is serialized, so it must be kept.
      .filter(([key, value]) => key && value !== undefined)
      // Encoding values ensures we don't break already encoded args/globals but also don't encode our own special characters like ; and :.
      .map(([key, value]) => [key, encodeURIComponent(value)])
  );

const mergeSerializedParams = (params: string, extraParams: string) => {
  const pairs = parseSerializedParam(params);
  const extra = parseSerializedParam(extraParams);
  return Object.entries({ ...pairs, ...extra })
    .map(([key, value]) => `${key}:${value}`)
    .join(';');
};

const resolveIframeUrl = (baseUrl: string, { absolute }: { absolute: boolean }): string => {
  const resolved = new URL('iframe.html', baseUrl);
  return absolute ? resolved.href : `${resolved.pathname}${resolved.search}${resolved.hash}`;
};

// URL query params the manager consumes for layout/navigation. Everything else is a custom param
// passed through to the preview iframe. Listing the boundary once keeps customQueryParams derived
// identically at init (initialUrlSupport) and on every navigation (root.tsx), so they can't diverge.
const LAYOUT_QUERY_PARAM_KEYS = ['full', 'panel', 'nav', 'shortcuts', 'addonPanel', 'tabs', 'path'];

/** Single source of truth for the custom (non-layout) query params derived from the URL. */
export const getCustomQueryParams = (
  location: Parameters<typeof queryFromLocation>[0]
): QueryParams => omit(queryFromLocation(location), LAYOUT_QUERY_PARAM_KEYS);

// Initialize the state based on the URL.
// NOTE:
//   Although we don't change the URL when you change the state, we do support setting initial state
//   via the following URL parameters:
//     - full: 0/1 -- show fullscreen
//     - panel: bottom/right/0 -- set addons panel position (or hide)
//     - nav: 0/1 -- show or hide the story list
//
//   We also support legacy URLs from storybook <5
let prevParams: QueryParams;
const initialUrlSupport = ({
  state: { location, path, viewMode, storyId: storyIdFromUrl },
  singleStory,
}: ModuleArgs) => {
  const { full, panel, nav, shortcuts, addonPanel } = queryFromLocation(location);

  let navSize;
  let bottomPanelHeight;
  let rightPanelWidth;

  // set sizes based on fullscreen
  if (parseBoolean(full) === true) {
    navSize = 0;
    bottomPanelHeight = 0;
    rightPanelWidth = 0;
  } else if (parseBoolean(full) === false) {
    navSize = DEFAULT_NAV_SIZE;
    bottomPanelHeight = DEFAULT_BOTTOM_PANEL_HEIGHT;
    rightPanelWidth = DEFAULT_RIGHT_PANEL_WIDTH;
  }
  // set sizes based on nav
  if (!singleStory) {
    if (parseBoolean(nav) === true) {
      navSize = DEFAULT_NAV_SIZE;
    }
    if (parseBoolean(nav) === false) {
      navSize = 0;
    }
  }
  // set sizes based on panel
  if (parseBoolean(panel) === false) {
    bottomPanelHeight = 0;
    rightPanelWidth = 0;
  }

  const layout: Partial<API_Layout> = {
    navSize,
    bottomPanelHeight,
    rightPanelWidth,
    panelPosition: ['right', 'bottom'].includes(panel) ? panel : undefined,
  };
  const ui: Partial<API_UI> = {
    enableShortcuts: parseBoolean(shortcuts),
  };
  const selectedPanel = addonPanel || undefined;

  const storyId = storyIdFromUrl;
  const otherParams = getCustomQueryParams(location);
  // Avoid returning a new object each time if no params actually changed.
  const customQueryParams = deepEqual(prevParams, otherParams) ? prevParams : otherParams;
  prevParams = customQueryParams;

  return { viewMode, layout, ui, selectedPanel, location, path, customQueryParams, storyId };
};

export interface QueryParams {
  [key: string]: string | undefined;
}

interface QueryParamInput {
  [key: string]: string | undefined | null;
}

/** SubAPI for managing URL navigation and state. */
export interface SubAPI {
  /**
   * Navigate to a new URL.
   *
   * @param {string} url - The URL to navigate to.
   * @param {NavigateOptions} options - Options for the navigation.
   * @returns {void}
   */
  navigateUrl: (url: string, options: NavigateOptions) => void;
  /**
   * Get the manager and preview hrefs for a story.
   *
   * @param {string} storyId - The ID of the story to get the URL for.
   * @param {Object} options - Options for the URL.
   * @param {string} [options.base] - Return an absolute href based on the current origin or network
   *   address.
   * @param {boolean} [options.inheritArgs] - Inherit args from the current URL. If storyId matches
   *   current story, inheritArgs defaults to true.
   * @param {boolean} [options.inheritGlobals] - Inherit globals from the current URL. Defaults to
   *   true.
   * @param {QueryParams} [options.queryParams] - Query params to add to the URL.
   * @param {string} [options.refId] - ID of the ref to get the URL for (for composed Storybooks)
   * @param {string} [options.viewMode] - The view mode to use, defaults to 'story'.
   * @param {boolean} [options.embed] - Append `embed=true` so the preview broadcasts
   *   content dimensions to an embedding parent via `iframe.resize` postMessage. Affects
   *   `previewHref` only.
   * @param {boolean} [options.freeze] - Append the `freeze=finished` preview contract so the
   *   preview settles to a static end frame and blocks interaction. Affects `previewHref` only.
   * @returns {Object} Manager and preview hrefs for the story.
   */
  getStoryHrefs(
    storyId: string,
    options?: {
      base?: 'origin' | 'network';
      inheritArgs?: boolean;
      inheritGlobals?: boolean;
      queryParams?: QueryParams;
      refId?: string;
      viewMode?: API_ViewMode;
      embed?: boolean;
      freeze?: boolean;
    }
  ): { managerHref: string; previewHref: string };
  /**
   * Get the value of a query parameter from the current URL.
   *
   * @param {string} key - The key of the query parameter to get.
   * @returns {string | undefined} The value of the query parameter, or undefined if it does not
   *   exist.
   */
  getQueryParam: (key: string) => string | undefined;
  /**
   * Returns an object containing the current state of the URL.
   *
   * @returns {{
   *   queryParams: QueryParams;
   *   path: string;
   *   viewMode?: string;
   *   storyId?: string;
   *   url: string;
   * }}
   *   An object containing the current state of the URL.
   */
  getUrlState: () => {
    queryParams: QueryParams;
    path: string;
    hash: string;
    viewMode?: string;
    storyId?: string;
    url: string;
  };
  /**
   * Set the query parameters for the current URL.
   *
   * @param {QueryParams} input - An object containing the query parameters to set.
   * @returns {void}
   */
  setQueryParams: (input: QueryParamInput) => void;
  /**
   * Set the query parameters for the current URL & navigates.
   *
   * @param {QueryParams} input - An object containing the query parameters to set.
   * @param {NavigateOptions} options - Options for the navigation.
   * @returns {void}
   */
  applyQueryParams: (input: QueryParamInput, options?: NavigateOptions) => void;
}

export const init: ModuleFn<SubAPI, SubState> = (moduleArgs) => {
  const { store, navigate, provider, fullAPI } = moduleArgs;

  const navigateTo = (
    path: string,
    queryParams: Record<string, string | null | undefined> = {},
    options: NavigateOptions = {}
  ) => {
    return navigate(buildNavigationUrl(path, queryParams), options);
  };

  const api: SubAPI = {
    getStoryHrefs(storyId, options = {}) {
      const { id: currentStoryId, refId: currentRefId } = fullAPI.getCurrentStoryData() ?? {};
      const isCurrentStory = storyId === currentStoryId && options.refId === currentRefId;

      const { customQueryParams, location, refs } = store.getState();
      const {
        base,
        inheritArgs = isCurrentStory,
        inheritGlobals = !(
          globalThis.STORYBOOK_PROJECTS_URL &&
          options.refId &&
          !globalThis.STORYBOOK_SHARED_GLOBALS?.length
        ),
        queryParams = {},
        refId,
        viewMode = 'story',
        embed = false,
        freeze = false,
      } = options;

      if (refId && !refs[refId]) {
        throw new Error(`Invalid refId: ${refId}`);
      }

      const pathname = location.pathname || '/';
      const originAddress = globalThis.window.location.origin + pathname;
      const networkAddress = globalThis.STORYBOOK_NETWORK_ADDRESS ?? originAddress;
      const managerBase =
        base === 'origin' ? originAddress : base === 'network' ? networkAddress : pathname;
      const previewBaseUrl = base ? managerBase : globalThis.document?.baseURI || originAddress;
      const previewBase = refId
        ? refs[refId].url + '/iframe.html'
        : resolveIframeUrl(previewBaseUrl, { absolute: Boolean(base) });

      const refParam = refId ? `&refId=${encodeURIComponent(refId)}` : '';
      const { args = '', globals = '', ...otherParams } = queryParams;
      let argsParam = inheritArgs
        ? mergeSerializedParams(customQueryParams?.args ?? '', args)
        : args;
      let globalsParam = inheritGlobals
        ? mergeSerializedParams(customQueryParams?.globals ?? '', globals)
        : globals;
      const managerQueryParams = omit(otherParams, ['embed', 'freeze']);
      const previewQueryParams = omit(otherParams, ['id', 'viewMode', 'embed', 'freeze']);

      let customManagerParams = stringify(managerQueryParams, {
        nesting: true,
        nestingSyntax: 'js',
      });
      let customPreviewParams = stringify(previewQueryParams, {
        nesting: true,
        nestingSyntax: 'js',
      });

      argsParam = argsParam && `&args=${argsParam}`;
      globalsParam = globalsParam && `&globals=${globalsParam}`;
      // A workspace may mount its hidden host while opening a child deep link.
      const previewGlobals =
        refId || (globalThis.STORYBOOK_PROJECTS_URL && store.getState().refId) ? '' : globalsParam;
      customManagerParams = customManagerParams && `&${customManagerParams}`;
      customPreviewParams = customPreviewParams && `&${customPreviewParams}`;

      const embedParam = embed ? '&embed=true' : '';
      const freezeParam = freeze ? '&freeze=finished' : '';

      const path = formatStoryPath({
        viewMode,
        storyId,
        refId,
        isProject: refId ? !!refs[refId]?.project : false,
      });
      return {
        managerHref: `${managerBase}?path=${path}${argsParam}${globalsParam}${customManagerParams}`,
        previewHref: `${previewBase}?id=${storyId}&viewMode=${viewMode}${refParam}${argsParam}${previewGlobals}${customPreviewParams}${embedParam}${freezeParam}`,
      };
    },
    getQueryParam(key) {
      const { customQueryParams } = store.getState();
      return customQueryParams ? customQueryParams[key] : undefined;
    },
    getUrlState() {
      const { location, path, customQueryParams, storyId, url, viewMode } = store.getState();
      return {
        path,
        hash: location?.hash ?? '',
        queryParams: customQueryParams,
        storyId,
        url,
        viewMode,
      };
    },
    setQueryParams(input) {
      const { customQueryParams } = store.getState();
      const update: QueryParams = { ...customQueryParams };
      for (const [key, value] of Object.entries(input)) {
        if (value === null || value === undefined) {
          delete update[key];
        } else {
          update[key] = value;
        }
      }
      const changed = !deepEqual(customQueryParams, update);
      if (changed) store.setState({ customQueryParams: update });

      // Reused workspace frames merge query params. Omission leaves the previous story's
      // args in the iframe URL, where a provider reload would apply them to the new story.
      // Never broadcast raw workspace URL globals into other previews on an args update.
      const previewParams = globalThis.STORYBOOK_PROJECTS_URL ? omit(update, ['globals']) : update;
      if (globalThis.STORYBOOK_PROJECTS_URL && input.args === null) {
        provider.channel?.emit(UPDATE_QUERY_PARAMS, { ...previewParams, args: '' });
      } else if (changed) {
        provider.channel?.emit(UPDATE_QUERY_PARAMS, previewParams);
      }
    },
    applyQueryParams(input, options) {
      const { path, hash = '', queryParams } = api.getUrlState();

      navigateTo(`${path}${hash}`, { ...queryParams, ...input } as any, options);
      api.setQueryParams(input);
    },
    navigateUrl(url, options) {
      navigate(url, { plain: true, ...options });
    },
  };

  /**
   * Sets `args` parameter in URL, omitting any args that have their initial value or cannot be
   * unserialized safely.
   */
  const updateArgsParam = () => {
    const { path, hash = '', queryParams, viewMode } = api.getUrlState();

    if (viewMode !== 'story') {
      return;
    }

    const currentStory = fullAPI.getCurrentStoryData();

    if (currentStory?.type !== 'story') {
      return;
    }

    const { args, initialArgs } = currentStory;
    const argsString = buildArgsParam(initialArgs, args as Args);
    navigateTo(`${path}${hash}`, { ...queryParams, args: argsString || null }, { replace: true });
    api.setQueryParams({ args: argsString || null });
  };

  provider.channel?.on(SET_CURRENT_STORY, () => updateArgsParam());

  let handleOrId: any;
  provider.channel?.on(STORY_ARGS_UPDATED, () => {
    if ('requestIdleCallback' in globalThis.window) {
      if (handleOrId) {
        globalThis.window.cancelIdleCallback(handleOrId);
      }
      handleOrId = globalThis.window.requestIdleCallback(updateArgsParam, { timeout: 1000 });
    } else {
      if (handleOrId) {
        clearTimeout(handleOrId);
      }
      setTimeout(updateArgsParam, 100);
    }
  });

  provider.channel?.on(GLOBALS_UPDATED, ({ userGlobals, initialGlobals }: any) => {
    // Workspace URL updates must consider the source of the event in workspace-globals.ts.
    if (globalThis.STORYBOOK_PROJECTS_URL) return;
    const { path, hash = '', queryParams } = api.getUrlState();
    const globalsString = buildArgsParam(initialGlobals, merge(initialGlobals, userGlobals));
    navigateTo(
      `${path}${hash}`,
      { ...queryParams, globals: globalsString || null },
      { replace: true }
    );
    api.setQueryParams({ globals: globalsString || null });
  });

  provider.channel?.on(NAVIGATE_URL, (url: string, options: NavigateOptions) => {
    api.navigateUrl(url, options);
  });

  return {
    api,
    state: initialUrlSupport(moduleArgs),
    init: () => {
      store.registerPersistenceHandler('url', (_patch, serialize) => {
        if (serialize) {
          const params = serialize(store.getState());
          api.applyQueryParams(params, { replace: true });
        }
      });
    },
  };
};
