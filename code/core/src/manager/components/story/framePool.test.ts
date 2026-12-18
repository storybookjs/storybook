import { describe, expect, it, vi } from 'vitest';

import type { PreviewHandle } from '../review/components/previewScheduler.ts';
import { type FrameLease, type FrameRequest, createFramePool } from './framePool.ts';

const BOOT_CAP = 3;

// A scheduler like review's previewScheduler, with its state local to one test.
const createScheduler = () => {
  const queue: Array<() => void> = [];
  let active = 0;
  let peak = 0;

  const pump = () => {
    while (active < BOOT_CAP && queue.length) {
      active += 1;
      peak = Math.max(peak, active);
      queue.shift()?.();
    }
  };

  const tasks = new Map<PreviewHandle, () => void>();

  const prioritizeBoot = (handle: PreviewHandle) => {
    const task = tasks.get(handle);
    const index = task ? queue.indexOf(task) : -1;
    if (task && index > 0) {
      queue.splice(index, 1);
      queue.unshift(task);
    }
  };

  const enqueueBoot = (start: () => void): PreviewHandle => {
    let state: 'queued' | 'started' | 'released' = 'queued';
    const task = () => {
      state = 'started';
      start();
    };
    queue.push(task);
    const handle = createHandle(
      () => state,
      (next) => (state = next),
      task
    );
    tasks.set(handle, task);
    pump();
    return handle;
  };

  const createHandle = (
    getState: () => 'queued' | 'started' | 'released',
    setState: (next: 'released') => void,
    task: () => void
  ): PreviewHandle => {
    const state = getState;
    return {
      forceStart: () => {},
      release: () => {
        if (state() === 'started') {
          active -= 1;
        } else if (state() === 'queued') {
          queue.splice(queue.indexOf(task), 1);
        }
        setState('released');
        pump();
      },
    };
  };

  return { enqueueBoot, prioritizeBoot, getPeak: () => peak, getActive: () => active };
};

const setup = (options: { maxFrames?: number; maxParked?: number } = {}) => {
  const scheduler = createScheduler();
  const deferred: Array<() => void> = [];
  const timers = new Set<() => void>();
  let lastId = 0;
  const pool = createFramePool({
    ...options,
    enqueueBoot: scheduler.enqueueBoot,
    prioritizeBoot: scheduler.prioritizeBoot,
    createId: () => {
      lastId += 1;
      return `storybook-instance-${lastId}`;
    },
    defer: (fn) => {
      deferred.push(fn);
    },
    wait: (fn) => {
      timers.add(fn);
      return () => timers.delete(fn);
    },
  });
  const flush = () => deferred.splice(0).forEach((fn) => fn());
  const expire = () => Array.from(timers).forEach((fn) => fn());
  const request = (storyId: string, overrides: Partial<FrameRequest> = {}): FrameRequest => ({
    partition: 'host',
    storyId,
    getSrc: () => `iframe.html?id=${storyId}`,
    title: storyId,
    ...overrides,
  });
  const acquire = (storyId: string, overrides: Partial<FrameRequest> = {}) => {
    const holder: { lease?: FrameLease; cancel: () => void } = { cancel: () => {} };
    holder.cancel = pool.acquire(request(storyId, overrides), (lease) => {
      holder.lease = lease;
    });
    return holder;
  };
  // Leases a frame, loads it, and gives it back idle.
  const park = (storyId: string, overrides: Partial<FrameRequest> = {}) => {
    const { lease } = acquire(storyId, overrides);
    pool.reportLoad(lease!.frame.id);
    lease!.release({ idle: true, storyId });
    flush();
    return lease!.frame;
  };
  const ids = () => pool.getFrames().map((frame) => frame.id);

  // What a holder passes to wait for its story to become idle.
  const watch = () => {
    const watcher = {
      onIdle: undefined as (() => void) | undefined,
      onLost: undefined as (() => void) | undefined,
      stopped: 0,
      whenIdle: (onIdle: () => void, onLost: () => void) => {
        watcher.onIdle = onIdle;
        watcher.onLost = onLost;
        return () => {
          watcher.stopped += 1;
        };
      },
    };
    return watcher;
  };

  return { pool, scheduler, flush, expire, acquire, park, watch, ids };
};

