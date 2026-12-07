// Real temp directories, as in upgrade.dry-run.test.ts: the record writer replaces storybook.lock
// through a temporary file and a rename, and this test reads the result back from disk.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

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

vi.mock('storybook/internal/cli', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('./automigrate/multi-project.ts', { spy: true });
vi.mock('./doctor/index.ts', { spy: true });
vi.mock('./postinstallAddon.ts', { spy: true });
vi.mock('./util.ts', { spy: true });

let root: string;
let configDir: string;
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
  upgrade({ skipCheck: true, yes: true, force: false, disableTelemetry: false, ...options });

const writeRecord = (record: object) =>
  writeFileSync(join(configDir, 'storybook.lock'), JSON.stringify(record));

const readRecord = async () => {
  const result = await readProjectRecord(configDir);
  return result.status === 'ok' ? result.record : result;
};

const upgradeEvent = () => vi.mocked(telemetry).mock.calls.find(([type]) => type === 'upgrade');

beforeEach(() => {
  vi.clearAllMocks();
  root = mkdtempSync(join(tmpdir(), 'sb-upgrade-record-'));
  configDir = join(root, '.storybook');
  mkdirSync(configDir);
  installDependencies = async () => {};
  const projects = [project()];
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: projects,
    selectedProjects: projects,
    unreadProjects: 0,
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
  rmSync(root, { recursive: true, force: true });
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
    expect.objectContaining({ knownVersion: '10.3.0', checksumMatch: false }),
    { configDir },
  ]);
});

it('reports a matching checksum for a record that a Storybook command wrote', async () => {
  await updateProjectRecord(configDir, { projectVersion: '10.3.0' });

  await runUpgrade();

  expect(upgradeEvent()?.[1]).toMatchObject({ knownVersion: '10.3.0', checksumMatch: true });
});

it('records the new version in a project with no record', async () => {
  await runUpgrade();

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '11.0.0' });
  expect(upgradeEvent()?.[1]).toMatchObject({ knownVersion: undefined, checksumMatch: undefined });
});

it('keeps a known version when an automigration fails', async () => {
  writeRecord({ schema: 1, projectVersion: '10.3.0' });
  const before = readFileSync(join(configDir, 'storybook.lock'), 'utf8');
  automigrationsEndWith({ 'some-fix': FixStatus.FAILED });

  await expect(runUpgrade()).rejects.toThrow('Some automigrations failed');

  expect(readFileSync(join(configDir, 'storybook.lock'), 'utf8')).toBe(before);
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
  mkdirSync(otherConfigDir, { recursive: true });
  const projects = [project(), project(otherConfigDir)];
  vi.spyOn(JsPackageManagerFactory, 'getPackageManager').mockReturnValue(
    projects[0].packageManager
  );
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: projects,
    selectedProjects: projects,
    unreadProjects: 0,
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

it('keeps a known version when the automigrations are skipped', async () => {
  writeRecord({ schema: 1, projectVersion: '10.3.0' });
  const before = readFileSync(join(configDir, 'storybook.lock'), 'utf8');

  await runUpgrade({ skipAutomigrations: true });

  expect(runAutomigrations).not.toHaveBeenCalled();
  expect(readFileSync(join(configDir, 'storybook.lock'), 'utf8')).toBe(before);
});

it('records the version it started from when the automigrations are skipped in a project with no record', async () => {
  await runUpgrade({ skipAutomigrations: true });

  expect(await readRecord()).toEqual({ schema: 1, projectVersion: '10.3.0' });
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
