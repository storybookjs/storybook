import { promises as fs } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logTracker } from './log-tracker.ts';

vi.mock('node:fs', { spy: true });

describe('logTracker', () => {
  beforeEach(() => {
    logTracker.clear();
    vi.mocked(fs.writeFile).mockResolvedValue();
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
    expect(logs).toHaveLength(12_493);
    expect(logs.at(-1)?.message).toBe('entry 29999');
    expect(logs.at(-10_000)?.message).toBe('entry 20000');
  });

  it('says in the log file how many earlier entries were dropped', async () => {
    for (let i = 0; i < 12_501; i++) {
      logTracker.addLog('debug', `entry ${i}`);
    }

    await logTracker.writeToFile('debug-storybook.log');

    const lines = String(vi.mocked(fs.writeFile).mock.calls[0][1]).split('\n');
    expect(lines[0]).toBe('[2501 earlier entries were dropped]');
    expect(lines[1]).toMatch(/\[DEBUG\] entry 2501$/);
    expect(lines).toHaveLength(10_001);
  });
});
