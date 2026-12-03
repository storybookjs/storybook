import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

import { executeCommandSync, getProjectRoot } from 'storybook/internal/common';

import { dirname, join, resolve } from 'pathe';
// eslint-disable-next-line depend/ban-dependencies
import slash from 'slash';

import { oneWayHash } from './one-way-hash.ts';

const GIT_ENV_OVERRIDES = [
  'GIT_DIR',
  'GIT_COMMON_DIR',
  'GIT_CEILING_DIRECTORIES',
  'GIT_CONFIG',
  'GIT_CONFIG_COUNT',
  'GIT_CONFIG_PARAMETERS',
];

const readIfPresent = (path: string) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
};

// Finds the repository the way git does: the nearest `.git` at or above `startDir`.
function readGitConfigFile(startDir: string): string | undefined {
  for (let dir = startDir; ; dir = dirname(dir)) {
    const dotGit = join(dir, '.git');
    const config = readIfPresent(join(dotGit, 'config'));
    if (config !== undefined) {
      return config;
    }
    // Worktrees and submodules have a `.git` file that points at the real git directory.
    const pointer = readIfPresent(dotGit);
    if (pointer !== undefined) {
      const target = /^gitdir: (.+?)\r?\n?$/.exec(pointer)?.[1];
      if (!target) {
        return undefined;
      }
      const gitDir = resolve(dir, target);
      const commonDir = readIfPresent(join(gitDir, 'commondir'))?.trim();
      return readIfPresent(join(commonDir ? resolve(gitDir, commonDir) : gitDir, 'config'));
    }
    if (dirname(dir) === dir) {
      return undefined;
    }
  }
}

const SECTION_HEADER = /^\[([a-z0-9-]+)(?:[ \t]+"([^"\\]*)")?\]$/i;
const VARIABLE = /^([a-z][a-z0-9-]*)(?:[ \t]*=[ \t]*(.*))?$/i;
const PLAIN_VALUE = /^[^ \t#;"\\]+$/;

// Understands only the plain syntax git itself writes. Anything else returns undefined, so the
// caller asks `git`.
export function readOriginUrlFromGitConfig(cwd: string): string | undefined {
  if (GIT_ENV_OVERRIDES.some((key) => process.env[key])) {
    return undefined;
  }

  const content = readGitConfigFile(cwd)?.replaceAll('\r\n', '\n');
  if (!content || /[^\x20-\x7E\t\n]/.test(content)) {
    return undefined;
  }

  let inOriginSection = false;
  let originUrl: string | undefined;

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.endsWith('\\')) {
      return undefined;
    }
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) {
      continue;
    }

    const header = SECTION_HEADER.exec(trimmed);
    if (header) {
      const section = header[1].toLowerCase();
      if (section === 'include' || section === 'includeif') {
        return undefined;
      }
      inOriginSection = section === 'remote' && header[2] === 'origin';
      continue;
    }

    const variable = VARIABLE.exec(trimmed);
    if (!variable) {
      return undefined;
    }
    const key = variable[1].toLowerCase();
    if (key === 'worktreeconfig') {
      return undefined;
    }
    if (!inOriginSection || key !== 'url') {
      continue;
    }
    const value = variable[2];
    if (originUrl !== undefined || value === undefined || !PLAIN_VALUE.test(value)) {
      return undefined;
    }
    originUrl = value;
  }

  return originUrl;
}

export function normalizeGitUrl(rawUrl: string) {
  // I don't *think* its possible to set a hash on a origin URL, but just in case
  const urlWithoutHash = rawUrl.trim().replace(/#.*$/, '');

  // Strip anything ahead of an @
  const urlWithoutUser = urlWithoutHash.replace(/^.*@/, '');

  // Now strip off scheme
  const urlWithoutScheme = urlWithoutUser.replace(/^.*\/\//, '');

  // Ensure the URL ends in `.git`
  const urlWithExtension = urlWithoutScheme.endsWith('.git')
    ? urlWithoutScheme
    : `${urlWithoutScheme}.git`;

  return urlWithExtension.replace(':', '/');
}

// we use a combination of remoteUrl and working directory
// to separate multiple storybooks from the same project (e.g. monorepo)
export function unhashedProjectId(remoteUrl: string, projectRootPath: string) {
  return `${normalizeGitUrl(remoteUrl)}${slash(projectRootPath)}`;
}

let anonymousProjectId: string;

export const getAnonymousProjectId = () => {
  if (anonymousProjectId) {
    return anonymousProjectId;
  }

  try {
    const projectRootPath = relative(getProjectRoot(), process.cwd());

    const result =
      readOriginUrlFromGitConfig(process.cwd()) ??
      executeCommandSync({
        command: 'git',
        args: ['config', '--get', 'remote.origin.url'],
        timeout: 1000,
      });

    anonymousProjectId = oneWayHash(unhashedProjectId(result, projectRootPath));
  } catch (_) {
    //
  }

  return anonymousProjectId;
};
