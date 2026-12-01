import { watch, type FSWatcher } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve as resolvePath } from 'pathe';

// eslint-disable-next-line depend/ban-dependencies
import { execa, type ExecaError } from 'execa';
import { logger } from 'storybook/internal/node-logger';

import { OpenServiceGitRefError } from '../../server-errors.ts';
import { ChangeDetectionFailureError, ChangeDetectionUnavailableError } from './errors.ts';

export interface GitDiffResult {
  changed: Set<string>;
  new: Set<string>;
}

type GitStateChangeCallback = () => void;
type GitFileSystem = {
  watch: typeof watch;
  readFile: typeof readFile;
  stat: typeof stat;
};

// Git's `-z` output: NUL-separated fields, paths as stored, never quoted.
function splitNul(stdout: string): string[] {
  return stdout.split('\0').filter(Boolean);
}

// The entry's path, after the given number of space-separated fields.
function pathAfterFields(entry: string, fields: number): string {
  let start = 0;
  for (let field = 0; field < fields; field++) {
    start = entry.indexOf(' ', start) + 1;
  }
  return entry.slice(start);
}

// The status code of a file that changed but was not added or deleted: modified, type-changed,
// renamed or copied.
function isChange(code: string): boolean {
  return 'MTRC'.includes(code);
}

// Merges two lists of paths that are each in git's byte order.
function mergeInPathOrder(a: string[], b: string[]): string[] {
  const merged: string[] = [];
  let [i, j] = [0, 0];
  while (i < a.length && j < b.length) {
    merged.push(Buffer.compare(Buffer.from(a[i]), Buffer.from(b[j])) <= 0 ? a[i++] : b[j++]);
  }
  return [...merged, ...a.slice(i), ...b.slice(j)];
}

// Sorts `git status --porcelain=v2 -z -uall` entries: modified, type-changed, renamed or copied
// files, staged or not, are changed (by their new path); added, intent-to-add and untracked files
// are new; files with a merge conflict are changed; deleted files are left out; a submodule with
// only untracked files is not changed. The sets are in the order `git diff` lists them (staged
// before unstaged, each in path order; added before intent-to-add before untracked), because
// callers show only the first files.
function parseStatus(stdout: string): GitDiffResult {
  const stagedChanged: string[] = [];
  const unmerged: string[] = [];
  const unstagedChanged: string[] = [];
  const stagedAdded: string[] = [];
  const intentToAdd: string[] = [];
  const untracked: string[] = [];
  const addTracked = (entry: string, path: string) => {
    const [staged, unstaged] = [entry[2], entry[3]];
    // `N...` for a file; `S<commit><tracked><untracked>` for a submodule.
    const submodule = entry.slice(5, 9);
    const worktreeChanged =
      submodule[0] === 'S' ? submodule[1] === 'C' || submodule[2] === 'M' : isChange(unstaged);
    if (isChange(staged)) {
      stagedChanged.push(path);
    } else if (staged === 'A') {
      stagedAdded.push(path);
    }
    if (worktreeChanged) {
      unstagedChanged.push(path);
    } else if (unstaged === 'A') {
      intentToAdd.push(path);
    }
  };
  const entries = splitNul(stdout);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    switch (entry[0]) {
      case '1':
        addTracked(entry, pathAfterFields(entry, 8));
        break;
      case '2':
        addTracked(entry, pathAfterFields(entry, 9));
        // A rename or copy is followed by its original path.
        i++;
        break;
      case 'u':
        unmerged.push(pathAfterFields(entry, 10));
        break;
      case '?':
        untracked.push(pathAfterFields(entry, 1));
        break;
      default:
      // Headers (`#`) are not changes.
    }
  }
  return {
    // Git lists unmerged files after the others; `git diff` lists them in path order.
    changed: new Set([...mergeInPathOrder(stagedChanged, unmerged), ...unstagedChanged]),
    new: new Set([...stagedAdded, ...intentToAdd, ...untracked]),
  };
}

// Sorts `git diff --name-status -z` entries: added files are new, deleted files are left out, and
// every other file is changed (a rename or copy by its new path).
function parseNameStatus(stdout: string): GitDiffResult {
  const result: GitDiffResult = { changed: new Set(), new: new Set() };
  const fields = splitNul(stdout);
  let i = 0;
  while (i < fields.length) {
    const status = fields[i][0];
    // A rename or copy names the original path, then the new one.
    const entryLength = 'RC'.includes(status) ? 3 : 2;
    const path = fields[i + entryLength - 1];
    i += entryLength;
    if (status === 'A') {
      result.new.add(path);
    } else if (status !== 'D') {
      result.changed.add(path);
    }
  }
  return result;
}

export class GitDiffProvider {
  private repoRoot: string | undefined;
  private gitStateCallback: GitStateChangeCallback = () => {};
  private branchWatcher: FSWatcher | undefined;
  private headWatcher: FSWatcher | undefined;
  private packedRefsWatcher: FSWatcher | undefined;
  private watchingInitialized = false;
  private watchingStopped = false;

