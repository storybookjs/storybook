import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { type JsPackageManager, getProjectRelativePath } from 'storybook/internal/common';

import * as fsPromises from 'node:fs/promises';

// eslint-disable-next-line depend/ban-dependencies
import { globby } from 'globby';
import { fs as memfs, vol } from 'memfs';

import { checkFix, runFix } from '../helpers/fix-test-utils.ts';
import type { CheckOptions, Fix, RunOptions } from '../types.ts';
import { allFixes } from './index.ts';
import { tsDedentDependency } from './ts-dedent-dependency.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('globby', { spy: true });
vi.mock('storybook/internal/common', { spy: true });

// The helpers take any fix
const fix: Fix = tsDedentDependency;

const IMPORT = "import { dedent } from 'ts-dedent';";

const packageManagerWith = (dependencies: Record<string, string> = {}) =>
  ({
    primaryPackageJson: { operationDir: '/project', packageJsonPath: '/project/package.json' },
    packageJsonPaths: ['/project/package.json', '/project/packages/ui/package.json'],
    isDependencyInstalled: (name: string) => name in dependencies,
    addDependencies: vi.fn().mockResolvedValue(undefined),
  }) as unknown as JsPackageManager;

const check = (options: Partial<CheckOptions> = {}) =>
  checkFix(fix, {
    packageManager: packageManagerWith(),
    beforeVersion: '10.4.0',
    storybookVersion: '11.0.0',
    storiesPaths: [],
    ...options,
  } as CheckOptions);

beforeEach(async () => {
  vol.reset();
  vi.mocked(fsPromises.readFile).mockImplementation(memfs.promises.readFile as never);
  const actual = await vi.importActual<typeof import('globby')>('globby');
  vi.mocked(getProjectRelativePath).mockImplementation((path) => path.replace('/project/', ''));
  vi.mocked(globby).mockImplementation(((patterns: string[], options: object) =>
    actual.globby(patterns, { ...options, fs: memfs as never })) as never);
});

const found = (importedBy: string, packageJsonPath = '/project/package.json') => ({
  importedBy,
  packageJsonPath,
});

