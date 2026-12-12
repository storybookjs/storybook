import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type * as sbcc from 'storybook/internal/common';
import {
  HandledError,
  type JsPackageManager,
  PackageManagerName,
  versions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import {
  UpgradeStorybookUnknownCurrentVersionError,
  YarnPnpNotSupportedError,
} from 'storybook/internal/server-errors';

import { getStorybookData as sourceGetStorybookData } from '../../../core/src/cli/getStorybookData.ts';
import { getStorybookData } from './automigrate/helpers/mainConfigFile.ts';
import { type Fix, FixStatus } from './automigrate/types.ts';
import type { UpgradeOptions } from './upgrade.ts';
import {
  checkVersionConsistency,
  getStorybookVersion,
  logUpgradeResults,
  withNpmForceFallback,
} from './upgrade.ts';
import {
  type CollectProjectsErrorResult,
  collectProjects,
  generateUpgradeSpecs,
  isSuccessResult,
} from './util.ts';

const findInstallationsMock =
  vi.fn<(arg: string[]) => Promise<sbcc.InstallationMetadata | undefined>>();
const getInstalledVersionMock = vi.fn<(arg: string) => Promise<string | undefined>>();
const { getStorybookDataMock } = vi.hoisted(() => ({
  getStorybookDataMock: vi.fn(),
}));
const spawnSyncMock = vi.hoisted(() => vi.fn());
// Mutable holder so tests can control the mocked manager's detected type (defaults to undefined).
const managerTypeHolder = vi.hoisted(() => ({ type: undefined as string | undefined }));
const getPackageManagerMock = vi.hoisted(() => vi.fn());
vi.mock('cross-spawn', () => ({ sync: spawnSyncMock }));

// Mirrors every logger.warn call (deduped emissions included) so tests can assert on emissions
// from the real source chain, which loads copies of node-logger that process-level spies cannot
// reach. Delegates to the actual logger so once() dedupe and output behavior stay intact.
const { loggerWarnSpy } = vi.hoisted(() => ({ loggerWarnSpy: vi.fn() }));
vi.mock(import('storybook/internal/node-logger'), async (importOriginal) => {
  const actual = await importOriginal();
  const originalWarn = actual.logger.warn.bind(actual.logger);
  actual.logger.warn = (...args) => {
    loggerWarnSpy(...args);
    return originalWarn(...args);
  };
  return actual;
});

// Project collection evaluates a real main.js through core's source, so it needs the real
// importModule instead of the stub from vitest-setup.ts.
vi.unmock('../../../core/src/shared/utils/module.ts');
vi.mock('storybook/internal/telemetry');
vi.mock('./autoblock/index.ts', () => ({
  autoblock: vi.fn(async () => null),
}));
vi.mock('./automigrate/helpers/mainConfigFile.ts', () => ({
  getStorybookData: getStorybookDataMock,
}));
vi.mock(import('storybook/internal/common'), async (importOriginal) => {
  const originalModule = await importOriginal();
  return {
    ...originalModule,
    JsPackageManagerFactory: Object.assign(originalModule.JsPackageManagerFactory, {
      getPackageManager: getPackageManagerMock,
    }),
    versions: Object.keys(originalModule.versions).reduce(
      (acc, key) => {
        acc[key] = '9.0.0';
        return acc;
      },
      {} as Record<string, string>
    ) as typeof originalModule.versions,
  };
});

beforeEach(() => {
  getPackageManagerMock.mockImplementation(({ force }: { force?: PackageManagerName } = {}) => ({
    type: force ?? managerTypeHolder.type,
    findInstallations: findInstallationsMock,
    getInstalledVersion: getInstalledVersionMock,
    latestVersion: async () => '8.0.0',
    getAllDependencies: () => ({ storybook: '8.0.0' }),
    getModulePackageJSON: async () => ({ version: '9.0.0' }),
  }));
});

describe.each([
  ['│ │ │ ├── @babel/code-frame@7.10.3 deduped', null],
  ['├─┬ @storybook/preset-scss@3.1.2', { package: '@storybook/preset-scss', version: '3.1.2' }],
  ['│ ├─┬ @storybook/node-logger@5.3.19', { package: '@storybook/node-logger', version: '5.3.19' }],
  [
    'npm ERR! peer dep missing: @storybook/react@>=5.2, required by @storybook/preset-scss@3.1.2',
    null,
  ],
])('getStorybookVersion', (input, output) => {
  it(`${input}`, () => {
    expect(getStorybookVersion(input)).toEqual(output);
  });
});

describe('checkVersionConsistency', () => {
  it("no longer prints deprecation warnings: the doctor's deprecatedPackages table owns them", () => {
    spawnSyncMock.mockReturnValueOnce({
      output: [null, 'my-project@1.0.0 /path/to/project\n├── @storybook/nextjs@11.0.0\n', null],
    });
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    expect(() => checkVersionConsistency()).not.toThrow();

    // Deprecations are surfaced once, by the doctor, from its single table; the upgrade path
    // must not repeat them.
    expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('deprecated'));
    expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('MIGRATION.md'));
  });
});

