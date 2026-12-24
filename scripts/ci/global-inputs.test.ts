import rootPackage from '../../package.json' with { type: 'json' };

import { describe, expect, it } from 'vitest';

import {
  changesOnlyWorkspaceEntries,
  getWorkspaceManifestDir,
  isGlobalInput,
  isTestFixture,
} from './global-inputs.ts';

describe('isGlobalInput', () => {
  it.each([
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.npmrc',
    'nx.json',
    '.nvmrc',
    'tsconfig.json',
    'code/core/package.json',
    'code/frameworks/angular-vite/package.json',
    'code/core/tsconfig.build.json',
    'code/vitest.shared.ts',
    'code/vitest-setup.ts',
    'code/vitest.config.ts',
    'code/lib/eslint-plugin/vitest.integration.config.ts',
    'code/addons/a11y/vitest.config.ts',
    'code/builders/builder-vite/vite.config.ts',
    'code/__mocks__/fs.ts',
    'patches/@vitest-expect-npm-5.0.5-5df289c822.patch',
  ])('treats %s as a global input', (file) => {
    expect(isGlobalInput(file)).toBe(true);
  });

  it.each([
    'code/core/src/manager/App.tsx',
    'code/core/src/manager/App.test.tsx',
    'code/addons/a11y/README.md',
    'docs/get-started/introduction.mdx',
    'code/builders/builder-vite/src/vite-config.ts',
    'code/core/src/cli/vitest-config.ts',
    'code/lib/cli-storybook/src/automigrate/fixes/vitest-setup-file.ts',
  ])('does not treat %s as a global input', (file) => {
    expect(isGlobalInput(file)).toBe(false);
  });
});

describe('getWorkspaceManifestDir', () => {
  it.each(rootPackage.workspaces.packages.filter((glob) => glob.endsWith('/*')))(
    'scopes the manifest of a %s package to its directory',
    (glob) => {
      const dir = glob.replace('*', 'some-package');
      expect(getWorkspaceManifestDir(`${dir}/package.json`)).toBe(dir);
    }
  );

  it.each([
    'package.json',
    'code/package.json',
    'code/core/package.json',
    'scripts/package.json',
    'code/core/src/common/js-package-manager/fixtures/pnpm-workspace/package.json',
  ])('does not scope %s', (file) => {
    expect(getWorkspaceManifestDir(file)).toBeUndefined();
  });
});

describe('isTestFixture', () => {
  it.each([
    'code/addons/a11y/src/__snapshots__/a11yRunner.test.ts.snap',
    'code/addons/a11y/src/__fixtures__/axe-result.ts',
    'code/lib/cli-storybook/src/fixtures/main.js',
  ])('treats %s as a test fixture', (file) => {
    expect(isTestFixture(file)).toBe(true);
  });

  it.each(['code/addons/a11y/src/a11yRunner.ts', 'code/addons/a11y/README.md'])(
    'does not treat %s as a test fixture',
    (file) => {
      expect(isTestFixture(file)).toBe(false);
    }
  );
});

describe('changesOnlyWorkspaceEntries', () => {
  const dependency = (name: string, specifier: string, version: string) =>
    `      ${name}:\n        specifier: ${specifier}\n        version: ${version}\n`;
  const external = (name: string, version: string) =>
    `  ${name}@${version}:\n    resolution: {integrity: sha512-${name}-${version}}\n\n`;
  const snapshot = (key: string, dependencies = '') =>
    dependencies ? `  ${key}:\n    dependencies:\n${dependencies}\n` : `  ${key}: {}\n\n`;
  const lockfile = (dependencies: string[], externals: string[], snapshots: string[] = []) =>
    [
      "lockfileVersion: '9.0'\n\n",
      'importers:\n\n  code/frameworks/angular-vite:\n    dependencies:\n',
      ...dependencies,
      '\npackages:\n\n',
      ...externals,
      'snapshots:\n\n',
      ...snapshots,
    ].join('');

  const telejson = dependency('telejson', '9.0.0', '9.0.0');
  const locked = [
    external('magic-string', '1.1.0'),
    external('telejson', '9.0.0'),
    external('vite', '8.0.16'),
  ];
  const snapshots = [snapshot('magic-string@1.1.0'), snapshot('telejson@9.0.0')];
  const base = lockfile([telejson], locked, snapshots);

  it.each([
    ['lists a new dependency', [dependency('magic-string', '^1.1.0', '1.1.0'), telejson]],
    ['changes a specifier', [dependency('telejson', '^9.0.0', '9.0.0')]],
    ['drops a dependency', []],
    [
      'adds dependenciesMeta',
      [telejson, '    dependenciesMeta:\n      telejson:\n        built: false\n'],
    ],
  ])('holds when a workspace only %s', (_, dependencies) => {
    expect(changesOnlyWorkspaceEntries(base, lockfile(dependencies, locked, snapshots))).toBe(true);
  });

  it('holds when a new dependency brings a new peer variant of a locked package', () => {
    const variant = 'magic-string@1.1.0(vite@8.0.16)';
    const head = lockfile([dependency('magic-string', '^1.1.0', variant), telejson], locked, [
      ...snapshots,
      snapshot(variant, '      vite: 8.0.16\n'),
    ]);

    expect(changesOnlyWorkspaceEntries(base, head)).toBe(true);
  });

  it.each([
    ['resolves to another version', [external('magic-string', '1.2.0'), ...locked.slice(1)]],
    ['is added', [external('exsolve', '1.2.0'), ...locked]],
    ['is removed', locked.slice(1)],
  ])('fails when an external package %s', (_, externals) => {
    expect(changesOnlyWorkspaceEntries(base, lockfile([telejson], externals, snapshots))).toBe(
      false
    );
  });

  it('fails when a dependency resolves to another version under the same specifier', () => {
    const both = [...locked, external('telejson', '9.0.1')];
    const before = lockfile([dependency('telejson', '^9.0.0', '9.0.0')], both, snapshots);
    const after = lockfile([dependency('telejson', '^9.0.0', '9.0.1')], both, snapshots);

    expect(changesOnlyWorkspaceEntries(before, after)).toBe(false);
  });

  it('fails when a snapshot both versions hold changes', () => {
    const head = lockfile([telejson], locked, [
      snapshot('magic-string@1.1.0', '      vite: 8.0.16\n'),
      snapshots[1],
    ]);

    expect(changesOnlyWorkspaceEntries(base, head)).toBe(false);
  });
});