  constructor(
    private readonly cwd = process.cwd(),
    private readonly fileSystem: GitFileSystem = { watch, readFile, stat }
  ) {}

  async getRepoRoot(): Promise<string> {
    if (this.repoRoot) {
      return this.repoRoot;
    }

    try {
      const { stdout } = await execa('git', ['rev-parse', '--show-toplevel'], {
        cwd: this.cwd,
        stdio: 'pipe',
        // Prevent git from acquiring .git/index.lock for stat-cache refreshes
        // during read-only operations. Without this, parallel scans can race
        // an interactive `git commit` and break the user's commit with
        // "Unable to create '.git/index.lock': File exists".
        env: { GIT_OPTIONAL_LOCKS: '0' },
      });

      this.repoRoot = stdout.trim();
      return this.repoRoot;
    } catch (error) {
      throw this.toGitError(error, 'git rev-parse --show-toplevel');
    }
  }

  /**
   * The uncommitted changes: staged, unstaged and untracked files. With `since`, also the files
   * committed on this branch since it forked from that ref, as `git diff <since>...HEAD` lists
   * them. Deleted files are left out.
   *
   * @throws OpenServiceGitRefError When `since` is not a ref, or shares no commit with HEAD.
   */
  async getChangedFiles(since?: string): Promise<GitDiffResult> {
    const repoRoot = await this.getRepoRoot();
    const runGitCommand = (args: string[]) => this.runGitCommand(repoRoot, args);

    if (since === undefined) {
      return parseStatus((await runGitCommand(['status', '--porcelain=v2', '-z', '-uall'])).stdout);
    }

    // The working tree against the fork point, so a file that was committed on the branch and
    // deleted since is left out, as any other deleted file.
    const forkPoint = await this.getForkPoint(repoRoot, since);
    const [diff, untracked] = await Promise.all([
      runGitCommand(['diff', '--name-status', '-z', forkPoint]),
      runGitCommand(['ls-files', '--others', '--exclude-standard', '-z']),
    ]);
    const result = parseNameStatus(diff.stdout);
    for (const path of splitNul(untracked.stdout)) {
      result.new.add(path);
    }
    return result;
  }

  /** The commit where this branch forked from `since`: what `<since>...HEAD` diffs against. */
  private async getForkPoint(repoRoot: string, since: string): Promise<string> {
    const run = async (args: string[], reason: 'unknown' | 'no-merge-base') => {
      try {
        return (await this.runGitCommand(repoRoot, args)).stdout.trim();
      } catch (error) {
        if (error instanceof ChangeDetectionFailureError) {
          throw new OpenServiceGitRefError({ ref: since, reason });
        }
        throw error;
      }
    };
    // Git would read a ref that starts with `-` as an option.
    if (since.startsWith('-')) {
      throw new OpenServiceGitRefError({ ref: since, reason: 'unknown' });
    }
    await run(['rev-parse', '--verify', '--quiet', `${since}^{commit}`], 'unknown');
    return run(['merge-base', since, 'HEAD'], 'no-merge-base');
  }

  async getHeadCommit(): Promise<string> {
    const repoRoot = await this.getRepoRoot();
    const { stdout } = await this.runGitCommand(repoRoot, ['rev-parse', 'HEAD']);
    return stdout.trim();
  }

  async isWorkingTreeClean(): Promise<boolean> {
    const repoRoot = await this.getRepoRoot();
    const { stdout } = await this.runGitCommand(repoRoot, ['status', '--porcelain']);
    return stdout.trim().length === 0;
  }

  onGitStateChange(callback: GitStateChangeCallback): void {
    // Change detection has a single long-lived consumer.
    this.gitStateCallback = callback;
    if (!this.watchingInitialized && !this.watchingStopped) {
      this.watchingInitialized = true;
      void this.initializeWatching();
    }
  }

  private async initializeWatching(): Promise<void> {
    try {
      const gitDir = await this.getGitDir();
      this.headWatcher = this.attachWatcher({
        filePath: gitDir,
        currentWatcher: this.headWatcher,
        onChange: () => {
          this.gitStateCallback();
          this.reconfigureBranchWatcher(gitDir);
        },
      });
      this.packedRefsWatcher = this.attachWatcher({
        filePath: gitDir,
        currentWatcher: this.packedRefsWatcher,
        onChange: () => {
          this.gitStateCallback();
        },
      });
      await this.configureBranchWatcher(gitDir);
    } catch {
      // Watching git state is opportunistic; scanning still runs from module graph updates.
    }
  }

