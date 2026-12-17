import { execSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { getProjectRoot } from 'storybook/internal/common';

import { getConfigId, normalizeGitUrl, unhashedProjectId } from './anonymous-id';
import { oneWayHash } from './one-way-hash';

vi.mock('node:fs', { spy: true });
vi.mock('child_process', { spy: true });
vi.mock(import('storybook/internal/common'), async (actualModule) => ({
  ...(await actualModule()),
  getProjectRoot: vi.fn(() => '/path/to/project/root'),
}));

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

describe('getConfigId', () => {
  const remoteUrl = 'git@github.com:storybookjs/storybook.git';

  it('hashes the origin remote with the real path of the config dir from the project root', () => {
    // A symlinked project root, as /var is on macOS.
    vi.spyOn(realpathSync, 'native').mockImplementation(((path: string) =>
      path.replace(/^\/var\//, '/private/var/')) as unknown as typeof realpathSync.native);
    vi.mocked(getProjectRoot).mockReturnValue('/private/var/repo');
    vi.mocked(execSync).mockReturnValue(Buffer.from(remoteUrl));

    const ui = getConfigId('/var/repo/packages/ui/.storybook');
    const docs = getConfigId('/var/repo/packages/docs/.storybook');

    expect(ui).toBe(oneWayHash(unhashedProjectId(remoteUrl, 'packages/ui/.storybook')));
    expect(docs).toBe(oneWayHash(unhashedProjectId(remoteUrl, 'packages/docs/.storybook')));
    expect(ui).not.toBe(docs);
  });

  it('gives one id for two spellings of the same config dir', () => {
    // Stands in for Windows, where the native realpath returns the case on disk.
    vi.spyOn(realpathSync, 'native').mockImplementation(((path: string) =>
      path.replace(/\.storybook$/i, '.storybook')) as unknown as typeof realpathSync.native);
    vi.mocked(getProjectRoot).mockReturnValue('/repo');
    vi.mocked(execSync).mockReturnValue(Buffer.from(remoteUrl));

    const typedUpper = getConfigId('/repo/apps/web/.Storybook');
    const typedLower = getConfigId('/repo/apps/web/.storybook');

    expect(typedUpper).toBe(typedLower);
    expect(typedUpper).toBe(oneWayHash(unhashedProjectId(remoteUrl, 'apps/web/.storybook')));
  });

  it('is undefined without an origin remote', () => {
    vi.mocked(execSync).mockImplementation(() => {
      throw new Error('no remote');
    });

    expect(getConfigId('/repo/no-remote/.storybook')).toBeUndefined();
  });
});
