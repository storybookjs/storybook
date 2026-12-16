import { readFileSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { hasStorybookSkills, refreshAgentInstructions } from 'storybook/internal/cli';
import {
  type JsPackageManager,
  JsPackageManagerFactory,
  readProjectRecord,
  updateProjectRecord,
} from 'storybook/internal/common';
import { logger, prompt } from 'storybook/internal/node-logger';
import { telemetry } from 'storybook/internal/telemetry';

import { fs as memfs, vol } from 'memfs';
import { join } from 'pathe';

import { type AutomigrationResult, runAutomigrations } from './automigrate/multi-project.ts';
import { FixStatus } from './automigrate/types.ts';
import { displayDoctorResults, runMultiProjectDoctor } from './doctor/index.ts';
import { configureDeferredAddons } from './postinstallAddon.ts';
import { type UpgradeOptions, upgrade } from './upgrade.ts';
import {
  type CollectProjectsSuccessResult,
  getProjects,
  upgradeStorybookDependencies,
} from './util.ts';

vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/cli', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('./automigrate/multi-project.ts', { spy: true });
vi.mock('./doctor/index.ts', { spy: true });
vi.mock('./postinstallAddon.ts', { spy: true });
vi.mock('./util.ts', { spy: true });

const root = '/project';
const configDir = join(root, '.storybook');
let installDependencies: () => Promise<void>;

const project = (dir = configDir) =>
  ({
    configDir: dir,
    mainConfigPath: join(dir, 'main.ts'),
    mainConfig: {},
    beforeVersion: '10.3.0',
    currentCLIVersion: '11.0.0',
    isCanary: false,
    autoblockerCheckResults: null,
    packageManager: {
      type: 'npm',
      packageJsonPaths: [],
      getDependencyFilePaths: () => [],
      precheckStorybookPackageInstall: async () => {},
      installDependencies: () => installDependencies(),
      isStorybookInMonorepo: () => false,
      getPackageCommand: (args: string[]) => `npx ${args.join(' ')}`,
    } as Partial<JsPackageManager> as JsPackageManager,
  }) as unknown as CollectProjectsSuccessResult;

const automigrationsEndWith = (
  automigrationStatuses: AutomigrationResult['automigrationStatuses']
) =>
  vi.mocked(runAutomigrations).mockResolvedValue({
    automigrationResults: {
      [configDir]: { automigrationStatuses, automigrationErrors: {}, fileFailures: [] },
    },
    detectedAutomigrations: [],
  });

const runUpgrade = (options: Partial<UpgradeOptions> = {}) =>
  upgrade({
    skipCheck: true,
    yes: true,
    force: false,
    disableTelemetry: false,
    dryRun: false,
    ...options,
  });

const writeRecord = (record: object) =>
  vol.writeFileSync(join(configDir, 'storybook.lock'), JSON.stringify(record));

const readRecord = async () => {
  const result = await readProjectRecord(configDir);
  return result.status === 'ok' ? result.record : result;
};

const upgradeEvent = () => vi.mocked(telemetry).mock.calls.find(([type]) => type === 'upgrade');

beforeEach(() => {
  vi.clearAllMocks();
  vol.reset();
  vol.mkdirSync(configDir, { recursive: true });
  vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
  vi.mocked(writeFileSync).mockImplementation(memfs.writeFileSync as typeof writeFileSync);
  vi.mocked(readFile).mockImplementation(memfs.promises.readFile as typeof readFile);
  vi.mocked(writeFile).mockImplementation(memfs.promises.writeFile as typeof writeFile);
  installDependencies = async () => {};
  const projects = [project()];
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: projects,
    selectedProjects: projects,
    unreadConfigDirs: [],
  });
  automigrationsEndWith({});
  vi.mocked(runMultiProjectDoctor).mockResolvedValue({});
  vi.mocked(displayDoctorResults).mockReturnValue(false);
  for (const method of ['info', 'step', 'log', 'warn', 'error', 'debug'] as const) {
    vi.mocked(logger[method]).mockImplementation(() => {});
  }
  vi.mocked(prompt.taskLog).mockReturnValue({
    message: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  } as unknown as ReturnType<typeof prompt.taskLog>);
  vi.mocked(hasStorybookSkills).mockResolvedValue(false);
  vi.mocked(refreshAgentInstructions).mockResolvedValue();
  vi.mocked(telemetry).mockResolvedValue(undefined);
  vi.mocked(configureDeferredAddons).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('records the new version, keeps the rest of the record, and reports the known version and config dir', async () => {
  writeRecord({
    schema: 1,
    firstSeen: { version: '10.3.0', at: '2026-12-01T10:00:00Z' },
    decisions: { docs: { answer: 'yes', version: '10.3.0' } },
  });
  automigrationsEndWith({ 'some-fix': FixStatus.SKIPPED, 'other-fix': FixStatus.SUCCEEDED });

  await runUpgrade();

  expect(await readRecord()).toEqual({
    schema: 1,
    projectVersion: '11.0.0',
    firstSeen: { version: '10.3.0', at: '2026-12-01T10:00:00Z' },
    decisions: { docs: { answer: 'yes', version: '10.3.0' } },
  });
  expect(upgradeEvent()).toEqual([
    'upgrade',
    expect.objectContaining({
      knownVersion: '10.3.0',
      knownVersionSource: 'firstSeen',
      checksumMatch: false,
    }),
    { configDir },
  ]);
});

it('reports a matching checksum for a record that a Storybook command wrote', async () => {
  await updateProjectRecord(configDir, { projectVersion: '10.3.0' });

  await runUpgrade();

  expect(upgradeEvent()?.[1]).toMatchObject({
    knownVersion: '10.3.0',
    knownVersionSource: 'projectVersion',
    checksumMatch: true,
  });
});

it('records the new version in a project with no record', async () => {
  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '11.0.0' });
  expect(upgradeEvent()?.[1]).not.toHaveProperty('knownVersion');
  expect(upgradeEvent()?.[1]).not.toHaveProperty('checksumMatch');
});

