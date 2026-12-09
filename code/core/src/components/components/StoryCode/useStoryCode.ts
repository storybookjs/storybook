import { useEffect, useRef, useState } from 'react';

import {
  STORY_CODE_UPDATED,
  STORY_PREPARED,
  STORY_RENDER_PHASE_CHANGED,
  type StoryCodeState,
} from 'storybook/internal/core-events';
import type { StoryId } from 'storybook/internal/types';

import type { StoryComponentsService } from 'storybook/open-service';

import { componentOf } from '../../../code-element/component.ts';
import { getCodeDialect } from '../../../code-element/dialect.ts';
import type { CodeComponents } from './code-completion.ts';

type Preview = typeof __STORYBOOK_PREVIEW__ | undefined;

// A valid custom element name, as html allows one, in ASCII: a lowercase letter, then a hyphen.
const CUSTOM_ELEMENT = /^[a-z][a-z0-9._]*-[a-z0-9._-]*$/;

// The phases that end a story's render.
const DONE = ['finished', 'aborted'];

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

// Of the components the service knows for the story's file, and of the tags the code already
// renders, the ones the story's preview hands out to typed code. The service also names an import
// the file never reads, and knows no component of a package, such as an icon. A tag the code
// renders counts by the names it finds its component by: Vue's `arrow-up-icon` is `ArrowUpIcon`. A
// custom element the service knows needs no handing out: a template writes it without an import.
// Where the dialect says what a tag opens with (`opens`), that is offered for every name.
function storyCodeComponents(
  storyId: StoryId,
  preview: () => Preview,
  { queries: { storyComponents, storyComponent } }: StoryComponentsService
): CodeComponents {
  const id = storyId.split('--')[0];
  // A dev server has the props of a component once the names of its story file were asked for.
  const named = async () =>
    (storyComponents.get({ id }) ?? (await storyComponents.loaded({ id }).catch(() => undefined)))
      ?.components ?? {};
  return {
    names: async (rendered) => {
      const dialect = getCodeDialect();
      const opens = dialect?.opens;
      if (opens) {
        return [...new Set(Object.keys(await named()).flatMap((name) => opens(name) ?? []))];
      }
      const [components, handedOut = []] = await Promise.all([
        named(),
        // Nothing, where the preview could not load the story's file.
        preview()
          ?.storyCodeNames({ storyId })
          .catch(() => []),
      ]);
      const handed = (name: string) => handedOut.includes(name.split('.')[0]);
      return [
        ...new Set([
          ...Object.keys(components).filter((name) => CUSTOM_ELEMENT.test(name) || handed(name)),
          ...rendered.filter((tag) => (dialect?.names?.(tag) ?? [tag]).some(handed)),
        ]),
      ];
    },
    // By the key the name has now: a component gets another key whenever one of its props changes.
    props: async (element) => {
      const components = await named();
      const name = componentOf(element, Object.keys(components));
      const key = name === undefined ? undefined : components[name];
      return key === undefined
        ? undefined
        : (await storyComponent.loaded({ key }).catch(() => undefined))?.argTypes;
    },
  };
}

/**
 * The code typed for a story in this tab, which the story's preview holds. `said` is what that
 * preview says of it: the code, why it does not draw the story, and whether it can be edited. It is
 * `undefined` while the preview has not answered or is not there, and it is asked only while
 * `asked`.
 *
 * The preview is read and told directly, on its own origin, never over the channel: typed code
 * runs with the power of a story file. An event only says when to read again.
 *
 * With the story-components `service`, `components` is what the code can name, for `StoryCode` to
 * offer while it is typed in. Nothing of it is asked before then.
 */
export function useStoryCode(
  storyId: StoryId,
  preview: () => Preview,
  channel: {
    on: (type: string, listener: (event?: any) => void) => unknown;
    off: (type: string, listener: (event?: any) => void) => unknown;
  },
  asked: boolean,
  service?: StoryComponentsService
) {
  const [said, setSaid] = useState<StoryCodeState>();
  const [playing, setPlaying] = useState(false);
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
    // From its play until the render that played is done: what a play opens may take the focus
    // once its animation, which the render waits for, has run. An edit meanwhile starts a render of
    // its own beside it, which is done sooner, so the renders under way are counted.
    let underWay = 0;
    const phaseChanged = ({
      storyId: id,
      newPhase,
      remount,
    }: {
      storyId?: StoryId;
      newPhase?: string;
      remount?: boolean;
    }) => {
      if (id !== storyId) {
        return;
      }
      if (newPhase === 'playing') {
        underWay = 1;
      } else if (underWay > 0 && newPhase === 'loading') {
        // A render that draws the story afresh replaces the ones under way, also the one that
        // played, which then says nothing more.
        underWay = remount ? 1 : underWay + 1;
      } else if (underWay > 0 && DONE.includes(newPhase ?? '')) {
        underWay -= 1;
      }
      setPlaying(underWay > 0);
    };
    channel.on(STORY_CODE_UPDATED, readAgain);
    channel.on(STORY_PREPARED, readAgain);
    channel.on(STORY_RENDER_PHASE_CHANGED, phaseChanged);
    readAgain();
    return () => {
      left = true;
      setPlaying(false);
      channel.off(STORY_CODE_UPDATED, readAgain);
      channel.off(STORY_PREPARED, readAgain);
      channel.off(STORY_RENDER_PHASE_CHANGED, phaseChanged);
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
    components: service && storyCodeComponents(storyId, preview, service),
    /**
     * Whether the story's play function runs, or what it opened still settles: it runs again once
     * typed code draws the story afresh, and may take the focus to open what the story shows.
     */
    playing,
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
