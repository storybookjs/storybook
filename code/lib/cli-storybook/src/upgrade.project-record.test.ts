import { readFileSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  type JsPackageManager,
  JsPackageManagerFactory,
  readProjectRecord,
  updateProjectRecord,
} from 'storybook/internal/common';
import { logTracker, logger, prompt } from 'storybook/internal/node-logger';
import { telemetry } from 'storybook/internal/telemetry';

import { fs as memfs, vol } from 'memfs';

import { type AutomigrationResult, runAutomigrations } from './automigrate/multi-project';
import { FixStatus } from './automigrate/types';
import { displayDoctorResults, runMultiProjectDoctor } from './doctor';
import { type UpgradeOptions, upgrade } from './upgrade';
import {
  type CollectProjectsSuccessResult,
  getProjects,
  upgradeStorybookDependencies,
} from './util';

vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/core-server', () => ({
  withTelemetry: (_: string, __: unknown, run: () => Promise<unknown>) => run(),
}));
vi.mock('storybook/internal/telemetry', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('./automigrate/multi-project', { spy: true });
vi.mock('./doctor', { spy: true });
vi.mock('./util', { spy: true });

const root = '/project';
const configDir = join(root, '.storybook');
let installDependencies: () => Promise<void>;

const project = (dir = configDir) =>
  ({
    configDir: dir,
    mainConfigPath: join(dir, 'main.ts'),
    mainConfig: {},
    beforeVersion: '9.0.0',
    currentCLIVersion: '9.1.22',
    isCanary: false,
    autoblockerCheckResults: null,
    packageManager: {
      type: 'npm',
      packageJsonPaths: [],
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
      [configDir]: { automigrationStatuses, automigrationErrors: {} },
    },
    detectedAutomigrations: [],
  });

const runUpgrade = (options: Partial<UpgradeOptions> = {}) =>
  upgrade({
    skipCheck: true,
    yes: true,
    force: false,
    dryRun: false,
    disableTelemetry: false,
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
  for (const method of ['intro', 'info', 'step', 'log', 'warn', 'error', 'debug'] as const) {
    vi.mocked(logger[method]).mockImplementation(() => {});
  }
  vi.mocked(logTracker.enableLogWriting).mockImplementation(() => {});
  vi.mocked(prompt.taskLog).mockReturnValue({
    message: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  } as unknown as ReturnType<typeof prompt.taskLog>);
  vi.mocked(telemetry).mockResolvedValue(undefined);
});

afterEach(() => {
  // Vitest 3 restores the spies of `vi.mock(..., { spy: true })` too, so restore only this one.
  if (vi.isMockFunction(JsPackageManagerFactory.getPackageManager)) {
    vi.mocked(JsPackageManagerFactory.getPackageManager).mockRestore();
  }
});

it('records the new version, keeps the rest of the record, and reports the known version and config dir', async () => {
  writeRecord({
    schema: 1,
    firstSeen: { version: '9.0.0', at: '2026-12-01T10:00:00Z' },
    decisions: { docs: { answer: 'yes', version: '9.0.0' } },
  });
  automigrationsEndWith({ 'some-fix': FixStatus.SKIPPED, 'other-fix': FixStatus.SUCCEEDED });

  await runUpgrade();

  expect(await readRecord()).toEqual({
    schema: 1,
    projectVersion: '9.1.22',
    firstSeen: { version: '9.0.0', at: '2026-12-01T10:00:00Z' },
    decisions: { docs: { answer: 'yes', version: '9.0.0' } },
  });
  expect(upgradeEvent()).toEqual([
    'upgrade',
    expect.objectContaining({
      knownVersion: '9.0.0',
      knownVersionSource: 'firstSeen',
      checksumMatch: false,
    }),
    { configDir },
  ]);
});

it('reports a matching checksum for a record that a Storybook command wrote', async () => {
  await updateProjectRecord(configDir, { projectVersion: '9.0.0' });

  await runUpgrade();

  expect(upgradeEvent()?.[1]).toMatchObject({
    knownVersion: '9.0.0',
    knownVersionSource: 'projectVersion',
    checksumMatch: true,
  });
});

it('records the new version in a project with no record', async () => {
  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.1.22' });
  expect(upgradeEvent()?.[1]).not.toHaveProperty('knownVersion');
  expect(upgradeEvent()?.[1]).not.toHaveProperty('checksumMatch');
});

it('keeps a known version when an automigration fails', async () => {
  writeRecord({ schema: 1, projectVersion: '9.0.0' });
  const before = vol.readFileSync(join(configDir, 'storybook.lock'), 'utf8');
  automigrationsEndWith({ 'some-fix': FixStatus.FAILED });

  await runUpgrade();

  expect(vol.readFileSync(join(configDir, 'storybook.lock'), 'utf8')).toBe(before);
});

it('records the version it started from when an automigration check fails in a project with no record', async () => {
  automigrationsEndWith({ 'some-fix': FixStatus.CHECK_FAILED });

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.0.0' });
});

it('records the version it started from when the install throws in a project with no record', async () => {
  installDependencies = async () => {
    throw new Error('install failed');
  };

  await expect(runUpgrade()).rejects.toThrow('install failed');

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.0.0' });
});

it('records the version it started from when updating package.json fails in a project with no record', async () => {
  vi.mocked(upgradeStorybookDependencies).mockRejectedValueOnce(new Error('registry unreachable'));

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.0.0' });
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

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.1.22' });
  expect(await readProjectRecord(otherConfigDir)).toEqual({
    status: 'ok',
    record: { schema: 1, projectVersion: '9.0.0' },
    checksumMatch: true,
  });
});

it('records the version a skipped Storybook started from when a package.json it shares changes', async () => {
  const packageJsonPath = join(root, 'package.json');
  vol.writeFileSync(packageJsonPath, '{"devDependencies":{"storybook":"9.0.0"}}');
  const upgraded = project();
  upgraded.packageManager.packageJsonPaths = [packageJsonPath];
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
            packageJsonPaths: [packageJsonPath],
            getModulePackageJSON: () => ({ version: '8.6.0' }),
          }
        : upgraded.packageManager) as JsPackageManager
  );
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: [upgraded, unselected],
    selectedProjects: [upgraded],
    unreadConfigDirs: [unreadConfigDir],
  });
  vi.mocked(upgradeStorybookDependencies).mockImplementationOnce(async () => {
    vol.writeFileSync(packageJsonPath, '{"devDependencies":{"storybook":"9.1.22"}}');
  });

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.1.22' });
  expect(await readProjectRecord(unreadConfigDir)).toMatchObject({
    record: { schema: 1, projectVersion: '8.6.0' },
  });
  expect(await readProjectRecord(unselected.configDir)).toMatchObject({
    record: { schema: 1, projectVersion: '9.0.0' },
  });
});

