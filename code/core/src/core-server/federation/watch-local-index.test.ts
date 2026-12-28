import { afterEach, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { watchStorySpecifiers } from '../utils/watch-story-specifiers.ts';
import type { LocalIndex } from './registry.ts';
import { watchLocalIndex } from './watch-local-index.ts';

vi.mock('../utils/watch-story-specifiers.ts');
afterEach(() => vi.restoreAllMocks());

function setup(inspect: (root: string, signal?: AbortSignal) => Promise<LocalIndex>) {
  const stop = vi.fn(async () => {});
  const watch = vi.mocked(watchStorySpecifiers).mockReturnValue(stop);
  const publish = vi.fn();
  const close = watchLocalIndex('/shop', [], publish, inspect);
  const invalidate = watch.mock.calls.at(-1)![2];
  return { stop, close, publish, invalidate };
}

const index = { v: 5 as const, entries: {} };
it('batches renames and discards work overtaken by another edit', async () => {
  let resolve!: (value: LocalIndex) => void;
  const first = new Promise<LocalIndex>((done) => {
    resolve = done;
  });
  const inspect = vi.fn().mockReturnValueOnce(first).mockResolvedValue({ index, projects: [] });
  const { invalidate, publish, close } = setup(inspect);
  invalidate('./old.stories.ts', true);
  invalidate('./new.stories.ts', false);
  await Promise.resolve();
  expect(inspect).toHaveBeenCalledTimes(1);
  invalidate('./new.stories.ts', false);
  resolve({ projects: [], index });
  await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
  expect(inspect).toHaveBeenCalledTimes(2);
  await close();
});
it('retains the last index on error and retries on the next edit', async () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  const inspect = vi
    .fn()
    .mockRejectedValueOnce(new SyntaxError('broken story'))
    .mockResolvedValue({ projects: [], index });
  const { invalidate, publish, close } = setup(inspect);
  invalidate('./a.stories.ts', false);
  await vi.waitFor(() =>
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('broken story'))
  );
  expect(publish).not.toHaveBeenCalled();
  invalidate('./a.stories.ts', false);
  await vi.waitFor(() => expect(publish).toHaveBeenCalledWith(index));
  await close();
});
it('aborts in-flight work and ignores queued changes after shutdown', async () => {
  const inspect = vi.fn().mockResolvedValue({ projects: [], index });
  const { invalidate, publish, stop, close } = setup(inspect);
  invalidate('./a.stories.ts', true);
  await Promise.resolve();
  await close();
  invalidate('./b.stories.ts', false);
  await Promise.resolve();
  expect(stop).toHaveBeenCalledOnce();
  expect(inspect).toHaveBeenCalledOnce();
  expect(inspect.mock.calls[0][1].aborted).toBe(true);
  expect(publish).not.toHaveBeenCalled();
});
