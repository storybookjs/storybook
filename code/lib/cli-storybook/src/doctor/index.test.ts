import { stripVTControlCharacters } from 'node:util';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JsPackageManager, getProjectRoot } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import { MainFileMissingError, YarnPnpNotSupportedError } from 'storybook/internal/server-errors';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import { join } from 'pathe';

import * as mainConfigFile from '../automigrate/helpers/mainConfigFile.ts';
import * as util from '../util.ts';
import {
  collectDeduplicatedDiagnostics,
  collectDoctorResultsByProject,
  doctor,
  getDoctorDiagnostics,
} from './index.ts';
import type { DoctorCheckResult, ProjectDoctorResults } from './types.ts';
import { DiagnosticStatus, DiagnosticType } from './types.ts';

const getStorybookData = vi.spyOn(mainConfigFile, 'getStorybookData');
const hasStorybookDependency = vi.spyOn(JsPackageManager, 'hasStorybookDependency');

const projectData = {
  configDir: '.storybook',
  packageManager: {} as JsPackageManager,
  mainConfig: {} as StorybookConfigRaw,
};

describe('getDoctorDiagnostics', () => {
  const hasYarnPnpLoader = vi.spyOn(util, 'hasYarnPnpLoader');

  afterAll(() => {
    hasYarnPnpLoader.mockRestore();
  });

  beforeEach(() => {
    hasYarnPnpLoader.mockImplementation((configDir) => configDir === 'custom-config');
  });

  it('reports a captured configuration error instead of the version fallback', async () => {
    const results = await getDoctorDiagnostics({
      ...projectData,
      storybookVersion: undefined,
      configurationError: {
        title: 'Configuration Error',
        message: '❌ main.js is not readable',
      },
    });

    expect(results).toEqual([
      {
        type: DiagnosticType.CONFIGURATION_ERROR,
        title: 'Configuration Error',
        message: '❌ main.js is not readable',
        project: { configDir: '.storybook' },
      },
    ]);
  });

  it('reports the version fallback when the collection did not fail', async () => {
    const results = await getDoctorDiagnostics({ ...projectData, storybookVersion: undefined });

    expect(results).toHaveLength(1);
    expect(results[0].message).toContain('Unable to determine Storybook version');
  });

  describe('installed versions', () => {
    beforeEach(() => {
      hasStorybookDependency.mockReturnValue(true);
    });
    afterEach(() => hasStorybookDependency.mockReset());

    const diagnose = (
      installed: Record<string, string[]>,
      addonPeerRange = '^11.0.0-0'
    ): ReturnType<typeof getDoctorDiagnostics> =>
      getDoctorDiagnostics({
        ...projectData,
        storybookVersion: '11.0.0-beta.2',
        packageManager: {
          packageJsonPaths: ['package.json'],
          getAllDependencies: () => ({
            storybook: '^11.0.0-beta.2',
            'storybook-addon-tag-badges': '^3.1.0',
          }),
          getModulePackageJSON: async (name: string) => ({
            name,
            version: '3.1.0',
            peerDependencies: { storybook: addonPeerRange },
          }),
          findInstallations: async () => ({
            dependencies: Object.fromEntries(
              Object.entries(installed).map(([name, versions]) => [
                name,
                versions.map((version) => ({ version, location: '' })),
              ])
            ),
            duplicatedDependencies: Object.fromEntries(
              Object.entries(installed).filter(([, versions]) => versions.length > 1)
            ),
            infoCommand: 'npm ls',
            dedupeCommand: 'npm dedupe',
          }),
          getOverrideSources: () => [],
        } as unknown as JsPackageManager,
      });

    it.each([
      ['the stale copy is listed first', ['10.6.7', '11.0.0-beta.2']],
      ['the current copy is listed first', ['11.0.0-beta.2', '10.6.7']],
    ])(
      'lists a duplicated storybook next to an incompatible addon when %s',
      async (_, storybook) => {
        const results = await diagnose(
          { storybook, '@storybook/react-vite': ['11.0.0-beta.2'] },
          '^10.0.0'
        );

        expect(results.map(({ type }) => type)).toEqual([DiagnosticType.PACKAGE_ISSUES]);
        expect(stripVTControlCharacters(results[0].message)).toBe(
          [
            'These packages need attention:',
            `storybook\n  - installed in 2 versions: ${storybook.join(', ')} (this WILL cause unexpected behavior)`,
            'storybook-addon-tag-badges\n  - 3.1.0 requires Storybook ^10.0.0, which excludes 11.0.0-beta.2',
            [
              "- Two major versions of a package can't be deduplicated. Find what requires the older one with npm ls <package-name> and update it.",
              '- Update the incompatible packages, or ask their maintainers about compatibility: https://github.com/storybookjs/storybook/issues/36283',
            ].join('\n'),
          ].join('\n\n')
        );
      }
    );

    it('counts a duplicated framework as critical', async () => {
      const results = await diagnose({
        storybook: ['11.0.0-beta.2'],
        '@storybook/react-vite': ['11.0.0-beta.2', '10.6.7'],
      });

      expect(results.map(({ type }) => type)).toEqual([DiagnosticType.PACKAGE_ISSUES]);
      expect(results[0].message).toContain('this WILL cause unexpected behavior');
    });

    it('names the stale framework of a partial upgrade when storybook is duplicated', async () => {
      const results = await diagnose({
        storybook: ['11.0.0-beta.2', '10.6.7'],
        '@storybook/react-vite': ['10.6.7'],
      });

      expect(results.map(({ type }) => type)).toEqual([DiagnosticType.PACKAGE_ISSUES]);
      expect(stripVTControlCharacters(results[0].message)).toContain(
        '@storybook/react-vite\n  - 10.6.7 is installed, but storybook is 11.0.0-beta.2'
      );
    });
  });

  it("names Yarn Plug'n'Play and the migration guide when a PnP install leaves no installed version", async () => {
    const results = await getDoctorDiagnostics({
      ...projectData,
      configDir: 'custom-config',
      storybookVersion: undefined,
    });

    expect(results.map(({ message }) => message)).toEqual([new YarnPnpNotSupportedError().message]);
  });
});

