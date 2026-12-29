import { expect, it, vi } from 'vitest';

import type { Provider, WatchProvider } from './provider.ts';
import { shareWorkspaceProviders } from './shared-provider.ts';

const options = { root: '/ui', specifier: 'ui' };
const provider: Provider = { name: 'ui', version: '1', files: new Map(), requirements: {} };

it('shares startup and keeps publishing until the last subscriber closes', async () => {
  const stop = vi.fn(async () => {});
  const watch = vi.fn<WatchProvider>(async () => stop);
  const report = vi.fn();
  const subscribe = shareWorkspaceProviders(watch, report);
  const first = vi.fn();
  const second = vi.fn();
  const [closeFirst, closeSecond] = await Promise.all([
    subscribe(options, first, vi.fn()),
    subscribe(options, second, vi.fn()),
  ]);
  expect(watch).toHaveBeenCalledTimes(1);
  const [, ready, fail] = watch.mock.calls[0];
  ready(provider);
  expect(first).toHaveBeenCalledWith(provider);
  expect(second).toHaveBeenCalledWith(provider);
  await closeFirst();
  expect(stop).not.toHaveBeenCalled();
  fail(new Error('broken'));
  const late = vi.fn();
  const stale = vi.fn();
  const closeLate = await subscribe(options, late, stale);
  expect(late).toHaveBeenCalledWith(provider);
  expect(stale).toHaveBeenCalledWith(expect.any(Error));
  ready({ ...provider, version: '2' });
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);
  expect(late).toHaveBeenCalledTimes(2);
  await Promise.all([closeSecond(), closeLate()]);
  expect(stop).toHaveBeenCalledTimes(1);
  const close = await subscribe(options, vi.fn(), vi.fn());
  expect(watch).toHaveBeenCalledTimes(2);
  await close();
});

it('isolates subpaths and workspaces and retries a rejected startup', async () => {
  const watch = vi
    .fn<WatchProvider>(async () => async () => {})
    .mockRejectedValueOnce(new Error('missing'));
  const subscribe = shareWorkspaceProviders(watch);
  const failed = await Promise.allSettled([
    subscribe(options, vi.fn(), vi.fn()),
    subscribe(options, vi.fn(), vi.fn()),
  ]);
  expect(failed.map((x) => x.status)).toEqual(['rejected', 'rejected']);
  expect(watch).toHaveBeenCalledTimes(1);
  const stops = await Promise.all([
    subscribe(options, vi.fn(), vi.fn()),
    subscribe({ ...options, specifier: 'ui/forms' }, vi.fn(), vi.fn()),
    subscribe({ ...options, additionalSpecifiers: ['ui/forms'] }, vi.fn(), vi.fn()),
    subscribe({ ...options, additionalSpecifiers: ['ui/forms'] }, vi.fn(), vi.fn()),
    shareWorkspaceProviders(watch)(options, vi.fn(), vi.fn()),
  ]);
  expect(watch).toHaveBeenCalledTimes(5);
  await Promise.all(stops.map((stop) => stop()));
});