it('writes no record in a dry run', async () => {
  await runUpgrade({ dryRun: true });

  expect(await readRecord()).toEqual({ status: 'missing' });
});

it('keeps a known version when an automigration fails', async () => {
  writeRecord({ schema: 1, projectVersion: '10.3.0' });
  const before = vol.readFileSync(join(configDir, 'storybook.lock'), 'utf8');
  automigrationsEndWith({ 'some-fix': FixStatus.FAILED });

  await expect(runUpgrade()).rejects.toThrow('Some automigrations failed');

  expect(vol.readFileSync(join(configDir, 'storybook.lock'), 'utf8')).toBe(before);
});

it('records the version it started from when an automigration check fails in a project with no record', async () => {
  automigrationsEndWith({ 'some-fix': FixStatus.CHECK_FAILED });

  await expect(runUpgrade()).rejects.toThrow('Some automigrations failed');

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '10.3.0' });
});

it('records the version it started from when the install throws in a project with no record', async () => {
  installDependencies = async () => {
    throw new Error('install failed');
  };

  await expect(runUpgrade()).rejects.toThrow('install failed');

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '10.3.0' });
});

it('records the version it started from when updating package.json fails in a project with no record', async () => {
  vi.mocked(upgradeStorybookDependencies).mockRejectedValueOnce(new Error('registry unreachable'));

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '10.3.0' });
});

it('records each project by its own package.json update', async () => {
  const otherConfigDir = join(root, 'other', '.storybook');
  vol.mkdirSync(otherConfigDir, { recursive: true });
  const projects = [project(), project(otherConfigDir)];
  vi.spyOn(JsPackageManagerFactory, 'getPackageManager').mockReturnValue(
    projects[0].packageManager
  );
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: projects,
    selectedProjects: projects,
    unreadConfigDirs: [],
  });
  vi.mocked(upgradeStorybookDependencies)
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('package.json is read-only'));

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '11.0.0' });
  expect(await readProjectRecord(otherConfigDir)).toEqual({
    status: 'ok',
    record: { schema: 1, projectVersion: '10.3.0' },
    checksumMatch: true,
  });
});

it('records the version a skipped Storybook started from when a package.json it shares changes', async () => {
  const packageJsonPath = join(root, 'package.json');
  vol.writeFileSync(packageJsonPath, '{"devDependencies":{"storybook":"10.3.0"}}');
  const upgraded = project();
  upgraded.packageManager.getDependencyFilePaths = () => [packageJsonPath];
  const unreadConfigDir = join(root, 'apps', 'unread', '.storybook');
  const unselected = {
    ...project(join(root, 'apps', 'unselected', '.storybook')),
    packageManager: upgraded.packageManager,
  } as CollectProjectsSuccessResult;
  for (const dir of [unreadConfigDir, unselected.configDir]) {
    vol.mkdirSync(dir, { recursive: true });
  }
  vi.spyOn(JsPackageManagerFactory, 'getPackageManager').mockImplementation(
    ({ configDir: dir } = {}) =>
      (dir === unreadConfigDir
        ? {
            getDependencyFilePaths: () => [packageJsonPath],
            getModulePackageJSON: async () => ({ version: '10.2.0' }),
          }
        : upgraded.packageManager) as JsPackageManager
  );
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: [upgraded, unselected],
    selectedProjects: [upgraded],
    unreadConfigDirs: [unreadConfigDir],
  });
  vi.mocked(upgradeStorybookDependencies).mockImplementationOnce(async () => {
    vol.writeFileSync(packageJsonPath, '{"devDependencies":{"storybook":"11.0.0"}}');
  });

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '11.0.0' });
  expect(await readProjectRecord(unreadConfigDir)).toMatchObject({
    record: { schema: 1, projectVersion: '10.2.0' },
  });
  expect(await readProjectRecord(unselected.configDir)).toMatchObject({
    record: { schema: 1, projectVersion: '10.3.0' },
  });
});

