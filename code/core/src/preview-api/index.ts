/// <reference path="../typings.d.ts" />

/** HOOKS API */
export {
  useArgs,
  useCallback,
  useChannel,
  useEffect,
  useGlobals,
  useMemo,
  useParameter,
  useReducer,
  useRef,
  useState,
  useStoryContext,
  applyHooks,
  HooksContext,
} from './portable.ts';

/** DECORATORS API */
export { makeDecorator } from './portable.ts';

/**
 * ADDON API
 *
 * @deprecated
 */
export { addons } from './portable.ts';

// TODO: Universal Stores are disabled in the preview, until we get automatic leader negotiation in place
// export { UniversalStore as experimental_UniversalStore } from '../shared/universal-store';
// export { useUniversalStore as experimental_useUniversalStore } from '../shared/universal-store/use-universal-store-preview';
// export { MockUniversalStore as experimental_MockUniversalStore } from '../shared/universal-store/mock';
// export {
//   getStatusStoreByTypeId as experimental_getStatusStore,
//   useStatusStore as experimental_useStatusStore,
//   fullStatusStore as internal_fullStatusStore,
// } from './stores/status';

/** DOCS API */
export { DocsContext } from './preview-web.ts';

/** SIMULATION API */
export { simulatePageLoad, simulateDOMContentLoaded } from './portable.ts';

export {
  combineArgs,
  combineParameters,
  composeConfigs,
  composeStepRunners,
  composeStories,
  composeStory,
  decorateStory,
  defaultDecorateStory,
  prepareStory,
  prepareMeta,
  normalizeArrays,
  normalizeStory,
  filterArgTypes,
  sanitizeStoryContextUpdate,
  setDefaultProjectAnnotations,
  inferControls,
  normalizeProjectAnnotations,
} from './portable.ts';
export { setProjectAnnotations } from './modules/store/setProjectAnnotations.ts';
export { userOrAutoTitleFromSpecifier, userOrAutoTitle, sortStoriesV7 } from './store.ts';

/** CSF API */
export { getCsfFactoryAnnotations } from './portable.ts';

export type { PropDescriptor } from './portable.ts';

export { Tag } from './portable.ts';

/** STORIES API */
export { type Report, ReporterAPI, pauseAnimations, waitForAnimations } from './portable.ts';
export { StoryStore } from './store.ts';
export {
  Preview,
  PreviewWeb,
  PreviewWithSelection,
  UrlStore,
  WebView,
  emitTransformCode,
} from './preview-web.ts';
export type { SelectionStore, View } from './preview-web.ts';

/** OPEN SERVICE API (preview leaf — register only; types on `storybook/open-service`) */
export { getService, registerService } from '../shared/open-service/preview.ts';
export {
  clearChannel,
  ensureChannel,
  getChannel,
  installNoopChannel,
  setChannel,
} from '../channels/channel-slot.ts';
