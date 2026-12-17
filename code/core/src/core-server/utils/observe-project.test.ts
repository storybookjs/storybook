import { readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { findConfigFile, probeConfigGit, versions } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import { detectRunEnvironment } from 'storybook/internal/telemetry';

import { fs as memfs, vol } from 'memfs';

import { getProjectObservation, observeProject } from './observe-project';

vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('node:fs/promises', { spy: true });

const NOW = '2026-12-10T09:41:07Z';

let configDir: string;
let lockPath: string;
let count = 0;

beforeEach(() => {
  vi.mocked(readFile).mockImplementation(memfs.promises.readFile as unknown as typeof readFile);
  vi.mocked(writeFile).mockImplementation(memfs.promises.writeFile as unknown as typeof writeFile);
  vol.reset();
  // observeProject runs once per config dir in a process, so each test gets its own.
  configDir = `/project-${++count}/.storybook`;
  lockPath = join(configDir, 'storybook.lock');
  vol.fromNestedJSON({ [configDir]: { 'main.ts': '' } });
  vi.useFakeTimers({ now: new Date('2026-12-10T09:41:07.123Z'), toFake: ['Date'] });
  vi.mocked(findConfigFile).mockImplementation((prefix, dir) => join(dir, `${prefix}.ts`));
  vi.mocked(detectRunEnvironment).mockReturnValue({ ci: false });
  vi.mocked(probeConfigGit).mockResolvedValue({ state: 'tracked', since: '2024-03-05T08:20:30Z' });
  vi.mocked(logger.info).mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

const observe = () => observeProject(configDir);

const readLock = () => String(vol.readFileSync(lockPath, 'utf8'));

describe('observeProject', () => {
  it('creates a missing file with firstSeen, prints the notice and reports the git facts', async () => {
    const observation = await observe();

    const firstSeen = { version: versions.storybook, at: NOW, configSince: '2024-03-05T08:20:30Z' };
    expect(observation).toEqual({
      record: 'missing',
      created: true,
      firstSeen,
      configGit: 'tracked',
      configSince: '2024-03-05T08:20:30Z',
    });
    expect(JSON.parse(readLock().replace(/^\/\/.*\n/gm, ''))).toEqual({
      schema: 1,
      firstSeen,
      checksum: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      `Storybook created ${relative(process.cwd(), lockPath)}. Commit this file. It records the first Storybook version that ran in this project.`
    );
  });

  it('takes the time of the run as configSince when the config dir is untracked', async () => {
    vi.mocked(probeConfigGit).mockResolvedValue({ state: 'untracked' });

    const observation = await observe();

    expect(observation).toMatchObject({
      created: true,
      configGit: 'untracked',
      firstSeen: { version: versions.storybook, at: NOW, configSince: NOW },
    });
    expect(observation).not.toHaveProperty('configSince');
  });

  it('writes nothing when git times out, so a later run tries again', async () => {
    vi.mocked(probeConfigGit).mockResolvedValue({ state: 'timeout' });

    expect(await observe()).toEqual({ record: 'missing', created: false, configGit: 'timeout' });
    expect(vol.existsSync(lockPath)).toBe(false);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it.each(['shallow', 'moved', 'no-git', 'error'] as const)(
    'leaves configSince out when git reports %s',
    async (state) => {
      vi.mocked(probeConfigGit).mockResolvedValue({ state });

      const observation = await observe();

      expect(observation).toEqual({
        record: 'missing',
        created: true,
        configGit: state,
        firstSeen: { version: versions.storybook, at: NOW },
      });
    }
  );

  it('reads an existing record without git, writes nothing and prints nothing', async () => {
    const content = `{
      "schema": 1,
      "projectVersion": "10.6.11",
      "firstSeen": { "version": "9.1.20", "at": "2026-01-01T00:00:00Z" },
      "decisions": { "docs": { "answer": "yes", "version": "10.6.11" },
                     "ai": { "answer": "unsupported", "version": "10.6.11" } }
    }`;
    vol.writeFileSync(lockPath, content);

    const observation = await observe();

    expect(observation).toEqual({
      record: 'ok',
      created: false,
      checksumMatch: false,
      projectVersion: '10.6.11',
      firstSeen: { version: '9.1.20', at: '2026-01-01T00:00:00Z' },
      decisions: { docs: { answer: 'yes' }, ai: { answer: 'unsupported' } },
    });
    expect(probeConfigGit).not.toHaveBeenCalled();
    expect(readLock()).toBe(content);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid', '{ "schema": 1, '],
    ['unsupported', '{ "schema": 2 }'],
  ])('reports a file it cannot use as %s and leaves it as it is', async (record, content) => {
    vol.writeFileSync(lockPath, content);

    expect(await observe()).toEqual({ record, created: false });
    expect(probeConfigGit).not.toHaveBeenCalled();
    expect(readLock()).toBe(content);
  });

  it('reports a file it cannot read as unreadable and writes nothing', async () => {
    vol.mkdirSync(lockPath, { recursive: true });

    expect(await observe()).toEqual({ record: 'unreadable', created: false });
    expect(probeConfigGit).not.toHaveBeenCalled();
    expect(vol.statSync(lockPath).isDirectory()).toBe(true);
  });

  it('sends only the known firstSeen fields', async () => {
    vol.writeFileSync(
      lockPath,
      '{ "schema": 1, "firstSeen": { "version": "9.1.20", "at": "2026-01-01T00:00:00Z", "path": "/home/me" } }'
    );

    expect((await observe())?.firstSeen).toEqual({
      version: '9.1.20',
      at: '2026-01-01T00:00:00Z',
    });
  });

  it('observes nothing, and writes nothing, in a config dir without a main config', async () => {
    vi.mocked(findConfigFile).mockReturnValue(null);

    expect(await observe()).toBeUndefined();
    expect(vol.existsSync(lockPath)).toBe(false);
    expect(getProjectObservation(configDir)).toBeUndefined();
  });

  it('writes nothing in CI, but still reports the facts', async () => {
    vi.mocked(detectRunEnvironment).mockReturnValue({ ci: true, ciProvider: 'github_actions' });

    expect(await observe()).toEqual({
      record: 'missing',
      created: false,
      configGit: 'tracked',
      configSince: '2024-03-05T08:20:30Z',
      ciProvider: 'github_actions',
    });
    expect(() => readLock()).toThrow();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('writes when an agent runs with the CI variable on a local machine', async () => {
    vi.mocked(detectRunEnvironment).mockReturnValue({ ci: false, agent: 'claude' });

    expect(await observe()).toMatchObject({ created: true, agent: 'claude' });
  });

  it('reports created false when the file cannot be written', async () => {
    vi.mocked(probeConfigGit).mockResolvedValue({ state: 'no-git' });
    const missingDir = join(configDir, 'missing');

    expect(await observeProject(missingDir)).toEqual({
      record: 'missing',
      created: false,
      configGit: 'no-git',
    });
  });

  it('runs once per config dir, and getProjectObservation returns that run', async () => {
    expect(getProjectObservation(configDir)).toBeUndefined();

    const first = observe();
    const second = observeProject(`${configDir}/`);

    expect(second).toBe(first);
    expect(getProjectObservation(configDir)).toBe(first);
    await first;
    expect(probeConfigGit).toHaveBeenCalledTimes(1);
  });
});