describe('getDoctorDiagnostics overrides check', () => {
  const hasStorybookDependency = vi.spyOn(JsPackageManager, 'hasStorybookDependency');

  afterAll(() => {
    hasStorybookDependency.mockRestore();
  });

  it('reports overrides pinning Storybook packages outside the installed version', async () => {
    hasStorybookDependency.mockReturnValue(true);
    const packageManager = {
      packageJsonPaths: [join(getProjectRoot(), 'package.json')],
      getAllDependencies: () => ({ storybook: '^11.0.0' }),
      findInstallations: async () => undefined,
      getOverrideSources: () => [
        {
          path: join(getProjectRoot(), 'package.json'),
          field: 'overrides',
          overrides: { '@storybook/addon-mcp': { storybook: '~10.5.3' } },
        },
      ],
    } as unknown as JsPackageManager;

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
    });

    expect(results.filter(({ type }) => type === DiagnosticType.STORYBOOK_OVERRIDES))
      .toMatchInlineSnapshot(`
        [
          {
            "message": "These overrides force Storybook packages to versions that exclude 11.0.0:

        - package.json: overrides › @storybook/addon-mcp › storybook = ~10.5.3

        Update these entries to 11.0.0 or remove them, then reinstall your dependencies.",
            "project": {
              "configDir": ".storybook",
            },
            "title": "Overrides pin Storybook packages to another version",
            "type": "storybook_overrides",
          },
        ]
      `);
  });
});

