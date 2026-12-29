import { SvelteKitMockParametersRemovedError } from './errors.ts';

import type { Preview } from '@storybook/svelte';
import {
  copyPageDefaults,
  pageDefaultsChanged,
  resetAppState,
} from '@storybook/sveltekit/internal/mocks/app/state.svelte.js';
import {
  beginDocsStory,
  endDocsSetup,
  resetMocks,
} from '@storybook/sveltekit/internal/mocks/docs-isolation';
import { setAfterNavigate } from '@storybook/sveltekit/navigation.mock';

import { interceptLinkClicks } from './mocks/link-clicks.ts';

// The paths of the leaves of a parameter object, for example `['state.page', 'hrefs']`
const keyPaths = (value: unknown, depth = 0): string[] => {
  if (depth >= 2 || typeof value !== 'object' || value === null || Array.isArray(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    const childPaths = key === 'hrefs' ? [] : keyPaths(child, depth + 1);
    return childPaths.length > 0 ? childPaths.map((path) => `${key}.${path}`) : [key];
  });
};

// The current render of each canvas
const renders = new WeakMap<
  Element,
  { mounted: boolean; pageDefaultsBeforeSetup: ReturnType<typeof copyPageDefaults> }
>();

// Not part of `renders`, because a story stays mounted when a re-render fails in its setup
const canvasesWithMountedStory = new WeakSet<Element>();

// The framework's annotations come before the project's, so this runs before every other
// `beforeEach`, and on its first render, a story sets its mocks on top of the defaults
export const beforeEach: Preview['beforeEach'] = ({
  id,
  parameters,
  canvasElement,
  viewMode,
  abortSignal,
}) => {
  if (parameters?.sveltekit_experimental !== undefined) {
    const keys = keyPaths(parameters.sveltekit_experimental);
    throw new SvelteKitMockParametersRemovedError({
      keys: keys.length > 0 ? keys : ['sveltekit_experimental'],
    });
  }

  const isStoryMounted = canvasesWithMountedStory.has(canvasElement);

  // Before the reset, so a story that can't share the page doesn't reset another story's mocks
  const endDocsStory =
    viewMode === 'docs'
      ? beginDocsStory(
          id,
          canvasElement,
          (canvas) =>
            !isStoryMounted && pageDefaultsChanged(renders.get(canvas)?.pageDefaultsBeforeSetup)
        )
      : undefined;
  // A reset would make the mounted component render the empty defaults before the story sets its
  // mocks again
  if (!isStoryMounted) {
    resetMocks(() => {
      resetAppState();
      // Merges nothing into the default navigation
      setAfterNavigate({});
    });
  }
  const stopLinkClicks = interceptLinkClicks({ canvasElement, viewMode });
  const cleanup = () => {
    stopLinkClicks();
    endDocsStory?.();
    // On a docs page, core runs the cleanups of every copy of a story when it removes one of them,
    // so there only the abort tells which copy it tears down
    if (viewMode !== 'docs') {
      canvasesWithMountedStory.delete(canvasElement);
    }
  };
  // Core drops this cleanup when a later `beforeEach` throws, so the story never mounts. Core
  // aborts it when it tears it down. A mounted story also gets aborts, such as on a hot update
  // during play, and keeps going.
  const render = { mounted: false, pageDefaultsBeforeSetup: copyPageDefaults() };
  if (canvasElement) {
    renders.set(canvasElement, render);
  }
  abortSignal?.addEventListener(
    'abort',
    () => {
      canvasesWithMountedStory.delete(canvasElement);
      if (!render.mounted) {
        cleanup();
      }
    },
    { once: true }
  );
  return cleanup;
};

// Runs when a story mounts, after every `beforeEach`, so the setup of a story on a docs page ends
export const decorators: Preview['decorators'] = [
  (Story, { canvasElement, viewMode, abortSignal }) => {
    // A story can mount after its teardown, such as when its play function calls `mount` late
    if (abortSignal?.aborted) {
      return Story();
    }
    const render = renders.get(canvasElement);
    if (render) {
      render.mounted = true;
      canvasesWithMountedStory.add(canvasElement);
    }
    if (viewMode === 'docs') {
      endDocsSetup(canvasElement, pageDefaultsChanged(render?.pageDefaultsBeforeSetup));
    }
    return Story();
  },
];
