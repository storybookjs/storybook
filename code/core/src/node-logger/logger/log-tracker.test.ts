import { promises as fs } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logTracker } from './log-tracker.ts';

vi.mock('node:fs', { spy: true });

const addEntries = (count: number) => {
  for (let i = 0; i < count; i++) {
    logTracker.addLog('debug', `entry ${i}`);
  }
};

const writtenLines = async () => {
  await logTracker.writeToFile('debug-storybook.log');
  return String(vi.mocked(fs.writeFile).mock.calls[0][1]).split('\n');
};

describe('logTracker', () => {
  beforeEach(() => {
    logTracker.clear();
    vi.mocked(fs.writeFile).mockResolvedValue();
  });

  it('stores messages without terminal color codes', () => {
    logTracker.addLog('info', '\x1b[36m✔ addon-mcp\x1b[39m installed');

    expect(logTracker.logs.map((log) => log.message)).toEqual(['✔ addon-mcp installed']);
  });

  it('keeps the first and the latest entries of a long run, not all of them', () => {
    addEntries(100_000);

    const messages = logTracker.logs.map((log) => log.message);
    expect(messages.length).toBeLessThan(15_000);
    expect(messages.slice(0, 1_000)).toEqual(Array.from({ length: 1_000 }, (_, i) => `entry ${i}`));
    expect(messages.slice(-10_000)).toEqual(
      Array.from({ length: 10_000 }, (_, i) => `entry ${90_000 + i}`)
    );
  });

  it('writes every entry when none were dropped', async () => {
    addEntries(3);

    const lines = await writtenLines();

    expect(lines).toHaveLength(3);
    expect(lines.map((line) => line.replace(/^\[.*?\] /, ''))).toEqual([
      '[DEBUG] entry 0',
      '[DEBUG] entry 1',
      '[DEBUG] entry 2',
    ]);
  });

  it('says in the log file how many entries were dropped, and where', async () => {
    addEntries(100_000);
    const kept = logTracker.logs.length;

    const lines = await writtenLines();

    const marker = lines.findIndex((line) => line.endsWith('entries were dropped here]'));
    expect(lines).toHaveLength(kept + 1);
    expect(lines[marker]).toBe(`[${100_000 - kept} entries were dropped here]`);
    expect(lines[marker - 1]).toMatch(/\[DEBUG\] entry 999$/);
    expect(lines[marker + 1]).toMatch(new RegExp(`\\[DEBUG\\] entry ${100_000 - kept + 1_000}$`));
  });
});
