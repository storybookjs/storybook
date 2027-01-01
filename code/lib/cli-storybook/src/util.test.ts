import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  MainFileEvaluationError,
  UpgradeStorybookConfigDirNotFoundError,
  YarnPnpNotSupportedError,
} from 'storybook/internal/server-errors';

import type { UpgradeOptions } from './upgrade.ts';
import {
  type CollectProjectsErrorResult,
  findStorybookProjects,
  formatUnreadableProjects,
  getProjects,
  hasYarnPnpLoader,
} from './util.ts';

let root: string;

const createFixture = (files: Record<string, string>) => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'storybook-find-projects-')));
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
};

afterEach(() => {
  vi.restoreAllMocks();
  if (root) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('findStorybookProjects', () => {
  it('ignores .storybook directories inside node_modules, whatever the .gitignore says', async () => {
    createFixture({
      '.gitignore': '**/**/node_modules/\n',
      'packages/ui/.storybook/main.ts': 'export default {};',
      'node_modules/@nx/storybook/files/project-files/.storybook/main.ts': 'export default {};',
    });

    expect(await findStorybookProjects(root)).toEqual([
      join(root, 'packages/ui/.storybook').replace(/\\/g, '/'),
    ]);
  });

  it('finds every project outside a git repository', async () => {
    createFixture({
      '.gitignore': 'generated/\n',
      'generated/app/.storybook/main.ts': 'export default {};',
    });

    expect(await findStorybookProjects(root)).toEqual([
      join(root, 'generated/app/.storybook').replace(/\\/g, '/'),
    ]);
  });
});

describe('findStorybookProjects in a git repository', () => {
  it('skips .storybook directories that git ignores', async () => {
    createFixture({
      '.gitignore': 'generated/\n',
      'packages/ui/.storybook/main.ts': 'export default {};',
      'generated/app/.storybook/main.ts': 'export default {};',
    });
    execFileSync('git', ['init', '-q'], { cwd: root });

    expect(await findStorybookProjects(root)).toEqual([
      join(root, 'packages/ui/.storybook').replace(/\\/g, '/'),
    ]);
  });

  it('finds a new .storybook directory that only ignores some of its files', async () => {
    createFixture({
      'app/.storybook/.gitignore': '*\n!*.ts\n',
      'app/.storybook/main.ts': 'export default {};',
    });
    execFileSync('git', ['init', '-q'], { cwd: root });

    expect(await findStorybookProjects(root)).toEqual([
      join(root, 'app/.storybook').replace(/\\/g, '/'),
    ]);
  });

  it('skips ignored .storybook directories under an allow-list .gitignore', async () => {
    createFixture({
      '.gitignore': '*\n!*/\n!**/*.ts\ngenerated/\n',
      'app/.storybook/main.ts': 'export default {};',
      'generated/x/.storybook/main.ts': 'export default {};',
    });
    execFileSync('git', ['init', '-q'], { cwd: root });

    expect(await findStorybookProjects(root)).toEqual([
      join(root, 'app/.storybook').replace(/\\/g, '/'),
    ]);
  });

  // Windows does not allow `:` in a file name.
  it.skipIf(process.platform === 'win32')(
    'reads a directory named like :gen as a path',
    async () => {
      createFixture({
        ':gen/.storybook/main.ts': 'export default {};',
        'gen/.gitignore': '*\n',
      });
      execFileSync('git', ['init', '-q'], { cwd: root });

      expect(await findStorybookProjects(root)).toEqual([
        join(root, ':gen/.storybook').replace(/\\/g, '/'),
      ]);
    }
  );

  it('skips .storybook directories that a submodule ignores', async () => {
    createFixture({
      'vendor/.gitignore': 'generated/\n',
      'vendor/.storybook/main.ts': 'export default {};',
      'vendor/generated/.storybook/main.ts': 'export default {};',
    });
    const vendor = join(root, 'vendor');
    execFileSync('git', ['init', '-q'], { cwd: vendor });
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@test',
        'commit',
        '-q',
        '--allow-empty',
        '-m',
        'x',
      ],
      { cwd: vendor }
    );
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['add', 'vendor'], { cwd: root, stdio: 'ignore' });

    expect(await findStorybookProjects(root)).toEqual([
      join(root, 'vendor/.storybook').replace(/\\/g, '/'),
    ]);
  });
});

