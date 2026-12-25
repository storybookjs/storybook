import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { join } from 'pathe';

import { GitDiffProvider } from './GitDiffProvider.ts';

// A real repository: which files git reports as staged, unstaged, renamed or untracked is git's
// answer, so a mocked git would test nothing.
let repo: string;

function git(...args: string[]) {
  return execFileSync('git', args, { cwd: repo, stdio: 'pipe', encoding: 'utf8' }).trim();
}

function gitMayFail(...args: string[]) {
  try {
    git(...args);
  } catch {
    // A merge that stops on conflicts exits non-zero.
  }
}

function write(file: string, content: string) {
  mkdirSync(join(repo, file, '..'), { recursive: true });
  writeFileSync(join(repo, file), content);
}

async function changedFiles(cwd = repo) {
  const result = await new GitDiffProvider(cwd).getChangedFiles();
  return { changed: [...result.changed].sort(), new: [...result.new].sort() };
}

beforeEach(() => {
  // The developer's own git config, such as `diff.renames` or `core.quotePath`, must not change
  // what these tests see.
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  repo = realpathSync(mkdtempSync(join(tmpdir(), 'sb-uncommitted-')));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  git('config', 'commit.gpgsign', 'false');
  // Each file has its own content, or git reads a deleted file as renamed to another.
  for (const name of [
    'Unstaged',
    'Staged',
    'StagedAndUnstaged',
    'StagedThenDeleted',
    'Deleted',
    'StagedDeletion',
    'Renamed',
    'RenamedAndEdited',
    'RenamedIntentToAdd',
  ]) {
    write(`src/${name}.tsx`, `export const ${name} = 'original ${name}';\n`);
  }
  write('.gitignore', 'ignored/\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(repo, { recursive: true, force: true });
});

describe('GitDiffProvider.getChangedFiles()', () => {
  it('lists staged, unstaged and renamed files as changed, and added, intent-to-add and untracked files as new', async () => {
    write('src/Unstaged.tsx', 'unstaged edit');
    write('src/Staged.tsx', 'staged edit');
    git('add', 'src/Staged.tsx');
    write('src/StagedAndUnstaged.tsx', 'staged edit');
    git('add', 'src/StagedAndUnstaged.tsx');
    write('src/StagedAndUnstaged.tsx', 'unstaged edit on top');
    write('src/StagedThenDeleted.tsx', 'staged edit');
    git('add', 'src/StagedThenDeleted.tsx');
    rmSync(join(repo, 'src/StagedThenDeleted.tsx'));
    rmSync(join(repo, 'src/Deleted.tsx'));
    git('rm', '-q', 'src/StagedDeletion.tsx');
    git('mv', 'src/Renamed.tsx', 'src/Moved.tsx');
    git('mv', 'src/RenamedAndEdited.tsx', 'src/MovedAndEdited.tsx');
    write(
      'src/MovedAndEdited.tsx',
      "export const RenamedAndEdited = 'original RenamedAndEdited';\n// edit\n"
    );
    write('src/Added.tsx', 'added');
    git('add', 'src/Added.tsx');
    write('src/AddedThenEdited.tsx', 'added');
    git('add', 'src/AddedThenEdited.tsx');
    write('src/AddedThenEdited.tsx', 'added, then edited');
    write('src/AddedThenDeleted.tsx', 'added, then deleted');
    git('add', 'src/AddedThenDeleted.tsx');
    rmSync(join(repo, 'src/AddedThenDeleted.tsx'));
    write('src/Intent.tsx', 'intent to add');
    git('add', '-N', 'src/Intent.tsx');
    // Same content under a new name, added with intent to add: git reads it as a rename.
    rmSync(join(repo, 'src/RenamedIntentToAdd.tsx'));
    write(
      'src/MovedIntentToAdd.tsx',
      "export const RenamedIntentToAdd = 'original RenamedIntentToAdd';\n"
    );
    git('add', '-N', 'src/MovedIntentToAdd.tsx');
    write('src/untracked-dir/deep/Untracked.tsx', 'untracked in an untracked directory');
    write('src/With Space.tsx', 'untracked with a space');
    write('ignored/Ignored.tsx', 'ignored');

    const expected = {
      changed: [
        'src/AddedThenEdited.tsx',
        'src/MovedAndEdited.tsx',
        'src/MovedIntentToAdd.tsx',
        'src/Moved.tsx',
        'src/Staged.tsx',
        'src/StagedAndUnstaged.tsx',
        'src/StagedThenDeleted.tsx',
        'src/Unstaged.tsx',
      ].sort(),
      new: [
        'src/Added.tsx',
        'src/AddedThenDeleted.tsx',
        'src/AddedThenEdited.tsx',
        'src/Intent.tsx',
        'src/With Space.tsx',
        'src/untracked-dir/deep/Untracked.tsx',
      ].sort(),
    };
    expect(await changedFiles()).toEqual(expected);
    expect(await changedFiles(join(repo, 'src'))).toEqual(expected);
  });

  it('lists staged before unstaged files, and added before intent-to-add before untracked files', async () => {
    write('src/Unstaged.tsx', 'staged edit');
    git('add', 'src/Unstaged.tsx');
    write('src/Deleted.tsx', 'unstaged edit');
    write('src/Z.tsx', 'added');
    git('add', 'src/Z.tsx');
    write('src/M.tsx', 'intent to add');
    git('add', '-N', 'src/M.tsx');
    write('src/A.tsx', 'untracked');

    const result = await new GitDiffProvider(repo).getChangedFiles();

    expect([...result.changed]).toEqual(['src/Unstaged.tsx', 'src/Deleted.tsx']);
    expect([...result.new]).toEqual(['src/Z.tsx', 'src/M.tsx', 'src/A.tsx']);
  });

  it('lists the files with merge conflicts as changed, in path order with the merged files', async () => {
    write('src/Staged.tsx', "export const Staged = 'original Staged';\n// main side\n");
    write('src/Unstaged.tsx', 'main side');
    write('src/BothAdded.tsx', 'main side');
    git('rm', '-q', 'src/Deleted.tsx');
    git('add', '-A');
    git('commit', '-qm', 'main');
    git('checkout', '-qb', 'other', 'HEAD~1');
    write('src/Staged.tsx', "// other side\nexport const Staged = 'original Staged';\n");
    write('src/Unstaged.tsx', 'other side');
    write('src/BothAdded.tsx', 'other side');
    write('src/Deleted.tsx', 'other side edits what main deletes');
    git('add', '-A');
    git('commit', '-qm', 'other');
    gitMayFail('merge', '-q', 'main');

    const result = await new GitDiffProvider(repo).getChangedFiles();

    // `Staged.tsx` merged cleanly; the other three have conflicts.
    expect([...result.changed]).toEqual([
      'src/BothAdded.tsx',
      'src/Deleted.tsx',
      'src/Staged.tsx',
      'src/Unstaged.tsx',
    ]);
    expect([...result.new]).toEqual([]);
  });

  it('lists a submodule as changed for a new commit or edited files, not for untracked files only', async () => {
    const library = realpathSync(mkdtempSync(join(tmpdir(), 'sb-library-')));
    onTestFinished(() => rmSync(library, { recursive: true, force: true }));
    const inLibrary = (cwd: string, ...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], {
        cwd,
        stdio: 'pipe',
      });
    inLibrary(library, 'init', '-q', '-b', 'main');
    writeFileSync(join(library, 'README.md'), 'library');
    inLibrary(library, 'add', '-A');
    inLibrary(library, 'commit', '-qm', 'library');
    for (const name of ['untracked-only', 'edited', 'new-commit']) {
      git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', library, `vendor/${name}`);
    }
    git('commit', '-qm', 'submodules');
    write('vendor/untracked-only/untracked.md', 'untracked');
    write('vendor/edited/README.md', 'edited');
    write('vendor/new-commit/README.md', 'committed');
    inLibrary(join(repo, 'vendor/new-commit'), 'commit', '-qam', 'new commit');

    expect(await changedFiles()).toEqual({
      changed: ['vendor/edited', 'vendor/new-commit'],
      new: [],
    });
  });

  it('keeps paths with non-ASCII characters as git stores them', async () => {
    write('src/Größe.tsx', 'initial');
    git('add', 'src/Größe.tsx');
    git('commit', '-qm', 'add non-ascii file');
    write('src/Größe.tsx', 'edited');
    write('src/Knöpfe.tsx', 'untracked');

    expect(await changedFiles()).toEqual({
      changed: ['src/Größe.tsx'],
      new: ['src/Knöpfe.tsx'],
    });
  });

  it('keeps the leading space of a path at the repository root', async () => {
    write(' Leading.tsx', 'initial');
    git('add', ' Leading.tsx');
    git('commit', '-qm', 'add leading-space file');
    write(' Leading.tsx', 'edited');
    write(' Untracked.tsx', 'untracked');

    expect(await changedFiles()).toEqual({
      changed: [' Leading.tsx'],
      new: [' Untracked.tsx'],
    });
  });

  // Windows file names cannot contain `"`.
  it.skipIf(process.platform === 'win32')(
    'keeps a quote in a path, which git would otherwise quote',
    async () => {
      write('src/q"uote.tsx', 'initial');
      git('add', 'src/q"uote.tsx');
      git('commit', '-qm', 'add a file with a quote');
      write('src/q"uote.tsx', 'edited');
      write('src/un"tracked.tsx', 'untracked');

      expect(await changedFiles()).toEqual({
        changed: ['src/q"uote.tsx'],
        new: ['src/un"tracked.tsx'],
      });
    }
  );
});
