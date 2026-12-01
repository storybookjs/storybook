import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';

import type { AnalysedPackage } from './getIncompatibleStorybookPackages.ts';
import {
  checkPackageCompatibility,
  getIncompatiblePackagesSummary,
  getIncompatibleStorybookPackages,
} from './getIncompatibleStorybookPackages.ts';

vi.mock('picocolors', async (importOriginal) => {
  const { default: actual } = await importOriginal<{ default: typeof import('picocolors') }>();
  return {
    default: {
      ...actual,
      yellow: (str: string) => str,
      cyan: (str: string) => str,
      bold: (str: string) => str,
    },
  };
});

const packageManagerMock = {
  getAllDependencies: vi.fn(),
  latestVersion: vi.fn(),
  getModulePackageJSON: vi.fn(),
} as Partial<JsPackageManager> as JsPackageManager;

describe('checkPackageCompatibility', () => {
  beforeEach(() => {
    vi.mocked(packageManagerMock.getAllDependencies).mockReturnValue({});
    vi.mocked(packageManagerMock.latestVersion).mockResolvedValue('9.0.0');
    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValue({ version: '9.0.0' });
  });

  it('returns that a package is incompatible', async () => {
    const packageName = 'my-storybook-package';
    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValueOnce({
      name: packageName,
      version: '1.0.0',
      dependencies: {
        storybook: '8.0.0',
      },
    });
    const result = await checkPackageCompatibility(packageName, {
      currentStorybookVersion: '9.0.0',
      packageManager: packageManagerMock as JsPackageManager,
    });
    expect(result).toEqual(
      expect.objectContaining({
        packageName: 'my-storybook-package',
        packageVersion: '1.0.0',
        hasIncompatibleDependencies: true,
      })
    );
  });

  it('returns that a package is compatible', async () => {
    const packageName = 'my-storybook-package';
    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValueOnce({
      name: packageName,
      version: '1.0.0',
      dependencies: {
        'storybook/internal/common': '9.0.0',
      },
    });
    const result = await checkPackageCompatibility(packageName, {
      currentStorybookVersion: '9.0.0',
      packageManager: packageManagerMock as JsPackageManager,
    });
    expect(result).toEqual(
      expect.objectContaining({
        packageName: 'my-storybook-package',
        packageVersion: '1.0.0',
        hasIncompatibleDependencies: false,
      })
    );
  });

  it.each([
    ['ignores a 0.x range', '^0.4.0', '11.0.0', false],
    [
      'flags a range whose canary part comes first',
      '^0.0.0-0 || ^10.0.0 || ^10.3.0-0',
      '11.0.0-beta.3',
      true,
    ],
    ['accepts a range with a canary part', '^0.0.0-0 || ^10.6.0-0 || ^11.0.0-0', '11.0.0', false],
    [
      'accepts a canary through the canary part',
      '^0.0.0-0 || ^10.0.0',
      '0.0.0-pr-1-sha-abc',
      false,
    ],
    [
      'accepts a prerelease of a minor the range does not list',
      '^0.0.0-0 || ^10.1.0-0 || ^11.0.0-0',
      '11.1.0-alpha.1',
      false,
    ],
    ['accepts a prerelease within a plain range', '^10.0.0', '10.7.0-alpha.1', false],
  ])('%s', async (_, range, currentStorybookVersion, hasIncompatibleDependencies) => {
    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValueOnce({
      name: 'my-storybook-package',
      version: '1.0.0',
      peerDependencies: { storybook: range },
    });
    const result = await checkPackageCompatibility('my-storybook-package', {
      currentStorybookVersion,
      packageManager: packageManagerMock as JsPackageManager,
    });
    expect(result.hasIncompatibleDependencies).toBe(hasIncompatibleDependencies);
  });

  it('returns that a package is incompatible and because it is core, can be upgraded', async () => {
    const packageName = '@storybook/addon-docs';

    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValueOnce({
      name: packageName,
      version: '8.0.0',
      dependencies: {
        storybook: '8.0.0',
      },
    });

    const result = await checkPackageCompatibility(packageName, {
      currentStorybookVersion: '9.0.0',
      packageManager: packageManagerMock,
    });

    expect(result).toEqual(
      expect.objectContaining({
        packageName: '@storybook/addon-docs',
        packageVersion: '8.0.0',
        hasIncompatibleDependencies: true,
        availableUpdate: '9.0.0',
      })
    );
  });

  it('returns that an addon is incompatible because it uses legacy consolidated packages', async () => {
    const packageName = '@storybook/addon-designs';

    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValueOnce({
      name: packageName,
      version: '8.0.0',
      dependencies: {
        '@storybook/core-common': '8.0.0',
      },
    });

    const result = await checkPackageCompatibility(packageName, {
      currentStorybookVersion: '9.0.0',
      packageManager: packageManagerMock,
    });

    expect(result).toEqual(
      expect.objectContaining({
        packageName: '@storybook/addon-designs',
        packageVersion: '8.0.0',
        hasIncompatibleDependencies: true,
      })
    );
  });
});