describe('findStorybookProjects with a repository inside an ignored directory', () => {
  it('skips the .storybook directories of that repository', async () => {
    createFixture({
      '.gitignore': 'repros/\n',
      'packages/ui/.storybook/main.ts': 'export default {};',
      'repros/clone/.storybook/main.ts': 'export default {};',
    });
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['init', '-q'], { cwd: join(root, 'repros/clone') });

    expect(await findStorybookProjects(root)).toEqual([
      join(root, 'packages/ui/.storybook').replace(/\\/g, '/'),
    ]);
  });
});

describe('findStorybookProjects in a directory that git ignores', () => {
  it('still finds the project', async () => {
    createFixture({
      '.gitignore': 'repro/\n',
      'repro/app/.storybook/main.ts': 'export default {};',
    });
    execFileSync('git', ['init', '-q'], { cwd: root });

    const cwd = join(root, 'repro/app');
    expect(await findStorybookProjects(cwd)).toEqual([join(cwd, '.storybook').replace(/\\/g, '/')]);
  });
});

describe('getProjects', () => {
  it('asks for --config-dir instead of prompting when --yes finds no .storybook directory', async () => {
    createFixture({ 'storybook/main.ts': 'export default {};' });
    vi.spyOn(process, 'cwd').mockReturnValue(root);

    await expect(getProjects({ yes: true } as UpgradeOptions)).rejects.toThrow(
      UpgradeStorybookConfigDirNotFoundError
    );
  });
});

describe('hasYarnPnpLoader', () => {
  it('ignores the parent Yarn PnP loader when a relative config dir points into a pnpm project', () => {
    createFixture({
      'yarn.lock': '',
      '.pnp.cjs': '',
      'examples/standalone/pnpm-lock.yaml': '',
    });
    vi.spyOn(process, 'cwd').mockReturnValue(join(root, 'examples/standalone/packages/ui'));

    expect(hasYarnPnpLoader('../../.storybook')).toBe(false);
  });
});

describe('formatUnreadableProjects', () => {
  const unreadable = (error: unknown): CollectProjectsErrorResult => ({
    configDir: 'packages/c/.storybook',
    error: error as Error,
  });
  const reason = (error: unknown) =>
    formatUnreadableProjects([unreadable(error)])
      .replaceAll('\\', '/')
      .split('.storybook: ')[1];

  it('names each project under one heading', () => {
    expect(
      formatUnreadableProjects([unreadable(new Error('a')), unreadable(new Error('b'))]).split('\n')
    ).toEqual([
      'Not upgrading these Storybook projects, because Storybook could not read them:',
      expect.stringMatching(/c[\\/]\.storybook: a$/),
      expect.stringMatching(/c[\\/]\.storybook: b$/),
    ]);
  });

  it('gives the first line of the error that the main config threw', () => {
    expect(
      reason(
        new MainFileEvaluationError({
          location: 'packages/c/.storybook/main.ts',
          error: new Error("Cannot find package 'shared' imported from main.ts\n    at stack"),
        })
      )
    ).toBe("Cannot find package 'shared' imported from main.ts");
  });

  it('gives the syntax error, not only the line that announces it', () => {
    expect(
      reason(new Error('Transform failed with 1 error:\n<stdin>:1:26: ERROR: Unexpected "}"'))
    ).toBe('Transform failed with 1 error: <stdin>:1:26: ERROR: Unexpected "}"');
  });

  it('gives a throw that is not an Error', () => {
    expect(reason('x')).toBe('x');
  });

  it("links the Yarn Plug'n'Play guide once below the list", () => {
    expect(
      formatUnreadableProjects([
        unreadable(new YarnPnpNotSupportedError()),
        unreadable(new YarnPnpNotSupportedError()),
      ])
        .split('\n')
        .slice(3)
    ).toEqual([
      "More info on Yarn Plug'n'Play: https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#yarn-pnp-support-removed",
    ]);
  });
});