describe('logUpgradeResults', () => {
  it('links only the executed automigrations that have a link', () => {
    const log = vi.spyOn(logger, 'log').mockImplementation(() => {});
    const step = vi.spyOn(logger, 'step').mockImplementation(() => {});
    onTestFinished(() => {
      log.mockRestore();
      step.mockRestore();
    });
    const fixes = [
      { id: 'without-link' },
      { id: 'with-link', link: 'https://storybook.js.org/docs/with-link' },
    ] as Fix[];

    logUpgradeResults(
      {
        '.storybook': {
          automigrationStatuses: Object.fromEntries(
            fixes.map((fix) => [fix.id, FixStatus.SUCCEEDED])
          ),
          automigrationErrors: {},
          fileFailures: [],
        },
      },
      fixes.map((fix) => ({ fix, reports: [] })),
      {}
    );

    const output = log.mock.calls.flat().join('\n');
    expect(output).toContain('with-link: https://storybook.js.org/docs/with-link');
    expect(output).not.toContain('without-link');
    expect(output).not.toContain('undefined');
  });
});

describe('toUpgradedDependencies', () => {
  let mockPackageManager: JsPackageManager;

  beforeEach(() => {
    mockPackageManager = {
      latestVersion: vi.fn(),
    } as unknown as JsPackageManager;

    vi.mocked(mockPackageManager.latestVersion).mockImplementation(async (packageName: string) => {
      if (packageName === '@storybook/addon-designs@next') {
        return '9.0.0-beta.1';
      }
      if (packageName === '@storybook/addon-designs') {
        return '8.0.0';
      }
      if (packageName === '@chromatic-com/storybook@next') {
        return '4.0.0';
      }
      if (packageName === '@chromatic-com/storybook') {
        return '3.0.0';
      }

      return '9.0.0';
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('core storybook packages', () => {
    it('should upgrade Storybook core dependencies respecting the version modifier of the dependency to upgrade', async () => {
      const deps = {
        '@storybook/react': '8.0.0',
        '@storybook/vue3': '~8.0.0',
        '@storybook/svelte': '^8.0.0',
        '@storybook/angular': '>=8.0.0',
        // in this case, it uses the first modifier of the first version defined
        '@storybook/html': '>8.0.0 || ^0.0.0-pr.0',
        // invalid cases become fixed version
        '@storybook/web-components': '*',
        '@storybook/react-vite': 'workspace:*',
        react: '18.0.0',
      };

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: false,
        isCLIOutdated: false,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
        isCLIExactLatest: false,
      });

      expect(result).toEqual([
        '@storybook/react@9.0.0',
        '@storybook/vue3@~9.0.0',
        '@storybook/svelte@^9.0.0',
        '@storybook/angular@>=9.0.0',
        '@storybook/html@>9.0.0',
        '@storybook/web-components@9.0.0',
        '@storybook/react-vite@9.0.0',
      ]);
    });

    it('should not add ^ for outdated CLI versions', async () => {
      const deps = {
        '@storybook/react': '^8.0.0',
      };

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: false,
        isCLIOutdated: true,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
        isCLIExactLatest: false,
      });

      expect(result).toEqual(['@storybook/react@9.0.0']);
    });

    it('should not add ^ for canary versions', async () => {
      const deps = {
        '@storybook/react': '^8.0.0',
      };

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: true,
        isCLIOutdated: false,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
        isCLIExactLatest: false,
      });

      expect(result).toEqual(['@storybook/react@9.0.0']);
    });

    it('should use pkg.pr.new specs for monorepo packages when invoked from a preview URL', async () => {
      const deps = {
        '@storybook/react': '^8.0.0',
        '@storybook/vue3': '~8.0.0',
      };

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: false,
        isCLIOutdated: false,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
        isCLIExactLatest: false,
        storybookVersionSpecifier: 'https://pkg.pr.new/storybook@abc123',
      });

      expect(result).toEqual([
        '@storybook/react@https://pkg.pr.new/@storybook/react@abc123',
        '@storybook/vue3@https://pkg.pr.new/@storybook/vue3@abc123',
      ]);
    });

    it('should use repo-scoped pkg.pr.new specs from the published canary URL', async () => {
      const deps = {
        '@storybook/react': '^8.0.0',
        storybook: '^8.0.0',
      };

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: true,
        isCLIOutdated: false,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
        isCLIExactLatest: false,
        storybookVersionSpecifier: 'https://pkg.pr.new/storybookjs/storybook/storybook@deadbeef',
      });

      expect(result).toEqual([
        '@storybook/react@https://pkg.pr.new/storybookjs/storybook/@storybook/react@deadbeef',
        'storybook@https://pkg.pr.new/storybookjs/storybook/storybook@deadbeef',
      ]);
    });

    it('should keep an older alpha exact and add carets for the latest alpha', async () => {
      const deps = {
        '@storybook/react': '^8.0.0',
        '@storybook/addon-mcp': '^8.0.0',
      };
      const reactVersion = versions['@storybook/react'];
      const mcpVersion = versions['@storybook/addon-mcp'];
      versions['@storybook/react'] = '11.0.0-alpha.5';
      versions['@storybook/addon-mcp'] = '11.0.0-alpha.5';

      try {
        const config = {
          packageManager: mockPackageManager,
          isCanary: false,
          isCLIOutdated: false,
          isCLIPrerelease: true,
          isCLIExactLatest: false,
        };

        expect(
          await generateUpgradeSpecs(deps, { ...config, isCLIExactPrerelease: false })
        ).toEqual(['@storybook/react@11.0.0-alpha.5', '@storybook/addon-mcp@11.0.0-alpha.5']);
        expect(await generateUpgradeSpecs(deps, { ...config, isCLIExactPrerelease: true })).toEqual(
          ['@storybook/react@^11.0.0-alpha.5', '@storybook/addon-mcp@^11.0.0-alpha.5']
        );
      } finally {
        versions['@storybook/react'] = reactVersion;
        versions['@storybook/addon-mcp'] = mcpVersion;
      }
    });

    it('should treat pkg.pr.new Storybook specifiers as canaries during project collection', async () => {
      const mockPackageManager = {
        latestVersion: vi.fn(async (packageName: string) =>
          packageName === 'storybook@next' ? '9.1.0-beta.1' : '9.0.0'
        ),
      } as unknown as JsPackageManager;

      getStorybookDataMock.mockResolvedValueOnce({
        configDir: '.storybook',
        mainConfig: false,
        mainConfigPath: undefined,
        packageManager: mockPackageManager,
        previewConfigPath: undefined,
        storiesPaths: [],
        versionSpecifier: 'https://pkg.pr.new/storybookjs/storybook/storybook@abc123',
        versionInstalled: '10.0.0',
      });

      const results = await collectProjects({ force: true } as any, ['.storybook'], () => {});

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        isCanary: true,
        beforeVersion: '10.0.0',
        currentCLIVersion: '9.0.0',
        storybookVersionSpecifier: 'https://pkg.pr.new/storybookjs/storybook/storybook@abc123',
      });
    });
  });

  describe('satellite packages', () => {
    it('preserves local workspace satellite dependencies during a prerelease upgrade', async () => {
      const result = await generateUpgradeSpecs(
        {
          '@storybook/addon-designs': 'workspace:*',
          '@storybook/react-vite': '^10.0.0',
        },
        {
          packageManager: mockPackageManager,
          isCanary: false,
          isCLIOutdated: false,
          isCLIPrerelease: true,
          isCLIExactPrerelease: true,
          isCLIExactLatest: false,
        }
      );

      expect(result).toEqual(['@storybook/react-vite@^9.0.0']);
      expect(mockPackageManager.latestVersion).not.toHaveBeenCalledWith(
        '@storybook/addon-designs@next'
      );
    });

    it('should include satellite dependencies for latest stable version', async () => {
      const deps = {
        '@storybook/react': '8.0.0',
        '@storybook/addon-designs': '8.0.0',
        '@chromatic-com/storybook': '~3.0.0',
      };

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: false,
        isCLIOutdated: false,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
        isCLIExactLatest: true,
      });

      expect(result).toEqual([
        '@storybook/react@9.0.0',
        '@storybook/addon-designs@8.0.0',
        '@chromatic-com/storybook@~3.0.0',
      ]);
      expect(mockPackageManager.latestVersion).toHaveBeenCalledWith('@storybook/addon-designs');
    });

    it('should add carets to core and satellite dependencies for the latest prerelease', async () => {
      const deps = {
        '@storybook/react': '8.0.0',
        '@storybook/addon-designs': '8.0.0',
      };

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: false,
        isCLIOutdated: false,
        isCLIExactLatest: false,
        isCLIExactPrerelease: true,
        isCLIPrerelease: true,
      });

      expect(result).toContainEqual('@storybook/react@^9.0.0');
      expect(result).toContainEqual('@storybook/addon-designs@^9.0.0-beta.1');
      expect(mockPackageManager.latestVersion).toHaveBeenCalledWith(
        '@storybook/addon-designs@next'
      );
    });

    it('keeps the latest version of a satellite whose next tag is older', async () => {
      vi.mocked(mockPackageManager.latestVersion).mockImplementation(async (packageName: string) =>
        packageName === '@storybook/addon-designs@next' ? '5.0.0-next.30' : '5.1.4'
      );

      const result = await generateUpgradeSpecs(
        { '@storybook/addon-designs': '^5.1.2' },
        {
          packageManager: mockPackageManager,
          isCanary: false,
          isCLIOutdated: false,
          isCLIExactLatest: false,
          isCLIExactPrerelease: true,
          isCLIPrerelease: true,
        }
      );

      expect(result).toEqual(['@storybook/addon-designs@^5.1.4']);
    });

    it('should handle errors when fetching satellite dependencies', async () => {
      const deps = {
        '@storybook/react': '^8.0.0',
        '@storybook/addon-designs': '8.0.0',
      };

      vi.mocked(mockPackageManager.latestVersion).mockRejectedValueOnce(
        new Error('MOCKED Network error')
      );

      const result = await generateUpgradeSpecs(deps, {
        packageManager: mockPackageManager,
        isCanary: false,
        isCLIOutdated: false,
        isCLIExactLatest: true,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
      });

      // Should still have the core dependencies
      expect(result).toContainEqual('@storybook/react@^9.0.0');

      // Satellite dependencies should be omitted due to the error
      expect(result).not.toContainEqual(expect.stringContaining('@storybook/addon-designs'));
    });
  });

  it('should handle empty dependencies', async () => {
    const result = await generateUpgradeSpecs(
      {},
      {
        packageManager: mockPackageManager,
        isCanary: false,
        isCLIOutdated: false,
        isCLIPrerelease: false,
        isCLIExactPrerelease: false,
        isCLIExactLatest: false,
      }
    );
    expect(result).toEqual([]);
  });
});

