import { promises as fs } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logTracker } from './log-tracker.ts';

describe('logTracker', () => {
  beforeEach(() => {
    logTracker.clear();
  });

  it('stores messages without terminal color codes', () => {
    logTracker.addLog('info', '\x1b[36m✔ addon-mcp\x1b[39m installed');

    expect(logTracker.logs.map((log) => log.message)).toEqual(['✔ addon-mcp installed']);
  });

  it('keeps the latest entries of a long run, not all of them', () => {
    for (let i = 0; i < 30_000; i++) {
      logTracker.addLog('debug', `entry ${i}`);
    }

    const { logs } = logTracker;
    expect(logs.length).toBeGreaterThanOrEqual(10_000);
    expect(logs.length).toBeLessThanOrEqual(12_500);
    expect(logs.at(-1)?.message).toBe('entry 29999');
    expect(logs.at(-10_000)?.message).toBe('entry 20000');
  });

  it('says in the log file how many earlier entries were dropped', async () => {
    const writeFile = vi.spyOn(fs, 'writeFile').mockResolvedValue();
    for (let i = 0; i < 12_501; i++) {
      logTracker.addLog('debug', `entry ${i}`);
    }

    await logTracker.writeToFile('debug-storybook.log');

    const lines = String(writeFile.mock.calls[0][1]).split('\n');
    expect(lines[0]).toBe('[2501 earlier entries were dropped]');
    expect(lines[1]).toMatch(/\[DEBUG\] entry 2501$/);
    expect(lines).toHaveLength(10_001);
  });

  it('keeps nothing in a worker thread, which never writes a log file', async () => {
    vi.resetModules();
    vi.doMock('node:worker_threads', () => ({ isMainThread: false }));
    const { logTracker: workerLogTracker } = await import('./log-tracker.ts');

    workerLogTracker.addLog('debug', 'docgen cache hit');

    expect(workerLogTracker.logs).toEqual([]);
    vi.doUnmock('node:worker_threads');
  });
});
