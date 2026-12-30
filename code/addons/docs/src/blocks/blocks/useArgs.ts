import { useCallback } from 'react';

import {
  GLOBALS_UPDATED,
  RESET_STORY_ARGS,
  STORY_ARGS_UPDATED,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import type { Args, DocsContextProps, PreparedStory } from 'storybook/internal/types';

import { useSyncExternalStoreShim } from './useSyncExternalStoreShim.ts';

/** Returned when story is void to avoid creating a new object on every render. */
const EMPTY_ARGS: Args = {};

export const useArgs = (
  story: PreparedStory,
  context: DocsContextProps
): [Args, (args: Args) => void, (argNames?: string[]) => void] => {
  const result = useArgsIfDefined(story, context);

  if (!result) {
    throw new Error('No result when story was defined');
  }
  return result;
};

export const useArgsIfDefined = (
  story: PreparedStory | void,
  context: DocsContextProps
): [Args, (args: Args) => void, (argNames?: string[]) => void] | void => {
  const { id: storyId } = story || { id: 'none' };
  const enabled = !!story;

  // Read from the docs store (not the event payload) on STORY_ARGS_UPDATED: the iframe echoes
  // the event after processing UPDATE_STORY_ARGS, and accepting the echo's serialized payload
  // would lose object identity on each round trip (new array/object references look like a
  // change and would loop). Re-use the same refresh path for GLOBALS_UPDATED so that args
  // whose `if` condition depends on a global stay in sync after a global change.
  const args = useSyncExternalStoreShim(
    useCallback(
      (onStoreChange) => {
        if (!enabled) return () => {};

        const onArgsUpdated = ({ storyId: changedStoryId }: { storyId: string }) => {
          if (changedStoryId === storyId) onStoreChange();
        };
        context.channel.on(STORY_ARGS_UPDATED, onArgsUpdated);
        context.channel.on(GLOBALS_UPDATED, onStoreChange);
        return () => {
          context.channel.off(STORY_ARGS_UPDATED, onArgsUpdated);
          context.channel.off(GLOBALS_UPDATED, onStoreChange);
        };
      },
      [enabled, storyId, context]
    ),
    useCallback(
      () => (story ? context.getStoryContext(story).unmappedArgs : EMPTY_ARGS),
      [story, context]
    )
  );

  const updateArgs = useCallback(
    (updatedArgs: any) => context.channel.emit(UPDATE_STORY_ARGS, { storyId, updatedArgs }),
    [storyId, context.channel]
  );
  const resetArgs = useCallback(
    (argNames?: string[]) => context.channel.emit(RESET_STORY_ARGS, { storyId, argNames }),
    [storyId, context.channel]
  );
  return story && [args, updateArgs, resetArgs];
};
