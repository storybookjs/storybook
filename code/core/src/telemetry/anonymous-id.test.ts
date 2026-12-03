import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { executeCommandSync } from 'storybook/internal/common';

import { fs as memfs, vol } from 'memfs';

import {
  getAnonymousProjectId,
  normalizeGitUrl,
  readOriginUrlFromGitConfig,
  unhashedProjectId,
} from './anonymous-id.ts';

vi.mock('node:fs', { spy: true });

vi.mock(import('storybook/internal/common'), async (actualModule) => {
  const actual = await actualModule();

  return {
    ...actual,
    executeCommandSync: vi.fn(actual.executeCommandSync),
    getProjectRoot: () => '/path/to/project/root',
  };
});

beforeEach(() => {
  vol.reset();
  vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
  vi.mocked(executeCommandSync).mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('normalizeGitUrl', () => {
  it('trims off https://', () => {
    expect(normalizeGitUrl('https://github.com/storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off http://', () => {
    expect(normalizeGitUrl('http://github.com/storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off git+https://', () => {
    expect(normalizeGitUrl('git+https://github.com/storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off https://username@', () => {
    expect(normalizeGitUrl('https://username@github.com/storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off http://username@', () => {
    expect(normalizeGitUrl('http://username@github.com/storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off https://username:password@', () => {
    expect(
      normalizeGitUrl('https://username:password@github.com/storybookjs/storybook.git')
    ).toEqual('github.com/storybookjs/storybook.git');
  });

  it('trims off http://username:password@', () => {
    expect(
      normalizeGitUrl('http://username:password@github.com/storybookjs/storybook.git')
    ).toEqual('github.com/storybookjs/storybook.git');
  });

  it('trims off git://', () => {
    expect(normalizeGitUrl('git://github.com/storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off git@', () => {
    expect(normalizeGitUrl('git@github.com:storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off git+ssh://git@', () => {
    expect(normalizeGitUrl('git+ssh://git@github.com:storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off ssh://git@', () => {
    expect(normalizeGitUrl('ssh://git@github.com:storybookjs/storybook.git')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('adds .git if missing', () => {
    expect(normalizeGitUrl('https://github.com/storybookjs/storybook')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off #hash', () => {
    expect(normalizeGitUrl('https://github.com/storybookjs/storybook.git#next')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });

  it('trims off extra whitespace', () => {
    expect(normalizeGitUrl('https://github.com/storybookjs/storybook.git#next\n')).toEqual(
      'github.com/storybookjs/storybook.git'
    );

    expect(normalizeGitUrl('https://github.com/storybookjs/storybook.git\n')).toEqual(
      'github.com/storybookjs/storybook.git'
    );
  });
});

describe('unhashedProjectId', () => {
  it('does not touch unix paths', () => {
    expect(
      unhashedProjectId('https://github.com/storybookjs/storybook.git\n', 'path/to/storybook')
    ).toBe('github.com/storybookjs/storybook.gitpath/to/storybook');
  });

  it('normalizes windows paths', () => {
    expect(
      unhashedProjectId('https://github.com/storybookjs/storybook.git\n', 'path\\to\\storybook')
    ).toBe('github.com/storybookjs/storybook.gitpath/to/storybook');
  });
});

describe('getAnonymousProjectId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();

    vi.spyOn(process, 'cwd').mockReturnValue('/path/to/project/root');
  });

  it('returns hashed project id for Storybook repo when git command succeeds', async () => {
    vi.mocked(executeCommandSync).mockReturnValue('git@github.com:storybookjs/storybook.git');
    const result = getAnonymousProjectId();

    expect(result).toMatch('061e4ee22a1f7c079849d97234b3be94d016fb1f24ba11878c41f8b48c0213bf');
  });

  it('returns undefined when git command fails', async () => {
    const { getAnonymousProjectId: getAnonId } = await import('./anonymous-id.ts');

    vi.mocked(executeCommandSync).mockImplementation(() => {
      throw new Error('git not available');
    });

    const result = getAnonId();

    expect(result).toBeUndefined();
  });

  it('reads origin url directly from .git/config without spawning git', async () => {
    vol.fromNestedJSON({
      '/path/to/project/root/.git/config': [
        '[core]',
        '\trepositoryformatversion = 0',
        '[remote "origin"]',
        '\turl = git@github.com:storybookjs/storybook.git',
        '\tfetch = +refs/heads/*:refs/remotes/origin/*',
      ].join('\n'),
    });

    const { getAnonymousProjectId: getAnonId } = await import('./anonymous-id.ts');
    const result = getAnonId();

    expect(result).toBe('061e4ee22a1f7c079849d97234b3be94d016fb1f24ba11878c41f8b48c0213bf');
    expect(executeCommandSync).not.toHaveBeenCalled();
  });
});

describe('readOriginUrlFromGitConfig', () => {
  it('reads origin url from a worktree pointer via commondir', () => {
    vol.fromNestedJSON({
      '/repo/.git/config': '[remote "origin"]\n\turl = https://github.com/acme/app.git\n',
      '/repo/.git/worktrees/wt/commondir': '../..\n',
      '/worktree/.git': 'gitdir: /repo/.git/worktrees/wt\n',
    });

    expect(readOriginUrlFromGitConfig('/worktree')).toBe('https://github.com/acme/app.git');
  });

  it('reads the config of the nearest repository above the working directory', () => {
    vol.fromNestedJSON({
      '/repo/.git/config': '[remote "origin"]\n\turl = https://github.com/acme/outer.git\n',
      '/repo/vendor/lib/.git/config':
        '[remote "origin"]\n\turl = https://github.com/acme/lib.git\n',
    });

    expect(readOriginUrlFromGitConfig('/repo/packages/app')).toBe(
      'https://github.com/acme/outer.git'
    );
    expect(readOriginUrlFromGitConfig('/repo/vendor/lib/src')).toBe(
      'https://github.com/acme/lib.git'
    );
  });

  it('returns undefined for a malformed gitdir pointer', () => {
    vol.fromNestedJSON({
      '/repo/.git/config': '[remote "origin"]\n\turl = https://github.com/acme/app.git\n',
      '/repo/sub/.git': 'gitdir:../.git\n',
    });

    expect(readOriginUrlFromGitConfig('/repo/sub')).toBeUndefined();
  });

  const url = 'https://github.com/acme/app.git';
  const readConfig = (config: string) => {
    vol.fromNestedJSON({ '/repo/.git/config': config });
    return readOriginUrlFromGitConfig('/repo');
  };

  it.each([
    ['the layout git writes', `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n`],
    ['CRLF line endings', `[remote "origin"]\r\n\turl = ${url}\r\n`],
    ['no spaces around the equals sign', `[remote "origin"]\nurl=${url}\n`],
    ['an upper-case section and key', `[REMOTE "origin"]\n\tURL = ${url}\n`],
    [
      'another remote before origin',
      `[remote "upstream"]\n\turl = x\n[remote "origin"]\n\turl = ${url}`,
    ],
  ])('reads the url from %s', (_, config) => {
    expect(readConfig(config)).toBe(url);
  });

  it.each([
    [
      'an includeIf section',
      `[includeIf "gitdir:~/work/"]\n\tpath = x\n[remote "origin"]\n\turl = ${url}\n`,
    ],
    [
      'worktree config',
      `[extensions]\n\tworktreeConfig = true\n[remote "origin"]\n\turl = ${url}\n`,
    ],
    [
      'a key on the section line',
      `[extensions] worktreeConfig\n[remote "origin"]\n\turl = ${url}\n`,
    ],
    ['a legacy dotted section', `[remote "origin"]\n\turl = ${url}\n[remote.origin]\n\turl = x\n`],
    ['a value continued over lines', `[remote "origin"]\n\tfetch = a \\\n\turl = ${url}\n`],
    ['a quoted url', `[remote "origin"]\n\turl = "${url}"\n`],
    ['a url with a comment', `[remote "origin"]\n\turl = ${url} # mirror\n`],
    ['a url with a space', `[remote "origin"]\n\turl = /path/with space/repo\n`],
    ['an empty url', `[remote "origin"]\n\turl = ${url}\n\turl =\n`],
    ['several urls', `[remote "origin"]\n\turl = ${url}\n\turl = x\n`],
    ['a non-ASCII character', `[remote "origin"]\n\turl = https://example.com/ünï.git\n`],
    ['a syntax error', `[remote "origin"]\n\turl = ${url}\n[broken\n`],
  ])('returns undefined for %s', (_, config) => {
    expect(readConfig(config)).toBeUndefined();
  });

  it.each(['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG'])(
    'returns undefined when %s is set',
    (variable) => {
      vi.stubEnv(variable, '/custom/location');

      expect(readConfig(`[remote "origin"]\n\turl = ${url}\n`)).toBeUndefined();
    }
  );
});