describe('collectProjects', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const collectProjectWithFiles = async (
    files: string[],
    configDir: string,
    versionInstalled?: string
  ) => {
    const projectDir = await mkdtemp(join(tmpdir(), 'sb-upgrade-pnp-'));
    onTestFinished(() => rm(projectDir, { recursive: true, force: true }));
    for (const file of files) {
      await mkdir(dirname(join(projectDir, file)), { recursive: true });
      await writeFile(join(projectDir, file), '');
    }
    vi.mocked(getStorybookData).mockResolvedValue({
      configDir: join(projectDir, configDir),
      packageManager: { latestVersion: vi.fn().mockResolvedValue(null) },
      versionInstalled,
    } as unknown as Awaited<ReturnType<typeof getStorybookData>>);

    const [result] = await collectProjects(
      { force: true } as UpgradeOptions,
      [join(projectDir, configDir)],
      () => {}
    );
    return result;
  };

  it.each(['.pnp.cjs', '.pnp.js'])(
    "names Yarn Plug'n'Play and the migration guide when a %s install leaves no installed version",
    async (loader) => {
      const result = await collectProjectWithFiles(['yarn.lock', loader], '.storybook');

      const { error } = result as CollectProjectsErrorResult;
      expect(error).toBeInstanceOf(YarnPnpNotSupportedError);
      expect(error.message).toContain('`nodeLinker: node-modules`');
      expect(error.message).toContain('`yarn install`');
      expect(error.message).toContain('MIGRATION.md#yarn-pnp-support-removed');
    }
  );

  it("keeps the unknown version error for pnpm's Plug'n'Play loader", async () => {
    const result = await collectProjectWithFiles(['pnpm-lock.yaml', '.pnp.cjs'], '.storybook');

    expect((result as CollectProjectsErrorResult).error).toBeInstanceOf(
      UpgradeStorybookUnknownCurrentVersionError
    );
  });

  it('keeps the unknown version error for a project with its own lockfile under a PnP root', async () => {
    const result = await collectProjectWithFiles(
      ['yarn.lock', '.pnp.cjs', 'examples/standalone/pnpm-lock.yaml'],
      'examples/standalone/.storybook'
    );

    expect((result as CollectProjectsErrorResult).error).toBeInstanceOf(
      UpgradeStorybookUnknownCurrentVersionError
    );
  });

  it('collects a project whose Storybook is installed despite a leftover .pnp.cjs', async () => {
    const result = await collectProjectWithFiles(['yarn.lock', '.pnp.cjs'], '.storybook', '8.0.0');

    expect(isSuccessResult(result)).toBe(true);
  });

  it('still collects the project (does not throw) when the latest version cannot be fetched', async () => {
    const packageManager = {
      latestVersion: vi.fn().mockResolvedValue(null),
    } as unknown as JsPackageManager;

    vi.mocked(getStorybookData).mockResolvedValue({
      configDir: '/fake/.storybook',
      mainConfig: { stories: [] },
      mainConfigPath: '/fake/.storybook/main.ts',
      previewConfigPath: undefined,
      packageManager,
      storiesPaths: [],
      versionInstalled: '8.0.0',
    } as unknown as Awaited<ReturnType<typeof getStorybookData>>);

    const results = await collectProjects(
      { force: true } as UpgradeOptions,
      ['/fake/.storybook'],
      () => {}
    );

    expect(results).toHaveLength(1);
    const [result] = results;
    expect(isSuccessResult(result)).toBe(true);
    if (isSuccessResult(result)) {
      expect(result.isCLIOutdated).toBe(false);
      expect(result.isCLIExactLatest).toBe(false);
      expect(result.latestCLIVersionOnNPM).toBeNull();
    }
  });
});

