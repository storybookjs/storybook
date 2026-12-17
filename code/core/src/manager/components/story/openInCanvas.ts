import { logger } from 'storybook/internal/client-logger';
import {
  GLOBALS_UPDATED,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  STORY_PREPARED,
} from 'storybook/internal/core-events';
import { buildArgsParam } from 'storybook/internal/router';
import type { Args, Globals, StoryId } from 'storybook/internal/types';

import { isEqual } from 'es-toolkit/predicate';
import type { API } from 'storybook/manager-api';

import { MAIN_FRAME_ID, getPreviewFrame } from '../../../channels/postmessage/frames.ts';

/** How long the canvas has to show the story before what it lacks is no longer sent. */
export const OPEN_IN_CANVAS_TIMEOUT_MS = 15_000;

export interface CanvasPromotion {
  storyId: StoryId;
  /** The composed Storybook the story belongs to. */
  refId?: string;
  /** The args the canvas should show the story with. */
  args?: Args;
  /** The initial args of the story, if known: the URL then only names the args that differ. */
  initialArgs?: Args;
  /** The user globals the canvas, and with it the toolbar, should take. Never for a ref. */
  globals?: Globals;
}

type PromotionApi = Pick<
  API,
  | 'getData'
  | 'getCurrentStoryData'
  | 'getUrlState'
  | 'getUserGlobals'
  | 'getChannel'
  | 'setQueryParams'
  | 'selectStory'
  | 'updateStoryArgs'
  | 'updateGlobals'
>;

interface EventContext {
  refId?: string;
}

const getDifference = (wanted: Record<string, unknown>, actual: Record<string, unknown>) =>
  Object.fromEntries(
    Array.from(new Set([...Object.keys(wanted), ...Object.keys(actual)]))
      .filter((key) => typeof wanted[key] !== 'function' && !isEqual(wanted[key], actual[key]))
      .map((key) => [key, wanted[key]])
  );

const hasKeys = (value: object) => Object.keys(value).length > 0;

let cancelPending: (() => void) | undefined;

/** Whether the manager knows `storyId` as a story, so that it can be opened in the canvas. */
export const canOpenStoryInCanvas = (
  api: Pick<API, 'getData'>,
  { storyId, refId }: Pick<CanvasPromotion, 'storyId' | 'refId'>
): boolean => api.getData(storyId, refId)?.type === 'story';

/**
 * Shows a story in the canvas with the given args and globals: navigates the manager to it with
 * what a URL can carry, then sends the canvas the args and globals it still lacks once it prepared
 * the story. Returns the function that stops waiting for the canvas, or `undefined` when the story
 * is not known.
 */
export function openStoryInCanvas(
  api: PromotionApi,
  { storyId, refId, args, initialArgs, globals }: CanvasPromotion
): (() => void) | undefined {
  const entry = api.getData(storyId, refId);
  if (entry?.type !== 'story') {
    logger.warn(`Cannot open "${storyId}" in the canvas: it is not a story of this Storybook`);
    return undefined;
  }
  cancelPending?.();

  const wantedGlobals = refId ? undefined : globals;
  const previousGlobals = api.getUserGlobals() ?? {};
  const current = api.getCurrentStoryData();
  const isShown =
    !!getPreviewFrame(MAIN_FRAME_ID)?.element.isConnected &&
    api.getUrlState().viewMode === 'story' &&
    current?.type === 'story' &&
    current.id === storyId &&
    current.refId === refId &&
    !!current.prepared;

  const sendArgs = (shown: Args | undefined) => {
    const difference = args ? getDifference(args, shown ?? {}) : {};
    if (hasKeys(difference)) {
      api.updateStoryArgs(entry, difference);
    }
  };
  // A new document takes the manager's globals back after it announced its own.
  const sendGlobals = (shown: Globals, isNewDocument: boolean) => {
    const pushed = isNewDocument ? previousGlobals : {};
    const difference = Object.fromEntries(
      Object.entries(wantedGlobals ?? {}).filter(
        ([key, value]) =>
          !isEqual(value, shown[key]) || (key in pushed && !isEqual(value, pushed[key]))
      )
    );
    if (hasKeys(difference)) {
      api.updateGlobals(difference);
    }
  };

  if (isShown && current?.type === 'story') {
    sendArgs(current.args);
    sendGlobals(previousGlobals, false);
    return () => {};
  }

  const channel = api.getChannel();
  let isPrepared = false;
  let isNewDocument = false;

  const stop = () => {
    clearTimeout(timer);
    channel?.off(STORY_PREPARED, onPrepared);
    channel?.off(GLOBALS_UPDATED, onGlobals);
    channel?.off(SET_GLOBALS, onAnnounced);
    channel?.off(SET_CURRENT_STORY, onSelected);
    if (cancelPending === stop) {
      cancelPending = undefined;
    }
  };
  const timer = setTimeout(stop, OPEN_IN_CANVAS_TIMEOUT_MS);

  function onPrepared(this: EventContext | undefined, payload: { id?: string; args?: Args }) {
    if (isPrepared || payload?.id !== storyId || (this?.refId ?? refId) !== refId) {
      return;
    }
    isPrepared = true;
    sendArgs(payload.args);
    if (!wantedGlobals) {
      stop();
    }
  }
  function onAnnounced(this: EventContext | undefined) {
    isNewDocument ||= !this?.refId;
  }
  function onGlobals(this: EventContext | undefined, payload: { userGlobals?: Globals }) {
    if (!isPrepared || this?.refId) {
      return;
    }
    sendGlobals(payload?.userGlobals ?? {}, isNewDocument);
    stop();
  }
  function onSelected(selection: { storyId?: string }) {
    if (selection?.storyId !== storyId) {
      stop();
    }
  }

  channel?.on(STORY_PREPARED, onPrepared);
  channel?.on(GLOBALS_UPDATED, onGlobals);
  channel?.on(SET_GLOBALS, onAnnounced);
  channel?.on(SET_CURRENT_STORY, onSelected);
  cancelPending = stop;

  const urlArgs = args ? buildArgsParam(initialArgs ?? entry.initialArgs, args) : '';
  api.setQueryParams({
    args: urlArgs || null,
    ...(wantedGlobals && { globals: buildArgsParam(undefined, wantedGlobals) || null }),
  });
  api.selectStory(storyId, undefined, { ref: refId });

  return stop;
}
