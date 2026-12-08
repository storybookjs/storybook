import { useCallback, useEffect, useReducer, useState } from 'react';

import type { ArgTypes, StoryId } from 'storybook/internal/types';

import type { ControlledStory, ElementControls } from './element-controls.ts';
import type { useStoryCode } from './useStoryCode.ts';

// What a page shows of a story's code where it can be typed in: the code as nobody typed in it,
// with the form a narrow place shows of it, by each place that shows it, and where someone last
// put the caret, in the code the editor of one of those places held. `first` are the props a
// control's write keeps first.
interface Shown {
  hosts: Map<object, string[]>;
  caret?: { host: object; code: string; at: number; first?: string[] };
}

const shown = new Map<StoryId, Shown>();
const watching = new Set<(storyId: StoryId) => void>();
let changes = 0;

function change(storyId: StoryId, set: (story: Shown) => void) {
  const story = shown.get(storyId) ?? { hosts: new Map() };
  set(story);
  // Without a place that shows the code there is no caret in it either.
  if (story.hosts.size > 0) {
    shown.set(storyId, story);
  } else {
    shown.delete(storyId);
  }
  changes++;
  watching.forEach((watch) => watch(storyId));
}

/**
 * Says that a page shows `code` for a story where it can be typed in, or with `undefined` code that
 * cannot, so the story's controls are of an element of it. `narrow` is the form of it that a narrow
 * place shows. Returns the `onCaret` of the editor that shows it, which makes them the controls of
 * the element the caret is in.
 */
export function useCodeCaret(storyId: StoryId, code: string | undefined, narrow?: string) {
  const [host] = useState({});
  const show = useCallback(
    (forms: string[] | undefined) =>
      change(storyId, (story) => {
        if (forms) {
          story.hosts.set(host, forms);
        } else if (story.hosts.delete(host) && story.caret?.host === host) {
          delete story.caret;
        }
      }),
    [storyId, host]
  );
  useEffect(
    () => show(code === undefined ? undefined : narrow === undefined ? [code] : [code, narrow]),
    [show, code, narrow]
  );
  useEffect(() => () => show(undefined), [show]);
  return useCallback(
    (doc: string, at: number) =>
      change(storyId, (story) => {
        if (story.hosts.has(host)) {
          story.caret = { host, code: doc, at };
        }
      }),
    [storyId, host]
  );
}

type Reader = typeof import('./element-controls.ts');
type Tools = Reader & { language: Awaited<ReturnType<Reader['codeLanguage']>> };

// The reader of code, asked for when a story first shows code its controls can be of.
let loading: Promise<Tools> | undefined;
const load = () =>
  (loading ??= import('./element-controls.ts')
    .then(async (tools) => ({ ...tools, language: await tools.codeLanguage() }))
    .catch((error) => {
      loading = undefined;
      throw error;
    }));

/**
 * The controls of a story whose code is shown where it can be typed in: those of one element of
 * that code, the one the caret is in, and before a caret is in one the first that is the story's
 * component. They show what the tag says, and setting one writes it into the code, which is an edit
 * as typing is. The result then has a `name`, and the `rows`, `args` and `updateArgs` to give the
 * table in place of the story's own.
 *
 * Without a `name` the controls are the story's args: for code that is not shown, or that is a
 * function of the args. `off` then says the args go nowhere: the story is drawn by typed code that
 * takes none, and has no element either.
 */
export function useElementControls(
  storyId: StoryId,
  storyCode: ReturnType<typeof useStoryCode>,
  story: ControlledStory
): ElementControls | { off: boolean } {
  // As `useSyncExternalStore`, which the React 16 and 17 that docs blocks run on do not have.
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);
  const drawn = changes;
  useEffect(() => {
    const watch = (changed: StoryId) => changed === storyId && drawAgain();
    watching.add(watch);
    if (changes !== drawn) {
      drawAgain();
    }
    return () => void watching.delete(watch);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `drawn` is read once, for what changed before this listens
  }, [storyId]);

  const page = shown.get(storyId);
  const fresh = page ? [...page.hosts.values()].at(-1)! : [];
  const { said } = storyCode;
  const known = said?.code ?? fresh.at(0);
  const narrow = said?.code === undefined ? fresh.at(1) : undefined;
  // The caret stays where it was put when the code changes by anything else than keys: a control,
  // a reset, the story's args.
  useEffect(() => {
    const caret = shown.get(storyId)?.caret;
    if (caret && known !== undefined && caret.code !== known && caret.code !== narrow) {
      change(storyId, (shownStory) => {
        shownStory.caret = { host: caret.host, code: known, at: caret.at };
      });
    }
  }, [storyId, known, narrow]);
  // What is typed is in the editor before it is the story's code.
  const code = page?.caret?.code ?? known;

  const [tools, setTools] = useState<Tools>();
  const wanted = code !== undefined && !tools;
  useEffect(() => {
    if (!wanted) {
      return undefined;
    }
    let left = false;
    load().then(
      (loaded) => !left && setTools(loaded),
      () => {}
    );
    return () => {
      left = true;
    };
  }, [wanted]);

  const componentId = storyId.split('--')[0];
  const [fetched, setFetched] = useState<{ id: string; name: string; argTypes: ArgTypes }>();
  const controls =
    tools?.language && code !== undefined
      ? tools.elementControls(tools.language, {
          storyId,
          code,
          fresh,
          caret: page?.caret,
          storyCode,
          story,
          fetched: fetched?.id === componentId ? fetched : undefined,
          onWrite: (caret) =>
            change(storyId, (shownStory) => {
              const host = shownStory.caret?.host ?? [...shownStory.hosts.keys()].at(-1);
              if (host) {
                shownStory.caret = { host, ...caret };
              }
            }),
        })
      : // Without the reader nothing says that typed code still takes the args.
        { off: said?.code !== undefined && !said.error };

  const other = 'other' in controls ? controls.other : undefined;
  const { components } = story;
  useEffect(
    () =>
      tools && components && other !== undefined
        ? tools.watchComponent(components, componentId, other, (argTypes) =>
            setFetched({ id: componentId, name: other, argTypes })
          )
        : undefined,
    [tools, components, componentId, other]
  );
  return controls;
}
