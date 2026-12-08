import { useEffect, useRef, useState } from 'react';

import {
  STORY_CODE_UPDATED,
  STORY_PREPARED,
  type StoryCodeState,
} from 'storybook/internal/core-events';
import type { StoryId } from 'storybook/internal/types';

type Preview = typeof __STORYBOOK_PREVIEW__ | undefined;

/** The preview of the page itself, which a docs page is drawn in. */
export const pagePreview = (): Preview => globalThis.__STORYBOOK_PREVIEW__;

/**
 * The preview that the manager frames. A link in a story can take that frame to another origin,
 * where there is no preview to edit a story in: reading its origin throws.
 */
export const framedPreview = (): Preview => {
  try {
    const frame = document.getElementById('storybook-preview-iframe') as HTMLIFrameElement | null;
    const framed = frame?.contentWindow as typeof globalThis | null | undefined;
    return framed?.origin === globalThis.origin ? framed.__STORYBOOK_PREVIEW__ : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The code typed for a story in this tab, which the story's preview holds. `said` is what that
 * preview says of it: the code, why it does not draw the story, and why it cannot be edited. It is
 * `undefined` while the preview has not answered or is not there, and it is asked only while
 * `asked`.
 *
 * The preview is read and told directly, on its own origin, never over the channel: typed code
 * runs with the power of a story file. An event only says when to read again.
 */
export function useStoryCode(
  storyId: StoryId,
  preview: () => Preview,
  channel: {
    on: (type: string, listener: (event?: any) => void) => unknown;
    off: (type: string, listener: (event?: any) => void) => unknown;
  },
  asked: boolean
) {
  const [said, setSaid] = useState<StoryCodeState>();
  // Counts the reads, and what this tab told the preview since: an answer to a read started before
  // the last of them may say the code typed before the last key, and is not news.
  const asking = useRef(0);
  useEffect(() => {
    if (!asked) {
      return undefined;
    }
    let left = false;
    // `STORY_PREPARED` names the story by `id`: a preview that loaded again holds no code.
    const readAgain = (changed: { storyId?: StoryId; id?: StoryId } = { storyId }) => {
      if ((changed.storyId ?? changed.id) !== storyId) {
        return;
      }
      const read = ++asking.current;
      // A preview whose config failed has no stories to say anything of.
      Promise.resolve(preview()?.storyCode({ storyId }))
        .catch(() => undefined)
        .then((code) => !left && read === asking.current && setSaid(code));
    };
    channel.on(STORY_CODE_UPDATED, readAgain);
    channel.on(STORY_PREPARED, readAgain);
    readAgain();
    return () => {
      left = true;
      channel.off(STORY_CODE_UPDATED, readAgain);
      channel.off(STORY_PREPARED, readAgain);
    };
  }, [storyId, preview, channel, asked]);

  // Without a preview to tell, nothing is edited: what it said before no longer holds.
  const tell = (told: (preview: NonNullable<Preview>) => Promise<void>) => {
    asking.current++;
    const there = preview();
    if (there) {
      told(there).catch(() => {});
    } else {
      setSaid(undefined);
    }
  };
  const current = asked && said?.storyId === storyId ? said : undefined;
  const edited = current?.code !== undefined;
  const reset = () => tell((there) => there.resetStoryCode({ storyId }));

  return {
    said: current,
    /** Typed code draws the story in place of its file's render, which is what takes the args. */
    edited,
    update: (code: string) => tell((there) => there.updateStoryCode({ storyId, code })),
    reset,
    /** A reset of the story's args that puts back the code typed for it too. */
    resetWith: (resetArgs: (argNames?: string[]) => void) => (argNames?: string[]) => {
      resetArgs(argNames);
      if (edited && !argNames) {
        reset();
      }
    },
  };
}