describe('Project collection', () => {
  const projectDirs: string[] = [];

  const createProjectFixture = async (): Promise<string> => {
    const projectDir = await mkdtemp(join(tmpdir(), 'sb-upgrade-yarn1-'));
    await mkdir(join(projectDir, '.storybook'), { recursive: true });
    await writeFile(
      join(projectDir, 'package.json'),
      JSON.stringify({ name: 'yarn1-project', version: '1.0.0' })
    );
    await writeFile(join(projectDir, '.storybook', 'main.js'), 'export default { stories: [] };\n');
    return projectDir;
  };

  // Route project collection through the real core getStorybookData (source) so the Yarn 1
  // warning fires exactly where it would in a real run (the file-level mock normally bypasses
  // it). The source import stays inside the Vitest module graph, so the file-level common mock
  // and logger spies apply; the built dist CLI runs externalized, making its logger invisible.
  const useRealProjectDataCollection = () => {
    getStorybookDataMock.mockImplementation(sourceGetStorybookData as any);
  };

  // Warnings are observed through the file-level node-logger mock above: it mirrors every
  // logger.warn call (deduped emissions included) into loggerWarnSpy while delegating to the
  // real logger, so once() dedupe stays intact and the assertion sees final emissions only.
  const bestEffortWarningCount = () =>
    loggerWarnSpy.mock.calls.filter(([message]) => String(message).includes('best-effort')).length;

  afterEach(async () => {
    managerTypeHolder.type = undefined;
    vi.restoreAllMocks();
    loggerWarnSpy.mockClear();
    await Promise.all(
      projectDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
    );
  });

  it('warns exactly once across multiple Yarn 1 projects and completes collection (AC3)', async () => {
    const [dirA, dirB] = await Promise.all([createProjectFixture(), createProjectFixture()]);
    projectDirs.push(dirA, dirB);
    managerTypeHolder.type = PackageManagerName.YARN1;
    useRealProjectDataCollection();

    const results = await collectProjects(
      { force: true } as any,
      [join(dirA, '.storybook'), join(dirB, '.storybook')],
      () => {}
    );

    expect(bestEffortWarningCount()).toBe(1);
    expect(results).toHaveLength(2);
    expect(results.every((r) => isSuccessResult(r))).toBe(true);
  });

  it.each([
    PackageManagerName.NPM,
    PackageManagerName.YARN2,
    PackageManagerName.PNPM,
    PackageManagerName.BUN,
  ])('does not emit the warning for %s projects (AC4)', async (packageManagerType) => {
    const dir = await createProjectFixture();
    projectDirs.push(dir);
    managerTypeHolder.type = packageManagerType;
    useRealProjectDataCollection();

    const results = await collectProjects(
      { force: true } as any,
      [join(dir, '.storybook')],
      () => {}
    );

    expect(bestEffortWarningCount()).toBe(0);
    expect(results).toHaveLength(1);
    expect(results.every((r) => isSuccessResult(r))).toBe(true);
  });

  it('uses the requested package manager for project collection', async () => {
    const dir = await createProjectFixture();
    projectDirs.push(dir);
    managerTypeHolder.type = PackageManagerName.NPM;
    useRealProjectDataCollection();

    const results = await collectProjects(
      { force: true, packageManager: PackageManagerName.PNPM } as UpgradeOptions,
      [join(dir, '.storybook')],
      () => {}
    );

    expect(results).toHaveLength(1);
    expect(isSuccessResult(results[0]) && results[0].packageManager.type).toBe(
      PackageManagerName.PNPM
    );
  });
});

