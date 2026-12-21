import type { ChannelEvent } from 'storybook/internal/channels';
import {
  CURRENT_STORY_WAS_SET,
  DOCS_PREPARED,
  DOCS_RENDERED,
  GLOBALS_UPDATED,
  PLAY_FUNCTION_THREW_EXCEPTION,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_CHANGED,
  STORY_ERRORED,
  STORY_FINISHED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
  STORY_THREW_EXCEPTION,
  UNHANDLED_ERRORS_WHILE_PLAYING,
} from 'storybook/internal/core-events';
import type { Args, Globals, StoryId } from 'storybook/internal/types';

import { isEqual } from 'es-toolkit/predicate';

import { SNIPPET_RENDERED } from '../../../docs-tools/shared.ts';
import {
  PLAY_TURN_ENDED,
  PLAY_TURN_REQUESTED,
} from '../../../shared/constants/preview-instance.ts';
import { FrameActivity } from './frameActivity.ts';

// A story that sent more events than this cannot be replayed.
export const FACTS_LOG_LIMIT = 2000;

export interface FrameSelection {
  storyId: StoryId;
  viewMode: string;
}

export interface FrameFacts {
  connected: boolean;
  // Each new document announces itself once.
  documents: number;
  shows?: FrameSelection;
  phase?: string;
  args?: Args;
  initialArgs?: Args;
  userGlobals?: Globals;
  initialGlobals?: Globals;
  overflowed: boolean;
}

export type ReplayMode = 'boot' | 'navigate';

export interface FrameFactsOptions {
  // Tells a preview that announces itself again apart from a new document.
  getDocument?: () => unknown;
  recordReplay?: boolean;
}

export interface FrameFactsTracker {
  record: (event: ChannelEvent) => void;
  get: () => FrameFacts;
  isCurrentDocument: () => boolean;
  isIdle: () => boolean;
  // Stories other than the shown one whose args differ from their initial ones.
  getEditedStories: () => StoryId[];
  getPrepared: (storyId: StoryId) => unknown;
  // With the globals the document has now.
  getAnnouncement: () => ChannelEvent | undefined;
  canReplay: () => boolean;
  // The history can change between offering a frame and replaying it on the canvas.
  getReplay: (mode: ReplayMode) => ChannelEvent[] | undefined;
}

// Reports of what a story did. Requests a story makes of the manager are not repeated.
const REPLAYED = new Set<string>([
  STORY_RENDER_PHASE_CHANGED,
  STORY_RENDERED,
  STORY_FINISHED,
  STORY_THREW_EXCEPTION,
  STORY_ERRORED,
  STORY_MISSING,
  PLAY_FUNCTION_THREW_EXCEPTION,
  UNHANDLED_ERRORS_WHILE_PLAYING,
  DOCS_RENDERED,
]);
const REPLAYED_PREFIXES = ['storybook/instrumenter/', 'storybook/a11y/'];

const isReplayed = (type: string) =>
  REPLAYED.has(type) || REPLAYED_PREFIXES.some((prefix) => type.startsWith(prefix));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// What two documents report of the same state differs in keys without a value, and in functions.
const normalize = (value: unknown): unknown => {
  if (typeof value === 'function') {
    return '[function]';
  }
  if (Array.isArray(value)) {
    return value.map(normalize);
  }
  if (isRecord(value) && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, normalize(item)])
    );
  }
  return value;
};

export const isSameState = (a: unknown, b: unknown): boolean =>
  isEqual(normalize(a ?? {}), normalize(b ?? {}));

const withoutInstance = (event: ChannelEvent): ChannelEvent => {
  const { instanceId: _instanceId, ...rest } = event;
  return rest;
};

interface Segment {
  events: ChannelEvent[];
  played: boolean;
}

