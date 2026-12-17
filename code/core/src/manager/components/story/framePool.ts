import type { StoryId } from 'storybook/internal/types';

import { createPreviewFrameId } from '../../../channels/postmessage/frames.ts';
import {
  type PreviewHandle,
  enqueuePreview,
  prioritizePreview,
} from '../review/components/previewScheduler.ts';

export const DEFAULT_MAX_FRAMES = 8;
export const DEFAULT_MAX_PARKED = 3;
/** How long a frame released while its story still renders may take to become idle. */
export const BUSY_RELEASE_TIMEOUT_MS = 2000;

export interface PoolFrame {
  readonly id: string;
  /** Frames are only re-used within a partition: `host`, or `ref:<refId>`. */
  readonly partition: string;
  readonly src: string;
  readonly title: string;
  readonly refId?: string;
}

export interface FrameRequest {
  partition: string;
  storyId: StoryId;
  /** The URL a new frame boots with. Not called when a warm frame is re-used. */
  getSrc: () => string;
  title: string;
  refId?: string;
  /** `false` asks for a new frame, and evicts it on release instead of parking it. */
  reusable?: boolean;
  /** Takes a warm frame only if it shows `storyId`: for documents that cannot change story. */
  exact?: boolean;
  /** Identifies who asks. A holder that releases and asks again at once keeps its frame as it is. */
  holder?: unknown;
  /** Whether the story is on screen now. Requests on screen are served before the others. */
  isVisible?: () => boolean;
  /** Called instead of a grant when `getSrc` throws: the request is dropped. */
  onError?: (error: unknown) => void;
}

export interface FrameLease<TResume = unknown> {
  readonly frame: PoolFrame;
  /** A warm frame: its holder must converge it to the wanted story, args and globals. */
  readonly reused: boolean;
  /** The story the frame showed, idle, when it was last released. */
  readonly shows: StoryId | undefined;
  /** What this holder left with the frame when it released it a moment ago, if it gave any. */
  readonly resumed?: TResume;
  release: (report: FrameReleaseReport<TResume>) => void;
}

export interface FrameReleaseReport<TResume = unknown> {
  /** The story's last render ended. A frame released busy is evicted unless `whenIdle` is given. */
  idle: boolean;
  storyId: StoryId;
  /**
   * Lets the pool wait for a busy frame: call `onIdle` once it is idle, or `onLost` when it will
   * not be in time. Returns a stop function.
   */
  whenIdle?: (onIdle: () => void, onLost: () => void) => () => void;
  /** Handed back as `lease.resumed` when the same holder asks again before the frame is settled. */
  resume?: TResume;
  /** Called once the frame is parked, evicted or leased to another holder; not when it is resumed. */
  onAbandon?: () => void;
  /** Called before `onAbandon` when the frame is parked. Return `true` if it then shows no story. */
  onPark?: () => boolean | void;
  /** The frame is of no use to its holder or to another one: it is evicted. */
  discard?: boolean;
}

export interface FramePoolStats {
  /** Frames that exist or wait for a boot slot. */
  total: number;
  leased: number;
  parked: number;
  /** Frames waiting for a boot slot or for their document to load. */
  booting: number;
  /** Requests waiting for a frame. */
  queued: number;
}

export interface FramePool<TResume = unknown> {
  /** Calls `onGrant` once a frame is available. Returns a function that withdraws the request. */
  acquire: (request: FrameRequest, onGrant: (lease: FrameLease<TResume>) => void) => () => void;
  /** A story came on screen or left it: serves the queue again, in its new order. */
  refresh: () => void;
  /**
   * Whether `holder` should release its frame and ask again: its story is off screen, and a story
   * on screen waits for a frame.
   */
  shouldYield: (holder: unknown) => boolean;
  /** The frames to render, in the order they started. */
  getFrames: () => readonly PoolFrame[];
  getStats: () => FramePoolStats;
  subscribe: (listener: () => void) => () => void;
  /** The frame's document loaded: frees its boot slot. */
  reportLoad: (frameId: string) => void;
  isLoaded: (frameId: string) => boolean;
  /** The frame left the pool for another owner: its place is free, its holder is abandoned. */
  detach: (frameId: string) => void;
  /** Boots the frame `holder` waits for now, past the limit on boots at a time. */
  bootNow: (holder: unknown) => void;
  /** Drops every frame and request. The pool stays usable. */
  dispose: () => void;
}

