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
  const workspace = (dependencies: string) =>
    `"@storybook/angular-vite@workspace:code/frameworks/angular-vite":\n  version: 0.0.0-use.local\n  resolution: "@storybook/angular-vite@workspace:code/frameworks/angular-vite"\n  dependencies:\n${dependencies}`;
  const external = (name: string, version: string) =>
    `"${name}@npm:^${version}":\n  version: ${version}\n  resolution: "${name}@npm:${version}"`;
  const lockfile = (...entries: string[]) =>
    ['__metadata:\n  version: 10\n  cacheKey: 10c0', ...entries].join('\n\n');

  const base = lockfile(workspace('    telejson: "npm:9.0.0"'), external('magic-string', '1.1.0'));

  it('holds when only a workspace entry lists a new dependency', () => {
    const head = lockfile(
      workspace('    magic-string: "npm:^1.1.0"\n    telejson: "npm:9.0.0"'),
      external('magic-string', '1.1.0')
    );
    expect(changesOnlyWorkspaceEntries(base, head)).toBe(true);
  });

  it.each([
    [
      'resolves to another version',
      lockfile(workspace('    telejson: "npm:9.0.0"'), external('magic-string', '1.2.0')),
    ],
    [
      'is added',
      lockfile(
        workspace('    telejson: "npm:9.0.0"'),
        external('magic-string', '1.1.0'),
        external('exsolve', '1.2.0')
      ),
    ],
    ['is removed', lockfile(workspace('    telejson: "npm:9.0.0"'))],
  ])('fails when an external package %s', (_, head) => {
    expect(changesOnlyWorkspaceEntries(base, head)).toBe(false);
  });
});
