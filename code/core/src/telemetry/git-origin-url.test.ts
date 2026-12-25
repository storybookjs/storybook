import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readOriginUrlFromGitConfig } from './git-origin-url.ts';

const url = 'https://github.com/acme/app.git';
const originConfig = (originUrl: string) => `[remote "origin"]\n\turl = ${originUrl}\n`;

let root: string;

const write = (files: Record<string, string>) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
};

const readConfig = (config: string) => {
  write({ 'repo/.git/config': config });
  return readOriginUrlFromGitConfig(join(root, 'repo'));
};

const gitEnvOverrides = [
  'GIT_DIR',
  'GIT_COMMON_DIR',
  'GIT_CEILING_DIRECTORIES',
  'GIT_CONFIG',
  'GIT_CONFIG_COUNT',
  'GIT_CONFIG_PARAMETERS',
];

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'sb-telemetry-git-origin-url-')));
  // A developer's shell may export one of these.
  gitEnvOverrides.forEach((variable) => vi.stubEnv(variable, undefined));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe('readOriginUrlFromGitConfig', () => {
  it('reads the origin url of a worktree through its gitdir pointer and commondir', () => {
    write({
      'repo/.git/config': originConfig(url),
      'repo/.git/worktrees/wt/commondir': '../..\n',
      'worktree/.git': `gitdir: ${join(root, 'repo/.git/worktrees/wt')}\n`,
    });

    expect(readOriginUrlFromGitConfig(join(root, 'worktree'))).toBe(url);
  });

  it('reads the origin url of a submodule through its relative gitdir pointer', () => {
    write({
      'repo/.git/modules/lib/config': originConfig('https://github.com/acme/lib.git'),
      'repo/vendor/lib/.git': 'gitdir: ../../.git/modules/lib\n',
    });

    expect(readOriginUrlFromGitConfig(join(root, 'repo/vendor/lib'))).toBe(
      'https://github.com/acme/lib.git'
    );
  });

  it('reads the config of the nearest repository above the working directory', () => {
    write({
      'repo/.git/config': originConfig('https://github.com/acme/outer.git'),
      'repo/vendor/lib/.git/config': originConfig('https://github.com/acme/lib.git'),
      'repo/packages/app/package.json': '{}',
      'repo/vendor/lib/src/index.js': '',
    });

    expect(readOriginUrlFromGitConfig(join(root, 'repo/packages/app'))).toBe(
      'https://github.com/acme/outer.git'
    );
    expect(readOriginUrlFromGitConfig(join(root, 'repo/vendor/lib/src'))).toBe(
      'https://github.com/acme/lib.git'
    );
  });

  it('returns undefined when the nearest repository has no readable config', () => {
    write({
      'repo/.git/config': originConfig(url),
      'repo/vendor/lib/.git/HEAD': 'ref: refs/heads/main\n',
    });

    expect(readOriginUrlFromGitConfig(join(root, 'repo/vendor/lib'))).toBeUndefined();
  });

  it('returns undefined for a malformed gitdir pointer', () => {
    write({
      'repo/.git/config': originConfig(url),
      'repo/sub/.git': 'gitdir:../.git\n',
    });

    expect(readOriginUrlFromGitConfig(join(root, 'repo/sub'))).toBeUndefined();
  });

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

  it.each(gitEnvOverrides)('returns undefined when %s is set', (variable) => {
    vi.stubEnv(variable, '/custom/location');

    expect(readConfig(originConfig(url))).toBeUndefined();
  });
});
