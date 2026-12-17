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

/** How many events of a story are kept for a replay. A story that sent more cannot be replayed. */
export const FACTS_LOG_LIMIT = 2000;

export interface FrameSelection {
  storyId: StoryId;
  viewMode: string;
}

/** What the document in a preview frame told about itself. */
export interface FrameFacts {
  /** The frame sent an event. */
  connected: boolean;
  /** How many times a preview announced itself in the frame: each new document does. */
  documents: number;
  /** The selection the document acknowledged last. */
  shows?: FrameSelection;
  /** The last render phase of the shown story. */
  phase?: string;
  /** The args of the shown story. */
  args?: Args;
  /** The initial args of the shown story. */
  initialArgs?: Args;
  userGlobals?: Globals;
  /** The globals the document started with, once it reported them. */
  initialGlobals?: Globals;
  /** The shown story sent more events than a replay keeps. */
  overflowed: boolean;
}

export type ReplayMode = 'boot' | 'navigate';

export interface ReplayOptions {
  /** Starts with the announcement a new document makes: its globals and their types. */
  announce?: boolean;
}

export interface FrameFactsOptions {
  /**
   * The document the frame holds now, when it can be read. With it a preview that announces itself
   * again in the same document is told apart from a new document.
   */
  getDocument?: () => unknown;
}

export interface FrameFactsTracker {
  /** Takes one event the frame sent. */
  record: (event: ChannelEvent) => void;
  get: () => FrameFacts;
  /** False once the frame holds another document than the one that announced itself. */
  isCurrentDocument: () => boolean;
  /** The shown entry rendered to its end. */
  isIdle: () => boolean;
  /** Stories other than the shown one whose args differ from their initial ones in this document. */
  getEditedStories: () => StoryId[];
  /** What the document said of a story when it last prepared it. */
  getPrepared: (storyId: StoryId) => unknown;
  /** The announcement a new document makes, with the globals the document has now. */
  getAnnouncement: () => ChannelEvent | undefined;
  /**
   * The events that tell a listener what the frame shows, as the document itself would send them:
   * `boot` as a document that just loaded with the selection, `navigate` as one that was told to
   * select it. `undefined` when the document did not say enough.
   */
  getReplay: (mode: ReplayMode, options?: ReplayOptions) => ChannelEvent[] | undefined;
}

const IDLE_PHASES = new Set(['finished', 'errored', 'aborted']);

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

/** Whether two reports of args or globals, from any two documents, say the same. */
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

export function createFrameFacts({ getDocument }: FrameFactsOptions = {}): FrameFactsTracker {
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
  const prepared = new Map<StoryId, ChannelEvent>();
  const snippets = new Map<StoryId, ChannelEvent>();
  const args = new Map<StoryId, Args>();
  const initialArgs = new Map<StoryId, Args>();

  const forgetRenders = () => {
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
    snippets.clear();
    args.clear();
    initialArgs.clear();
    forgetRenders();
  };

  const startRender = () => {
    segments = [...segments.filter((segment) => segment.played), { events: [], played: false }];
  };

  const keep = (event: ChannelEvent) => {
    if (!isReplayed(event.type)) {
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
          globalsEvent = event;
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
            startRender();
          } else if (newPhase === 'loading' && phase !== 'preparing') {
            startRender();
          } else if (newPhase === 'playing' && segments.length) {
            const current = segments[segments.length - 1];
            current.played = true;
            segments = [current];
          }
          phase = typeof newPhase === 'string' ? newPhase : phase;
        }
        keep(event);
        return;
      }
      case STORY_RENDERED: {
        rendered ||= payload === shows?.storyId;
        keep(event);
        return;
      }
      case DOCS_RENDERED: {
        rendered = true;
        keep(event);
        return;
      }
      case SNIPPET_RENDERED: {
        if (isRecord(payload) && typeof payload.id === 'string') {
          snippets.set(payload.id, event);
        }
        return;
      }
      default: {
        keep(event);
      }
    }
  };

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
      !!shows && (shows.viewMode === 'story' ? !!phase && IDLE_PHASES.has(phase) : rendered),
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
    getReplay: (mode, { announce = false } = {}) => {
      const preparedEvent = shows && prepared.get(shows.storyId);
      if (!shows || !preparedEvent || overflowed) {
        return undefined;
      }
      const { storyId, viewMode } = shows;
      const synthetic = (type: string, payload: unknown): ChannelEvent => ({
        ...withoutInstance(preparedEvent),
        type,
        args: [payload],
      });
      const shownArgs = args.get(storyId);
      const announced = announce ? getAnnouncement() : undefined;
      const [preparedPayload] = preparedEvent.args;
      // A document that prepares the story again reports the args it has by then.
      const preparedNow = shownArgs
        ? synthetic(preparedEvent.type, { ...preparedPayload, args: shownArgs })
        : withoutInstance(preparedEvent);

      return [
        ...(announced ? [announced] : []),
        synthetic(CURRENT_STORY_WAS_SET, { storyId, viewMode }),
        ...(mode === 'navigate' ? [synthetic(STORY_CHANGED, storyId)] : []),
        preparedNow,
        ...(shownArgs ? [synthetic(STORY_ARGS_UPDATED, { storyId, args: shownArgs })] : []),
        ...(globalsEvent ? [withoutInstance(globalsEvent)] : []),
        ...segments.flatMap((segment) => segment.events.map(withoutInstance)),
        ...(snippets.has(storyId) ? [withoutInstance(snippets.get(storyId)!)] : []),
      ];
    },
  };
}

/** Follows what the document in `element` tells, and whether the frame still holds that document. */
export const trackFrameFacts = (element: HTMLIFrameElement): FrameFactsTracker =>
  createFrameFacts({
    getDocument: () => {
      try {
        return element.contentDocument ?? undefined;
      } catch {
        return undefined;
      }
    },
  });
