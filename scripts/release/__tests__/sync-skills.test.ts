import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { x } from 'tinyexec';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DIRECTORIES, syncSkills } from '../sync-skills.ts';

let dir: string;

const git = (args: string[], cwd: string) =>
  x('git', args, { nodeOptions: { cwd }, throwOnError: true });

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  dir = await mkdtemp(join(tmpdir(), 'sync-skills-test-'));
  await git(['init', '--quiet', '--initial-branch=main', 'seed'], dir);
  await git(
    [
      ...[
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgSign=false',
      ],
      ...['commit', '--quiet', '--allow-empty', '-m', 'Initial commit'],
    ],
    join(dir, 'seed')
  );
  await git(['clone', '--quiet', '--bare', 'seed', 'skills.git'], dir);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

// The sync runs in the publish workflow, on Linux. Its `tar` call is untested on Windows.
it.skipIf(process.platform === 'win32')('syncs the skills and the plugin folders', async () => {
  const repoUrl = join(dir, 'skills.git');

  await syncSkills({ version: '1.2.3', repoUrl });

  const { stdout } = await git(['ls-tree', '-r', '--name-only', 'v1.2.3'], repoUrl);
  const files = stdout.trim().split('\n');

  expect(files).toContain('skills/write-stories/SKILL.md');
  expect(files).not.toContain('skills/storybook-init/SKILL.md');

  expect(files).toContain('plugins/claude/.claude-plugin/plugin.json');
  expect(files).toContain('plugins/claude/README.md');
  expect(files).toContain('plugins/claude/skills/storybook-init/SKILL.md');
  expect(files).not.toContain('plugins/claude/package.json');

  expect(files).toContain('plugins/codex/.codex-plugin/plugin.json');
  expect(files).toContain('plugins/codex/skills/init/SKILL.md');

  expect((await git(['rev-parse', 'main'], repoUrl)).stdout).toBe(
    (await git(['rev-parse', 'v1.2.3'], repoUrl)).stdout
  );
});

// The files of the Claude plugin package that are for its development and stay in this repository.
const CLAUDE_PLUGIN_DEV_ONLY = [
  'LOCAL_DEVELOPMENT.md',
  'codex-skill.test.ts',
  'package.json',
  'plugin.test.ts',
  'project.json',
  'scripts',
  'vitest.config.ts',
];

it('ships every file of the Claude plugin that is not for its development', async () => {
  const { from, paths = [] } = DIRECTORIES.find(({ to }) => to === 'plugins/claude')!;
  const { stdout } = await git(
    ['ls-tree', '--full-tree', '--name-only', `HEAD:${from}`],
    import.meta.dirname
  );

  expect(
    stdout.trim().split('\n').sort(),
    'Add the new file to `paths` in sync-skills.ts so the plugin ships with it, or to CLAUDE_PLUGIN_DEV_ONLY.'
  ).toEqual([...paths, ...CLAUDE_PLUGIN_DEV_ONLY].sort());
});
