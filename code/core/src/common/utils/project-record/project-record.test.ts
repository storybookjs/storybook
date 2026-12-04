// Real temp directories, not memfs: the writer renames a temporary file over the target, and the
// unwritable case needs real directory permissions.
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { join } from 'pathe';

import { getKnownVersion, readProjectRecord, updateProjectRecord } from './project-record.ts';

const HEADER = `// Storybook wrote this file. Commit it. Do not edit it by hand.
// It records which Storybook CLI commands ran on this project.
// If you changed a Storybook version in package.json, do not change this file to match.
// Run \`npx storybook@latest upgrade\` instead. It migrates the project and updates this file.
`;

let configDir: string;
let lockPath: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), 'sb-project-record-'));
  lockPath = join(configDir, 'storybook.lock');
});

afterEach(() => {
  chmodSync(configDir, 0o755);
  rmSync(configDir, { recursive: true, force: true });
});

const readLock = () => readFileSync(lockPath, 'utf8');
const writeLock = (content: string) => writeFileSync(lockPath, content);

describe('readProjectRecord', () => {
  it('reports a missing file', async () => {
    expect(await readProjectRecord(configDir)).toEqual({ status: 'missing' });
  });

  it('reads a file with the header comments', async () => {
    writeLock(`${HEADER}{ "schema": 1, "projectVersion": "11.0.1" }\n`);

    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: { schema: 1, projectVersion: '11.0.1' },
    });
  });

  it.each([
    ['malformed JSON', '{ "schema": 1, '],
    ['an array', '[1]'],
    ['a string', '"schema"'],
    ['no schema', '{ "projectVersion": "11.0.1" }'],
    ['a string schema', '{ "schema": "1" }'],
    ['schema 0', '{ "schema": 0 }'],
  ])('reports a file with %s as invalid', async (_, content) => {
    writeLock(content);

    expect(await readProjectRecord(configDir)).toEqual({ status: 'invalid' });
  });

  it('reads a file saved with a byte order mark', async () => {
    writeLock(`\uFEFF${HEADER}{ "schema": 1, "projectVersion": "11.0.1" }\n`);

    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: { schema: 1, projectVersion: '11.0.1' },
    });
  });

  it('reports a file that cannot be read as unreadable', async () => {
    mkdirSync(lockPath);

    expect(await readProjectRecord(configDir)).toEqual({ status: 'unreadable' });
  });

  it('reports a newer schema as unsupported', async () => {
    writeLock('{ "schema": 2, "projectVersion": "12.0.0" }');

    expect(await readProjectRecord(configDir)).toEqual({ status: 'unsupported', schema: 2 });
  });

  it('drops known fields with the wrong type and keeps unknown fields', async () => {
    writeLock(
      JSON.stringify({
        schema: 1,
        projectVersion: 11,
        firstSeen: { version: '10.6.0', at: 42, configSince: '2026-12-01T10:00:00Z' },
        decisions: {
          docs: { answer: 'yes', version: '11.0.1', by: 'someone' },
          test: { answer: 'maybe', version: '11.0.1' },
          ai: 'yes',
        },
        skipped: ['some-fix'],
      })
    );

    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: {
        schema: 1,
        decisions: { docs: { answer: 'yes', version: '11.0.1' } },
        skipped: ['some-fix'],
      },
    });
  });
});

describe('getKnownVersion', () => {
  it('prefers projectVersion over firstSeen', () => {
    expect(
      getKnownVersion({
        schema: 1,
        projectVersion: '11.0.1',
        firstSeen: { version: '10.6.0', at: '2026-12-01T10:00:00Z' },
      })
    ).toBe('11.0.1');
  });

  it('falls back to firstSeen', () => {
    expect(
      getKnownVersion({ schema: 1, firstSeen: { version: '10.6.0', at: '2026-12-01T10:00:00Z' } })
    ).toBe('10.6.0');
  });

  it('is undefined without either', () => {
    expect(getKnownVersion({ schema: 1 })).toBeUndefined();
  });
});

