// Real temp git repositories: the probe runs git itself.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dirname, join } from 'pathe';

import { probeConfigGit } from './probe-config-git.ts';

let root: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'sb-probe-config-git-')));
  // Keeps git from finding a repository above the temp dir.
  vi.stubEnv('GIT_CEILING_DIRECTORIES', dirname(root));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const git = (cwd: string, args: string[], date = '2024-03-05T10:20:30+02:00') =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ],
    { cwd, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }
  );

const addFile = (path: string, content = '') => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const commitAll = (message: string, date?: string) => {
  git(root, ['add', '-A']);
  git(root, ['commit', '-m', message], date);
};

const probe = (configDir = '.storybook') => probeConfigGit(join(root, configDir));

describe('probeConfigGit', () => {
  it('reports no-git outside a repository', async () => {
    addFile('.storybook/main.ts');

    expect(await probe()).toEqual({ state: 'no-git' });
  });

  it('reports no-git when git is not installed', async () => {
    git(root, ['init', '-q']);
    addFile('.storybook/main.ts');
    commitAll('add storybook');
    const empty = join(root, 'empty-bin');
    mkdirSync(empty);
    vi.stubEnv('PATH', empty);

    expect(await probe()).toEqual({ state: 'no-git' });
  });

  it('reports tracked with the author date of the first commit, in UTC', async () => {
    git(root, ['init', '-q']);
    addFile('.storybook/main.ts');
    commitAll('add storybook', '2024-03-05T10:20:30+02:00');
    addFile('.storybook/preview.ts');
    commitAll('add preview', '2025-01-01T00:00:00Z');

    expect(await probe()).toEqual({ state: 'tracked', since: '2024-03-05T08:20:30Z' });
  });

  it('reports a config dir in a nested package', async () => {
    git(root, ['init', '-q']);
    addFile('packages/ui/.storybook/main.ts');
    commitAll('add storybook', '2024-03-05T08:20:30Z');

    expect(await probe('packages/ui/.storybook')).toEqual({
      state: 'tracked',
      since: '2024-03-05T08:20:30Z',
    });
  });

  it('reports untracked when the main config is not in git', async () => {
    git(root, ['init', '-q']);
    addFile('README.md');
    commitAll('init');
    addFile('.storybook/main.ts');

    expect(await probe()).toEqual({ state: 'untracked' });
  });

  it('reports untracked when the config dir is staged but never committed', async () => {
    git(root, ['init', '-q']);
    addFile('README.md');
    commitAll('init');
    addFile('.storybook/main.ts');
    git(root, ['add', '-A']);

    expect(await probe()).toEqual({ state: 'untracked' });
  });

  it('reports untracked when the config dir is staged in a repository with no commit', async () => {
    git(root, ['init', '-q']);
    addFile('.storybook/main.ts');
    git(root, ['add', '-A']);

    expect(await probe()).toEqual({ state: 'untracked' });
  });

  it('reports tracked with the first date when the main config was renamed and not committed', async () => {
    git(root, ['init', '-q']);
    addFile('.storybook/main.js');
    addFile('.storybook/preview.js');
    commitAll('add storybook', '2019-06-01T12:00:00Z');
    renameSync(join(root, '.storybook/main.js'), join(root, '.storybook/main.ts'));

    expect(await probe()).toEqual({ state: 'tracked', since: '2019-06-01T12:00:00Z' });
  });

  it('reports moved when the first commit moved the config dir there', async () => {
    git(root, ['init', '-q']);
    addFile('.storybook/main.ts', 'export default {};');
    commitAll('add storybook', '2020-01-01T00:00:00Z');
    mkdirSync(join(root, 'packages/ui'), { recursive: true });
    git(root, ['mv', '.storybook', 'packages/ui/.storybook']);
    commitAll('move into a package', '2024-01-01T00:00:00Z');

    expect(await probe('packages/ui/.storybook')).toEqual({ state: 'moved' });
  });

  it('reports tracked for a config dir that a commit adds while it deletes a file in another one', async () => {
    git(root, ['init', '-q']);
    addFile('apps/a/.storybook/main.ts');
    addFile('apps/a/.storybook/preview.ts');
    commitAll('add storybook a', '2020-01-01T00:00:00Z');
    rmSync(join(root, 'apps/a/.storybook/preview.ts'));
    addFile('apps/b/.storybook/main.ts');
    commitAll('add storybook b', '2024-01-01T00:00:00Z');

    expect(await probe('apps/b/.storybook')).toEqual({
      state: 'tracked',
      since: '2024-01-01T00:00:00Z',
    });
  });

  it('reports tracked when the other config dir has a path that git quotes', async () => {
    git(root, ['init', '-q']);
    addFile('apps/日本語/.storybook/main.ts');
    addFile('apps/日本語/.storybook/preview.ts');
    commitAll('add storybook a', '2020-01-01T00:00:00Z');
    rmSync(join(root, 'apps/日本語/.storybook/preview.ts'));
    addFile('apps/b/.storybook/main.ts');
    commitAll('add storybook b', '2024-01-01T00:00:00Z');

    expect(await probe('apps/b/.storybook')).toEqual({
      state: 'tracked',
      since: '2024-01-01T00:00:00Z',
    });
  });

  it('reports tracked for a config dir from the first commit when git hides root commit diffs', async () => {
    git(root, ['init', '-q']);
    git(root, ['config', 'log.showRoot', 'false']);
    addFile('.storybook/main.ts');
    commitAll('initial commit', '2020-01-01T00:00:00Z');
    addFile('README.md');
    commitAll('readme', '2024-01-01T00:00:00Z');

    expect(await probe()).toEqual({ state: 'tracked', since: '2020-01-01T00:00:00Z' });
  });

  it('reports shallow in a shallow clone', async () => {
    const origin = join(root, 'origin');
    mkdirSync(origin);
    git(origin, ['init', '-q']);
    mkdirSync(join(origin, '.storybook'));
    writeFileSync(join(origin, '.storybook/main.ts'), '');
    git(origin, ['add', '-A']);
    git(origin, ['commit', '-m', 'one']);
    writeFileSync(join(origin, 'README.md'), '');
    git(origin, ['add', '-A']);
    git(origin, ['commit', '-m', 'two']);
    git(root, ['clone', '-q', '--depth', '1', pathToFileURL(origin).href, 'clone']);

    expect(await probe('clone/.storybook')).toEqual({ state: 'shallow' });
  });

  // Windows: a hanging fake git would be a `.cmd` shim, and stopping it leaves its child running.
  it.skipIf(process.platform === 'win32')(
    'reports timeout and stops git when the time is up',
    async () => {
      // A fake git that hangs. `exec` makes it one process, as git is, so killing it ends it.
      const bin = join(root, 'bin');
      mkdirSync(bin);
      writeFileSync(join(bin, 'git'), '#!/bin/sh\nexec sleep 10\n');
      chmodSync(join(bin, 'git'), 0o755);
      vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH}`);
      addFile('.storybook/main.ts');

      const started = Date.now();
      expect(await probeConfigGit(join(root, '.storybook'), 1000)).toEqual({ state: 'timeout' });
      expect(Date.now() - started).toBeLessThan(3000);
    },
    10_000
  );
});
