import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { InstallationMetadata } from 'storybook/internal/common';

import picocolors from 'picocolors';

import {
  collectPackageIssues,
  formatPackageIssues,
  getDuplicatedDependencies,
  getMismatchingVersions,
} from './getPackageIssues.ts';

vi.mock('picocolors', { spy: true });

beforeEach(() => {
  for (const color of ['bold', 'red', 'yellow', 'cyan'] as const) {
    vi.mocked(picocolors[color]).mockImplementation((text) => String(text));
  }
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

describe('getMismatchingVersions', () => {
  it('reports Storybook packages whose installed version differs from Storybook', () => {
    expect(
      getMismatchingVersions(
        installation({
          storybook: ['10.1.0'],
          '@storybook/react-vite': ['10.0.0'],
          '@storybook/react': ['10.1.0'],
        }),
        '10.1.0'
      )
    ).toEqual([{ name: '@storybook/react-vite', version: '10.0.0' }]);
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

  it('ignores the separate 0.x line of packages such as @storybook/mcp', () => {
    expect(getMismatchingVersions(installation({ '@storybook/mcp': ['0.4.1'] }), '10.1.0')).toEqual(
      []
    );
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

  it('skips packages Storybook aliases, and versions that are not semver', () => {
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

describe('collectPackageIssues', () => {
  it('lists the stale framework of a partial upgrade next to the duplicated storybook', () => {
    const installed = installation({
      storybook: ['11.0.0', '10.6.7'],
      '@storybook/react-vite': ['10.6.7'],
    });

    const issues = collectPackageIssues({
      incompatible: [],
      mismatching: getMismatchingVersions(installed, '11.0.0'),
      duplicated: getDuplicatedDependencies(installed),
    });

    expect(issues).toEqual([
      { name: '@storybook/react-vite', reasons: [{ kind: 'mismatch', version: '10.6.7' }] },
      {
        name: 'storybook',
        reasons: [{ kind: 'duplicated', versions: ['11.0.0', '10.6.7'], critical: true }],
      },
    ]);
  });

  it('gives each package one entry with every reason, critical packages first', () => {
    const issues = collectPackageIssues({
      incompatible: [
        {
          packageName: 'storybook-addon-tag-badges',
          packageVersion: '3.1.0',
          packageStorybookVersion: '^10.0.0',
          hasIncompatibleDependencies: true,
        },
        { packageName: 'compatible-addon', hasIncompatibleDependencies: false },
      ],
      mismatching: [{ name: '@storybook/react-vite', version: '10.6.7' }],
      duplicated: [
        { name: '@storybook/icons', versions: ['2.0.1', '2.0.0'], critical: false },
        { name: '@storybook/react-vite', versions: ['11.0.0', '10.6.7'], critical: true },
      ],
    });

    expect(issues.map(({ name, reasons }) => [name, reasons.map(({ kind }) => kind)])).toEqual([
      ['@storybook/react-vite', ['mismatch', 'duplicated']],
      ['storybook-addon-tag-badges', ['incompatible']],
      ['@storybook/icons', ['duplicated']],
    ]);
  });
});

describe('formatPackageIssues', () => {
  it('prints every reason under its package and each piece of advice once', () => {
    const message = formatPackageIssues(
      [
        {
          name: '@storybook/react-vite',
          reasons: [
            { kind: 'mismatch', version: '10.6.7' },
            { kind: 'duplicated', versions: ['11.0.0', '10.6.7'], critical: true },
          ],
        },
        {
          name: 'storybook-addon-tag-badges',
          reasons: [
            {
              kind: 'incompatible',
              packageVersion: '3.1.0',
              packageStorybookVersion: '^10.0.0',
              homepage: 'https://github.com/example/tag-badges',
            },
          ],
        },
        {
          name: '@storybook/icons',
          reasons: [{ kind: 'duplicated', versions: ['2.0.1', '2.0.0'], critical: false }],
        },
      ],
      { storybookVersion: '11.0.0', dedupeCommand: 'npm dedupe', infoCommand: 'npm ls' }
    );

    expect(message).toMatchInlineSnapshot(`
      "You are using Storybook 11.0.0. These packages need attention:

      @storybook/react-vite
        - 10.6.7 is installed, but Storybook is 11.0.0
        - installed in 2 versions: 11.0.0, 10.6.7 (this WILL cause unexpected behavior)

      storybook-addon-tag-badges
        - 3.1.0 depends on ^10.0.0, not Storybook 11.0.0
          Repo: https://github.com/example/tag-badges

      @storybook/icons
        - installed in 2 versions: 2.0.1, 2.0.0 (this might cause unexpected behavior)

      - Run npx storybook@latest upgrade to align your Storybook packages, or set them to 11.0.0 in your package.json.
      - Deduplicate them by running npm dedupe, or by regenerating your lockfile.
      - Update the incompatible packages, or ask their maintainers about compatibility: https://github.com/storybookjs/storybook/issues/36283
      - Find out why a package is installed by running npm ls <package-name>."
    `);
  });
});
