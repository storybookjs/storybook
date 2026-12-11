/// <reference path="../typings.d.ts" />

/**
 * Portable preview-api surface used by story tests and CSF factories. Excludes the Storybook-UI-only
 * preview shell (`Preview`, `PreviewWeb`, `PreviewWithSelection`, `StoryStore`, `DocsContext`,
 * `UrlStore`, `WebView`) so Vitest story test iframes do not load it.
 */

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
  makeDecorator,
  addons,
} from './addons.ts';

export {
  simulatePageLoad,
  simulateDOMContentLoaded,
} from './modules/preview-web/simulate-pageload.ts';
export { emitTransformCode } from './modules/preview-web/emitTransformCode.ts';
export {
  pauseAnimations,
  waitForAnimations,
} from './modules/preview-web/render/animation-utils.ts';

export { combineParameters } from './modules/store/parameters.ts';
export { filterArgTypes } from './modules/store/filterArgTypes.ts';
export type { PropDescriptor } from './modules/store/filterArgTypes.ts';
export { inferControls } from './modules/store/inferControls.ts';
export { combineArgs } from './modules/store/args.ts';
export {
  decorateStory,
  defaultDecorateStory,
  sanitizeStoryContextUpdate,
} from './modules/store/decorators.ts';
export {
  composeConfigs,
  composeStepRunners,
  composeStories,
  composeStory,
  getCsfFactoryAnnotations,
  normalizeArrays,
  normalizeStory,
  normalizeProjectAnnotations,
  prepareMeta,
  prepareStory,
  setDefaultProjectAnnotations,
  setProjectAnnotations,
} from './modules/store/csf/index.ts';
export { userOrAutoTitleFromSpecifier, userOrAutoTitle } from '../shared/story-index/autoTitle.ts';
export { sortStoriesV7 } from '../shared/story-index/sortStories.ts';
export { type Report, ReporterAPI } from './modules/store/reporter-api.ts';

export { Tag } from '../shared/constants/tags.ts';
export {
  clearChannel,
  ensureChannel,
  getChannel,
  installNoopChannel,
  setChannel,
} from '../channels/channel-slot.ts';
