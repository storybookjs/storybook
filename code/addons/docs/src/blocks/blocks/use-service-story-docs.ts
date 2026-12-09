import { useCallback, useMemo } from 'react';

import type {
  DocsContextProps,
  PreparedStory,
  StoryDoc,
  StoryDocsPayload,
} from 'storybook/internal/types';

import { argChanges } from 'storybook/internal/docs-tools/snippets';
import { type QueryState, type StoryArgs, selectStoryDoc } from 'storybook/open-service';
import { getService } from 'storybook/preview-api';

import { useArgs } from './useArgs.ts';
import { useQuerySubscription } from './use-query-subscription.ts';

/**
 * Subscribes docs blocks to one story in the preview's local `core/story-docs` runtime.
 *
 * Derives the component id from the story id and uses the query's selector subscription so the
 * callback only fires when the selected story slice changes — not when a sibling story in the same
 * CSF file updates. Returns the full {@link QueryState} — the selected `data` plus the load lifecycle
 * (`isInitialLoading`, `isError`, etc.) — so blocks can react to loading and error states.
 *
 * Requires a concrete story id and a registered `core/story-docs` service. Callers whose service may
 * be absent must guard at a parent and conditionally render a child that calls this hook. The React
 * 16/17-safe subscription mechanics live in {@link useQuerySubscription}.
 */
export function useServiceStory<TSelected>(
  storyId: string,
  selector: (payload: StoryDocsPayload | undefined, storyId: string) => TSelected
): QueryState<TSelected> {
  const componentId = storyId.split('--')[0]!;
  const service = getService('core/story-docs', { internal: true });

  // Kept stable (selectors are compared by reference on the subscription) so we don't re-subscribe
  // every render.
  const boundSelector = useCallback(
    (payload: StoryDocsPayload | undefined) => selector(payload, storyId),
    [selector, storyId]
  );

  // Keyed on `storyId` (not `componentId`): the selected slice is per-story, so switching between
  // sibling stories in the same component must re-seed and re-subscribe with the new selector.
  return useQuerySubscription(
    storyId,
    service.queries.storyDocs,
    { id: componentId, scope: 'all' },
    boundSelector
  );
}

/** Convenience hook for the common case: the story-docs entry for one story. */
export function useServiceStoryDoc(storyId: string): QueryState<StoryDoc | undefined> {
  return useServiceStory(storyId, selectStoryDoc);
}

// One story's display snippet and its markup, with its `args` filled into its template by the
// story's renderer, or its static snippet and warning while it has the args it is written with or
// no template.
function useServiceStoryLiveSnippet(
  story: PreparedStory,
  args: StoryArgs
): QueryState<{
  snippet?: string;
  markup?: string;
  narrow?: string;
  warning?: string;
  live?: boolean;
  partial?: boolean;
}> {
  // The selector is stable, so an args change fills the template again without a new subscription,
  // which would load the story docs again.
  const state = useServiceStory(story.id, selectStoryPayload);
  const data = useMemo(
    () =>
      getService('core/story-docs', { internal: true }).queries.liveSnippet.get({
        storyId: story.id,
        ...argChanges(args),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `state.data` is the trigger
    [state.data, story.id, args]
  );
  return useMemo(() => ({ ...state, data }), [state, data]);
}

const NO_SERVICE = {
  markup: '',
  narrow: undefined,
  warning: undefined,
  loading: false,
  live: false,
};

/**
 * How the story-docs service says a story is drawn with its current args, as `useSourceProps` takes
 * it, and the markup for a place without room for 80 columns, where it differs. The service answers whether the story renders or not, so its code waits for nothing but this
 * answer: `loading` ends when the story docs are loaded, or could not be. `live` says the markup
 * follows the story's args and leaves out nothing the story draws: it is how the story is drawn.
 *
 * Without the docgen server nothing is asked. Which of the two a Storybook has is fixed when it is
 * built, so every render takes the same branch.
 */
export function useServiceStorySource(
  story: PreparedStory,
  docsContext: DocsContextProps,
  forceInitialArgs = false
): {
  markup: string;
  narrow: string | undefined;
  warning: string | undefined;
  loading: boolean;
  live: boolean;
} {
  if (!globalThis.FEATURES?.docgenServer) {
    return NO_SERVICE;
  }
  // The story context holds the args before and after mapping; the snippet fills those before, as
  // the static snippet reads them. `argsUpdate` only signals when to read it again.
  const [argsUpdate] = useArgs(story, docsContext);
  const args = useMemo(
    () => {
      const { unmappedArgs, initialArgs } = docsContext.getStoryContext(story);
      return { unmappedArgs: forceInitialArgs ? initialArgs : unmappedArgs, initialArgs };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `argsUpdate` is the trigger
    [argsUpdate, story, docsContext, forceInitialArgs]
  );
  const { data, isPending } = useServiceStoryLiveSnippet(story, args);
  return {
    markup: data?.markup ?? '',
    narrow: data?.narrow,
    warning: data?.warning,
    loading: isPending,
    live: Boolean(data?.live && !data.partial),
  };
}

// The payload with only this story. A subscription re-runs only for the state its selector reads,
// and an update can change a story's fields in place, so the story is copied field by field.
function selectStoryPayload(payload: StoryDocsPayload | undefined, storyId: string) {
  const story = payload?.stories[storyId];
  return payload && { ...payload, stories: story ? { [storyId]: { ...story } } : {} };
}