describe('getIncompatibleStorybookPackages', () => {
  beforeEach(() => {
    vi.mocked(packageManagerMock.getAllDependencies).mockReturnValue({});
    vi.mocked(packageManagerMock.latestVersion).mockResolvedValue('9.0.0');
    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValue({ version: '9.0.0' });
  });

  it('succeeds if only core storybook packages used', async () => {
    vi.mocked(packageManagerMock.getAllDependencies).mockReturnValueOnce({
      storybook: '9.0.0',
    });

    const result = await getIncompatibleStorybookPackages({
      currentStorybookVersion: '9.0.0',
      packageManager: packageManagerMock as JsPackageManager,
    });

    expect(result).toHaveLength(0);
  });

  it('returns an array of incompatible packages', async () => {
    // Mock a non-core storybook package that would be found
    vi.mocked(packageManagerMock.getAllDependencies).mockReturnValueOnce({
      'react-storybook-addon': '1.0.0',
    });

    vi.mocked(packageManagerMock.getModulePackageJSON).mockResolvedValueOnce({
      name: 'react-storybook-addon',
      version: '1.0.0',
      dependencies: {
        storybook: '8.0.0',
      },
    });

    const result = await getIncompatibleStorybookPackages({
      currentStorybookVersion: '9.0.0',
      packageManager: packageManagerMock as JsPackageManager,
    });

    expect(result).toEqual([
      expect.objectContaining({
        packageName: 'react-storybook-addon',
        hasIncompatibleDependencies: true,
      }),
    ]);
  });
});

describe('getIncompatiblePackagesSummary', () => {
  // necessary for windows and unix output to match in the assertions
  const normalizeLineBreaks = (str: string) => str.replace(/\r\n|\r|\n/g, '\n').trim();

  it('generates a summary message for incompatible packages', () => {
    const analysedPackages: AnalysedPackage[] = [
      {
        packageName: 'storybook-react',
        packageVersion: '1.0.0',
        hasIncompatibleDependencies: true,
      },
      {
        packageName: '@storybook/addon-docs',
        packageVersion: '8.0.0',
        hasIncompatibleDependencies: true,
        availableUpdate: '9.0.0',
      },
    ];
    const summary = getIncompatiblePackagesSummary(analysedPackages, '9.0.0');

    expect(normalizeLineBreaks(summary)).toMatchInlineSnapshot(`
      "You are currently using Storybook 9.0.0 but you have packages which are incompatible with it:

      - storybook-react@1.0.0
      - @storybook/addon-docs@8.0.0 (9.0.0 available!)
      
      Please consider updating your packages or contacting the maintainers for compatibility details.

      For more details on compatibility guidance, see:
      https://github.com/storybookjs/storybook/issues/36283"
    `);
  });
});

describe('@storybook/test-runner on Storybook 11', () => {
  const analyse = async (testRunnerVersion: string, storybookVersion: string) => {
    const packageManager = {
      getAllDependencies: vi.fn().mockReturnValue({
        storybook: `^${storybookVersion}`,
        '@storybook/test-runner': testRunnerVersion,
      }),
      getModulePackageJSON: vi.fn().mockResolvedValue({
        name: '@storybook/test-runner',
        version: testRunnerVersion,
        // Peer range as published by @storybook/test-runner@0.24.5 (npm view), which includes 11
        peerDependencies: {
          storybook:
            '^0.0.0-0 || ^10.0.0 || ^10.0.0-0 || ^10.1.0-0 || ^10.2.0-0 || ^10.3.0-0 || ^10.4.0-0 || ^10.5.0-0 || ^10.6.0-0 || ^11.0.0-0',
        },
      }),
    } as Partial<JsPackageManager> as JsPackageManager;
    return getIncompatibleStorybookPackages({
      currentStorybookVersion: storybookVersion,
      packageManager,
    });
  };

  it('flags the test runner even when its peer range includes Storybook 11', async () => {
    const result = await analyse('0.24.5', '11.0.0-rc.3');
    expect(result).toEqual([
      expect.objectContaining({
        packageName: '@storybook/test-runner',
        packageVersion: '0.24.5',
        hasIncompatibleDependencies: true,
      }),
    ]);
    expect(getIncompatiblePackagesSummary(result, '11.0.0-rc.3')).toContain(
      '@storybook/test-runner@0.24.5'
    );
  });

  it('tells users the test runner support was removed instead of asking them to update it', async () => {
    const summary = getIncompatiblePackagesSummary(
      await analyse('0.24.5', '11.0.0-rc.3'),
      '11.0.0-rc.3'
    );
    expect(summary).toContain('@storybook/test-runner is incompatible with Storybook 11+.');
    expect(summary).toContain('@storybook/addon-vitest');
    expect(summary).toContain(
      'https://storybook.js.org/docs/writing-tests/integrations/vitest-addon/migration-guide'
    );
    expect(summary).toContain('Keep using Storybook 10 with the test runner');
    expect(summary).not.toContain('Please consider updating your packages');
  });

  it('keeps the generic advice for another incompatible package listed beside the test runner', () => {
    const summary = getIncompatiblePackagesSummary(
      [
        {
          packageName: '@storybook/test-runner',
          packageVersion: '0.24.5',
          hasIncompatibleDependencies: true,
        },
        {
          packageName: 'storybook-addon-test-codegen',
          packageVersion: '3.0.4',
          hasIncompatibleDependencies: true,
          packageStorybookVersion: '^10.0.0',
        },
      ],
      '11.0.0-rc.3'
    );
    expect(summary).toContain('@storybook/addon-vitest');
    expect(summary).toContain('Please consider updating your packages');
  });

  it('does not flag the test runner on Storybook 10', async () => {
    const result = await analyse('0.24.5', '10.6.0');
    expect(result[0].hasIncompatibleDependencies).toBe(false);
  });
});
