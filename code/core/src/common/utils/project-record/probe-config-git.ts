import { execFile } from 'node:child_process';

import { basename } from 'pathe';

import { type RecordDate, formatRecordDate } from './project-record.ts';

/** What git tells about the age of a config dir. */
export type ConfigGit =
  | { state: 'tracked'; since: RecordDate }
  | { state: 'untracked' }
  | { state: 'moved' }
  | { state: 'shallow' }
  | { state: 'no-git' }
  | { state: 'timeout' }
  | { state: 'error' };

const TIMEOUT_MS = 3000;

class GitFailed extends Error {}

// execFile, not execa as in GitDiffProvider: on abort, execFile destroys the output streams and
// returns at once, while execa waits until every process that holds them ends. GIT_OPTIONAL_LOCKS=0
// as in GitDiffProvider, so no probe command takes `.git/index.lock` from a `git commit`.
const git = (args: string[], cwd: string, signal: AbortSignal) =>
  new Promise<string>((resolve, reject) => {
    execFile(
      'git',
      args,
      { cwd, signal, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } },
      (error, stdout) => {
        if (signal.aborted) {
          reject(signal.reason);
        } else if (error) {
          reject(new GitFailed(error.message));
        } else {
          resolve(stdout);
        }
      }
    );
  });

/**
 * Find when git first saw a config dir, from the first commit that added a file in it. Reports a
 * shallow clone, a config dir that the last commit does not have and a config dir that a commit moved
 * there, because git has no usable date for them. Never throws, and stops git after 3 seconds.
 */
export async function probeConfigGit(configDir: string): Promise<ConfigGit> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let lines: string[];
    try {
      // The prefix is the config dir relative to the top-level dir, without resolving symlinks.
      lines = (
        await git(
          ['rev-parse', '--show-toplevel', '--show-prefix', '--is-shallow-repository'],
          configDir,
          signal
        )
      ).split('\n');
    } catch (error) {
      if (error instanceof GitFailed) {
        return { state: 'no-git' };
      }
      throw error;
    }
    const [topLevel, prefix, shallow] = lines;
    if (shallow === 'true') {
      return { state: 'shallow' };
    }
    const configPath = prefix.replace(/\/$/, '') || '.';

    try {
      // A config dir that the last commit does not have is new, also when its files are staged or
      // the repository has no commit yet. One that it has is old, also when its main config is new.
      await git(['cat-file', '-e', `HEAD:${prefix}`], topLevel, signal);
    } catch (error) {
      if (error instanceof GitFailed) {
        return { state: 'untracked' };
      }
      throw error;
    }

    const log = await git(
      ['log', '--diff-filter=A', '--format=%H%x09%aI', '--', configPath],
      topLevel,
      signal
    );
    const [hash, date] = log.trim().split('\n').at(-1)?.split('\t') ?? [];
    if (!hash || !date) {
      return { state: 'error' };
    }

    // A commit that deleted a dir with the same name elsewhere moved the config dir here, so the
    // first commit is the move and not the setup.
    const changes = await git(
      ['diff-tree', '--root', '--no-commit-id', '--name-status', '-r', '--no-renames', hash],
      topLevel,
      signal
    );
    const name = basename(configPath);
    const moved = changes.split('\n').some((line) => {
      const [status, path] = line.split('\t');
      return (
        status === 'D' &&
        !path.startsWith(`${configPath}/`) &&
        path.split('/').slice(0, -1).includes(name)
      );
    });
    if (moved) {
      return { state: 'moved' };
    }

    return { state: 'tracked', since: formatRecordDate(new Date(date)) };
  } catch {
    return signal.aborted ? { state: 'timeout' } : { state: 'error' };
  }
}
