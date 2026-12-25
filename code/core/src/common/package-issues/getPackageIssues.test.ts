import { stripVTControlCharacters } from 'node:util';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from '../js-package-manager/JsPackageManager.ts';
import type { InstallationMetadata } from '../js-package-manager/types.ts';

import { getIncompatibleStorybookPackages } from './getIncompatibleStorybookPackages.ts';
import {
  type PackageIssuesReport,
  formatPackageIssues,
  getDuplicatedDependencies,
  getMismatchingVersions,
  getPackageIssues,
  mergePackageIssues,
} from './getPackageIssues.ts';

vi.mock('./getIncompatibleStorybookPackages.ts', { spy: true });

beforeEach(() => {
  vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([]);
});

const installation = (installed: Record<string, string[]>): InstallationMetadata => ({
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
});

const issuesFor = async (
  installed: Record<string, string[]> | undefined,
  storybookVersion = '11.0.0'
) =>
  getPackageIssues({
    storybookVersion,
    packageManager: {
      findInstallations: async () => installed && installation(installed),
    } as unknown as JsPackageManager,
  });

const print = (report: PackageIssuesReport | undefined) =>
  report && stripVTControlCharacters(formatPackageIssues(report));

describe('getMismatchingVersions', () => {
  it('reports Storybook packages none of whose installed versions match storybook', () => {
    expect(
      getMismatchingVersions(
        installation({
          '@storybook/react-vite': ['10.0.0'],
          '@storybook/react': ['10.1.0', '10.0.0'],
          '@storybook/addon-a11y': ['10.0.5'],
        }),
        '10.1.0'
      )
    ).toEqual([
      { name: '@storybook/react-vite', version: '10.0.0', critical: false },
      { name: '@storybook/addon-a11y', version: '10.0.5', critical: false },
    ]);
  });

  it('counts a different major as critical', () => {
    expect(
      getMismatchingVersions(installation({ '@storybook/react-vite': ['10.6.7'] }), '11.0.0')
    ).toEqual([{ name: '@storybook/react-vite', version: '10.6.7', critical: true }]);
  });

  it.each([
    ['@analogjs/storybook-angular', '@storybook/angular'],
    ['@storybook-astro/framework', '@storybook/react'],
  ])('ignores the version of the community framework %s', (communityFramework, renderer) => {
    expect(
      getMismatchingVersions(
        installation({ [communityFramework]: ['2.9.7'], [renderer]: ['10.1.0'] }),
        '10.1.0'
      )
    ).toEqual([]);
  });

  it('ignores the 0.x line of packages such as @storybook/mcp, and versions that are not semver', () => {
    expect(
      getMismatchingVersions(
        installation({ '@storybook/mcp': ['0.4.1'], '@storybook/react': ['link:../react'] }),
        '10.1.0'
      )
    ).toEqual([]);
  });
});

describe('getDuplicatedDependencies', () => {
  it('counts duplicated renderers and frameworks across majors as critical', () => {
    expect(
      getDuplicatedDependencies(
        installation({
          '@storybook/react': ['11.0.0', '10.6.7'],
          '@storybook/react-vite': ['11.0.0', '10.6.7'],
          '@storybook/icons': ['2.0.1', '2.0.0'],
        })
      )
    ).toEqual([
      { name: '@storybook/react', versions: ['11.0.0', '10.6.7'], critical: true },
      { name: '@storybook/react-vite', versions: ['11.0.0', '10.6.7'], critical: true },
      { name: '@storybook/icons', versions: ['2.0.1', '2.0.0'], critical: false },
    ]);
  });

  it('skips packages Storybook aliases, and does not count versions that are not semver as a second major', () => {
    expect(
      getDuplicatedDependencies(
        installation({
          '@storybook/csf': ['0.1.0', '0.2.0'],
          storybook: ['11.0.0', 'link:../storybook'],
        })
      )
    ).toEqual([{ name: 'storybook', versions: ['11.0.0', 'link:../storybook'], critical: false }]);
  });
});