describe('getDoctorDiagnostics deprecated packages check', () => {
  const getAllDependencies = vi.fn<() => Record<string, string>>();
  const packageManager = {
    packageJsonPaths: ['package.json'],
    getAllDependencies,
    findInstallations: async () => undefined,
    getOverrideSources: () => [],
  } as unknown as JsPackageManager;

  // Select the deprecation diagnostics by what they say, not by internal type constants.
  const deprecationDiagnostics = (results: DoctorCheckResult[]) =>
    results.filter(({ message }) => message.includes('deprecated packages since'));

  const removedDiagnostics = (results: DoctorCheckResult[]) =>
    results.filter(({ type }) => type === 'removed_packages');

  beforeEach(() => {
    getAllDependencies.mockReturnValue({ storybook: '^11.0.0' });
  });

  it('warns that @storybook/nextjs is deprecated when it is installed on Storybook 11', async () => {
    getAllDependencies.mockReturnValue({ storybook: '^11.0.0', '@storybook/nextjs': '^11.0.0' });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
    });

    expect(deprecationDiagnostics(results)).toHaveLength(1);
    const [{ message, project }] = deprecationDiagnostics(results);
    expect(message).toContain(
      '- @storybook/nextjs is deprecated and will be removed in Storybook 12.'
    );
    expect(message).toContain(
      'Migrate off it by running `npx storybook automigrate nextjs-to-nextjs-vite`.'
    );
    expect(message).toContain(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#nextjs-storybooknextjs-is-deprecated'
    );
    expect(project).toEqual({ configDir: '.storybook' });
  });

  it('does not warn when @storybook/nextjs is not installed', async () => {
    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
    });

    expect(deprecationDiagnostics(results)).toHaveLength(0);
  });

  // Captain's ask: a future removal is one table entry. @storybook/nextjs already records 12.0.0.
  it('reports @storybook/nextjs as removed instead of deprecated from Storybook 12', async () => {
    getAllDependencies.mockReturnValue({ storybook: '^12.0.0', '@storybook/nextjs': '^12.0.0' });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '12.0.0',
    });

    expect(deprecationDiagnostics(results)).toHaveLength(0);
    expect(removedDiagnostics(results)).toHaveLength(1);
    expect(removedDiagnostics(results)[0].message).toContain('@storybook/nextjs is removed');
  });

  // Issue 37881: the test runner's published peer range claims Storybook 11 support.
  it('lists the test runner as removed on Storybook 11 prereleases', async () => {
    getAllDependencies.mockReturnValue({
      storybook: '^11.0.0-rc.3',
      '@storybook/test-runner': '0.24.5',
    });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0-rc.3',
    });

    const [{ message }] = removedDiagnostics(results);
    expect(message).toContain('@storybook/test-runner is incompatible with Storybook 11+.');
    expect(message).toContain(
      'https://storybook.js.org/docs/writing-tests/integrations/vitest-addon/migration-guide'
    );
    expect(message).toContain('MIGRATION.md#test-runner-support-removed');
  });

  it('lists the Create React App preset as removed on Storybook 11', async () => {
    getAllDependencies.mockReturnValue({
      storybook: '^11.0.0',
      '@storybook/preset-create-react-app': '^10.6.10',
    });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
    });

    expect(removedDiagnostics(results)[0].message).toContain(
      "Storybook 11+ does not automatically inherit Create React App's configurations."
    );
  });

  it('reports nothing about the test runner on Storybook 10', async () => {
    getAllDependencies.mockReturnValue({
      storybook: '^10.6.0',
      '@storybook/test-runner': '0.24.5',
    });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '10.6.0',
    });

    expect(removedDiagnostics(results)).toHaveLength(0);
  });

  it('does not warn on Storybook versions before the deprecation', async () => {
    getAllDependencies.mockReturnValue({ storybook: '^10.0.0', '@storybook/nextjs': '^10.0.0' });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '10.0.0',
    });

    expect(deprecationDiagnostics(results)).toHaveLength(0);
  });

  it('warns for other deprecated packages from the shared table, without claiming removal', async () => {
    getAllDependencies.mockReturnValue({
      storybook: '^11.0.0',
      '@storybook/addon-notes': '^5.0.0',
    });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
    });

    expect(deprecationDiagnostics(results)).toHaveLength(1);
    expect(deprecationDiagnostics(results)[0].message).toContain(
      '- @storybook/addon-notes is deprecated.'
    );
    expect(deprecationDiagnostics(results)[0].message).not.toContain(
      'will be removed in Storybook 12'
    );
  });

  it('stays silent about a deprecation whose migration was skipped this run, while warning about others', async () => {
    getAllDependencies.mockReturnValue({
      storybook: '^11.0.0',
      '@storybook/nextjs': '^11.0.0',
      '@storybook/addon-notes': '^5.0.0',
    });

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
      warnedFixIds: ['nextjs-to-nextjs-vite'],
    });

    expect(deprecationDiagnostics(results)).toHaveLength(1);
    expect(deprecationDiagnostics(results)[0].message).toContain('- @storybook/addon-notes');
    expect(deprecationDiagnostics(results)[0].message).not.toContain('- @storybook/nextjs');
  });

  it('still warns about a deprecation when its migration cancelled from run, which printed no skip warning', async () => {
    getAllDependencies.mockReturnValue({ storybook: '^11.0.0', '@storybook/nextjs': '^11.0.0' });

    // A fix that cancelled itself from `run` is skipped but was never warned, so it is not in the
    // list and the doctor keeps its deprecation warning.
    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
      warnedFixIds: [],
    });

    expect(deprecationDiagnostics(results)).toHaveLength(1);
    expect(deprecationDiagnostics(results)[0].message).toContain('- @storybook/nextjs');
  });
});