describe('withNpmForceFallback', () => {
  it('installs without --force for npm when the first install succeeds', async () => {
    const installDependencies = vi.fn().mockResolvedValue(undefined);
    const manager = { type: PackageManagerName.NPM } as unknown as JsPackageManager;

    await withNpmForceFallback(manager, installDependencies);

    expect(installDependencies).toHaveBeenCalledTimes(1);
    expect(installDependencies.mock.calls[0]).toEqual([]);
  });

  it('installs once more without flags after the --legacy-peer-deps retry, which leaves peer dependencies out', async () => {
    const installDependencies = vi
      .fn()
      .mockRejectedValueOnce(new Error('npm error code ERESOLVE'))
      .mockResolvedValue(undefined);
    const manager = {
      type: PackageManagerName.NPM,
      installDependencies,
    } as unknown as JsPackageManager;

    await withNpmForceFallback(manager, installDependencies);

    expect(installDependencies.mock.calls).toEqual([[], [{ legacyPeerDeps: true }], []]);
  });

  it('retries npm with --force only after the --legacy-peer-deps retry fails', async () => {
    const installDependencies = vi
      .fn()
      .mockRejectedValueOnce(new Error('npm error code ERESOLVE'))
      .mockRejectedValueOnce(new Error('npm error code ERESOLVE'))
      .mockResolvedValue(undefined);
    const manager = {
      type: PackageManagerName.NPM,
      installDependencies,
    } as unknown as JsPackageManager;

    await withNpmForceFallback(manager, installDependencies);

    expect(installDependencies.mock.calls).toEqual([
      [],
      [{ legacyPeerDeps: true }],
      [{ force: true }],
    ]);
  });

  it('retries npm with --force when the install after the --legacy-peer-deps retry fails', async () => {
    const installDependencies = vi
      .fn()
      .mockRejectedValueOnce(new Error('npm error code ERESOLVE'))
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('npm error code ERESOLVE'))
      .mockResolvedValue(undefined);
    const manager = {
      type: PackageManagerName.NPM,
      installDependencies,
    } as unknown as JsPackageManager;

    await withNpmForceFallback(manager, installDependencies);

    expect(installDependencies.mock.calls).toEqual([
      [],
      [{ legacyPeerDeps: true }],
      [],
      [{ force: true }],
    ]);
  });

  it.each([
    { install: 'succeeds', forced: 'is not', dedupeCalls: [[], [{ legacyPeerDeps: true }]] },
    {
      install: 'fails',
      forced: 'is',
      dedupeCalls: [[], [{ legacyPeerDeps: true }], [{ force: true }]],
    },
  ])(
    'installs after a dedupe retried with --legacy-peer-deps; the dedupe $forced forced when that install $install',
    async ({ install, dedupeCalls }) => {
      const calls: string[] = [];
      const dedupeDependencies = vi.fn(async (options?: object) => {
        calls.push(`dedupe ${JSON.stringify(options ?? {})}`);
        if (calls.length === 1) {
          throw new Error('npm error code ERESOLVE');
        }
      });
      const installDependencies = vi.fn(async () => {
        calls.push('install');
        if (install === 'fails') {
          throw new Error('npm error code ERESOLVE');
        }
      });
      const manager = {
        type: PackageManagerName.NPM,
        installDependencies,
      } as unknown as JsPackageManager;

      await withNpmForceFallback(manager, dedupeDependencies);

      expect(dedupeDependencies.mock.calls).toEqual(dedupeCalls);
      expect(calls.slice(0, 3)).toEqual(['dedupe {}', 'dedupe {"legacyPeerDeps":true}', 'install']);
    }
  );

  it('rethrows npm failures other than peer dependency conflicts without a second install', async () => {
    const installDependencies = vi.fn().mockRejectedValue(new Error('npm error code EACCES'));
    const manager = { type: PackageManagerName.NPM } as unknown as JsPackageManager;

    await expect(withNpmForceFallback(manager, installDependencies)).rejects.toThrow('EACCES');
    expect(installDependencies).toHaveBeenCalledTimes(1);
  });

  it('rethrows HandledError without a second install', async () => {
    const installDependencies = vi
      .fn()
      .mockRejectedValue(new HandledError(new Error('npm error code ERESOLVE')));
    const manager = { type: PackageManagerName.NPM } as unknown as JsPackageManager;

    await expect(withNpmForceFallback(manager, installDependencies)).rejects.toThrow(HandledError);
    expect(installDependencies).toHaveBeenCalledTimes(1);
  });

  it('rethrows non-npm install failures without a second install', async () => {
    const installDependencies = vi.fn().mockRejectedValue(new Error('yarn install failed'));
    const manager = { type: PackageManagerName.YARN1 } as unknown as JsPackageManager;

    await expect(withNpmForceFallback(manager, installDependencies)).rejects.toThrow(
      'yarn install failed'
    );
    expect(installDependencies).toHaveBeenCalledTimes(1);
  });
});
