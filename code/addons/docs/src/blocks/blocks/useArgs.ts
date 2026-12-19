import { useCallback, useEffect, useState } from 'react';

import {
  RESET_STORY_ARGS,
  STORY_ARGS_UPDATED,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import type { Args, DocsContextProps, PreparedStory } from 'storybook/internal/types';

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
  const storyContext = story ? context.getStoryContext(story) : { args: {} };
  const { id: storyId } = story || { id: 'none' };
  const channel = story ? context.channel : undefined;

  const [args, setArgs] = useState(storyContext.args);
  useEffect(() => {
    if (!channel) {
      return;
    }
    const onArgsUpdated = (changed: { storyId: string; args: Args }) => {
      if (changed.storyId === storyId) {
        setArgs(changed.args);
      }
    };
    channel.on(STORY_ARGS_UPDATED, onArgsUpdated);
    return () => channel.off(STORY_ARGS_UPDATED, onArgsUpdated);
  }, [storyId, channel]);
  const updateArgs = useCallback(
    (updatedArgs: any) => channel?.emit(UPDATE_STORY_ARGS, { storyId, updatedArgs }),
    [storyId, channel]
  );
  const resetArgs = useCallback(
    (argNames?: string[]) => channel?.emit(RESET_STORY_ARGS, { storyId, argNames }),
    [storyId, channel]
  );
  return story && [args, updateArgs, resetArgs];
};
