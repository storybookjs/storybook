// Real temp directories, not memfs: the unreadable and unwritable cases need real permissions.
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { link } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { join } from 'pathe';

import {
  type ProjectRecord,
  createFirstSeenRecord,
  getKnownVersion,
  readProjectRecord,
  updateProjectRecord,
} from './project-record.ts';

vi.mock('node:fs/promises', { spy: true });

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
// The checksum is a 64-character hex string. Tests check that it matches through readProjectRecord.
const readLockWithoutChecksum = () =>
  readLock().replace(/"checksum": "[0-9a-f]{64}"/, '"checksum": "<checksum>"');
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
      checksumMatch: false,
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
      checksumMatch: false,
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

  it('reports a matching checksum for a file that updateProjectRecord wrote, also after formatting changes', async () => {
    await updateProjectRecord(configDir, { projectVersion: '11.0.1' });
    writeLock(`// a comment\n${readLock().replace(/\n {2}/g, '\n\t')}`);

    expect(await readProjectRecord(configDir)).toMatchObject({ status: 'ok', checksumMatch: true });
  });

  it('reports a checksum that does not match after a change by hand', async () => {
    await updateProjectRecord(configDir, { projectVersion: '10.6.0' });
    writeLock(readLock().replace('"10.6.0"', '"11.0.1"'));

    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: { schema: 1, projectVersion: '11.0.1' },
      checksumMatch: false,
    });
  });

  it('reports a checksum that does not match when the checksum was removed', async () => {
    await updateProjectRecord(configDir, { projectVersion: '11.0.1' });
    writeLock(readLock().replace(/,\s*"checksum": "[0-9a-f]{64}"/, ''));

    expect(await readProjectRecord(configDir)).toMatchObject({ checksumMatch: false });
  });

  it('drops known fields with the wrong type and keeps unknown fields', async () => {
    writeLock(
      JSON.stringify({
        schema: 1,
        projectVersion: 11,
        firstSeen: { version: '10.6.0', at: 42, configSince: '2026-12-01T10:00:00Z' },
        decisions: {
          docs: { answer: 'yes', version: '11.0.1', note: 'kept' },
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
        decisions: { docs: { answer: 'yes', version: '11.0.1', note: 'kept' } },
        skipped: ['some-fix'],
      },
      checksumMatch: false,
    });
  });

  it('drops versions and dates that do not have the right shape', async () => {
    writeLock(
      JSON.stringify({
        schema: 1,
        projectVersion: '^11.0.1',
        firstSeen: { version: '10.6.0', at: '2026-12-01T10:00:00Z', configSince: 'last week' },
        decisions: {
          docs: { answer: 'yes', version: '11.0.1-alpha.2' },
          test: { answer: 'yes', version: 'latest' },
        },
      })
    );

    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: {
        schema: 1,
        firstSeen: { version: '10.6.0', at: '2026-12-01T10:00:00Z' },
        decisions: { docs: { answer: 'yes', version: '11.0.1-alpha.2' } },
      },
      checksumMatch: false,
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

describe('createFirstSeenRecord', () => {
  const firstSeen: NonNullable<ProjectRecord['firstSeen']> = {
    version: '11.0.1',
    at: '2026-12-10T09:41:07Z',
    configSince: '2026-12-10T09:37:12Z',
  };

  it('creates a missing file with the header, the schema and firstSeen', async () => {
    const created = await createFirstSeenRecord(configDir, firstSeen);

    expect(created).toBe(true);
    expect(readLockWithoutChecksum()).toBe(`${HEADER}{
  "schema": 1,
  "firstSeen": {
    "version": "11.0.1",
    "at": "2026-12-10T09:41:07Z",
    "configSince": "2026-12-10T09:37:12Z"
  },
  "checksum": "<checksum>"
}
`);
    expect(await readProjectRecord(configDir)).toMatchObject({ checksumMatch: true });
  });

  it.each([
    ['a valid record', `${HEADER}{ "schema": 1, "projectVersion": "10.6.11", "custom": true }\n`],
    ['an invalid file', '{ "schema": 1, '],
    ['a newer schema', '{ "schema": 2, "projectVersion": "12.0.0" }'],
  ])('writes nothing over %s', async (_, content) => {
    writeLock(content);

    const created = await createFirstSeenRecord(configDir, firstSeen);

    expect(created).toBe(false);
    expect(readLock()).toBe(content);
  });

  it('creates the file without a hard link on a file system that has none', async () => {
    vi.mocked(link).mockRejectedValueOnce(Object.assign(new Error('no links'), { code: 'EPERM' }));

    const created = await createFirstSeenRecord(configDir, firstSeen);

    expect(created).toBe(true);
    expect(readdirSync(configDir)).toEqual(['storybook.lock']);
    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: { schema: 1, firstSeen },
      checksumMatch: true,
    });
  });

  it('writes nothing over an existing file on a file system without hard links', async () => {
    const content = '{ "schema": 1, "projectVersion": "10.6.11" }';
    writeLock(content);
    vi.mocked(link).mockRejectedValueOnce(Object.assign(new Error('no links'), { code: 'EPERM' }));

    const created = await createFirstSeenRecord(configDir, firstSeen);

    expect(created).toBe(false);
    expect(readdirSync(configDir)).toEqual(['storybook.lock']);
    expect(readLock()).toBe(content);
  });

  it('lets only one of two calls at the same time create the file', async () => {
    const results = await Promise.all([
      createFirstSeenRecord(configDir, firstSeen),
      createFirstSeenRecord(configDir, { ...firstSeen, version: '11.0.2' }),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    const read = await readProjectRecord(configDir);
    expect(read.status === 'ok' && read.record.firstSeen?.version).toBe(
      results[0] ? '11.0.1' : '11.0.2'
    );
  });

  it('never lets a reader see the file before its content is written', async () => {
    const statuses = new Set<string>();
    for (let i = 0; i < 200; i++) {
      rmSync(lockPath, { force: true });
      const [, read] = await Promise.all([
        createFirstSeenRecord(configDir, firstSeen),
        readProjectRecord(configDir),
      ]);
      statuses.add(read.status);
    }

    expect(statuses).not.toContain('invalid');
    expect(readdirSync(configDir)).toEqual(['storybook.lock']);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'resolves to false and leaves no file in an unwritable config dir',
    async () => {
      chmodSync(configDir, 0o555);

      const created = await createFirstSeenRecord(configDir, firstSeen);

      expect(created).toBe(false);
      expect(readdirSync(configDir)).toEqual([]);
    }
  );
});

describe('updateProjectRecord', () => {
  it('creates a missing file with the header, the schema and the patch', async () => {
    const written = await updateProjectRecord(configDir, {
      projectVersion: '11.0.1',
      decisions: {
        docs: { answer: 'yes', version: '11.0.1' },
        ai: { answer: 'unsupported', version: '11.0.1' },
      },
    });

    expect(written).toBe(true);
    expect(readLockWithoutChecksum()).toBe(`${HEADER}{
  "schema": 1,
  "projectVersion": "11.0.1",
  "decisions": {
    "docs": {
      "answer": "yes",
      "version": "11.0.1"
    },
    "ai": {
      "answer": "unsupported",
      "version": "11.0.1"
    }
  },
  "checksum": "<checksum>"
}
`);
    expect(readdirSync(configDir)).toEqual(['storybook.lock']);
  });

  it('merges the patch into a valid record, in key order, keeping firstSeen, other decisions and unknown fields', async () => {
    writeLock(
      JSON.stringify({
        skipped: ['some-fix'],
        decisions: {
          docs: { answer: 'declined', version: '10.6.0' },
          test: { answer: 'yes', version: '10.6.0' },
        },
        firstSeen: { version: '10.6.0', at: '2026-12-01T10:00:00Z' },
        projectVersion: '10.6.0',
        schema: 1,
        later: true,
      })
    );

    const written = await updateProjectRecord(configDir, {
      projectVersion: '11.0.1',
      decisions: { docs: { answer: 'yes', version: '11.0.1' } },
    });

    expect(written).toBe(true);
    expect(readLockWithoutChecksum()).toBe(`${HEADER}{
  "schema": 1,
  "projectVersion": "11.0.1",
  "firstSeen": {
    "version": "10.6.0",
    "at": "2026-12-01T10:00:00Z"
  },
  "decisions": {
    "docs": {
      "answer": "yes",
      "version": "11.0.1"
    },
    "test": {
      "answer": "yes",
      "version": "10.6.0"
    }
  },
  "skipped": [
    "some-fix"
  ],
  "later": true,
  "checksum": "<checksum>"
}
`);
  });

  it('keeps the decisions when the patch has only projectVersion', async () => {
    await updateProjectRecord(configDir, {
      projectVersion: '10.6.0',
      decisions: { docs: { answer: 'yes', version: '10.6.0' } },
    });

    await updateProjectRecord(configDir, { projectVersion: '11.0.1' });

    expect(await readProjectRecord(configDir)).toEqual({
      status: 'ok',
      record: {
        schema: 1,
        projectVersion: '11.0.1',
        decisions: { docs: { answer: 'yes', version: '10.6.0' } },
      },
      checksumMatch: true,
    });
  });

  it('replaces an invalid file with the schema and the patch', async () => {
    writeLock('{ "schema": 1, "projectVersion": ');

    const written = await updateProjectRecord(configDir, { projectVersion: '11.0.1' });

    expect(written).toBe(true);
    expect(readLockWithoutChecksum()).toBe(`${HEADER}{
  "schema": 1,
  "projectVersion": "11.0.1",
  "checksum": "<checksum>"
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
