import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FILE_LIMIT_BYTES, readArtifact, readHandedOver } from './plan-artifact.ts';

// A real folder: memfs does not honour O_NOFOLLOW or O_NONBLOCK, and has no FIFO.
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'plan-artifact-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const writeArtifact = (line = '11.1') => {
  writeFileSync(join(dir, `${line}.md`), '# QA plan for Storybook 11.1\n');
  writeFileSync(join(dir, `${line}.window.json`), '{"prs":[]}\n');
  writeFileSync(join(dir, 'draft.json'), '{}\n');
  writeFileSync(join(dir, 'check.txt'), '11.1.md: plan 0123456789ab for 11.1 at 11.1.0-beta.2\n');
};

describe('readArtifact', () => {
  it('accepts the plan, its window, the draft and the check output', () => {
    writeArtifact();

    const read = readArtifact(dir, '11.1');

    expect('files' in read && Object.keys(read.files).toSorted()).toEqual([
      '11.1.md',
      '11.1.window.json',
      'check.txt',
      'draft.json',
    ]);
    expect('files' in read && read.files['11.1.md']!.toString()).toBe(
      '# QA plan for Storybook 11.1\n'
    );
  });

  it('refuses a file of another name', () => {
    writeArtifact();
    writeFileSync(join(dir, 'notes.md'), 'hello\n');

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal:
        'The artifact holds "notes.md", which is not one of 11.1.md, 11.1.window.json, draft.json, check.txt.',
    });
  });

  it('refuses the files of another line', () => {
    writeArtifact('11.0');

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal: expect.stringContaining('The artifact holds "11.0.md", which is not one of'),
    });
  });

  it('takes the files of a patch plan by its name, and refuses those of its line', () => {
    writeArtifact('11.0.2');

    expect(Object.keys((readArtifact(dir, '11.0.2') as { files: object }).files)).toContain(
      '11.0.2.md'
    );
    expect(readArtifact(dir, '11.0')).toEqual({
      refusal: expect.stringContaining('The artifact holds "11.0.2.md", which is not one of'),
    });
  });

  it('refuses a missing file', () => {
    writeArtifact();
    rmSync(join(dir, '11.1.window.json'));

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal: 'The artifact has no 11.1.window.json.',
    });
  });

  it('refuses a symlink, even to a regular file', () => {
    writeArtifact();
    rmSync(join(dir, '11.1.md'));
    symlinkSync(join(dir, 'draft.json'), join(dir, '11.1.md'));

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal: '11.1.md of the artifact is a symlink.',
    });
  });

  it('refuses a directory', () => {
    writeArtifact();
    rmSync(join(dir, 'draft.json'));
    mkdirSync(join(dir, 'draft.json'));

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal: 'draft.json of the artifact is not a regular file.',
    });
  });

  it.skipIf(process.platform === 'win32')('refuses a FIFO without waiting for a writer', () => {
    writeArtifact();
    rmSync(join(dir, 'check.txt'));
    execFileSync('mkfifo', [join(dir, 'check.txt')]);

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal: 'check.txt of the artifact is not a regular file.',
    });
  });

  it('refuses a file over the limit', () => {
    writeArtifact();
    writeFileSync(join(dir, '11.1.window.json'), Buffer.alloc(FILE_LIMIT_BYTES + 1, 'a'));

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal: `11.1.window.json of the artifact has ${FILE_LIMIT_BYTES + 1} bytes, more than the ${FILE_LIMIT_BYTES} a file may have.`,
    });
  });

  it('refuses a file that holds a credential', () => {
    writeArtifact();
    writeFileSync(join(dir, '11.1.md'), `token ghs_${'a'.repeat(36)}\n`);

    expect(readArtifact(dir, '11.1')).toEqual({
      refusal: '11.1.md of the artifact holds something with the shape of a credential.',
    });
  });

  it('refuses a folder that is not there', () => {
    expect(readArtifact(join(dir, 'gone'), '11.1')).toEqual({
      refusal: expect.stringMatching(/^The artifact cannot be read: /),
    });
  });
});

describe('readHandedOver', () => {
  it('names the place it read from in a refusal', () => {
    expect(readHandedOver(join(dir, '11.1.md'), 'the output folder')).toEqual({
      refusal: 'The output folder has no 11.1.md.',
    });
  });
});
