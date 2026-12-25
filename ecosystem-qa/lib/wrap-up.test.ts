import { execFileSync } from 'node:child_process';
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';

import { fs as memfs, vol } from 'memfs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  saveStoppedClaudeSession,
  stopAfterSilence,
  stopAtTimeLimit,
  within,
  wrapUpPrompt,
} from './wrap-up.ts';

vi.mock('node:child_process', { spy: true });
vi.mock('node:fs', { spy: true });

describe('within', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('hands over what the call returns when it comes back in time', async () => {
    await expect(within(60, 'Reading the sandbox', Promise.resolve('read'))).resolves.toBe('read');
  });

  it('gives up on a call that does not come back, and says which', async () => {
    const stuck = within(60, 'Closing the sandbox', new Promise(() => {}));
    const outcome = expect(stuck).rejects.toThrow(
      'Closing the sandbox did not finish within 60 seconds.'
    );

    await vi.advanceTimersByTimeAsync(60_000);

    await outcome;
  });

  it('passes on the failure of a call that fails in time', async () => {
    await expect(
      within(60, 'Reading the sandbox', Promise.reject(new Error('no such container')))
    ).rejects.toThrow('no such container');
  });
});

describe('wrapUpPrompt', () => {
  it('tells the agent why it was stopped and which note an unfinished check gets', () => {
    expect(wrapUpPrompt(stopAtTimeLimit(105))).toContain(
      'The run reached minute 105, its time limit, and was stopped.'
    );
    expect(wrapUpPrompt(stopAtTimeLimit(105))).toContain(
      '`skip` with the note `the run was stopped at its time limit`'
    );
    expect(wrapUpPrompt(stopAfterSilence(15))).toContain(
      'You printed nothing for 15 minutes, so the run was stopped.'
    );
    expect(wrapUpPrompt(stopAfterSilence(15))).toContain(
      '`skip` with the note `the run was stopped after 15 minutes without output`'
    );
  });
});

describe('saveStoppedClaudeSession', () => {
  const session = {
    container: 'sandcastle-test',
    sessionId: 'abc',
    sandboxCwd: '/home/agent/workspace',
    sandboxHome: '/home/agent',
    hostCwd: '/clone',
    hostFile: '/home/runner/.claude/projects/-clone/abc.jsonl',
  };
  const inSandbox = '/home/agent/.claude/projects/-home-agent-workspace/abc.jsonl';

  // Stands in for `docker cp <container>:<path> <copy>`.
  const dockerCpHands = (handOver: (copy: string) => void) =>
    vi.mocked(execFileSync).mockImplementation(((_file: string, args: string[]) => {
      handOver(args[2]!);
      return '';
    }) as typeof execFileSync);

  beforeEach(() => {
    vol.reset();
    vol.mkdirSync(tmpdir(), { recursive: true });
    vi.mocked(lstatSync).mockImplementation(memfs.lstatSync as typeof lstatSync);
    vi.mocked(mkdirSync).mockImplementation(memfs.mkdirSync as typeof mkdirSync);
    vi.mocked(mkdtempSync).mockImplementation(memfs.mkdtempSync as typeof mkdtempSync);
    vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
    vi.mocked(rmSync).mockImplementation(memfs.rmSync as typeof rmSync);
    vi.mocked(unlinkSync).mockImplementation(memfs.unlinkSync as typeof unlinkSync);
    vi.mocked(writeFileSync).mockImplementation(memfs.writeFileSync as typeof writeFileSync);
  });

  it('writes the session with the paths of the host', () => {
    dockerCpHands((copy) =>
      memfs.writeFileSync(copy, '{"cwd":"/home/agent/workspace","type":"user"}\n')
    );

    saveStoppedClaudeSession(session);

    expect(memfs.readFileSync(session.hostFile, 'utf8')).toBe('{"cwd":"/clone","type":"user"}\n');
  });

  it('refuses a session that the sandbox handed over as a symlink, and writes nothing', () => {
    vol.fromJSON({ '/proc-stand-in/environ': 'PROVIDER_KEY=made-up-value' });
    dockerCpHands((copy) => memfs.symlinkSync('/proc-stand-in/environ', copy));

    expect(() => saveStoppedClaudeSession(session)).toThrow(
      `The sandbox handed over ${inSandbox} as something other than a regular file`
    );
    expect(memfs.existsSync(session.hostFile)).toBe(false);
  });
});