it('writes nothing for a skipped Storybook whose package.json does not change', async () => {
  const ownPackageJson = join(root, 'apps', 'unselected', 'package.json');
  const unselected = {
    ...project(join(root, 'apps', 'unselected', '.storybook')),
    packageManager: {
      ...project().packageManager,
      getDependencyFilePaths: () => [ownPackageJson],
    },
  } as CollectProjectsSuccessResult;
  vol.mkdirSync(unselected.configDir, { recursive: true });
  vol.writeFileSync(ownPackageJson, '{"devDependencies":{"storybook":"10.3.0"}}');
  const upgraded = project();
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: [upgraded, unselected],
    selectedProjects: [upgraded],
    unreadConfigDirs: [],
  });

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '11.0.0' });
  expect(await readProjectRecord(unselected.configDir)).toEqual({ status: 'missing' });
});

it('records the new version when the automigrations are skipped', async () => {
  writeRecord({ schema: 1, projectVersion: '10.3.0' });

  await runUpgrade({ skipAutomigrations: true });

  expect(runAutomigrations).not.toHaveBeenCalled();
  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '11.0.0' });
});

it('records the version it started from before it changes package.json, so a cancelled prompt keeps it', async () => {
  let recordWhileUpdating: unknown;
  vi.mocked(upgradeStorybookDependencies).mockImplementationOnce(async () => {
    recordWhileUpdating = await readRecord();
  });

  await runUpgrade();

  expect(recordWhileUpdating).toEqual({ schema: 1, projectVersion: '10.3.0' });
  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '11.0.0' });
});

const exitEvents = () => vi.mocked(telemetry).mock.calls.filter(([type]) => type === 'exit');

it('reports the records it started from when a blocker stops the upgrade', async () => {
  writeRecord({ schema: 1, projectVersion: '10.3.0' });
  const blocked = {
    ...project(),
    autoblockerCheckResults: [
      { result: true, blocker: { id: 'someBlocker', check: async () => true, log: () => '' } },
    ],
  } as unknown as CollectProjectsSuccessResult;
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: [blocked],
    selectedProjects: [blocked],
    unreadConfigDirs: [],
  });

  await expect(runUpgrade()).rejects.toThrow('Blockers detected');

  expect(exitEvents()).toEqual([
    [
      'exit',
      expect.objectContaining({
        reason: 'blockers',
        records: [
          { knownVersion: '10.3.0', knownVersionSource: 'projectVersion', checksumMatch: false },
        ],
      }),
      { stripMetadata: true },
    ],
  ]);
});

it('reports the records it started from when the upgrade fails', async () => {
  writeRecord({ schema: 1, projectVersion: '10.3.0' });
  installDependencies = async () => {
    throw new Error('install failed');
  };

  await expect(runUpgrade()).rejects.toThrow('install failed');

  expect(exitEvents()).toEqual([
    [
      'exit',
      {
        eventType: 'upgrade',
        reason: 'failed',
        records: [
          { knownVersion: '10.3.0', knownVersionSource: 'projectVersion', checksumMatch: false },
        ],
      },
    ],
  ]);
});

it('reports the records it started from when the user cancels the upgrade', async () => {
  let interrupt: () => Promise<void> = async () => {};
  vi.spyOn(process, 'on').mockImplementation(((event: string, listener: () => Promise<void>) => {
    if (event === 'SIGINT') {
      interrupt = listener;
    }
    return process;
  }) as typeof process.on);
  installDependencies = () => interrupt();

  await expect(runUpgrade()).rejects.toThrow('Upgrade cancelled by user');

  expect(exitEvents()).toEqual([
    ['exit', { eventType: 'upgrade', reason: 'cancelled', records: [{}] }],
  ]);
});

it('sends no exit event when automigrations fail, because the upgrade event reports it', async () => {
  automigrationsEndWith({ 'some-fix': FixStatus.FAILED });

  await expect(runUpgrade()).rejects.toThrow('Some automigrations failed');

  expect(exitEvents()).toEqual([]);
});