describe('getDoctorDiagnostics unmet peer dependencies check', () => {
  const hasStorybookDependency = vi.spyOn(JsPackageManager, 'hasStorybookDependency');

  afterAll(() => {
    hasStorybookDependency.mockRestore();
  });

  it('reports a framework whose non-Storybook peers are out of range', async () => {
    hasStorybookDependency.mockReturnValue(true);
    const installed: Record<string, object> = {
      storybook: { name: 'storybook', version: '11.0.0' },
      '@storybook/sveltekit': {
        name: '@storybook/sveltekit',
        version: '11.0.0',
        peerDependencies: { '@sveltejs/kit': '^3.0.0', storybook: '^11.0.0' },
      },
      '@sveltejs/kit': { name: '@sveltejs/kit', version: '2.52.2' },
    };
    const packageManager = {
      packageJsonPaths: ['package.json'],
      getAllDependencies: () => ({
        storybook: '^11.0.0',
        '@storybook/sveltekit': '^11.0.0',
        '@sveltejs/kit': '^2.0.0',
      }),
      getModulePackageJSON: async (name: string) => installed[name] ?? null,
      findInstallations: async () => undefined,
      getOverrideSources: () => [],
    } as unknown as JsPackageManager;

    const results = await getDoctorDiagnostics({
      ...projectData,
      packageManager,
      storybookVersion: '11.0.0',
    });

    const unmet = results.filter(({ type }) => type === DiagnosticType.UNMET_PEER_DEPENDENCIES);
    expect(unmet).toHaveLength(1);
    expect(stripVTControlCharacters(unmet[0].message)).toContain(
      '@storybook/sveltekit@11.0.0 requires @sveltejs/kit@^3.0.0, but 2.52.2 is installed'
    );
  });
});

