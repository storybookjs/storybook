import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';

import type { ArgTypes, StoryId } from 'storybook/internal/types';

import { getCodeDialect } from '../../../code-element/dialect.ts';

import type { ControlledStory, ElementControls } from './element-controls.ts';
import type { useStoryCode } from './useStoryCode.ts';

// A place of a page that shows a story's code where it can be typed in: the code as nobody typed
// in it, with the form a narrow place shows of it, and what its editor holds once it is there.
interface Place {
  fresh: string[];
  held?: string;
}

// The places that show one story's code, and where someone last put the caret, in the editor of
// one of them. `first` are the props a control's write keeps first.
interface Shown {
  places: Map<object, Place>;
  caret?: { place: object; at: number; first?: string[] };
}

const shown = new Map<StoryId, Shown>();
const watching = new Set<(storyId: StoryId) => void>();
let changes = 0;

function change(storyId: StoryId, set: (story: Shown) => void) {
  const story = shown.get(storyId) ?? { places: new Map() };
  set(story);
  if (story.places.size > 0) {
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
  const [key] = useState({});
  // The editor says what it holds as it mounts, which can be before this says the place is there.
  const held = useRef<string>(undefined);
  const show = useCallback(
    (fresh: string[] | undefined) =>
      change(storyId, (story) => {
        if (fresh) {
          story.places.set(key, { fresh, held: story.places.get(key)?.held ?? held.current });
        } else if (story.places.delete(key) && story.caret?.place === key) {
          delete story.caret;
        }
      }),
    [storyId, key]
  );
  useEffect(
    () => show(code === undefined ? undefined : narrow === undefined ? [code] : [code, narrow]),
    [show, code, narrow]
  );
  useEffect(() => () => show(undefined), [show]);
  return useCallback(
    (holds: string, at: number | undefined) =>
      change(storyId, (story) => {
        held.current = holds;
        const place = story.places.get(key);
        if (place) {
          place.held = holds;
          // The caret is where someone last put it, in whichever editor of the story.
          if (at !== undefined) {
            story.caret = { place: key, at };
          }
        }
      }),
    [storyId, key]
  );
}

/** Forgets where someone put the caret in a story's code: a Reset puts its controls back. */
export const forgetCaret = (storyId: StoryId) =>
  change(storyId, (story) => {
    delete story.caret;
  });

type Reader = typeof import('./element-controls.ts');
type Tools = Reader & { language: Awaited<ReturnType<Reader['codeLanguage']>> };

// The reader of code, asked for when a story first shows code its controls can be of.
let loading: Promise<Tools> | undefined;
let loaded: Tools | undefined;
const load = () =>
  (loading ??= import('./element-controls.ts')
    .then(async (tools) => (loaded = { ...tools, language: await tools.codeLanguage() }))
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
 * A story with args keeps the controls of its args, as Storybook has them, until someone touches its
 * code: puts the caret in it or types. A story without args has an element's controls at once, and
 * `loading` says they are not read yet, so a table does not draw other rows first.
 *
 * Without a `name` the controls are the story's args: for code that is not shown, not touched, or
 * that is a function of the args. `off` then says the args go nowhere: the story is drawn by typed
 * code that takes none, and has no element either. Without a `story` nothing is read: its controls
 * are not shown.
 */
export function useElementControls(
  storyId: StoryId,
  storyCode: ReturnType<typeof useStoryCode>,
  story: ControlledStory | undefined
): ElementControls | { off: boolean; loading?: boolean } {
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
  // The place the caret is in, and before a caret is anywhere the first that shows the code.
  const key = page && (page.caret?.place ?? page.places.keys().next().value);
  const place = key && page.places.get(key);
  const { said } = storyCode;
  const touched = said?.code !== undefined || page?.caret !== undefined;
  const ofArgs = Boolean(story?.parameters?.__isArgsStory) && !touched;
  // Typed code has its elements wherever its story's controls are, also where no place shows it.
  const code =
    story && !ofArgs ? (place?.held ?? said?.code ?? place?.fresh[0] ?? story.code) : undefined;

  // Once it is there, controls that come later have it from their first paint. Without it, the
  // controls are the story's args, as where the code is not read.
  const [tools, setTools] = useState(loaded);
  const [unreadOf, setUnreadOf] = useState<StoryId>();
  const unread = unreadOf === storyId;
  const wanted = code !== undefined && !tools && !unread;
  useEffect(() => {
    if (!wanted) {
      return undefined;
    }
    let left = false;
    load().then(
      (reader) => !left && setTools(reader),
      () => !left && setUnreadOf(storyId)
    );
    return () => {
      left = true;
    };
  }, [wanted, storyId]);

  const componentId = storyId.split('--')[0];
  const components = story?.components;
  // The names the story files can name, by the key of each one's props, asked for wherever the
  // controls are of the code. A key changes with the props of its component.
  const [named, setNamed] = useState<{ id: string; keys: Record<string, string> }>();
  const asking = Boolean(tools?.language && components && code !== undefined);
  useEffect(
    () =>
      asking
        ? components!.queries.storyComponents.subscribe(
            { id: componentId },
            ({ data, isPending }) => {
              // Once answered, names that are not there are none: the tag's own props are its rows.
              // Names answered before stand while they are asked again.
              if (!isPending || data !== undefined) {
                setNamed({ id: componentId, keys: data?.components ?? {} });
              }
            }
          )
        : undefined,
    [asking, components, componentId]
  );
  const componentKeys = named?.id === componentId ? named.keys : undefined;
  const [fetched, setFetched] = useState<{ id: string; name: string; argTypes: ArgTypes }>();
  const controls =
    story && tools?.language && code !== undefined
      ? tools.elementControls(tools.language, {
          storyId,
          code,
          fresh: place?.fresh ?? [],
          at: page?.caret?.at,
          first: page?.caret?.first,
          storyCode,
          story,
          names: componentKeys && Object.keys(componentKeys),
          fetched: fetched?.id === componentId ? fetched : undefined,
          // Said at once, so the table answers before the preview and the editor do.
          onWrite: (held, at, first) =>
            change(storyId, (shownStory) => {
              const written = key && shownStory.places.get(key);
              if (written) {
                written.held = held;
                shownStory.caret = { place: key, at, first };
              }
            }),
        })
      : code !== undefined
        ? // Without the reader nothing says that typed code still takes the args.
          { off: said?.code !== undefined && !said.error, loading: !unread }
        : { off: false };

  const other = 'other' in controls ? controls.other : undefined;
  const otherKey = other === undefined ? undefined : componentKeys?.[other];
  // The reader of the code, or the props of another component the caret went into, are still
  // asked for, or the names of the story files, where a tag can draw more than one component, as
  // Angular's directives do. Until they come, the rows drawn last stay, so the table changes once.
  const reading =
    ('loading' in controls && Boolean(controls.loading)) ||
    ('name' in controls &&
      (!controls.own || Boolean(getCodeDialect()?.draws)) &&
      Boolean(components) &&
      ((asking && componentKeys === undefined) ||
        (otherKey !== undefined && !(fetched?.id === componentId && fetched.name === other))));
  // Code that does not read whole, as with a quote or a tag still open, says nothing of its
  // elements yet: the rows of the code that last did stay.
  const broken = code !== undefined && Boolean(tools?.language && !tools.language.reads(code));
  // The rows to keep are this story's, and only those its code decided: rows drawn before the
  // story's code came, of a story whose controls are of its code, are not.
  const settled = useRef<{ storyId: StoryId; controls: typeof controls }>(undefined);
  useLayoutEffect(() => {
    if (!reading && !broken && (ofArgs || code !== undefined)) {
      settled.current = { storyId, controls };
    }
  });
  useEffect(
    () =>
      components && other !== undefined && otherKey !== undefined
        ? components.queries.storyComponent.subscribe({ key: otherKey }, ({ data, isPending }) => {
            // Once answered, props that are not there are none: the tag's own props are its rows.
            if (!isPending) {
              setFetched({ id: componentId, name: other, argTypes: data?.argTypes ?? {} });
            }
          })
        : undefined,
    [components, componentId, other, otherKey]
  );
  // The table comes once, whole: until the props of its element are read, it holds what it drew
  // last, or before that waits as it does for the code.
  const kept = settled.current?.storyId === storyId ? settled.current.controls : undefined;
  const waiting = { off: said?.code !== undefined && !said.error, loading: true };
  if (broken) {
    // Its controls write nothing until the code reads whole again, so no half-typed code is lost.
    const held = kept && 'name' in kept ? kept : reading ? waiting : controls;
    return 'updateArgs' in held ? { ...held, updateArgs: () => {} } : held;
  }
  return reading ? (kept ?? waiting) : controls;
}