describe('updateProjectRecord', () => {
  it('creates a missing file with the header, the schema and the patch', async () => {
    const written = await updateProjectRecord(configDir, {
      projectVersion: '11.0.1',
      decisions: {
        docs: { answer: 'yes', version: '11.0.1', by: 'user' },
        ai: { answer: 'unavailable', version: '11.0.1' },
      },
    });

    expect(written).toBe(true);
    expect(readLock()).toBe(`${HEADER}{
  "schema": 1,
  "projectVersion": "11.0.1",
  "decisions": {
    "docs": {
      "answer": "yes",
      "version": "11.0.1",
      "by": "user"
    },
    "ai": {
      "answer": "unavailable",
      "version": "11.0.1"
    }
  }
}
`);
    expect(readdirSync(configDir)).toEqual(['storybook.lock']);
  });

  it('merges the patch into a valid record, in key order, keeping firstSeen, other decisions and unknown fields', async () => {
    writeLock(
      JSON.stringify({
        skipped: ['some-fix'],
        decisions: {
          docs: { answer: 'no', version: '10.6.0', by: 'default' },
          test: { answer: 'yes', version: '10.6.0', by: 'user' },
        },
        firstSeen: { version: '10.6.0', at: '2026-12-01T10:00:00Z' },
        projectVersion: '10.6.0',
        schema: 1,
        later: true,
      })
    );

    const written = await updateProjectRecord(configDir, {
      projectVersion: '11.0.1',
      decisions: { docs: { answer: 'yes', version: '11.0.1', by: 'user' } },
    });

    expect(written).toBe(true);
    expect(readLock()).toBe(`${HEADER}{
  "schema": 1,
  "projectVersion": "11.0.1",
  "firstSeen": {
    "version": "10.6.0",
    "at": "2026-12-01T10:00:00Z"
  },
  "decisions": {
    "docs": {
      "answer": "yes",
      "version": "11.0.1",
      "by": "user"
    },
    "test": {
      "answer": "yes",
      "version": "10.6.0",
      "by": "user"
    }
  },
  "skipped": [
    "some-fix"
  ],
  "later": true
}
`);
  });

  it('keeps the decisions when the patch has only projectVersion', async () => {
    await updateProjectRecord(configDir, {
      projectVersion: '10.6.0',
      decisions: { docs: { answer: 'yes', version: '10.6.0', by: 'user' } },
    });

    await updateProjectRecord(configDir, { projectVersion: '11.0.1' });

    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: {
        schema: 1,
        projectVersion: '11.0.1',
        decisions: { docs: { answer: 'yes', version: '10.6.0', by: 'user' } },
      },
    });
  });

  it('replaces an invalid file with the schema and the patch', async () => {
    writeLock('{ "schema": 1, "projectVersion": ');

    const written = await updateProjectRecord(configDir, { projectVersion: '11.0.1' });

    expect(written).toBe(true);
    expect(readLock()).toBe(`${HEADER}{
  "schema": 1,
  "projectVersion": "11.0.1"
}
`);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'writes nothing over a file that cannot be read',
    async () => {
      const content = '{ "schema": 1, "projectVersion": "10.6.0" }';
      writeLock(content);
      chmodSync(lockPath, 0o000);

      const written = await updateProjectRecord(configDir, { projectVersion: '11.0.1' });

      chmodSync(lockPath, 0o644);
      expect(written).toBe(false);
      expect(readLock()).toBe(content);
    }
  );

  it('writes nothing over a newer schema', async () => {
    const content = '{ "schema": 2, "projectVersion": "12.0.0" }';
    writeLock(content);

    const written = await updateProjectRecord(configDir, { projectVersion: '11.0.1' });

    expect(written).toBe(false);
    expect(readLock()).toBe(content);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'resolves to false and leaves no file in an unwritable config dir',
    async () => {
      chmodSync(configDir, 0o555);

      const written = await updateProjectRecord(configDir, { projectVersion: '11.0.1' });

      expect(written).toBe(false);
      expect(readdirSync(configDir)).toEqual([]);
    }
  );
});
