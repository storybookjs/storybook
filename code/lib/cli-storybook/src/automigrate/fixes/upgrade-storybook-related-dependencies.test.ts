import { afterEach, describe, expect, it, vi } from 'vitest';

import { type JsPackageManager, getIncompatibleStorybookPackages } from 'storybook/internal/common';
import type { StorybookConfig } from 'storybook/internal/types';

import { checkFix } from '../helpers/fix-test-utils.ts';
import { upgradeStorybookRelatedDependencies } from './upgrade-storybook-related-dependencies.ts';

vi.mock('storybook/internal/common', { spy: true });

const check = async ({
  packageManager,
  main: mainConfig = {},
  storybookVersion = '9.0.0',
}: {
  packageManager: Partial<JsPackageManager>;
  main?: Partial<StorybookConfig> & Record<string, unknown>;
  storybookVersion?: string;
}) => {
  return checkFix(upgradeStorybookRelatedDependencies, {
    packageManager: packageManager as any,
    configDir: '',
    mainConfig: mainConfig as any,
    storybookVersion,
    storiesPaths: [],
  });
};

describe('upgrade-storybook-related-dependencies fix', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should detect storyshots registered in main.js', async () => {
    const analyzedPackages = [
      {
        packageName: '@chromatic-com/storybook',
        packageVersion: '1.2.9',
        availableUpgrade: '2.0.0',
        hasIncompatibleDependencies: false,
      },
      {
        packageName: '@storybook/jest',
        packageVersion: '0.2.3',
        availableUpgrade: '1.0.0',
        hasIncompatibleDependencies: false,
      },
      {
        packageName: '@storybook/addon-a11y',
        packageVersion: '7.0.0',
        availableUpgrade: '8.0.0',
        hasIncompatibleDependencies: true,
      },
      {
        packageName: 'storybook',
        packageVersion: '8.0.0',
        availableUpgrade: '8.0.0',
        hasIncompatibleDependencies: true,
      },
    ];
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue(analyzedPackages);

    const mockPackageManager = {
      getAllDependencies: () =>
        analyzedPackages.reduce(
          (acc, { packageName, packageVersion }) => {
            acc[packageName] = packageVersion;
            return acc;
          },
          {} as Record<string, string>
        ),
      latestVersion: async (pkgName: string) =>
        analyzedPackages.find((pkg) => pkg.packageName === pkgName)?.availableUpgrade || '',
      getInstalledVersion: async (pkgName: string) =>
        analyzedPackages.find((pkg) => pkg.packageName === pkgName)?.packageVersion || null,
      packageJsonPaths: ['package.json'],
    };

    await expect(
      check({
        packageManager: mockPackageManager,
      })
    ).resolves.toMatchInlineSnapshot(`
      {
        "upgradable": [
          {
            "afterVersion": "1.0.0",
            "beforeVersion": "0.2.3",
            "packageName": "@storybook/jest",
          },
          {
            "afterVersion": "8.0.0",
            "beforeVersion": "7.0.0",
            "packageName": "@storybook/addon-a11y",
          },
        ],
      }
    `);
  });

  it('keeps the major of a lockstep-scoped package whose siblings stay behind', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
      {
        packageName: '@nx/storybook',
        packageVersion: '22.7.5',
        hasIncompatibleDependencies: true,
      },
    ]);
    const latestVersion = vi.fn(async (_packageName: string, constraint?: string) =>
      constraint === '^22.7.5' ? '22.9.0' : '23.2.1'
    );

    const result = await check({
      packageManager: {
        getAllDependencies: () => ({ '@nx/storybook': '22.7.5', '@nx/web': '22.7.5' }),
        latestVersion,
        getInstalledVersion: async () => '22.7.5',
      },
    });

    expect(result).toEqual({
      upgradable: [
        { packageName: '@nx/storybook', beforeVersion: '22.7.5', afterVersion: '22.9.0' },
      ],
    });
  });

  it('upgrades a package across majors when its scope is not lockstep', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
      {
        packageName: '@chromatic-com/storybook',
        packageVersion: '3.2.7',
        hasIncompatibleDependencies: true,
      },
    ]);
    const latestVersion = vi.fn(async (_packageName: string, constraint?: string) =>
      constraint === '^3.2.7' ? '3.2.9' : '4.1.0'
    );

    const result = await check({
      packageManager: {
        getAllDependencies: () => ({
          '@chromatic-com/storybook': '3.2.7',
          '@chromatic-com/playwright': '0.10.0',
        }),
        latestVersion,
        getInstalledVersion: async () => '3.2.7',
      },
    });

    expect(result).toEqual({
      upgradable: [
        { packageName: '@chromatic-com/storybook', beforeVersion: '3.2.7', afterVersion: '4.1.0' },
      ],
    });
  });

  it.each([
    ['2.0.7', '<3.0.0', '2.0.8'],
    ['3.0.0-beta.1', undefined, '3.0.3'],
    ['3.0.0', undefined, '3.0.3'],
  ])(
    'caps msw-storybook-addon %s below its next major with constraint %s',
    async (beforeVersion, expectedConstraint, afterVersion) => {
      vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([]);
      const latestVersion = vi.fn(async (_packageName: string, constraint?: string) =>
        constraint === '<3.0.0' ? '2.0.8' : '3.0.3'
      );

      const result = await check({
        packageManager: {
          getAllDependencies: () => ({ 'msw-storybook-addon': beforeVersion }),
          latestVersion,
          getInstalledVersion: async () => beforeVersion,
        },
      });

      expect(latestVersion).toHaveBeenCalledWith('msw-storybook-addon', expectedConstraint);
      expect(result).toEqual({
        upgradable: [{ packageName: 'msw-storybook-addon', beforeVersion, afterVersion }],
      });
    }
  );

  it('upgrades other packages across majors next to a capped msw-storybook-addon', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([]);
    const latestVersion = vi.fn(async (packageName: string, constraint?: string) => {
      if (packageName === 'msw-storybook-addon') {
        return constraint === '<3.0.0' ? '2.0.7' : '3.0.3';
      }
      return '2.0.0';
    });

    const result = await check({
      packageManager: {
        getAllDependencies: () => ({
          'msw-storybook-addon': '2.0.7',
          '@example/storybook-addon': '1.0.0',
        }),
        latestVersion,
        getInstalledVersion: async (packageName: string) =>
          packageName === 'msw-storybook-addon' ? '2.0.7' : '1.0.0',
      },
    });

    expect(result).toEqual({
      upgradable: [
        { packageName: '@example/storybook-addon', beforeVersion: '1.0.0', afterVersion: '2.0.0' },
      ],
    });
  });

  it('upgrades a React Native package to its next tag during a Storybook prerelease', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
      {
        packageName: '@storybook/react-native',
        packageVersion: '10.6.2',
        hasIncompatibleDependencies: true,
      },
    ]);
    const latestVersion = vi.fn(async (packageName: string) =>
      packageName === '@storybook/react-native@next' ? '11.0.0-next.1' : '10.7.1'
    );

    const result = await check({
      storybookVersion: '11.0.0-beta.1',
      packageManager: {
        getAllDependencies: () => ({ '@storybook/react-native': '10.6.2' }),
        latestVersion,
        getInstalledVersion: async () => '10.6.2',
      },
    });

    expect(result).toEqual({
      upgradable: [
        {
          packageName: '@storybook/react-native',
          beforeVersion: '10.6.2',
          afterVersion: '11.0.0-next.1',
        },
      ],
    });
  });

  it('keeps the latest React Native version when it is newer than the next tag', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
      {
        packageName: '@storybook/react-native',
        packageVersion: '10.6.2',
        hasIncompatibleDependencies: true,
      },
    ]);
    const latestVersion = vi.fn(async (packageName: string) =>
      packageName === '@storybook/react-native@next' ? '11.0.0-next.5' : '11.0.1'
    );

    const result = await check({
      storybookVersion: '11.2.0-alpha.1',
      packageManager: {
        getAllDependencies: () => ({ '@storybook/react-native': '10.6.2' }),
        latestVersion,
        getInstalledVersion: async () => '10.6.2',
      },
    });

    expect(result).toEqual({
      upgradable: [
        {
          packageName: '@storybook/react-native',
          beforeVersion: '10.6.2',
          afterVersion: '11.0.1',
        },
      ],
    });
  });

  it('ignores the next tag when upgrading to a stable Storybook version', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
      {
        packageName: '@storybook/react-native',
        packageVersion: '10.6.2',
        hasIncompatibleDependencies: true,
      },
    ]);
    const latestVersion = vi.fn(async (packageName: string) =>
      packageName === '@storybook/react-native@next' ? '11.0.0-next.1' : '10.7.1'
    );

    const result = await check({
      storybookVersion: '11.0.0',
      packageManager: {
        getAllDependencies: () => ({ '@storybook/react-native': '10.6.2' }),
        latestVersion,
        getInstalledVersion: async () => '10.6.2',
      },
    });

    expect(latestVersion).toHaveBeenCalledWith('@storybook/react-native', undefined);
    expect(latestVersion).not.toHaveBeenCalledWith('@storybook/react-native@next');
    expect(result).toEqual({
      upgradable: [
        {
          packageName: '@storybook/react-native',
          beforeVersion: '10.6.2',
          afterVersion: '10.7.1',
        },
      ],
    });
  });

  it('uses the installed version of a community package on a stable upgrade', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([]);
    const latestVersion = vi.fn(async () => '2.3.0');

    const result = await check({
      storybookVersion: '11.0.0',
      packageManager: {
        getAllDependencies: () => ({ 'storybook-addon-x': '^2.0.0' }),
        latestVersion,
        getInstalledVersion: async () => null,
      },
    });

    expect(latestVersion).toHaveBeenCalledWith('storybook-addon-x', undefined);
    expect(latestVersion).not.toHaveBeenCalledWith('storybook-addon-x@next');
    expect(result).toBeNull();
  });

  it('keeps a community package on its latest tag during a Storybook prerelease', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([]);
    const latestVersion = vi.fn(async (packageName: string) =>
      packageName === 'storybook-addon-x@next' ? '3.0.0-alpha.0' : '2.0.0'
    );

    const result = await check({
      storybookVersion: '11.0.0-beta.1',
      packageManager: {
        getAllDependencies: () => ({ 'storybook-addon-x': '1.0.0' }),
        latestVersion,
        getInstalledVersion: async () => '1.0.0',
      },
    });

    expect(latestVersion).toHaveBeenCalledWith('storybook-addon-x', undefined);
    expect(latestVersion).not.toHaveBeenCalledWith('storybook-addon-x@next');
    expect(result).toEqual({
      upgradable: [
        {
          packageName: 'storybook-addon-x',
          beforeVersion: '1.0.0',
          afterVersion: '2.0.0',
        },
      ],
    });
  });

  it('compares a community package against its installed version when the declaration is newer', async () => {
    vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([]);
    const latestVersion = vi.fn(async () => '2.6.0');

    const result = await check({
      storybookVersion: '11.0.0',
      packageManager: {
        getAllDependencies: () => ({ 'storybook-addon-x': '^2.5.0' }),
        latestVersion,
        getInstalledVersion: async () => '1.0.0',
      },
    });

    expect(result).toEqual({
      upgradable: [
        {
          packageName: 'storybook-addon-x',
          beforeVersion: '1.0.0',
          afterVersion: '2.6.0',
        },
      ],
    });
  });
});
