import type { RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { ChannelLike } from 'storybook/internal/channels';
import { STORY_PREPARED, UPDATE_STORY_ARGS } from 'storybook/internal/core-events';
import type { Args, PreparedStory } from 'storybook/internal/types';

interface IFrameWindow extends Window {
  __STORYBOOK_ADDONS_CHANNEL__?: ChannelLike;
}

/** The channel of the preview running inside `iframe`, once that preview has installed it. */
const iframeChannel = (iframe: HTMLIFrameElement | null) =>
  (iframe?.contentWindow as IFrameWindow | null | undefined)?.__STORYBOOK_ADDONS_CHANNEL__;

/** The keys whose values differ, with `undefined` for the keys `next` no longer has. */
const changedArgs = (previous: Args, next: Args): Args => {
  const changed: Args = {};
  new Set([...Object.keys(previous), ...Object.keys(next)]).forEach((key) => {
    if (!Object.is(previous[key], next[key])) {
      changed[key] = next[key];
    }
  });
  return changed;
};

/**
 * Recursively clones plain objects and arrays into the iframe's realm so that `instanceof Array`
 * and `instanceof Object` return true for them inside the iframe. All other values — primitives,
 * functions, `undefined`, class instances — pass through as-is so that fn() handlers and
 * `undefined` unset-arg markers are preserved exactly. Unlike JSON.stringify/parse, this does not
 * drop undefined values or function references, and does not coerce NaN/Infinity.
 */
const cloneIntoRealm = (
  value: unknown,
  win: Window & typeof globalThis,
  seen = new WeakMap<object, object>()
): unknown => {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) {
    return value;
  }
  if (seen.has(value)) {
    return seen.get(value);
  }

  const clone = Array.isArray(value) ? new win.Array(value.length) : new win.Object();
  seen.set(value, clone);
  for (const key of Object.keys(value)) {
    Object.defineProperty(clone, key, {
      value: cloneIntoRealm((value as Args)[key], win, seen),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return clone;
};

/**
 * Keeps the args of the story rendered in a story iframe in step with `args`, the docs page's
 * stored args of that story. The iframe runs its own preview with its own args store, so changes
 * are handed to that preview's channel. They are delivered with `receive`, which reaches the
 * iframe's listeners only; `emit` would also post them back to this window.
 *
 * The iframe's preview accepts args updates only once it has prepared the story, so after each
 * load the hook waits for `STORY_PREPARED` and starts over from the story's initial args.
 */
export const useIframeArgsSync = (
  iframeRef: RefObject<HTMLIFrameElement | null>,
  story: PreparedStory,
  args: Args | undefined
) => {
  const [ready, setReady] = useState(false);
  // Incremented on each STORY_PREPARED signal so the args effect re-runs even when
  // `ready` batches false→true in the same render (the reload race: if STORY_PREPARED
  // is already in channel.last when awaitPrepared runs, React batches setReady(false)
  // and setReady(true) into one render where `ready` stays true, so the deps don't
  // change and the args effect would skip the reloaded iframe).
  const [preparedEpoch, setPreparedEpoch] = useState(0);
  const delivered = useRef<Args>(story.initialArgs);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) {
      return undefined;
    }
    let unsubscribe = () => {};
    const awaitPrepared = () => {
      unsubscribe();
      setReady(false);
      const channel = iframeChannel(iframe);
      if (!channel) {
        return;
      }
      if (channel.last(STORY_PREPARED)?.[0]?.id === story.id) {
        setReady(true);
        setPreparedEpoch((e) => e + 1);
        return;
      }
      const onPrepared = ({ id }: { id: string }) => {
        if (id === story.id) {
          unsubscribe();
          setReady(true);
          setPreparedEpoch((e) => e + 1);
        }
      };
      channel.on(STORY_PREPARED, onPrepared);
      unsubscribe = () => {
        channel.off(STORY_PREPARED, onPrepared);
        unsubscribe = () => {};
      };
    };
    const onLoad = () => {
      delivered.current = story.initialArgs;
      awaitPrepared();
    };
    iframe.addEventListener('load', onLoad);
    // The iframe may already be loaded when the effect runs again, e.g. after a hot update.
    if (iframeChannel(iframe)) {
      awaitPrepared();
    }
    return () => {
      unsubscribe();
      iframe.removeEventListener('load', onLoad);
    };
  }, [iframeRef, story]);

  useEffect(() => {
    const iframe = iframeRef.current;
    const channel = iframeChannel(iframe);
    const iframeWindow = iframe?.contentWindow;
    if (!ready || !args || !channel || !iframeWindow) {
      return;
    }
    const updatedArgs = changedArgs(delivered.current, args);
    if (Object.keys(updatedArgs).length === 0) {
      return;
    }
    // Clone plain objects and arrays into the iframe's realm so that instanceof checks
    // (Array, Object, etc.) return true inside the iframe. Functions, undefined, and other
    // values pass through unchanged: fn() handlers are preserved, and undefined correctly
    // signals that a key has been removed (which JSON.stringify would silently drop).
    const clonedArgs = cloneIntoRealm(
      updatedArgs,
      iframeWindow as Window & typeof globalThis
    ) as Args;
    channel.receive?.({
      type: UPDATE_STORY_ARGS,
      from: 'storybook-docs',
      args: [{ storyId: story.id, updatedArgs: clonedArgs }],
    });
    delivered.current = args;
  }, [iframeRef, story, args, ready, preparedEpoch]);
};