describe('getPackageIssues', () => {
  it('compares with the installed storybook, not the version upgrade targets', async () => {
    expect(
      await issuesFor(
        {
          storybook: ['10.6.7'],
          '@storybook/react-vite': ['10.6.7'],
          '@storybook/react': ['10.6.7'],
        },
        '11.0.0'
      )
    ).toBeUndefined();
  });

  it('names the installed storybook in a mismatch found by an upgrade dry run', async () => {
    const report = await issuesFor(
      { storybook: ['10.6.7'], '@storybook/react': ['10.5.0'] },
      '11.0.0'
    );

    expect(print(report)).toMatchInlineSnapshot(`
      "These packages need attention:

      @storybook/react
        - 10.5.0 is installed, but storybook is 10.6.7

      - Set each Storybook package to the version of storybook in your package.json, or run npx storybook@10.6.7 upgrade."
    `);
  });

  it('advises finding the older copy, not deduplicating, for two majors of any package', async () => {
    const report = await issuesFor({
      storybook: ['11.0.0'],
      '@storybook/builder-vite': ['11.0.0', '10.6.7'],
    });

    expect(print(report)).toMatchInlineSnapshot(`
      "These packages need attention:

      @storybook/builder-vite
        - installed in 2 versions: 11.0.0, 10.6.7 (this might cause unexpected behavior)

      - Two major versions of a package can't be deduplicated. Find what requires the older one with npm ls <package-name> and update it."
    `);
  });

  it('names the stale framework of a partial upgrade next to the duplicated storybook', async () => {
    const report = await issuesFor({
      storybook: ['11.0.0', '10.6.7'],
      '@storybook/react-vite': ['10.6.7'],
    });

    expect(print(report)).toMatchInlineSnapshot(`
      "These packages need attention:

      @storybook/react-vite
        - 10.6.7 is installed, but storybook is 11.0.0

      storybook
        - installed in 2 versions: 11.0.0, 10.6.7 (this WILL cause unexpected behavior)

      - Set each Storybook package to the version of storybook in your package.json, or run npx storybook@11.0.0 upgrade.
      - Two major versions of a package can't be deduplicated. Find what requires the older one with npm ls <package-name> and update it."
    `);
  });

  describe('with an incompatible addon', () => {
    beforeEach(() => {
      vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
        {
          packageName: 'storybook-addon-tag-badges',
          packageVersion: '3.1.0',
          packageStorybookVersion: '^10.0.0',
          homepage: 'https://github.com/example/tag-badges',
          hasIncompatibleDependencies: true,
        },
        { packageName: 'compatible-addon', hasIncompatibleDependencies: false },
      ]);
    });

    it('lists it with every other reason, and the advice for each kind once', async () => {
      const report = await issuesFor({
        storybook: ['11.0.0'],
        '@storybook/addon-a11y': ['11.0.1'],
        '@storybook/icons': ['2.0.1', '2.0.0'],
      });

      expect(print(report)).toMatchInlineSnapshot(`
      "These packages need attention:

      storybook-addon-tag-badges
        - 3.1.0 requires Storybook ^10.0.0, which excludes 11.0.0
        Homepage: https://github.com/example/tag-badges

      @storybook/addon-a11y
        - 11.0.1 is installed, but storybook is 11.0.0

      @storybook/icons
        - installed in 2 versions: 2.0.1, 2.0.0 (this might cause unexpected behavior)

      - Set each Storybook package to the version of storybook in your package.json, or run npx storybook@11.0.0 upgrade.
      - Deduplicate the packages installed in several versions by running npm dedupe, or by regenerating your lockfile. npm ls <package-name> shows why a package is installed.
      - Update the incompatible packages, or ask their maintainers about compatibility: https://github.com/storybookjs/storybook/issues/36283"
    `);
    });

    it('reports it when the package manager cannot list the installed versions', async () => {
      expect(print(await issuesFor(undefined))).toMatchInlineSnapshot(`
        "These packages need attention:

        storybook-addon-tag-badges
          - 3.1.0 requires Storybook ^10.0.0, which excludes 11.0.0
          Homepage: https://github.com/example/tag-badges

        - Update the incompatible packages, or ask their maintainers about compatibility: https://github.com/storybookjs/storybook/issues/36283"
      `);
    });
  });
});

describe('mergePackageIssues', () => {
  it('lists each package once across projects, naming the projects a reason is limited to', async () => {
    const shared = { storybook: ['11.0.0', '10.6.7'] };
    const web = await issuesFor({ ...shared, '@storybook/icons': ['2.0.1', '2.0.0'] });
    const docs = await issuesFor(shared);

    expect(
      print(
        mergePackageIssues([
          { project: 'apps/web', report: web! },
          { project: 'apps/docs', report: docs! },
        ])
      )
    ).toMatchInlineSnapshot(`
      "These packages need attention:

      storybook
        - installed in 2 versions: 11.0.0, 10.6.7 (this WILL cause unexpected behavior)

      @storybook/icons
        - installed in 2 versions: 2.0.1, 2.0.0 (this might cause unexpected behavior) (in apps/web)

      - Two major versions of a package can't be deduplicated. Find what requires the older one with npm ls <package-name> and update it.
      - Deduplicate the packages installed in several versions by running npm dedupe, or by regenerating your lockfile. npm ls <package-name> shows why a package is installed."
    `);
  });

  it('merges the same duplicates found in a different order', async () => {
    const web = await issuesFor({ storybook: ['11.0.0', '10.6.7'] });
    const docs = await issuesFor({ storybook: ['10.6.7', '11.0.0'] });

    const merged = mergePackageIssues([
      { project: 'apps/web', report: web! },
      { project: 'apps/docs', report: docs! },
    ]);

    expect(merged.issues).toEqual([
      {
        name: 'storybook',
        reasons: [{ kind: 'duplicated', versions: ['11.0.0', '10.6.7'], critical: true }],
      },
    ]);
  });

  it('takes the package manager commands from a project that could list its packages', async () => {
    const docs = await issuesFor({ storybook: ['11.0.0', '10.6.7'] });

    const merged = mergePackageIssues([
      { project: 'apps/web', report: { issues: [], dedupeCommand: '', infoCommand: '' } },
      { project: 'apps/docs', report: docs! },
    ]);

    expect(merged).toMatchObject({ dedupeCommand: 'npm dedupe', infoCommand: 'npm ls' });
  });
});

describe('formatPackageIssues', () => {
  it('leaves the package manager commands out of the advice when it has none', () => {
    const message = stripVTControlCharacters(
      formatPackageIssues({
        issues: [
          {
            name: 'storybook',
            reasons: [{ kind: 'duplicated', versions: ['11.0.0', '10.6.7'], critical: true }],
          },
          {
            name: '@storybook/icons',
            reasons: [{ kind: 'duplicated', versions: ['2.0.1', '2.0.0'], critical: false }],
          },
        ],
      })
    );

    expect(message).not.toContain('undefined');
    expect(message).toContain(
      "- Two major versions of a package can't be deduplicated. Find what requires the older one and update it."
    );
    expect(message).toContain(
      '- Deduplicate the packages installed in several versions by regenerating your lockfile.'
    );
  });
});
