import { beforeEach, describe, expect, it, vi } from 'vitest';

type Scheduler = typeof import('./previewScheduler.ts');

describe('previewScheduler', () => {
  let scheduler: Scheduler;

  // The queue lives in the module: every test gets a copy of its own.
  beforeEach(async () => {
    vi.resetModules();
    scheduler = await import('./previewScheduler.ts');
  });

  const enqueue = (count: number) =>
    Array.from({ length: count }, () => {
      const start = vi.fn();
      return { start, handle: scheduler.enqueuePreview(start) };
    });

  it('starts three previews and queues the rest in the order they came', () => {
    const [, , third, fourth, fifth] = enqueue(5);

    expect(third.start).toHaveBeenCalledTimes(1);
    expect(fourth.start).not.toHaveBeenCalled();

    third.handle.release();

    expect(fourth.start).toHaveBeenCalledTimes(1);
    expect(fifth.start).not.toHaveBeenCalled();
  });

  it('boots three thumbnails at a time in a pool with room for five', async ({
    onTestFinished,
  }) => {
    const { createFramePool } = await import('../../story/framePool.ts');
    const pool = createFramePool({ maxFrames: 5 });
    onTestFinished(pool.dispose);
    const started: string[] = [];

    for (const storyId of ['a', 'b', 'c', 'd', 'e']) {
      pool.acquire(
        { partition: 'static', exact: true, storyId, title: storyId, getSrc: () => storyId },
        ({ frame }) => started.push(frame.id)
      );
    }

    expect(started).toHaveLength(3);
    pool.reportLoad(started[0]);
    expect(started).toHaveLength(4);
    pool.reportLoad(started[1]);
    expect(started).toHaveLength(5);
  });

  it('starts a prioritized preview before the ones that came earlier', () => {
    const [first, , , fourth, fifth, sixth] = enqueue(6);

    scheduler.prioritizePreview(sixth.handle);
    first.handle.release();

    expect(sixth.start).toHaveBeenCalledTimes(1);
    expect(fourth.start).not.toHaveBeenCalled();
    expect(fifth.start).not.toHaveBeenCalled();
  });

  it('starts prioritized previews in the order they came', () => {
    const [first, second, third, fourth, fifth, sixth, seventh] = enqueue(7);

    scheduler.prioritizePreview(fifth.handle);
    scheduler.prioritizePreview(sixth.handle);
    scheduler.prioritizePreview(seventh.handle);
    scheduler.prioritizePreview(fifth.handle);
    first.handle.release();
    second.handle.release();

    expect(fifth.start).toHaveBeenCalledTimes(1);
    expect(sixth.start).toHaveBeenCalledTimes(1);
    expect(seventh.start).not.toHaveBeenCalled();

    third.handle.release();
    fifth.handle.release();

    expect(seventh.start).toHaveBeenCalledTimes(1);
    expect(fourth.start).toHaveBeenCalledTimes(1);
  });

  it('starts no preview above the cap when one is prioritized', () => {
    const [, , , fourth] = enqueue(4);

    scheduler.prioritizePreview(fourth.handle);

    expect(fourth.start).not.toHaveBeenCalled();
  });

  it('leaves a started or released preview where it is', () => {
    const [first, second, , fourth, fifth] = enqueue(5);
    fifth.handle.release();

    scheduler.prioritizePreview(first.handle);
    scheduler.prioritizePreview(fifth.handle);
    second.handle.release();

    expect(first.start).toHaveBeenCalledTimes(1);
    expect(fourth.start).toHaveBeenCalledTimes(1);
    expect(fifth.start).not.toHaveBeenCalled();
  });
});
