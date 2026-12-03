import { readFileSync } from 'node:fs';

import * as find from 'empathic/find';
import { dirname, join, resolve } from 'pathe';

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

// Reads the config of the nearest `.git` at or above `startDir`, which is the repository git uses.
function readGitConfigFile(startDir: string): string | undefined {
  const dotGit = find.up('.git', { cwd: startDir });
  if (!dotGit) {
    return undefined;
  }
  const config = readIfPresent(join(dotGit, 'config'));
  if (config !== undefined) {
    return config;
  }
  // Worktrees and submodules have a `.git` file that points at the real git directory.
  const target = /^gitdir: (.+?)\r?\n?$/.exec(readIfPresent(dotGit) ?? '')?.[1];
  if (!target) {
    return undefined;
  }
  const gitDir = resolve(dirname(dotGit), target);
  const commonDir = readIfPresent(join(gitDir, 'commondir'))?.trim();
  return readIfPresent(join(commonDir ? resolve(gitDir, commonDir) : gitDir, 'config'));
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