export interface FramePoolOptions {
  maxFrames?: number;
  maxParked?: number;
  enqueueBoot?: (start: () => void) => PreviewHandle;
  /** Moves a boot that still waits for a slot ahead of the others. */
  prioritizeBoot?: (handle: PreviewHandle) => void;
  createId?: () => string;
  defer?: (fn: () => void) => void;
  /** Runs `fn` after `ms`; returns a function that cancels it. */
  wait?: (fn: () => void, ms: number) => () => void;
}

type EntryState = 'queued' | 'leased' | 'releasing' | 'parked';

interface Entry<TResume> {
  frame: PoolFrame;
  state: EntryState;
  storyId: StoryId;
  request: FrameRequest;
  holder?: unknown;
  reusable: boolean;
  reused: boolean;
  shows?: StoryId;
  lastUsed: number;
  loaded: boolean;
  boot?: PreviewHandle;
  report?: FrameReleaseReport<TResume>;
  stopWaitingForIdle?: () => void;
  onGrant?: (lease: FrameLease<TResume>) => void;
}

interface Waiting<TResume> {
  request: FrameRequest;
  onGrant: (lease: FrameLease<TResume>) => void;
}

const isOnScreen = (request: FrameRequest): boolean => request.isVisible?.() === true;

export function createFramePool<TResume = unknown>({
  maxFrames = DEFAULT_MAX_FRAMES,
  maxParked = DEFAULT_MAX_PARKED,
  enqueueBoot = enqueuePreview,
  prioritizeBoot = prioritizePreview,
  createId = createPreviewFrameId,
  defer = (fn) => {
    setTimeout(fn, 0);
  },
  wait = (fn, ms) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
}: FramePoolOptions = {}): FramePool<TResume> {
  type PoolEntry = Entry<TResume>;
  type Lease = FrameLease<TResume>;
  type Report = FrameReleaseReport<TResume>;
  const listeners = new Set<() => void>();
  let entries: PoolEntry[] = [];
  let waiting: Waiting<TResume>[] = [];
  let frames: readonly PoolFrame[] = [];
  let stats: FramePoolStats | undefined;
  let clock = 0;
  let generation = 0;

  const notify = () => {
    frames = entries.filter((entry) => entry.state !== 'queued').map((entry) => entry.frame);
    stats = undefined;
    Array.from(listeners).forEach((listener) => listener());
  };

  const parkedOf = (partition?: string) =>
    entries
      .filter(
        (entry) =>
          entry.state === 'parked' &&
          (partition === undefined || entry.frame.partition === partition)
      )
      .sort((a, b) => a.lastUsed - b.lastUsed);

  // Frames released idle a moment ago: as good as parked, and the most recently used.
  const settlingOf = (partition: string) =>
    entries.filter(
      (entry) =>
        entry.state === 'releasing' &&
        entry.frame.partition === partition &&
        entry.reusable &&
        entry.report?.idle &&
        !entry.report.discard
    );

  const stopWaitingForIdle = (entry: PoolEntry) => {
    entry.stopWaitingForIdle?.();
    entry.stopWaitingForIdle = undefined;
  };

  const evict = (entry: PoolEntry) => {
    entries = entries.filter((other) => other !== entry);
    stopWaitingForIdle(entry);
    entry.boot?.release();
  };

  const abandon = (entry: PoolEntry) => {
    const { report } = entry;
    entry.report = undefined;
    stopWaitingForIdle(entry);
    report?.onAbandon?.();
  };

  const lease = (
    entry: PoolEntry,
    request: FrameRequest,
    reused: boolean,
    resumed?: TResume
  ): Lease => {
    if (resumed === undefined) {
      abandon(entry);
    } else {
      entry.report = undefined;
      stopWaitingForIdle(entry);
    }
    entry.state = 'leased';
    entry.storyId = request.storyId;
    entry.request = request;
    entry.holder = request.holder;
    entry.reusable = request.reusable !== false;
    entry.reused = reused;
    if (entry.frame.title !== request.title) {
      entry.frame = { ...entry.frame, title: request.title };
    }
    const { frame, shows } = entry;
    let released = false;

    return {
      frame,
      reused,
      shows,
      ...(resumed !== undefined && { resumed }),
      release: (report) => {
        if (released) {
          return;
        }
        released = true;
        if (!entries.includes(entry)) {
          report.onAbandon?.();
          return;
        }
        entry.state = 'releasing';
        entry.storyId = report.storyId;
        entry.report = report;
        const current = generation;
        const settleOnce = (settled: Report) => {
          if (current === generation && entry.state === 'releasing' && entry.report === report) {
            entry.report = settled;
            settle(entry);
          }
        };

        if (report.idle || !report.whenIdle || !entry.reusable || report.discard) {
          defer(() => settleOnce(report));
          return;
        }
        // The story still renders: the frame is parked if that ends in time, else evicted.
        const stopListening = report.whenIdle(
          () => settleOnce({ ...report, idle: true }),
          () => settleOnce(report)
        );
        const stopTimer = wait(() => settleOnce(report), BUSY_RELEASE_TIMEOUT_MS);
        entry.stopWaitingForIdle = () => {
          stopListening();
          stopTimer();
        };
      },
    };
  };

  const spawn = (request: FrameRequest, src: string, onGrant: (lease: Lease) => void) => {
    const entry: PoolEntry = {
      frame: {
        id: createId(),
        partition: request.partition,
        src,
        title: request.title,
        ...(request.refId && { refId: request.refId }),
      },
      state: 'queued',
      storyId: request.storyId,
      request,
      holder: request.holder,
      reusable: request.reusable !== false,
      reused: false,
      lastUsed: 0,
      loaded: false,
      onGrant,
    };
    entries.push(entry);
    entry.boot = enqueueBoot(() => {
      if (!entries.includes(entry) || entry.state !== 'queued') {
        return;
      }
      entry.onGrant = undefined;
      const granted = lease(entry, request, false);
      notify();
      onGrant(granted);
    });
    if (entry.state === 'queued' && isOnScreen(request)) {
      prioritizeBoot(entry.boot);
    }
  };

  // A holder that remounts gets the frame it just released back, warm or not.
  const serveReturning = (request: FrameRequest, onGrant: (lease: Lease) => void): boolean => {
    const returning =
      request.holder === undefined
        ? undefined
        : entries.find(
            (entry) =>
              entry.state === 'releasing' &&
              entry.holder === request.holder &&
              entry.frame.partition === request.partition
          );
    // A story off screen does not take its frame back while one on screen waits for a frame.
    const givesWay = !isOnScreen(request) && waiting.some((item) => isOnScreen(item.request));
    const showsAnother = request.exact && returning?.storyId !== request.storyId;
    if (!returning || givesWay || showsAnother || returning.report?.discard) {
      return false;
    }
    const { report } = returning;
    returning.shows = report?.idle ? report.storyId : undefined;
    onGrant(lease(returning, request, returning.reused, report?.resume));
    notify();
    return true;
  };

  // Returns false when the request has to wait for a release or an eviction. A request whose URL
  // cannot be made is dropped, which counts as served.
  const serve = (request: FrameRequest, onGrant: (lease: Lease) => void): boolean => {
    const settling = settlingOf(request.partition);
    settling.forEach((entry) => {
      entry.shows = entry.report?.storyId;
    });
    const isFresh = request.reusable === false;
    // A partition that takes no warm frames keeps none.
    if (isFresh) {
      parkedOf(request.partition).forEach(evict);
    }
    const available = isFresh ? [] : [...parkedOf(request.partition), ...settling];
    const warm =
      available.find((entry) => entry.shows === request.storyId) ??
      (request.exact ? undefined : available[0]);
    if (warm) {
      onGrant(lease(warm, request, true));
      notify();
      return true;
    }

    const [oldest] = entries.length >= maxFrames ? parkedOf() : [];
    if (entries.length >= maxFrames && !oldest) {
      return false;
    }
    let src: string;
    try {
      src = request.getSrc();
    } catch (error) {
      request.onError?.(error);
      return true;
    }
    if (oldest) {
      evict(oldest);
    }
    spawn(request, src, onGrant);
    notify();
    return true;
  };

  // Stories on screen first, then first in, first out.
  function drain() {
    while (waiting.length) {
      const next = waiting.find((item) => isOnScreen(item.request)) ?? waiting[0];
      if (!serve(next.request, next.onGrant)) {
        return;
      }
      waiting = waiting.filter((item) => item !== next);
    }
  }

  function settle(entry: PoolEntry) {
    const { report } = entry;
    const parks = !!report?.idle && entry.reusable && !report.discard;
    const showsNothing = parks && report.onPark?.() === true;
    abandon(entry);
    if (!parks) {
      evict(entry);
    } else {
      entry.state = 'parked';
      entry.shows = showsNothing ? undefined : report.storyId;
      clock += 1;
      entry.lastUsed = clock;
    }
    drain();
    const parked = parkedOf();
    parked.slice(0, Math.max(0, parked.length - maxParked)).forEach(evict);
    notify();
  }

  return {
    acquire: (request, onGrant) => {
      let granted = false;
      const grant = (granting: Lease) => {
        granted = true;
        onGrant(granting);
      };
      const item: Waiting<TResume> = { request, onGrant: grant };
      const isBehindOthers = isOnScreen(request)
        ? waiting.some((other) => isOnScreen(other.request))
        : waiting.length > 0;

      if (!serveReturning(request, grant) && (isBehindOthers || !serve(request, grant))) {
        waiting.push(item);
        notify();
      }

      return () => {
        if (granted) {
          return;
        }
        waiting = waiting.filter((other) => other !== item);
        const pending = entries.find((entry) => entry.onGrant === grant);
        if (pending) {
          evict(pending);
          drain();
        }
        notify();
      };
    },
    getFrames: () => frames,
    getStats: () => {
      stats ??= {
        total: entries.length,
        leased: entries.filter((entry) => entry.state === 'leased' || entry.state === 'releasing')
          .length,
        parked: entries.filter((entry) => entry.state === 'parked').length,
        booting: entries.filter((entry) => !entry.loaded).length,
        queued: waiting.length,
      };
      return stats;
    },
    shouldYield: (holder) => {
      const wanted = waiting.filter((item) => isOnScreen(item.request)).length;
      if (!wanted) {
        return false;
      }
      const releasing = entries.filter((entry) => entry.state === 'releasing').length;
      return entries
        .filter((entry) => entry.state === 'leased' && !isOnScreen(entry.request))
        .slice(0, Math.max(0, wanted - releasing))
        .some((entry) => entry.holder === holder);
    },
    refresh: () => {
      entries.forEach((entry) => {
        if (entry.state === 'queued' && entry.boot && isOnScreen(entry.request)) {
          prioritizeBoot(entry.boot);
        }
      });
      drain();
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reportLoad: (frameId) => {
      const entry = entries.find((other) => other.frame.id === frameId);
      if (entry && !entry.loaded) {
        entry.loaded = true;
        entry.boot?.release();
        notify();
      }
    },
    isLoaded: (frameId) => entries.some((entry) => entry.frame.id === frameId && entry.loaded),
    detach: (frameId) => {
      const entry = entries.find((other) => other.frame.id === frameId);
      if (entry) {
        abandon(entry);
        evict(entry);
        drain();
        notify();
      }
    },
    bootNow: (holder) => {
      entries
        .find((entry) => entry.state === 'queued' && entry.holder === holder)
        ?.boot?.forceStart();
    },
    dispose: () => {
      generation += 1;
      const dropped = entries;
      entries = [];
      waiting = [];
      dropped.forEach((entry) => {
        abandon(entry);
        entry.boot?.release();
      });
      notify();
    },
  };
}
