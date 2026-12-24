import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';

import * as fsPromises from 'node:fs/promises';

// eslint-disable-next-line depend/ban-dependencies
import { globby } from 'globby';
import { fs as memfs, vol } from 'memfs';

import { checkFix, runFix } from '../helpers/fix-test-utils.ts';
import type { CheckOptions, RunOptions } from '../types.ts';
import { allFixes } from './index.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('globby', { spy: true });

const tsDedentDependency = allFixes.find(({ id }) => id === 'ts-dedent-dependency')!;

const IMPORT = "import { dedent } from 'ts-dedent';";

const packageManagerWith = (dependencies: Record<string, string> = {}) =>
  ({
    primaryPackageJson: { operationDir: '/project' },
    isDependencyInstalled: (name: string) => name in dependencies,
    addDependencies: vi.fn().mockResolvedValue(undefined),
  }) as unknown as JsPackageManager;

const check = (options: Partial<CheckOptions> = {}) =>
  checkFix(tsDedentDependency, {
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
  vi.mocked(globby).mockImplementation(((patterns: string[], options: object) =>
    actual.globby(patterns, { ...options, fs: memfs as never })) as never);
});

describe('ts-dedent-dependency', () => {
  it.each([
    ['a build script', '/project/scripts/verify.ts', IMPORT],
    ['the Storybook config', '/project/.storybook/preview.tsx', IMPORT],
    ['an MDX page', '/project/docs/Intro.mdx', IMPORT],
    ['a default import', '/project/src/a.js', 'import dedent from "ts-dedent"'],
    ['a require call', '/project/src/a.cjs', "const { dedent } = require('ts-dedent');"],
    ['a dynamic import', '/project/src/a.mjs', "await import('ts-dedent');"],
  ])('applies when %s imports ts-dedent', async (_, path, code) => {
    vol.fromJSON({ '/project/src/other.ts': 'export {};', [path]: code });

    await expect(check()).resolves.toEqual({ importedBy: path });
  });

  it('applies when a story outside the package imports ts-dedent', async () => {
    const story = '/ui/Button.stories.tsx';
    vol.fromJSON({ '/project/package.json': '{}', [story]: IMPORT });

    await expect(check({ storiesPaths: [story] })).resolves.toEqual({ importedBy: story });
  });

  it.each([
    ['a dependency', '/project/node_modules/pkg/index.js', IMPORT],
    ['build output', '/project/dist/index.js', IMPORT],
    ['another package name', '/project/src/a.ts', "import x from 'ts-dedent-extra';"],
    ['a plain string', '/project/src/a.ts', "const name = 'ts-dedent';"],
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
    await expect(check({ ...versions, requested: true })).resolves.toEqual({
      importedBy: '/project/src/a.ts',
    });
  });

  it('adds ts-dedent to devDependencies without installing', async () => {
    const packageManager = packageManagerWith();

    await runFix(tsDedentDependency, {
      result: { importedBy: '/project/src/a.ts' },
      packageManager,
      mainConfigPath: '/project/.storybook/main.ts',
      configDir: '/project/.storybook',
      storiesPaths: [],
      storybookVersion: '11.0.0',
    } as unknown as Omit<RunOptions<unknown>, 'files'>);

    expect(packageManager.addDependencies).toHaveBeenCalledWith(
      { type: 'devDependencies', skipInstall: true },
      ['ts-dedent@^2.2.0']
    );
  });
});
