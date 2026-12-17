import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readKnownVersion, updateProjectRecord } from 'storybook/internal/common';
import { telemetry } from 'storybook/internal/telemetry';

import { autoblock } from './autoblock/index';
import { getStorybookData } from './automigrate/helpers/mainConfigFile';
import { automigrate } from './automigrate/index';
import { FixStatus } from './automigrate/types';
import { doUpgrade } from './upgrade';

const { BEFORE, CURRENT, installDependencies } = vi.hoisted(() => ({
  BEFORE: '8.5.0',
  CURRENT: '8.6.20',
  installDependencies: vi.fn(async () => {}),
}));

vi.mock('storybook/internal/telemetry', () => ({ telemetry: vi.fn(async () => {}) }));
vi.mock('storybook/internal/cli', () => ({ hasStorybookDependencies: async () => true }));
vi.mock('./autoblock/index', () => ({ autoblock: vi.fn(async () => null) }));
vi.mock('./automigrate/index', () => ({ automigrate: vi.fn() }));
vi.mock('./automigrate/helpers/mainConfigFile', () => ({ getStorybookData: vi.fn() }));
vi.mock('cross-spawn', () => ({ sync: () => ({ output: [] }) }));
vi.mock('storybook/internal/common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('storybook/internal/common')>();
  return {
    ...actual,
    readKnownVersion: vi.fn(),
    updateProjectRecord: vi.fn(async () => true),
    JsPackageManagerFactory: {
      getPackageManager: () => ({
        type: 'yarn2',
        findInstallations: async () => ({
          dependencies: { storybook: [{ version: BEFORE }] },
        }),
        latestVersion: async () => CURRENT,
        addDependencies: async () => {},
        installDependencies,
      }),
    },
    versions: { ...actual.versions, storybook: CURRENT },
  };
});

const upgrade = (options: { dryRun?: boolean; skipCheck?: boolean } = {}) =>
  doUpgrade({
    skipCheck: false,
    dryRun: false,
    yes: true,
    force: false,
    disableTelemetry: false,
    ...options,
  });

const recordedVersions = () =>
  vi.mocked(updateProjectRecord).mock.calls.map(([dir, patch]) => [dir, patch.projectVersion]);

beforeEach(() => {
  vi.mocked(getStorybookData).mockResolvedValue({
    configDir: '.storybook',
    mainConfig: {},
    mainConfigPath: '.storybook/main.ts',
    previewConfigPath: undefined,
    packageJson: { devDependencies: { storybook: `^${BEFORE}` } },
  } as any);
  vi.mocked(readKnownVersion).mockResolvedValue({});
  vi.mocked(automigrate).mockResolvedValue({
    fixResults: { 'some-fix': FixStatus.SUCCEEDED },
  } as any);
  vi.mocked(autoblock).mockResolvedValue(null);
});

describe('upgrade and storybook.lock', () => {
  it('records the version it starts from, then the new version after the automigrations', async () => {
    await upgrade();

    expect(recordedVersions()).toEqual([
      ['.storybook', BEFORE],
      ['.storybook', CURRENT],
    ]);
    // The start version is written before package.json changes.
    expect(vi.mocked(updateProjectRecord).mock.invocationCallOrder[0]).toBeLessThan(
      installDependencies.mock.invocationCallOrder[0]
    );
  });

  it('writes only the new version when the record knows a version', async () => {
    vi.mocked(readKnownVersion).mockResolvedValue({
      knownVersion: '8.4.0',
      knownVersionSource: 'projectVersion',
      checksumMatch: true,
    });

    await upgrade();

    expect(recordedVersions()).toEqual([['.storybook', CURRENT]]);
  });

  it.each([FixStatus.FAILED, FixStatus.CHECK_FAILED])(
    'keeps the start version when an automigration ends with %s',
    async (status) => {
      vi.mocked(automigrate).mockResolvedValue({ fixResults: { 'some-fix': status } } as any);

      await upgrade();

      expect(recordedVersions()).toEqual([['.storybook', BEFORE]]);
    }
  );

  it('counts a fix that the user skipped, and a skipped check, as success', async () => {
    vi.mocked(automigrate).mockResolvedValue({
      fixResults: { 'some-fix': FixStatus.MANUAL_SKIPPED },
    } as any);
    await upgrade();
    vi.mocked(updateProjectRecord).mockClear();

    await upgrade({ skipCheck: true });

    expect(recordedVersions()).toEqual([
      ['.storybook', BEFORE],
      ['.storybook', CURRENT],
    ]);
  });

  it('writes nothing in a dry run', async () => {
    await upgrade({ dryRun: true });

    expect(updateProjectRecord).not.toHaveBeenCalled();
  });

  it('writes nothing when a blocker stops the upgrade', async () => {
    vi.mocked(autoblock).mockResolvedValue('dependencies-versions' as any);

    await upgrade();

    expect(updateProjectRecord).not.toHaveBeenCalled();
  });

  it('writes nothing without a main config', async () => {
    vi.mocked(getStorybookData).mockResolvedValue({
      configDir: '.storybook',
      mainConfig: false,
      mainConfigPath: undefined,
      packageJson: {},
    } as any);

    await upgrade({ skipCheck: true });

    expect(updateProjectRecord).not.toHaveBeenCalled();
  });

  it('sends the record it started from, and the config dir, with the upgrade event', async () => {
    vi.mocked(readKnownVersion).mockResolvedValue({
      knownVersion: '8.4.0',
      knownVersionSource: 'firstSeen',
      checksumMatch: false,
    });

    await upgrade();

    expect(telemetry).toHaveBeenCalledWith(
      'upgrade',
      expect.objectContaining({
        beforeVersion: BEFORE,
        afterVersion: CURRENT,
        knownVersion: '8.4.0',
        knownVersionSource: 'firstSeen',
        checksumMatch: false,
      }),
      { configDir: '.storybook' }
    );
  });
});