export function createFrameFacts({
  getDocument,
  recordReplay = true,
}: FrameFactsOptions = {}): FrameFactsTracker {
  let connected = false;
  let documents = 0;
  let announcedDocument: unknown;
  let shows: FrameSelection | undefined;
  let phase: string | undefined;
  let rendered = false;
  let userGlobals: Globals | undefined;
  let initialGlobals: Globals | undefined;
  let announcement: ChannelEvent | undefined;
  let globalsEvent: ChannelEvent | undefined;
  let overflowed = false;
  // One segment for each render of the shown story: the last that played, and the last.
  let segments: Segment[] = [];
  let activity = new FrameActivity();
  const prepared = new Map<StoryId, ChannelEvent>();
  const snippets = recordReplay ? new Map<StoryId, ChannelEvent>() : undefined;
  const args = new Map<StoryId, Args>();
  const initialArgs = new Map<StoryId, Args>();

  const forgetRenders = () => {
    activity.resetRenders();
    segments = [];
    overflowed = false;
    rendered = false;
  };

  const forgetDocument = () => {
    shows = undefined;
    phase = undefined;
    globalsEvent = undefined;
    initialGlobals = undefined;
    prepared.clear();
    snippets?.clear();
    args.clear();
    initialArgs.clear();
    activity = new FrameActivity();
    forgetRenders();
  };

  const startRender = () => {
    segments = [...segments.filter((segment) => segment.played), { events: [], played: false }];
  };

  const getAnnouncement = (): ChannelEvent | undefined => {
    const [payload] = announcement?.args ?? [];
    return announcement && isRecord(payload)
      ? {
          ...withoutInstance(announcement),
          args: [{ ...payload, globals: userGlobals ?? payload.globals }],
        }
      : undefined;
  };

  const record = (event: ChannelEvent) => {
    connected = true;
    const [payload] = event.args ?? [];

    switch (event.type) {
      case SET_GLOBALS: {
        const current = getDocument?.();
        // A preview announces itself again when its project annotations are hot-updated.
        if (current === undefined || current !== announcedDocument) {
          documents += 1;
          forgetDocument();
        }
        announcedDocument = current;
        announcement = event;
        userGlobals = isRecord(payload) && isRecord(payload.globals) ? payload.globals : undefined;
        return;
      }
      case CURRENT_STORY_WAS_SET: {
        if (!isRecord(payload) || typeof payload.storyId !== 'string') {
          shows = undefined;
          return;
        }
        const viewMode = typeof payload.viewMode === 'string' ? payload.viewMode : 'story';
        if (shows?.storyId !== payload.storyId || shows.viewMode !== viewMode) {
          shows = { storyId: payload.storyId, viewMode };
          phase = undefined;
          forgetRenders();
        }
        return;
      }
      case STORY_PREPARED:
      case DOCS_PREPARED: {
        if (isRecord(payload) && typeof payload.id === 'string') {
          prepared.set(payload.id, event);
          if (isRecord(payload.args)) {
            args.set(payload.id, payload.args);
          }
          if (isRecord(payload.initialArgs)) {
            initialArgs.set(payload.id, payload.initialArgs);
          }
        }
        return;
      }
      case STORY_ARGS_UPDATED: {
        if (isRecord(payload) && typeof payload.storyId === 'string' && isRecord(payload.args)) {
          args.set(payload.storyId, payload.args);
        }
        return;
      }
      case GLOBALS_UPDATED: {
        if (isRecord(payload)) {
          const reported = isRecord(payload.userGlobals) ? payload.userGlobals : payload.globals;
          globalsEvent = recordReplay ? event : undefined;
          userGlobals = isRecord(reported) ? reported : userGlobals;
          initialGlobals = isRecord(payload.initialGlobals)
            ? payload.initialGlobals
            : initialGlobals;
        }
        return;
      }
      case STORY_RENDER_PHASE_CHANGED: {
        if (isRecord(payload) && payload.storyId === shows?.storyId) {
          const { newPhase } = payload;
          if (newPhase === 'preparing') {
            forgetRenders();
          } else if (recordReplay && newPhase === 'loading' && phase !== 'preparing') {
            startRender();
          }
          if (typeof newPhase === 'string') {
            phase = newPhase;
            activity.recordPhase(newPhase);
          }
          if (newPhase === 'playing' && segments.length) {
            const current = segments[segments.length - 1];
            current.played = true;
            segments = [current];
          }
        }
        break;
      }
      case STORY_RENDERED:
        rendered ||= payload === shows?.storyId;
        break;
      case DOCS_RENDERED:
        rendered = true;
        break;
      case PLAY_TURN_REQUESTED:
        activity.requestTurn(payload);
        return;
      case PLAY_TURN_ENDED:
        activity.endTurn(payload);
        return;
      case SNIPPET_RENDERED: {
        if (isRecord(payload) && typeof payload.id === 'string') {
          snippets?.set(payload.id, event);
        }
        return;
      }
    }

    if (!recordReplay || !isReplayed(event.type)) {
      return;
    }
    if (segments.reduce((count, segment) => count + segment.events.length, 0) >= FACTS_LOG_LIMIT) {
      overflowed = true;
      return;
    }
    if (!segments.length) {
      startRender();
    }
    segments[segments.length - 1].events.push(event);
  };

  const replaySource = () =>
    recordReplay && shows && !overflowed ? prepared.get(shows.storyId) : undefined;

  return {
    record,
    get: () => ({
      connected,
      documents,
      ...(shows && { shows }),
      ...(phase && { phase }),
      ...(shows && args.has(shows.storyId) && { args: args.get(shows.storyId) }),
      ...(shows &&
        initialArgs.has(shows.storyId) && { initialArgs: initialArgs.get(shows.storyId) }),
      ...(userGlobals && { userGlobals }),
      ...(initialGlobals && { initialGlobals }),
      overflowed,
    }),
    isCurrentDocument: () =>
      !getDocument || announcedDocument === undefined || getDocument() === announcedDocument,
    isIdle: () =>
      !!shows &&
      (shows.viewMode === 'story'
        ? !!phase && activity.isQuiet(phase)
        : rendered && !activity.hasTurns),
    getEditedStories: () =>
      Array.from(args.keys()).filter(
        (storyId) =>
          storyId !== shows?.storyId && !isEqual(args.get(storyId), initialArgs.get(storyId))
      ),
    getPrepared: (storyId) => {
      const event = prepared.get(storyId);
      return event?.type === STORY_PREPARED ? event.args?.[0] : undefined;
    },
    getAnnouncement,
    canReplay: () => !!replaySource(),
    getReplay: (mode) => {
      const preparedEvent = replaySource();
      if (!shows || !preparedEvent) {
        return undefined;
      }
      const { storyId, viewMode } = shows;
      const synthetic = (type: string, payload: unknown): ChannelEvent => ({
        ...withoutInstance(preparedEvent),
        type,
        args: [payload],
      });
      const shownArgs = args.get(storyId);
      const snippet = snippets?.get(storyId);
      const [preparedPayload] = preparedEvent.args;
      // A document that prepares the story again reports the args it has by then.
      const preparedNow = shownArgs
        ? synthetic(preparedEvent.type, { ...preparedPayload, args: shownArgs })
        : withoutInstance(preparedEvent);

      return [
        synthetic(CURRENT_STORY_WAS_SET, { storyId, viewMode }),
        ...(mode === 'navigate' ? [synthetic(STORY_CHANGED, storyId)] : []),
        preparedNow,
        ...(shownArgs ? [synthetic(STORY_ARGS_UPDATED, { storyId, args: shownArgs })] : []),
        ...(globalsEvent ? [withoutInstance(globalsEvent)] : []),
        ...segments.flatMap((segment) => segment.events.map(withoutInstance)),
        ...(snippet ? [withoutInstance(snippet)] : []),
      ];
    },
  };
}

export const trackFrameFacts = (
  element: HTMLIFrameElement,
  recordReplay = true
): FrameFactsTracker =>
  createFrameFacts({
    recordReplay,
    getDocument: () => {
      try {
        return element.contentDocument ?? undefined;
      } catch {
        return undefined;
      }
    },
  });
