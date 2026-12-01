import { beforeEach, describe, expect, test, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';

import { deprecatedPackages } from '../doctor/deprecatedPackages.ts';
import { removedPackageBlockers } from './block-removed-packages.ts';
import type { AutoblockOptions, BlockerMessage } from './types.ts';

const storybookVersion = vi.hoisted(() => ({ value: '11.0.0' }));

vi.mock('storybook/internal/common', async (importOriginal) => ({
  ...(await importOriginal<typeof import('storybook/internal/common')>()),
  versions: {
    get storybook() {
      return storybookVersion.value;
    },
  },
}));

const mockPackageManager = {
  isDependencyInstalled: vi.fn(),
  getInstalledVersion: vi.fn(),
};

const createOptions = (): AutoblockOptions => ({
  packageManager: mockPackageManager as unknown as JsPackageManager,
  mainConfig: { stories: [] },
  mainConfigPath: '',
  configDir: '',
  storiesPaths: [],
});

const blockerFor = async (id: string) => {
  const modules = await Promise.all(removedPackageBlockers());
  return modules.map((module) => module.blocker).find((blocker) => blocker.id === id);
};

beforeEach(() => {
  vi.clearAllMocks();
  storybookVersion.value = '11.0.0';
  mockPackageManager.isDependencyInstalled.mockReturnValue(false);
  mockPackageManager.getInstalledVersion.mockResolvedValue(null);
});

describe('testRunner blocker', () => {
  test('blocks when package.json lists the test runner, even if no installation is found', async () => {
    mockPackageManager.isDependencyInstalled.mockImplementation(
      (name: string) => name === '@storybook/test-runner'
    );

    expect(await (await blockerFor('testRunner'))?.check(createOptions())).toBe(true);
  });

  test('blocks when the test runner is installed without being listed', async () => {
    mockPackageManager.getInstalledVersion.mockImplementation(async (name: string) =>
      name === '@storybook/test-runner' ? '0.24.0' : null
    );

    expect(await (await blockerFor('testRunner'))?.check(createOptions())).toBe(true);
  });

  test('does not block when the test runner is neither listed nor installed', async () => {
    expect(await (await blockerFor('testRunner'))?.check(createOptions())).toBe(false);
  });

  test('does not exist when upgrading to Storybook 10', async () => {
    storybookVersion.value = '10.6.0';

    expect(await blockerFor('testRunner')).toBeUndefined();
  });

  test('logs both ways forward with the MIGRATION.md anchor', async () => {
    const log = (await blockerFor('testRunner'))!.log(true) as BlockerMessage;

    expect(log.title).toBe('Test runner: support removed');
    expect(log.message).toContain('Replace it with the Vitest addon');
    expect(log.message).toContain('Keep using Storybook 10');
    expect(log.link).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#test-runner-support-removed'
    );
  });
});

describe('createReactApp blocker', () => {
  test('blocks when @storybook/preset-create-react-app is installed', async () => {
    mockPackageManager.getInstalledVersion.mockImplementation(async (name: string) =>
      name === '@storybook/preset-create-react-app' ? '9.0.0' : null
    );

    expect(await (await blockerFor('createReactApp'))?.check(createOptions())).toBe(true);
  });

  test('does not block when the preset is not installed', async () => {
    expect(await (await blockerFor('createReactApp'))?.check(createOptions())).toBe(false);
  });

  test('logs the migration guidance with the MIGRATION.md anchor', async () => {
    const log = (await blockerFor('createReactApp'))!.log(true) as BlockerMessage;

    expect(log.title).toBe('Create React App: support removed');
    expect(log.message).toContain('Migrate your project to, e.g., Vite');
    expect(log.link).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#create-react-app-support-removed'
    );
  });
});

// Captain's ask: a future removal is one table entry. The @storybook/nextjs entry removes in 12.
describe('a removal that only exists in the table', () => {
  test('@storybook/nextjs blocks from Storybook 12 with no code beyond its table entry', async () => {
    expect(
      deprecatedPackages.find((entry) => entry.deprecations.includes('@storybook/nextjs'))
    ).toMatchObject({ removalVersion: '12.0.0' });
    mockPackageManager.isDependencyInstalled.mockImplementation(
      (name: string) => name === '@storybook/nextjs'
    );

    expect(await blockerFor('nextjs')).toBeUndefined();

    storybookVersion.value = '12.0.0';
    expect(await (await blockerFor('nextjs'))?.check(createOptions())).toBe(true);
  });
});
