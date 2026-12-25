import { realpathSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { executeCommandSync, getProjectRoot } from 'storybook/internal/common';

import {
  getAnonymousProjectId,
  getConfigId,
  normalizeGitUrl,
  unhashedProjectId,
} from './anonymous-id.ts';
import { readOriginUrlFromGitConfig } from './git-origin-url.ts';
import { oneWayHash } from './one-way-hash.ts';

vi.mock('./git-origin-url.ts', () => ({ readOriginUrlFromGitConfig: vi.fn() }));

vi.mock('node:fs', { spy: true });
vi.mock(import('storybook/internal/common'), async (actualModule) => {
  const actual = await actualModule();

  return {
    ...actual,
    executeCommandSync: vi.fn(actual.executeCommandSync),
    getProjectRoot: vi.fn(() => '/path/to/project/root'),
  };
});

beforeEach(() => {
  vi.mocked(executeCommandSync).mockReset();
  vi.mocked(readOriginUrlFromGitConfig).mockReset();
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

  it('uses the origin url from .git/config without spawning git', async () => {
    vi.mocked(readOriginUrlFromGitConfig).mockReturnValue(
      'git@github.com:storybookjs/storybook.git'
    );
    const { getAnonymousProjectId: getAnonId } = await import('./anonymous-id.ts');

    expect(getAnonId()).toBe('061e4ee22a1f7c079849d97234b3be94d016fb1f24ba11878c41f8b48c0213bf');
    expect(executeCommandSync).not.toHaveBeenCalled();
  });
});

describe('getConfigId', () => {
  const remoteUrl = 'git@github.com:storybookjs/storybook.git';

  it('hashes the origin remote with the real path of the config dir from the project root', () => {
    // A symlinked project root, as /var is on macOS.
    vi.spyOn(realpathSync, 'native').mockImplementation(((path: string) =>
      path.replace(/^\/var\//, '/private/var/')) as unknown as typeof realpathSync.native);
    vi.mocked(getProjectRoot).mockReturnValue('/private/var/repo');
    vi.mocked(executeCommandSync).mockReturnValue(remoteUrl);

    const ui = getConfigId('/var/repo/packages/ui/.storybook');
    const docs = getConfigId('/var/repo/packages/docs/.storybook');

    expect(ui).toBe(oneWayHash(unhashedProjectId(remoteUrl, 'packages/ui/.storybook')));
    expect(docs).toBe(oneWayHash(unhashedProjectId(remoteUrl, 'packages/docs/.storybook')));
    expect(ui).not.toBe(docs);
  });

  it('gives a Windows project the same id as the same project on macOS or Linux', () => {
    vi.spyOn(realpathSync, 'native').mockImplementation(
      ((path: string) => path) as unknown as typeof realpathSync.native
    );
    vi.mocked(getProjectRoot).mockReturnValue('C:\\Users\\dev\\repo');
    vi.mocked(executeCommandSync).mockReturnValue(remoteUrl);

    expect(getConfigId('C:\\Users\\dev\\repo\\packages\\ui\\.storybook')).toBe(
      oneWayHash(unhashedProjectId(remoteUrl, 'packages/ui/.storybook'))
    );
  });

  it('gives one id for two spellings of the same config dir', () => {
    // Stands in for Windows, where the native realpath returns the case on disk.
    vi.spyOn(realpathSync, 'native').mockImplementation(((path: string) =>
      path.replace(/\.storybook$/i, '.storybook')) as unknown as typeof realpathSync.native);
    vi.mocked(getProjectRoot).mockReturnValue('C:\\repo');
    vi.mocked(executeCommandSync).mockReturnValue(remoteUrl);

    const typedUpper = getConfigId('C:\\repo\\apps\\web\\.Storybook');
    const typedLower = getConfigId('C:\\repo\\apps\\web\\.storybook');

    expect(typedUpper).toBe(typedLower);
    expect(typedUpper).toBe(oneWayHash(unhashedProjectId(remoteUrl, 'apps/web/.storybook')));
  });

  it('uses the origin url from .git/config without spawning git', () => {
    vi.spyOn(realpathSync, 'native').mockImplementation(
      ((path: string) => path) as unknown as typeof realpathSync.native
    );
    vi.mocked(getProjectRoot).mockReturnValue('/repo');
    vi.mocked(readOriginUrlFromGitConfig).mockReturnValue(remoteUrl);

    expect(getConfigId('/repo/apps/web/.storybook')).toBe(
      oneWayHash(unhashedProjectId(remoteUrl, 'apps/web/.storybook'))
    );
    expect(executeCommandSync).not.toHaveBeenCalled();
  });

  it('is undefined without an origin remote', () => {
    vi.mocked(executeCommandSync).mockImplementation(() => {
      throw new Error('no remote');
    });

    expect(getConfigId('/repo/.storybook')).toBeUndefined();
  });
});
