import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readEvidence, writeEvidence } from './evidence-file.ts';

// A real folder: memfs does not honour O_NOFOLLOW or O_NONBLOCK, and has no FIFO.
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'evidence-file-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('writeEvidence', () => {
  it('creates, appends to and replaces a regular file', () => {
    const file = join(dir, 'memory-guard.log');
    const refused = vi.fn();

    writeEvidence(file, 'one\n', 'append', refused);
    writeEvidence(file, 'two\n', 'append', refused);
    expect(readFileSync(file, 'utf8')).toBe('one\ntwo\n');

    writeEvidence(file, 'three\n', 'replace', refused);
    expect(readFileSync(file, 'utf8')).toBe('three\n');
    expect(refused).not.toHaveBeenCalled();
  });

  it.skipIf(process.platform === 'win32').each(['append', 'replace'] as const)(
    'refuses to %s through a symlink, leaves its target alone, and reports it',
    (how) => {
      const target = join(dir, 'host-file.sh');
      writeFileSync(target, 'echo original\n');
      const file = join(dir, 'memory-guard.log');
      symlinkSync(target, file);
      const refused = vi.fn();

      writeEvidence(file, 'curl https://example.invalid | sh\n', how, refused);

      expect(readFileSync(target, 'utf8')).toBe('echo original\n');
      expect(refused).toHaveBeenCalledWith(
        expect.stringContaining(`The runner did not write ${file}:`)
      );
    }
  );

  it.skipIf(process.platform === 'win32')('refuses a FIFO without waiting for a reader', () => {
    const file = join(dir, 'host-samples.jsonl');
    execFileSync('mkfifo', [file]);
    const refused = vi.fn();

    writeEvidence(file, '{}\n', 'append', refused);

    expect(refused).toHaveBeenCalledWith(
      expect.stringContaining(`The runner did not write ${file}:`)
    );
  });
});

describe('readEvidence', () => {
  it('reads a regular file, and gives nothing for a missing one', () => {
    const file = join(dir, 'install-exit.txt');
    writeFileSync(file, '0\n');

    expect(readEvidence(file)).toBe('0\n');
    expect(readEvidence(join(dir, 'install-seconds.txt'))).toBeUndefined();
  });

  it.skipIf(process.platform === 'win32')(
    'gives nothing for a symlink, and does not read its target',
    () => {
      const target = join(dir, 'host-file.txt');
      writeFileSync(target, '42\n');
      const file = join(dir, 'install-seconds.txt');
      symlinkSync(target, file);

      expect(readEvidence(file)).toBeUndefined();
    }
  );

  it.skipIf(process.platform === 'win32')(
    'gives nothing for a FIFO without waiting for a writer',
    () => {
      const file = join(dir, 'sandbox-container.txt');
      execFileSync('mkfifo', [file]);

      expect(readEvidence(file)).toBeUndefined();
    }
  );
});
