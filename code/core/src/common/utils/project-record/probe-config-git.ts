import { execFile } from 'node:child_process';
import { posix } from 'node:path';

import { type RecordDate, formatRecordDate } from './project-record';

/** What git tells about the age of a config dir. */
export type ConfigGit =
  | { state: 'tracked'; since: RecordDate }
  | { state: 'untracked' }
  | { state: 'moved' }
  | { state: 'shallow' }
  | { state: 'no-git' }
  | { state: 'timeout' }
  | { state: 'error' };

class GitFailed extends Error {}

// GIT_OPTIONAL_LOCKS=0 as in GitDiffProvider, so no probe command takes `.git/index.lock` from a
// `git commit` that runs at the same time.
const git = (args: string[], cwd: string, signal: AbortSignal) =>
  new Promise<string>((resolvePromise, reject) => {
    execFile(
      'git',
      args,
      {
        cwd,
        signal,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      },
      (error, stdout) => {
        if (signal.aborted) {
          reject(signal.reason);
        } else if (error) {
          reject(new GitFailed(String(error)));
        } else {
          resolvePromise(stdout);
        }
      }
    );
  });

/**
 * Find when git first saw a config dir, from the first commit that added a file in it. Reports a
 * shallow clone, a config dir that the last commit does not have and a config dir that a commit
 * moved there, because git has no usable date for them. Never throws, and stops git after
 * `timeoutMs`.
 *
 * The time counts from the call, not from the first git command. On Windows, `storybook dev` can
 * block the event loop for seconds during start-up (package manager detection, preset loading), so
 * the default leaves room for that.
 */
export async function probeConfigGit(configDir: string, timeoutMs = 10_000): Promise<ConfigGit> {
  const signal = AbortSignal.timeout(timeoutMs);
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
      ['log', '--root', '--diff-filter=A', '--format=%H%x09%aI', '--', configPath],
      topLevel,
      signal
    );
    const [hash, date] = log.trim().split('\n').at(-1)?.split('\t') ?? [];
    if (!hash || !date) {
      return { state: 'error' };
    }

    // A commit that removed a whole dir with the same name elsewhere moved the config dir here, so
    // the first commit is the move and not the setup.
    const changes = await git(
      ['diff-tree', '--root', '--no-commit-id', '--name-status', '-r', '--no-renames', '-z', hash],
      topLevel,
      signal
    );
    const name = posix.basename(configPath);
    // `-z` gives NUL-separated status and path pairs, with paths unquoted.
    const fields = changes.split('\0');
    const deletedDirs = new Set(
      fields.flatMap((status, position) => {
        const path = fields[position + 1];
        if (position % 2 === 1 || status !== 'D' || path.startsWith(`${configPath}/`)) {
          return [];
        }
        const segments = path.split('/');
        const index = segments.slice(0, -1).lastIndexOf(name);
        return index === -1 ? [] : [segments.slice(0, index + 1).join('/')];
      })
    );
    for (const dir of deletedDirs) {
      const left = await git(['ls-tree', '-d', '--name-only', hash, '--', dir], topLevel, signal);
      if (!left.trim()) {
        return { state: 'moved' };
      }
    }

    return { state: 'tracked', since: formatRecordDate(new Date(date)) };
  } catch {
    return signal.aborted ? { state: 'timeout' } : { state: 'error' };
  }
}
