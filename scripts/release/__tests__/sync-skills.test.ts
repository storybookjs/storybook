import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { x } from 'tinyexec';
import { expect, it, onTestFinished } from 'vitest';

import { DIRECTORIES, syncSkills } from '../sync-skills.ts';

const git = (args: string[], cwd: string) =>
  x('git', args, { nodeOptions: { cwd }, throwOnError: true });
const lsTree = async (args: string[], cwd: string) =>
  (await git(['ls-tree', '--name-only', ...args], cwd)).stdout.trim().split('\n');

// The sync runs in the publish workflow, on Linux. Its `tar` call is untested on Windows.
it.skipIf(process.platform === 'win32')('syncs the skills and the plugin folders', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sync-skills-test-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const commit = ['-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '--quiet'];
  await git(['init', '--quiet', '--initial-branch=main', 'seed'], dir);
  await git(
    [...commit, '--no-gpg-sign', '--allow-empty', '-m', 'Initial commit'],
    join(dir, 'seed')
  );
  await git(['clone', '--quiet', '--bare', 'seed', 'skills.git'], dir);

  await syncSkills({ version: '1.2.3', repoUrl: join(dir, 'skills.git') });

  const files = await lsTree(['-r', 'v1.2.3'], join(dir, 'skills.git'));
  expect(await lsTree(['-r', 'main'], join(dir, 'skills.git'))).toEqual(files);
  expect(files).not.toContain('skills/storybook-init/SKILL.md');
  expect(files).toContain('plugins/claude/.claude-plugin/plugin.json');
  expect(files).toContain('plugins/claude/skills/storybook-init/SKILL.md');
  expect(files).not.toContain('plugins/claude/package.json');
  expect(files).toContain('plugins/codex/.codex-plugin/plugin.json');
});

it('ships every file of the Claude plugin that is not for its development', async () => {
  const { from, paths = [] } = DIRECTORIES.find(({ to }) => to === 'plugins/claude')!;
  const devOnly = ['LOCAL_DEVELOPMENT.md', 'package.json', 'project.json', 'scripts'];
  const tests = ['codex-skill.test.ts', 'plugin.test.ts', 'vitest.config.ts'];

  const files = await lsTree(['--full-tree', `HEAD:${from}`], import.meta.dirname);
  const hint =
    'Add the new file to `paths` in sync-skills.ts to ship it, or to a list in this test.';
  expect(files.sort(), hint).toEqual([...paths, ...devOnly, ...tests].sort());
});