describe('collectDeduplicatedDiagnostics', () => {
  const packageManagerWith = (dependencies: Record<string, string>) =>
    ({
      packageJsonPaths: ['package.json'],
      getAllDependencies: () => dependencies,
      findInstallations: async () => undefined,
      getOverrideSources: () => [],
    }) as unknown as JsPackageManager;

  it('lists each duplicated package once across projects, naming the project a reason is limited to', async () => {
    const installedIn = (installed: Record<string, string[]>) =>
      ({
        ...packageManagerWith({ storybook: '^11.0.0' }),
        findInstallations: async () => ({
          dependencies: Object.fromEntries(
            Object.entries(installed).map(([name, versions]) => [
              name,
              versions.map((version) => ({ version, location: '' })),
            ])
          ),
          duplicatedDependencies: Object.fromEntries(
            Object.entries(installed).filter(([, versions]) => versions.length > 1)
          ),
          infoCommand: 'npm ls',
          dedupeCommand: 'npm dedupe',
        }),
      }) as unknown as JsPackageManager;
    const shared = { storybook: ['11.0.0', '10.6.7'] };
    const web = join(getProjectRoot(), 'apps/web');
    const docs = join(getProjectRoot(), 'apps/docs');

    const projectResults = await collectDoctorResultsByProject([
      {
        configDir: web,
        packageManager: installedIn({ ...shared, '@storybook/icons': ['2.0.1', '2.0.0'] }),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
      {
        configDir: docs,
        packageManager: installedIn(shared),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
    ]);

    const [packageIssues] = collectDeduplicatedDiagnostics(projectResults).filter(
      ({ type }) => type === DiagnosticType.PACKAGE_ISSUES
    );

    const message = stripVTControlCharacters(packageIssues.message);
    expect(message.match(/^storybook$/gm)).toHaveLength(1);
    expect(message).toContain(
      '@storybook/icons\n  - installed in 2 versions: 2.0.1, 2.0.0 (this might cause unexpected behavior) (in apps/web)'
    );
    expect(packageIssues.projects.map(({ configDir }) => configDir)).toEqual([web, docs]);
  });

  it('merges deprecation messages across projects with different deprecated packages', async () => {
    const projectResults = await collectDoctorResultsByProject([
      {
        configDir: 'apps/web',
        packageManager: packageManagerWith({
          storybook: '^11.0.0',
          '@storybook/addon-notes': '^5.0.0',
        }),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
      {
        configDir: 'apps/docs',
        packageManager: packageManagerWith({
          storybook: '^11.0.0',
          '@storybook/nextjs': '^11.0.0',
        }),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
    ]);

    const deprecations = collectDeduplicatedDiagnostics(projectResults).filter(
      ({ type }) => type === DiagnosticType.DEPRECATED_PACKAGES
    );

    // Each project's message is built from its own dependencies, so both texts must survive.
    expect(deprecations).toHaveLength(1);
    expect(deprecations[0].message).toContain('- @storybook/addon-notes is deprecated.');
    expect(deprecations[0].message).toContain(
      '- @storybook/nextjs is deprecated and will be removed in Storybook 12.'
    );
    expect(deprecations[0].projects.map(({ configDir }) => configDir)).toEqual([
      'apps/web',
      'apps/docs',
    ]);
  });

  it('does not repeat a message that a later project already merged', async () => {
    const projectResults = await collectDoctorResultsByProject([
      {
        configDir: 'apps/web',
        packageManager: packageManagerWith({
          storybook: '^11.0.0',
          '@storybook/addon-notes': '^5.0.0',
        }),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
      {
        configDir: 'apps/docs',
        packageManager: packageManagerWith({
          storybook: '^11.0.0',
          '@storybook/nextjs': '^11.0.0',
        }),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
      {
        configDir: 'apps/mobile',
        packageManager: packageManagerWith({
          storybook: '^11.0.0',
          '@storybook/addon-notes': '^5.0.0',
        }),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
    ]);

    const deprecations = collectDeduplicatedDiagnostics(projectResults).filter(
      ({ type }) => type === DiagnosticType.DEPRECATED_PACKAGES
    );

    expect(deprecations).toHaveLength(1);
    const countOccurrences = (text: string, needle: string) => text.split(needle).length - 1;
    expect(
      countOccurrences(deprecations[0].message, '- @storybook/addon-notes is deprecated.')
    ).toBe(1);
    expect(
      countOccurrences(
        deprecations[0].message,
        '- @storybook/nextjs is deprecated and will be removed in Storybook 12.'
      )
    ).toBe(1);
    expect(deprecations[0].projects.map(({ configDir }) => configDir)).toEqual([
      'apps/web',
      'apps/docs',
      'apps/mobile',
    ]);
  });

  it('keeps the workspace list of each install when the projects belong to separate workspace roots', () => {
    const outdatedWorkspaces = (configDir: string, message: string) => ({
      configDir,
      status: 'has_issues' as const,
      diagnostics: { [DiagnosticType.OUTDATED_WORKSPACE_PACKAGES]: DiagnosticStatus.HAS_ISSUES },
      messages: { [DiagnosticType.OUTDATED_WORKSPACE_PACKAGES]: message },
    });

    const [diagnostic] = collectDeduplicatedDiagnostics({
      'web/.storybook': outdatedWorkspaces(
        'web/.storybook',
        '- test/e2e/package.json: storybook ^10.6.6'
      ),
      'docs/.storybook': outdatedWorkspaces(
        'docs/.storybook',
        '- tools/eslint/package.json: eslint-plugin-storybook ^10.6.3'
      ),
    } as unknown as Record<string, ProjectDoctorResults>);

    expect(diagnostic.message).toContain('- test/e2e/package.json: storybook ^10.6.6');
    expect(diagnostic.message).toContain(
      '- tools/eslint/package.json: eslint-plugin-storybook ^10.6.3'
    );
  });

  it('keeps the unmet peer dependencies of every project', async () => {
    const packageManagerWithPeers = (
      framework: string,
      peerName: string,
      peerRange: string,
      installedVersion: string
    ) => {
      const installed: Record<string, object> = {
        [framework]: {
          name: framework,
          version: '11.0.0',
          peerDependencies: { [peerName]: peerRange },
        },
        [peerName]: { name: peerName, version: installedVersion },
      };
      return {
        packageJsonPaths: ['package.json'],
        getAllDependencies: () => ({ storybook: '^11.0.0', [framework]: '^11.0.0' }),
        getModulePackageJSON: async (name: string) => installed[name] ?? null,
        findInstallations: async () => undefined,
        getOverrideSources: () => [],
      } as unknown as JsPackageManager;
    };

    const projectResults = await collectDoctorResultsByProject([
      {
        configDir: 'apps/web',
        packageManager: packageManagerWithPeers(
          '@storybook/sveltekit',
          '@sveltejs/kit',
          '^3.0.0',
          '2.52.2'
        ),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
      {
        configDir: 'apps/admin',
        packageManager: packageManagerWithPeers(
          '@storybook/angular-vite',
          '@angular/core',
          '>=21.0.0 < 23.0.0',
          '20.3.0'
        ),
        storybookVersion: '11.0.0',
        mainConfig: {} as StorybookConfigRaw,
      },
    ]);

    const unmet = collectDeduplicatedDiagnostics(projectResults).filter(
      ({ type }) => type === DiagnosticType.UNMET_PEER_DEPENDENCIES
    );

    expect(unmet).toHaveLength(1);
    expect(stripVTControlCharacters(unmet[0].message)).toContain(
      'requires @sveltejs/kit@^3.0.0, but 2.52.2 is installed'
    );
    expect(stripVTControlCharacters(unmet[0].message)).toContain(
      'requires @angular/core@>=21.0.0 < 23.0.0, but 20.3.0 is installed'
    );
    expect(unmet[0].projects.map(({ configDir }) => configDir)).toEqual(['apps/web', 'apps/admin']);
  });
});

describe('doctor', () => {
  const reported = () =>
    [
      ...vi.mocked(logger.error).mock.calls,
      ...vi.mocked(logger.warn).mock.calls,
      ...vi.mocked(logger.logBox).mock.calls,
    ]
      .map(([message]) => String(message))
      .join('\n');

  describe('when the config directory holds no main config', () => {
    beforeEach(() => {
      getStorybookData.mockRejectedValue(new MainFileMissingError({ location: '.storybook' }));
    });

    it('names the config directory it looked in, not undefined', async () => {
      await doctor({});

      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        expect.stringContaining('.storybook: 1 problem found')
      );
      expect(reported()).toContain(
        'Could not find or evaluate your Storybook main.js config directory at'
      );
      expect(reported()).not.toContain('Unable to determine Storybook version');
      expect(reported()).not.toContain('undefined');
    });
  });

  describe('when the user named a config directory', () => {
    beforeEach(() => {
      getStorybookData.mockRejectedValue(
        new MainFileMissingError({ location: 'config/storybook' })
      );
    });

    it('names that directory in the report', async () => {
      await doctor({ configDir: 'config/storybook' });

      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        expect.stringContaining('config/storybook: 1 problem found')
      );
      expect(vi.mocked(logger.logBox)).toHaveBeenCalledWith(
        expect.stringContaining('config/storybook'),
        expect.anything()
      );
    });
  });

  describe('when the collection rejects with something that is not an Error', () => {
    beforeEach(() => {
      getStorybookData.mockRejectedValue('main.js is not readable');
    });

    it('reports the rejection as the diagnostic', async () => {
      await doctor({ configDir: '.storybook' });

      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        expect.stringContaining('.storybook: 1 problem found')
      );
      expect(reported()).toContain('❌ main.js is not readable');
    });
  });
});