describe('ts-dedent-dependency', () => {
  it('is registered', () => {
    expect(allFixes).toContain(fix);
  });

  it.each([
    ['a build script', '/project/scripts/verify.ts', IMPORT],
    ['the Storybook config', '/project/.storybook/preview.tsx', IMPORT],
    ['an MDX page', '/project/docs/Intro.mdx', IMPORT],
    ['a default import', '/project/src/a.js', 'import dedent from "ts-dedent"'],
    ['a require call', '/project/src/a.cjs', "const { dedent } = require('ts-dedent');"],
    ['a dynamic import', '/project/src/a.mjs', "await import('ts-dedent');"],
    ['a dynamic import with backticks', '/project/src/a.mjs', 'await import(`ts-dedent`);'],
    ['a subpath', '/project/src/a.ts', "import { dedent } from 'ts-dedent/esm';"],
    ['a side-effect import', '/project/src/a.ts', "import 'ts-dedent';"],
    ['a re-export', '/project/src/a.ts', "export { dedent } from 'ts-dedent';"],
  ])('applies when %s imports ts-dedent', async (_, path, code) => {
    vol.fromJSON({ '/project/src/other.ts': 'export {};', [path]: code });

    await expect(check()).resolves.toEqual(found(path));
  });

  it('applies when a story outside the package imports ts-dedent', async () => {
    const story = '/ui/Button.stories.tsx';
    vol.fromJSON({ '/project/package.json': '{}', [story]: IMPORT });

    await expect(check({ storiesPaths: [story] })).resolves.toEqual(found(story));
  });

  it('reads the stories before it scans the project', async () => {
    const story = '/project/src/Button.stories.tsx';
    vol.fromJSON({ [story]: IMPORT, '/project/src/a.ts': IMPORT });

    await expect(check({ storiesPaths: [story] })).resolves.toEqual(found(story));
    expect(globby).not.toHaveBeenCalled();
  });

  it('scans a custom config directory', async () => {
    const preview = '/project/.config/storybook/preview.ts';
    vol.fromJSON({ [preview]: IMPORT });

    await expect(check()).resolves.toBeNull();
    await expect(check({ configDir: '/project/.config/storybook' })).resolves.toEqual(
      found(preview)
    );
  });

  it.each(['.storybook', '.config/storybook'])(
    'scans the relative config directory %s',
    async (configDir) => {
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/project');
      onTestFinished(() => cwd.mockRestore());
      const preview = `/project/${configDir}/preview.ts`;
      vol.fromJSON({ [preview]: IMPORT });

      await expect(check({ configDir })).resolves.toEqual(found(preview));
    }
  );

  it('targets the package.json of the workspace package that imports ts-dedent', async () => {
    const path = '/project/packages/ui/src/a.ts';
    vol.fromJSON({ [path]: IMPORT });

    await expect(check()).resolves.toEqual(found(path, '/project/packages/ui/package.json'));
  });

  it.each([
    ['a dependency', '/project/node_modules/pkg/index.js', IMPORT],
    ['build output', '/project/dist/index.js', IMPORT],
    ['another package name', '/project/src/a.ts', "import x from 'ts-dedent-extra';"],
    ['a plain string', '/project/src/a.ts', "const name = 'ts-dedent';"],
    ['a similar subpath name', '/project/src/a.ts', "import x from 'ts-dedent-extra/esm';"],
  ])('skips a project with ts-dedent only in %s', async (_, path, code) => {
    vol.fromJSON({ [path]: code });

    await expect(check()).resolves.toBeNull();
  });

  it('skips a project that declares ts-dedent', async () => {
    vol.fromJSON({ '/project/src/a.ts': IMPORT });

    await expect(
      check({ packageManager: packageManagerWith({ 'ts-dedent': '^2.0.0' }) })
    ).resolves.toBeNull();
  });

  it('applies within Storybook 11 only when requested by id', async () => {
    vol.fromJSON({ '/project/src/a.ts': IMPORT });
    const versions = { beforeVersion: '11.0.0', storybookVersion: '11.1.0' };

    await expect(check(versions)).resolves.toBeNull();
    await expect(check({ ...versions, requested: true })).resolves.toEqual(
      found('/project/src/a.ts')
    );
  });

  it('skips a standalone automigrate run that does not request it', async () => {
    vol.fromJSON({ '/project/src/a.ts': IMPORT });

    await expect(check({ beforeVersion: undefined })).resolves.toBeNull();
  });

  it('names the importer and the package.json in the prompt', () => {
    expect(
      tsDedentDependency.prompt(found('/project/src/a.ts', '/project/packages/ui/package.json'))
    ).toBe(
      'Add ts-dedent to devDependencies in packages/ui/package.json, because src/a.ts imports it and Storybook packages no longer depend on it'
    );
    expect(tsDedentDependency.prompt(undefined as never)).toBe(
      'Add ts-dedent to devDependencies, because your project imports it and Storybook packages no longer depend on it'
    );
  });

  it('adds ts-dedent to the devDependencies of the found package.json without installing', async () => {
    const packageManager = packageManagerWith();

    await runFix(fix, {
      result: found('/project/packages/ui/src/a.ts', '/project/packages/ui/package.json'),
      packageManager,
      mainConfigPath: '/project/.storybook/main.ts',
      configDir: '/project/.storybook',
      storiesPaths: [],
      storybookVersion: '11.0.0',
    } as unknown as Omit<RunOptions<unknown>, 'files'>);

    expect(packageManager.addDependencies).toHaveBeenCalledWith(
      {
        type: 'devDependencies',
        skipInstall: true,
        packageJsonInfo: expect.objectContaining({
          packageJsonPath: '/project/packages/ui/package.json',
          operationDir: '/project/packages/ui',
        }),
      },
      ['ts-dedent@^2.2.0']
    );
  });
});