  private attachWatcher(options: {
    filePath: string;
    currentWatcher: FSWatcher | undefined;
    onChange: () => void;
  }): FSWatcher | undefined {
    const { filePath, currentWatcher, onChange } = options;
    if (this.watchingStopped) {
      return undefined;
    }

    try {
      const watcher = this.fileSystem.watch(filePath, { persistent: false }, () => {
        if (!this.watchingStopped) {
          onChange();
        }
      });

      currentWatcher?.close();

      watcher.on('error', () => {
        watcher.close();
        if (this.headWatcher === watcher) {
          this.headWatcher = undefined;
        }
        if (this.packedRefsWatcher === watcher) {
          this.packedRefsWatcher = undefined;
        }
        if (this.branchWatcher === watcher) {
          this.branchWatcher = undefined;
        }
        this.stopWatching();
        logger.warn(
          `Change detection git watcher failed for ${filePath}. Git state updates may stop until restart.`
        );
      });

      return watcher;
    } catch (error) {
      if (this.isEnoentError(error)) {
        return undefined;
      }

      throw error;
    }
  }

  private async configureBranchWatcher(gitDir: string): Promise<void> {
    const branchRef = await this.readHeadRef(gitDir);

    this.branchWatcher?.close();
    this.branchWatcher = undefined;

    const watchBranch = (filePath: string): FSWatcher | undefined => {
      this.branchWatcher = this.attachWatcher({
        filePath,
        currentWatcher: this.branchWatcher,
        onChange: () => {
          this.gitStateCallback();
          this.reconfigureBranchWatcher(gitDir);
        },
      });
      return this.branchWatcher;
    };

    if (branchRef?.startsWith('refs/heads/')) {
      const refWatcher = watchBranch(dirname(join(gitDir, branchRef)));
      if (!refWatcher) {
        watchBranch(join(gitDir, 'refs', 'heads'));
      }
    }
  }

  private reconfigureBranchWatcher(gitDir: string): void {
    void this.configureBranchWatcher(gitDir).catch(() => {
      // Same trade-off as watcher errors: fail closed and warn instead of retrying/rebuilding.
      logger.warn('Change detection failed to reconfigure git branch watcher.');
      this.stopWatching();
    });
  }

  dispose(): void {
    this.stopWatching();
  }

  private stopWatching(): void {
    if (this.watchingStopped) {
      return;
    }

    this.watchingStopped = true;
    this.headWatcher?.close();
    this.headWatcher = undefined;
    this.packedRefsWatcher?.close();
    this.packedRefsWatcher = undefined;
    this.branchWatcher?.close();
    this.branchWatcher = undefined;
  }

  private async getGitDir(): Promise<string> {
    const repoRoot = await this.getRepoRoot();
    const gitPath = join(repoRoot, '.git');

    try {
      const gitStat = await this.fileSystem.stat(gitPath);
      if (gitStat.isDirectory()) {
        return gitPath;
      }

      if (gitStat.isFile()) {
        const gitPointer = await this.fileSystem.readFile(gitPath, 'utf8');
        const match = /^gitdir:\s+(.+)$/m.exec(gitPointer.trim());

        if (match) {
          return resolvePath(repoRoot, match[1]);
        }
      }
    } catch (error) {
      if (!this.isEnoentError(error)) {
        throw error;
      }
    }

    return gitPath;
  }

  private async readHeadRef(gitDir: string): Promise<string | undefined> {
    try {
      const headContents = await this.fileSystem.readFile(join(gitDir, 'HEAD'), 'utf8');
      const match = /^ref:\s+(.+)$/m.exec(headContents.trim());
      return match?.[1];
    } catch (error) {
      if (!this.isEnoentError(error)) {
        throw error;
      }
    }
  }

  private async runGitCommand(repoRoot: string, args: string[]) {
    try {
      return await execa('git', args, {
        cwd: repoRoot,
        stdio: 'pipe',
        // GIT_OPTIONAL_LOCKS=0 disables the stat-cache refresh that
        // `git status` and `git diff` would otherwise write into
        // .git/index.lock. The diff/status output stays correct; we only
        // skip the optional cache update. This prevents change detection
        // scans from racing an interactive `git commit` running in the
        // user's shell.
        env: { GIT_OPTIONAL_LOCKS: '0' },
      });
    } catch (error) {
      throw this.toGitError(error, `git ${args.join(' ')}`);
    }
  }

  private isEnoentError(error: unknown): error is NodeJS.ErrnoException {
    return Boolean(
      error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
    );
  }

  private toGitError(error: unknown, command: string): Error {
    const execaError = error as Partial<ExecaError>;
    const stderr = [execaError.stderr, execaError.shortMessage, execaError.message]
      .filter(Boolean)
      .join('\n');

    if (execaError.code === 'ENOENT') {
      return new ChangeDetectionUnavailableError('git is not available', { cause: error as Error });
    }

    if (stderr.includes('not a git repository')) {
      return new ChangeDetectionUnavailableError('not a git repository', {
        cause: error as Error,
      });
    }

    return new ChangeDetectionFailureError(`${command} failed${stderr ? `: ${stderr}` : ''}`, {
      cause: error as Error,
    });
  }
}