describe('createFramePool', () => {
  it('spawns a frame with the requested URL and title', () => {
    const { pool, acquire } = setup();

    const { lease } = acquire('a--one', { title: 'One', refId: 'docs', partition: 'ref:docs' });

    expect(lease).toMatchObject({ reused: false, shows: undefined });
    expect(lease?.frame).toEqual({
      id: 'storybook-instance-1',
      partition: 'ref:docs',
      src: 'iframe.html?id=a--one',
      title: 'One',
      refId: 'docs',
    });
    expect(pool.getFrames()).toEqual([lease?.frame]);
    expect(pool.getStats()).toEqual({ total: 1, leased: 1, parked: 0, booting: 1, queued: 0 });
  });

  it('prefers a parked frame that shows the story, then the least recently used one', () => {
    const { acquire, park, flush } = setup();
    const first = acquire('a--one');
    const second = acquire('a--two');
    first.lease!.release({ idle: true, storyId: 'a--one' });
    second.lease!.release({ idle: true, storyId: 'a--two' });
    flush();

    const same = acquire('a--two');
    expect(same.lease).toMatchObject({ reused: true, shows: 'a--two' });
    expect(same.lease?.frame.id).toBe(second.lease?.frame.id);

    const other = acquire('a--three');
    expect(other.lease).toMatchObject({ reused: true, shows: 'a--one' });
    expect(other.lease?.frame.id).toBe(first.lease?.frame.id);

    const parked = park('a--four');
    park('a--five');
    expect(acquire('a--six').lease?.frame.id).toBe(parked.id);
  });

  it('does not call getSrc for a warm frame, and gives it the new title', () => {
    const { pool, acquire, park } = setup();
    const frame = park('a--one');
    const getSrc = vi.fn(() => 'iframe.html?id=a--two');

    const { lease } = acquire('a--two', { getSrc, title: 'Two' });

    expect(getSrc).not.toHaveBeenCalled();
    expect(lease?.frame).toEqual({ ...frame, title: 'Two' });
    expect(pool.getFrames()).toEqual([lease?.frame]);
  });

  it('keeps partitions apart', () => {
    const { acquire, park, ids } = setup();
    const hostFrame = park('a--one');

    const ref = acquire('a--one', { partition: 'ref:docs' });

    expect(ref.lease?.reused).toBe(false);
    expect(ref.lease?.frame.id).not.toBe(hostFrame.id);
    expect(ids()).toEqual([hostFrame.id, ref.lease?.frame.id]);
  });

  it('queues requests above the cap and serves them first in, first out', () => {
    const { pool, acquire, flush } = setup({ maxFrames: 2 });
    const first = acquire('a--one');
    acquire('a--two');
    const third = acquire('a--three');
    const fourth = acquire('a--four');

    expect(third.lease).toBeUndefined();
    expect(pool.getStats()).toMatchObject({ total: 2, queued: 2 });

    first.lease!.release({ idle: true, storyId: 'a--one' });
    flush();

    expect(third.lease).toMatchObject({ reused: true, shows: 'a--one' });
    expect(third.lease?.frame.id).toBe(first.lease?.frame.id);
    expect(fourth.lease).toBeUndefined();
    expect(pool.getStats()).toMatchObject({ total: 2, queued: 1 });
  });

  it('evicts a parked frame of another partition to spawn at the cap', () => {
    const { acquire, park, ids } = setup({ maxFrames: 2 });
    const leased = acquire('a--two');
    const hostFrame = park('a--one');

    const ref = acquire('a--one', { partition: 'ref:docs' });

    expect(ref.lease?.reused).toBe(false);
    expect(ids()).toEqual([leased.lease?.frame.id, ref.lease?.frame.id]);
    expect(ids()).not.toContain(hostFrame.id);
  });

  it('evicts the least recently used frame above the parked cap', () => {
    const { pool, acquire, flush, ids } = setup({ maxParked: 2 });
    const leases = ['a--one', 'a--two', 'a--three'].map((storyId) => acquire(storyId).lease!);

    leases[1].release({ idle: true, storyId: 'a--two' });
    flush();
    leases[0].release({ idle: true, storyId: 'a--one' });
    flush();
    leases[2].release({ idle: true, storyId: 'a--three' });
    flush();

    expect(ids()).toEqual([leases[0].frame.id, leases[2].frame.id]);
    expect(pool.getStats()).toMatchObject({ total: 2, parked: 2 });
  });

  it('evicts a frame released while its story is still rendering', () => {
    const { pool, acquire, flush } = setup();
    const { lease } = acquire('a--one');

    lease!.release({ idle: false, storyId: 'a--one' });
    flush();

    expect(pool.getFrames()).toEqual([]);
    expect(acquire('a--one').lease?.reused).toBe(false);
  });

  it('evicts a frame that is not reusable', () => {
    const { pool, acquire, flush } = setup();
    const { lease } = acquire('a--one', { partition: 'ref:docs', reusable: false });

    lease!.release({ idle: true, storyId: 'a--one' });
    flush();

    expect(pool.getFrames()).toEqual([]);
  });

  it('keeps the frame until the release is settled', () => {
    const { pool, acquire, flush } = setup();
    const { lease } = acquire('a--one');

    lease!.release({ idle: false, storyId: 'a--one' });
    lease!.release({ idle: false, storyId: 'a--one' });

    expect(pool.getFrames()).toEqual([lease?.frame]);
    flush();
    expect(pool.getFrames()).toEqual([]);
  });

  it('hands a booting frame back, as it is, to the holder that released it', () => {
    const { pool, acquire, flush } = setup();
    const holder = {};
    const first = acquire('a--one', { holder });

    first.lease!.release({ idle: false, storyId: 'a--one' });
    const second = acquire('a--one', { holder });
    flush();

    expect(second.lease?.frame).toBe(first.lease?.frame);
    expect(second.lease).toMatchObject({ reused: false, shows: undefined });
    expect(pool.getFrames()).toEqual([first.lease?.frame]);

    second.lease!.release({ idle: true, storyId: 'a--one' });
    flush();
    expect(pool.getStats()).toMatchObject({ total: 1, parked: 1 });
  });

  it('hands a warm frame back as warm, and says what it shows only when it is idle', () => {
    const { acquire, park, flush } = setup();
    const holder = {};
    park('a--one');
    const first = acquire('a--two', { holder });

    first.lease!.release({ idle: false, storyId: 'a--two' });
    const second = acquire('a--three', { holder });
    expect(second.lease?.frame.id).toBe(first.lease?.frame.id);
    expect(second.lease).toMatchObject({ reused: true, shows: undefined });

    second.lease!.release({ idle: true, storyId: 'a--three' });
    const third = acquire('a--three', { holder });
    flush();
    expect(third.lease).toMatchObject({ reused: true, shows: 'a--three' });
  });

  it('does not hand a busy frame to another holder of the same story', () => {
    const { pool, acquire, flush } = setup();
    const first = acquire('a--one', { holder: {} });

    first.lease!.release({ idle: false, storyId: 'a--one' });
    const other = acquire('a--one', { holder: {} });
    const anonymous = acquire('a--one');
    flush();

    expect(other.lease?.frame.id).not.toBe(first.lease?.frame.id);
    expect(other.lease?.reused).toBe(false);
    expect(anonymous.lease?.frame.id).not.toBe(first.lease?.frame.id);
    expect(pool.getFrames()).toEqual([other.lease?.frame, anonymous.lease?.frame]);
  });

  it('gives a frame released idle to another holder at once, as a warm frame', () => {
    const { pool, acquire, flush } = setup();
    const first = acquire('a--one', { holder: {} });

    first.lease!.release({ idle: true, storyId: 'a--one' });
    const other = acquire('a--one', { holder: {} });
    flush();

    expect(other.lease?.frame.id).toBe(first.lease?.frame.id);
    expect(other.lease).toMatchObject({ reused: true, shows: 'a--one' });
    expect(pool.getStats()).toMatchObject({ total: 1, leased: 1, parked: 0 });
  });

  it('does not hand a released frame to another partition', () => {
    const { acquire } = setup();
    const holder = {};
    const first = acquire('a--one', { holder });

    first.lease!.release({ idle: true, storyId: 'a--one' });

    expect(acquire('a--one', { holder, partition: 'ref:docs' }).lease?.frame.id).not.toBe(
      first.lease?.frame.id
    );
  });

  it('hands a released frame back before it serves the queue', () => {
    const { acquire, flush } = setup({ maxFrames: 1 });
    const holder = {};
    const first = acquire('a--one', { holder });
    const waiting = acquire('a--two');

    first.lease!.release({ idle: false, storyId: 'a--one' });
    const again = acquire('a--one', { holder });
    flush();

    expect(again.lease?.frame.id).toBe(first.lease?.frame.id);
    expect(waiting.lease).toBeUndefined();
  });

  it('parks a frame released busy once its story is idle', () => {
    const { pool, acquire, flush, watch } = setup();
    const watcher = watch();
    const { lease } = acquire('a--one');

    lease!.release({ idle: false, storyId: 'a--one', whenIdle: watcher.whenIdle });
    flush();
    expect(pool.getStats()).toMatchObject({ total: 1, leased: 1, parked: 0 });
    expect(acquire('a--two').lease?.frame.id).not.toBe(lease?.frame.id);

    watcher.onIdle?.();
    watcher.onIdle?.();
    expect(watcher.stopped).toBe(1);
    expect(pool.getStats()).toMatchObject({ total: 2, leased: 1, parked: 1 });

    const next = acquire('a--one');
    expect(next.lease?.frame.id).toBe(lease?.frame.id);
    expect(next.lease).toMatchObject({ reused: true, shows: 'a--one' });
  });

  it('evicts a frame released busy at once when its holder says it will not be idle in time', () => {
    const { pool, acquire, watch } = setup();
    const watcher = watch();
    const onAbandon = vi.fn();
    const { lease } = acquire('a--one');

    lease!.release({ idle: false, storyId: 'a--one', whenIdle: watcher.whenIdle, onAbandon });
    watcher.onLost?.();

    expect(pool.getFrames()).toEqual([]);
    expect(watcher.stopped).toBe(1);
    expect(onAbandon).toHaveBeenCalledOnce();
    watcher.onIdle?.();
    expect(pool.getFrames()).toEqual([]);
  });

  it('evicts a frame released busy when its story does not become idle in time', () => {
    const { pool, acquire, expire, watch } = setup();
    const watcher = watch();
    const { lease } = acquire('a--one');

    lease!.release({ idle: false, storyId: 'a--one', whenIdle: watcher.whenIdle });
    expire();

    expect(pool.getFrames()).toEqual([]);
    expect(watcher.stopped).toBe(1);
    watcher.onIdle?.();
    expect(pool.getFrames()).toEqual([]);
  });

  it('hands a frame released busy back to its holder and stops waiting', () => {
    const { pool, acquire, expire, watch } = setup();
    const watcher = watch();
    const holder = {};
    const first = acquire('a--one', { holder });

    first.lease!.release({ idle: false, storyId: 'a--one', whenIdle: watcher.whenIdle });
    const again = acquire('a--one', { holder });

    expect(again.lease?.frame).toBe(first.lease?.frame);
    expect(again.lease).toMatchObject({ reused: false, shows: undefined });
    expect(watcher.stopped).toBe(1);
    watcher.onIdle?.();
    expire();
    expect(pool.getStats()).toMatchObject({ total: 1, leased: 1, parked: 0 });
  });

  it('does not wait for a busy frame that is not reusable', () => {
    const { pool, acquire, flush, watch } = setup();
    const watcher = watch();
    const { lease } = acquire('a--one', { partition: 'ref:docs', reusable: false });

    lease!.release({ idle: false, storyId: 'a--one', whenIdle: watcher.whenIdle });
    flush();

    expect(watcher.onIdle).toBeUndefined();
    expect(pool.getFrames()).toEqual([]);
  });

  it('stops waiting for busy frames on dispose', () => {
    const { pool, acquire, watch } = setup();
    const watcher = watch();
    const { lease } = acquire('a--one');
    lease!.release({ idle: false, storyId: 'a--one', whenIdle: watcher.whenIdle });

    pool.dispose();

    expect(watcher.stopped).toBe(1);
    watcher.onIdle?.();
    expect(pool.getFrames()).toEqual([]);
  });

  it('boots the latest selection after waiting for a scheduler slot', () => {
    const { pool, acquire } = setup();
    const first = acquire('busy--one');
    acquire('busy--two');
    acquire('busy--three');
    let selection = 'button--a';
    const queued = acquire(selection, { getSrc: () => 'iframe.html?id=' + selection });
    expect(queued.lease).toBeUndefined();

    selection = 'button--b';
    pool.reportLoad(first.lease!.frame.id);

    expect(queued.lease?.frame.src).toBe('iframe.html?id=button--b');
  });

  it('never boots more frames at once than the scheduler allows', () => {
    const { pool, scheduler, acquire, ids } = setup();
    const holders = ['one', 'two', 'three', 'four', 'five', 'six'].map((name) =>
      acquire(`a--${name}`)
    );

    expect(holders.filter((holder) => holder.lease)).toHaveLength(BOOT_CAP);
    expect(ids()).toHaveLength(BOOT_CAP);
    expect(pool.getStats()).toMatchObject({ total: 6, leased: 3, booting: 6, queued: 0 });

    pool.reportLoad(holders[0].lease!.frame.id);
    pool.reportLoad(holders[0].lease!.frame.id);
    expect(holders.filter((holder) => holder.lease)).toHaveLength(BOOT_CAP + 1);
    expect(pool.getStats()).toMatchObject({ booting: 5 });

    holders.forEach((holder) => holder.lease && pool.reportLoad(holder.lease.frame.id));
    holders.forEach((holder) => holder.lease && pool.reportLoad(holder.lease.frame.id));
    expect(holders.every((holder) => holder.lease)).toBe(true);
    expect(scheduler.getPeak()).toBe(BOOT_CAP);
    expect(ids()).toEqual(holders.map((holder) => holder.lease?.frame.id));
  });

  it('withdraws a request that waits for a boot slot or for a frame', () => {
    const { pool, scheduler, acquire, flush } = setup({ maxFrames: 4 });
    const holders = ['one', 'two', 'three', 'four', 'five'].map((name) => acquire(`a--${name}`));
    expect(pool.getStats()).toMatchObject({ total: 4, queued: 1 });

    holders[4].cancel();
    expect(pool.getStats()).toMatchObject({ total: 4, queued: 0 });

    holders[3].cancel();
    expect(pool.getStats()).toMatchObject({ total: 3 });
    holders.slice(0, 3).forEach((holder) => pool.reportLoad(holder.lease!.frame.id));
    expect(holders[3].lease).toBeUndefined();
    expect(scheduler.getActive()).toBe(0);

    holders[0].cancel();
    flush();
    expect(pool.getStats()).toMatchObject({ total: 3, leased: 3 });
  });

  it('gives a withdrawn boot slot to the next request', () => {
    const { pool, acquire } = setup({ maxFrames: 4 });
    const holders = ['one', 'two', 'three', 'four', 'five'].map((name) => acquire(`a--${name}`));

    holders[3].cancel();

    expect(pool.getStats()).toMatchObject({ total: 4, queued: 0 });
    pool.reportLoad(holders[0].lease!.frame.id);
    expect(holders[4].lease?.reused).toBe(false);
  });

  it('notifies subscribers when its frames change', () => {
    const { pool, acquire, flush } = setup();
    const listener = vi.fn();
    const unsubscribe = pool.subscribe(listener);

    const { lease } = acquire('a--one');
    expect(listener).toHaveBeenCalled();
    listener.mockClear();

    lease!.release({ idle: false, storyId: 'a--one' });
    flush();
    expect(listener).toHaveBeenCalled();
    listener.mockClear();

    unsubscribe();
    acquire('a--two');
    expect(listener).not.toHaveBeenCalled();
  });

  it('drops everything on dispose and can be used again', () => {
    const { pool, scheduler, acquire, flush } = setup({ maxFrames: 1 });
    const first = acquire('a--one');
    const waiting = acquire('a--two');
    first.lease!.release({ idle: true, storyId: 'a--one' });

    pool.dispose();
    flush();

    expect(pool.getFrames()).toEqual([]);
    expect(pool.getStats()).toEqual({ total: 0, leased: 0, parked: 0, booting: 0, queued: 0 });
    expect(waiting.lease).toBeUndefined();
    expect(scheduler.getActive()).toBe(0);

    first.lease!.release({ idle: true, storyId: 'a--one' });
    const again = acquire('a--one');
    expect(again.lease).toMatchObject({ reused: false });
    expect(again.lease?.frame.id).not.toBe(first.lease?.frame.id);
  });

  it('drops a queued request whose URL cannot be made and serves the one behind it', () => {
    const { pool, acquire, flush } = setup({ maxFrames: 1 });
    const failure = new Error('Invalid refId: gone');
    const onError = vi.fn();
    const first = acquire('a--one');
    pool.reportLoad(first.lease!.frame.id);
    const broken = acquire('a--two', {
      partition: 'ref:gone',
      onError,
      getSrc: () => {
        throw failure;
      },
    });
    const behind = acquire('a--three');
    expect(pool.getStats()).toMatchObject({ queued: 2 });

    first.lease!.release({ idle: true, storyId: 'a--one' });
    flush();

    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(broken.lease).toBeUndefined();
    expect(behind.lease?.frame).toMatchObject({ id: first.lease?.frame.id });
    expect(behind.lease?.reused).toBe(true);
    expect(pool.getStats()).toEqual({ total: 1, leased: 1, parked: 0, booting: 0, queued: 0 });
    expect(pool.getFrames()).toEqual([behind.lease?.frame]);
  });

  it('drops a request whose URL cannot be made at once, and keeps the parked frame it would replace', () => {
    const { pool, acquire, park } = setup({ maxFrames: 1 });
    const onError = vi.fn();
    const parked = park('a--one');

    const broken = acquire('a--two', {
      partition: 'ref:gone',
      onError,
      getSrc: () => {
        throw new Error('Invalid refId: gone');
      },
    });
    broken.cancel();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(broken.lease).toBeUndefined();
    expect(pool.getFrames()).toEqual([parked]);
    expect(pool.getStats()).toMatchObject({ total: 1, parked: 1, queued: 0 });
  });

  it('gives a holder that returns to a busy frame what it left with it', () => {
    const { pool, acquire, expire, watch } = setup();
    const watcher = watch();
    const onAbandon = vi.fn();
    const session = { instance: 'still connected' };
    const holder = {};
    const first = acquire('a--one', { holder });

    first.lease!.release({
      idle: false,
      storyId: 'a--one',
      whenIdle: watcher.whenIdle,
      resume: session,
      onAbandon,
    });
    const again = acquire('a--one', { holder });

    expect(again.lease?.frame).toBe(first.lease?.frame);
    expect(again.lease?.resumed).toBe(session);
    expect(again.lease?.reused).toBe(false);
    expect(watcher.stopped).toBe(1);
    expire();
    expect(onAbandon).not.toHaveBeenCalled();
    expect(pool.getStats()).toMatchObject({ total: 1, leased: 1 });
  });

  it('gives a holder that returns to an idle frame what it left with it', () => {
    const { acquire, flush } = setup();
    const onAbandon = vi.fn();
    const session = {};
    const holder = {};
    const first = acquire('a--one', { holder });

    first.lease!.release({ idle: true, storyId: 'a--one', resume: session, onAbandon });
    const again = acquire('a--one', { holder });
    flush();

    expect(again.lease).toMatchObject({ resumed: session, reused: false, shows: 'a--one' });
    expect(onAbandon).not.toHaveBeenCalled();
  });

  it('has nothing to resume for a first lease or for another holder', () => {
    const { acquire } = setup();
    const onAbandon = vi.fn();
    const first = acquire('a--one', { holder: {} });
    expect(first.lease).not.toHaveProperty('resumed');

    first.lease!.release({ idle: true, storyId: 'a--one', resume: {}, onAbandon });
    const other = acquire('a--one', { holder: {} });

    expect(other.lease?.frame.id).toBe(first.lease?.frame.id);
    expect(other.lease).not.toHaveProperty('resumed');
    expect(onAbandon).toHaveBeenCalledTimes(1);
  });

  it('abandons what a holder left when the frame is parked or evicted', () => {
    const { acquire, flush, expire, watch } = setup();
    const parked = vi.fn();
    const evicted = vi.fn();
    const first = acquire('a--one');
    const second = acquire('a--two');

    first.lease!.release({ idle: true, storyId: 'a--one', resume: {}, onAbandon: parked });
    second.lease!.release({
      idle: false,
      storyId: 'a--two',
      whenIdle: watch().whenIdle,
      resume: {},
      onAbandon: evicted,
    });
    expect(parked).not.toHaveBeenCalled();
    flush();
    expect(parked).toHaveBeenCalledTimes(1);
    expect(evicted).not.toHaveBeenCalled();

    expire();
    expect(evicted).toHaveBeenCalledTimes(1);
  });

  it('abandons what holders left when it is disposed, and what they leave afterwards', () => {
    const { pool, acquire } = setup();
    const before = vi.fn();
    const after = vi.fn();
    const first = acquire('a--one');
    const second = acquire('a--two');
    first.lease!.release({ idle: true, storyId: 'a--one', resume: {}, onAbandon: before });

    pool.dispose();
    second.lease!.release({ idle: true, storyId: 'a--two', resume: {}, onAbandon: after });
    second.lease!.release({ idle: true, storyId: 'a--two', resume: {}, onAbandon: after });

    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  describe('stories on screen', () => {
    const onScreen = { isVisible: () => true };

    it('serves a story on screen before one that asked earlier', () => {
      const { acquire, flush } = setup({ maxFrames: 1 });
      const holder = acquire('a--one');
      const below = acquire('a--below');
      const visible = acquire('a--visible', onScreen);

      holder.lease!.release({ idle: true, storyId: 'a--one' });
      flush();

      expect(visible.lease).toMatchObject({ reused: true });
      expect(below.lease).toBeUndefined();
    });

    it('serves the stories that are not on screen in the order they asked', () => {
      const { acquire, flush } = setup({ maxFrames: 1 });
      const holder = acquire('a--one');
      const first = acquire('a--first');
      const second = acquire('a--second');

      holder.lease!.release({ idle: true, storyId: 'a--one' });
      flush();

      expect(first.lease).toBeDefined();
      expect(second.lease).toBeUndefined();
    });

    it('lets a story on screen pass the waiting ones for a frame that is free', () => {
      const { acquire } = setup({ maxFrames: 1 });
      const holder = acquire('a--one');
      const below = acquire('a--below');
      holder.lease!.release({ idle: true, storyId: 'a--one' });

      const late = acquire('a--late');
      const visible = acquire('a--visible', onScreen);

      expect(visible.lease?.frame.id).toBe(holder.lease?.frame.id);
      expect(below.lease).toBeUndefined();
      expect(late.lease).toBeUndefined();
    });

    it('reads again who is on screen when it is refreshed', () => {
      const { pool, acquire, flush } = setup({ maxFrames: 1 });
      let isVisible = false;
      const holder = acquire('a--one');
      const first = acquire('a--first');
      const second = acquire('a--second', { isVisible: () => isVisible });
      const listener = vi.fn();
      pool.subscribe(listener);

      isVisible = true;
      pool.refresh();
      expect(listener).toHaveBeenCalled();
      holder.lease!.release({ idle: true, storyId: 'a--one' });
      flush();

      expect(second.lease).toBeDefined();
      expect(first.lease).toBeUndefined();
    });

    it('boots the frame of a story on screen before the ones that wait for a boot slot', () => {
      const { pool, acquire } = setup();
      const booting = ['a--1', 'a--2', 'a--3'].map((id) => acquire(id));
      const below = acquire('a--below');
      const visible = acquire('a--visible', onScreen);
      expect(visible.lease).toBeUndefined();

      pool.reportLoad(booting[0].lease!.frame.id);

      expect(visible.lease).toMatchObject({ reused: false });
      expect(below.lease).toBeUndefined();
    });

    it('moves a boot ahead when its story comes on screen', () => {
      const { pool, acquire } = setup();
      let isVisible = false;
      const booting = ['a--1', 'a--2', 'a--3'].map((id) => acquire(id));
      const below = acquire('a--below');
      const arriving = acquire('a--arriving', { isVisible: () => isVisible });

      isVisible = true;
      pool.refresh();
      pool.reportLoad(booting[0].lease!.frame.id);

      expect(arriving.lease).toBeDefined();
      expect(below.lease).toBeUndefined();
    });

    it('asks one holder that is off screen to yield for each story that waits on screen', () => {
      const { pool, acquire } = setup({ maxFrames: 3 });
      const first = acquire('a--first', { holder: 'first' });
      acquire('a--second', { holder: 'second' });
      acquire('a--shown', { holder: 'shown', ...onScreen });
      expect(pool.shouldYield('first')).toBe(false);

      acquire('a--waiting', { holder: 'waiting', ...onScreen });

      expect(pool.shouldYield('first')).toBe(true);
      expect(pool.shouldYield('second')).toBe(false);
      expect(pool.shouldYield('shown')).toBe(false);

      first.lease!.release({ idle: true, storyId: 'a--first' });

      expect(pool.shouldYield('second')).toBe(false);
    });

    it('asks no one to yield for a story that waits off screen', () => {
      const { pool, acquire } = setup({ maxFrames: 1 });
      acquire('a--first', { holder: 'first' });
      acquire('a--waiting', { holder: 'waiting' });

      expect(pool.shouldYield('first')).toBe(false);
    });

    it('does not hand a frame back to a holder off screen while a story on screen waits', () => {
      const { acquire, flush } = setup({ maxFrames: 1 });
      const abandoned = vi.fn();
      const first = acquire('a--first', { holder: 'first' });
      const waiting = acquire('a--waiting', onScreen);

      first.lease!.release({ idle: true, storyId: 'a--first', resume: {}, onAbandon: abandoned });
      const again = acquire('a--first', { holder: 'first' });
      expect(again.lease).toBeUndefined();
      flush();

      expect(waiting.lease?.frame.id).toBe(first.lease?.frame.id);
      expect(abandoned).toHaveBeenCalledTimes(1);
      expect(again.lease).toBeUndefined();
    });
  });

  it('tells the holder before it parks its frame, and forgets the story if asked to', () => {
    const { acquire, flush } = setup();
    const onPark = vi.fn(() => true);
    const onAbandon = vi.fn();
    const first = acquire('a--one');

    first.lease!.release({ idle: true, storyId: 'a--one', onPark, onAbandon });
    expect(onPark).not.toHaveBeenCalled();
    flush();

    expect(onPark).toHaveBeenCalledTimes(1);
    expect(onPark.mock.invocationCallOrder[0]).toBeLessThan(onAbandon.mock.invocationCallOrder[0]);
    expect(acquire('a--one').lease).toMatchObject({ reused: true, shows: undefined });
  });

  it('keeps the story of a parked frame when the holder says nothing', () => {
    const { acquire, flush } = setup();
    const first = acquire('a--one');

    first.lease!.release({ idle: true, storyId: 'a--one', onPark: () => {} });
    flush();

    expect(acquire('a--one').lease).toMatchObject({ reused: true, shows: 'a--one' });
  });

  it('does not tell the holder of a frame that is evicted or resumed', () => {
    const { acquire, flush } = setup();
    const onPark = vi.fn();
    const busy = acquire('a--busy');
    const returning = acquire('a--returning', { holder: 'returning' });

    busy.lease!.release({ idle: false, storyId: 'a--busy', onPark });
    returning.lease!.release({ idle: true, storyId: 'a--returning', resume: {}, onPark });
    acquire('a--returning', { holder: 'returning' });
    flush();

    expect(onPark).not.toHaveBeenCalled();
  });

  it('takes no warm frame for a request that is not re-usable, and keeps none for it', () => {
    const { acquire, park, ids } = setup();
    const ref = { partition: 'ref:docs', refId: 'docs' };
    const warm = park('a--one', ref);
    const other = park('a--host');

    const fresh = acquire('a--two', { ...ref, reusable: false });

    expect(fresh.lease).toMatchObject({ reused: false });
    expect(fresh.lease?.frame.id).not.toBe(warm.id);
    expect(ids()).toEqual([other.id, fresh.lease?.frame.id]);
  });

  it('forgets a leased frame that left for another owner, and frees its place', () => {
    const { pool, acquire, ids } = setup({ maxFrames: 1 });
    const onAbandon = vi.fn();
    const onPark = vi.fn();
    const first = acquire('a--one');
    const waiting = acquire('a--two');

    pool.detach(first.lease!.frame.id);

    expect(waiting.lease).toMatchObject({ reused: false });
    expect(ids()).toEqual([waiting.lease?.frame.id]);

    first.lease!.release({ idle: true, storyId: 'a--one', onPark, onAbandon });

    expect(onAbandon).toHaveBeenCalledOnce();
    expect(onPark).not.toHaveBeenCalled();
    expect(ids()).toEqual([waiting.lease?.frame.id]);
  });

  it('abandons the holder of a parked frame that left for another owner', () => {
    const { pool, acquire, flush, ids } = setup();
    const onAbandon = vi.fn();
    const { lease } = acquire('a--one');
    lease!.release({ idle: true, storyId: 'a--one', resume: {}, onAbandon });

    pool.detach(lease!.frame.id);
    flush();

    expect(onAbandon).toHaveBeenCalledOnce();
    expect(ids()).toEqual([]);
    expect(() => pool.detach('storybook-instance-none')).not.toThrow();
  });

  it('evicts a discarded frame instead of parking it or handing it back', () => {
    const { acquire, flush, ids } = setup();
    const onAbandon = vi.fn();
    const onPark = vi.fn();
    const first = acquire('a--one', { holder: 'first' });

    first.lease!.release({
      idle: true,
      storyId: 'a--one',
      resume: {},
      discard: true,
      onPark,
      onAbandon,
    });
    const again = acquire('a--one', { holder: 'first' });

    expect(again.lease).toMatchObject({ reused: false });
    expect(again.lease?.resumed).toBeUndefined();
    expect(again.lease?.frame.id).not.toBe(first.lease?.frame.id);
    flush();
    expect(ids()).toEqual([again.lease?.frame.id]);
    expect(onPark).not.toHaveBeenCalled();
    expect(onAbandon).toHaveBeenCalledTimes(1);
  });

  it('does not wait for a busy frame that is discarded', () => {
    const { acquire, flush, watch, ids } = setup();
    const watcher = watch();
    const first = acquire('a--one');

    first.lease!.release({
      idle: false,
      storyId: 'a--one',
      whenIdle: watcher.whenIdle,
      discard: true,
    });
    flush();

    expect(watcher.onIdle).toBeUndefined();
    expect(ids()).toEqual([]);
  });

  it('knows which frames have loaded', () => {
    const { pool, acquire } = setup();
    const { lease } = acquire('a--one');
    expect(pool.isLoaded(lease!.frame.id)).toBe(false);

    pool.reportLoad(lease!.frame.id);

    expect(pool.isLoaded(lease!.frame.id)).toBe(true);
    expect(pool.isLoaded('storybook-instance-none')).toBe(false);
  });

  describe('a request for the exact story', () => {
    it('takes the warm frame that shows its story', () => {
      const { acquire, park } = setup();
      park('a--one', { exact: true });
      const parked = park('b--two', { exact: true });
      park('c--three', { exact: true });

      const { lease } = acquire('b--two', { exact: true });

      expect(lease).toMatchObject({ frame: parked, reused: true, shows: 'b--two' });
    });

    it('boots a new frame rather than take a warm one that shows another story', () => {
      const { acquire, park, ids } = setup();
      const parked = park('a--one');

      const { lease } = acquire('b--two', { exact: true });

      expect(lease).toMatchObject({ reused: false });
      expect(lease?.frame.src).toBe('iframe.html?id=b--two');
      expect(ids()).toEqual([parked.id, lease?.frame.id]);
    });

    it('evicts the frame parked longest when the pool is full', () => {
      const { acquire, park, ids } = setup({ maxFrames: 2 });
      const oldest = park('a--one', { exact: true });
      const newest = park('b--two', { exact: true });
      expect(ids()).toEqual([oldest.id, newest.id]);

      const { lease } = acquire('c--three', { exact: true });

      expect(ids()).toEqual([newest.id, lease?.frame.id]);
    });

    it('does not hand a holder back the frame it released for another story', () => {
      const { pool, acquire, flush } = setup();
      const holder = {};
      const first = acquire('a--one', { exact: true, holder });
      pool.reportLoad(first.lease!.frame.id);
      first.lease!.release({ idle: true, storyId: 'a--one' });

      const second = acquire('b--two', { exact: true, holder });
      flush();

      expect(second.lease?.frame.id).not.toBe(first.lease!.frame.id);
      expect(pool.getStats()).toMatchObject({ total: 2, parked: 1 });
    });

    it('hands a holder back the frame it released for the same story, as it is', () => {
      const { acquire } = setup();
      const holder = {};
      const first = acquire('a--one', { exact: true, holder });
      first.lease!.release({ idle: false, storyId: 'a--one' });

      const second = acquire('a--one', { exact: true, holder });

      expect(second.lease?.frame).toBe(first.lease!.frame);
    });
  });

  it('boots the frame a holder waits for past the limit on boots, when asked to', () => {
    const forced: string[] = [];
    const starts = new Map<string, () => void>();
    const pool = createFramePool({
      enqueueBoot: (start) => {
        const name = `boot-${starts.size + 1}`;
        starts.set(name, start);
        return { forceStart: () => forced.push(name), release: () => {} };
      },
    });
    const request = (holder: object): FrameRequest => ({
      partition: 'host',
      storyId: 'a--one',
      getSrc: () => 'iframe.html',
      title: 'One',
      holder,
    });
    const [first, second] = [{}, {}];
    pool.acquire(request(first), () => {});
    pool.acquire(request(second), () => {});
    starts.get('boot-1')?.();

    pool.bootNow(first);
    pool.bootNow(second);
    pool.bootNow({});

    expect(forced).toEqual(['boot-2']);
  });
});