it('writes nothing for a skipped Storybook whose package.json does not change', async () => {
  const ownPackageJson = join(root, 'apps', 'unselected', 'package.json');
  const unselected = {
    ...project(join(root, 'apps', 'unselected', '.storybook')),
    packageManager: {
      ...project().packageManager,
      packageJsonPaths: [ownPackageJson],
    },
  } as CollectProjectsSuccessResult;
  vol.mkdirSync(unselected.configDir, { recursive: true });
  vol.writeFileSync(ownPackageJson, '{"devDependencies":{"storybook":"9.0.0"}}');
  const upgraded = project();
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: [upgraded, unselected],
    selectedProjects: [upgraded],
    unreadConfigDirs: [],
  });

  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.1.22' });
  expect(await readProjectRecord(unselected.configDir)).toEqual({ status: 'missing' });
});

it('writes nothing in a dry run', async () => {
  writeRecord({ schema: 1, projectVersion: '9.0.0' });
  const before = vol.readFileSync(join(configDir, 'storybook.lock'), 'utf8');

  await runUpgrade({ dryRun: true });

  expect(vol.readFileSync(join(configDir, 'storybook.lock'), 'utf8')).toBe(before);
});

it('creates no file in a dry run of a project with no record', async () => {
  await runUpgrade({ dryRun: true });

  expect(await readRecord()).toEqual({ status: 'missing' });
});

it('records the version it started from before it changes package.json, so a cancelled prompt keeps it', async () => {
  let recordWhileUpdating: unknown;
  vi.mocked(upgradeStorybookDependencies).mockImplementationOnce(async () => {
    recordWhileUpdating = await readRecord();
  });

  await runUpgrade();

  expect(recordWhileUpdating).toEqual({ schema: 1, projectVersion: '9.0.0' });
  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '9.1.22' });
});
