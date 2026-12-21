import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const WORKFLOW = new URL('../../.github/workflows/ecosystem-qa-plan.yml', import.meta.url);

const Step = z.object({
  name: z.string(),
  uses: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional(),
  run: z.string().optional(),
});
const workflow = z
  .object({
    permissions: z.record(z.string(), z.string()),
    jobs: z.record(
      z.string(),
      z.object({
        permissions: z.record(z.string(), z.string()),
        environment: z.string().optional(),
        steps: z.array(Step),
      })
    ),
  })
  .parse(parse(readFileSync(WORKFLOW, 'utf8')));
const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
const stepOf = (job: string, name: string) =>
  workflow.jobs[job]!.steps.find((step) => step.name === name)!;

describe('the workflow that writes a QA plan', () => {
  it('grants nothing at the top, runs no expression inside a script, and pins every action', () => {
    expect(workflow.permissions).toEqual({});
    expect(steps.filter((step) => step.run?.includes('${{')).map(({ name }) => name)).toEqual([]);
    expect(
      steps.filter((step) => step.uses && !/@[0-9a-f]{40}$/.test(step.uses)).map(({ name }) => name)
    ).toEqual([]);
  });

  it('gives the write token only to a job that installs nothing and runs no code of the repository', () => {
    expect(
      Object.fromEntries(Object.entries(workflow.jobs).map(([id, job]) => [id, job.permissions]))
    ).toEqual({
      write: { contents: 'read' },
      'open-pr': { contents: 'read' },
      'push-pr': { contents: 'write', 'pull-requests': 'write' },
    });
    const pushPr = workflow.jobs['push-pr']!;
    expect(pushPr.environment).toBeUndefined();
    expect(pushPr.steps.map((step) => step.uses?.replace(/@.*/, '') ?? 'run')).toEqual([
      'actions/checkout',
      'actions/download-artifact',
      'run',
      'run',
    ]);
    expect(pushPr.steps[0]!.with).toMatchObject({ ref: 'qa/plans', 'persist-credentials': false });
    expect(
      pushPr.steps.filter((step) => /\b(node|yarn|npm|npx|pnpm|corepack)\b/.test(step.run ?? ''))
    ).toEqual([]);
  });
});

describe.skipIf(process.platform === 'win32')('the step that checks the files of the PR', () => {
  const script = stepOf('push-pr', 'Check the files').run!;
  let temp: string;
  let files: string;
  beforeEach(() => {
    temp = mkdtempSync(join(tmpdir(), 'plan-workflow-'));
    files = join(temp, 'qa-plan-pr');
    mkdirSync(files);
    writeFileSync(join(files, '12.9.md'), '# QA plan\n');
    writeFileSync(join(files, '12.9.window.json'), '{}\n');
    writeFileSync(join(files, 'check.txt'), '1 entry.\n');
  });
  afterEach(() => {
    rmSync(temp, { recursive: true, force: true });
  });

  const run = () =>
    spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
      encoding: 'utf8',
      env: { ...process.env, QA_NAME: '12.9', RUNNER_TEMP: temp },
    });

  it('accepts the plan, its window and the check output as regular files', () => {
    expect(run()).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it.each([
    [
      'another file',
      () => writeFileSync(join(files, 'draft.json'), '{}\n'),
      'the artifact holds draft.json, which is none of 12.9.md, 12.9.window.json, check.txt.',
    ],
    [
      'a name that lists two expected names',
      () => writeFileSync(join(files, '12.9.md check.txt'), ''),
      'the artifact holds 12.9.md check.txt, which',
    ],
    ['a hidden file', () => writeFileSync(join(files, '.x'), ''), 'the artifact holds .x, which'],
    ['a missing file', () => rmSync(join(files, 'check.txt')), 'check.txt is not a regular file.'],
    [
      'a symlink',
      () => {
        rmSync(join(files, '12.9.md'));
        symlinkSync('/etc/hosts', join(files, '12.9.md'));
      },
      '12.9.md is not a regular file.',
    ],
    [
      'a directory',
      () => {
        rmSync(join(files, 'check.txt'));
        mkdirSync(join(files, 'check.txt'));
      },
      'check.txt is not a regular file.',
    ],
    [
      'a file over the limit',
      () => truncateSync(join(files, '12.9.window.json'), 4 * 1024 * 1024 + 1),
      '12.9.window.json has more than 4194304 bytes.',
    ],
  ])('refuses %s', (_, change, message) => {
    change();

    const ran = run();

    expect(ran.status).toBe(1);
    expect(ran.stdout).toContain(`::error::The plan files of the PR: ${message}`);
  });
});

// GitHub runs a bash step with these options.
describe.skipIf(process.platform === 'win32')('the step that checks the inputs', () => {
  const script = steps.find((step) => step.name === 'Check the inputs')!.run!;
  let dir: string;
  let repo: string;
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: repo, encoding: 'utf8' }).stdout.trim();
  // Point origin/qa/plans at a commit that holds these plans, without a remote.
  const plansBranch = (plans: string[]) => {
    const index = join(dir, 'index');
    for (const plan of plans) {
      const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], {
        cwd: repo,
        input: '# QA plan\n',
        encoding: 'utf8',
      }).stdout.trim();
      spawnSync(
        'git',
        ['update-index', '--add', '--cacheinfo', `100644,${blob},ecosystem-qa/plans/${plan}`],
        { cwd: repo, env: { ...process.env, GIT_INDEX_FILE: index } }
      );
    }
    const tree = plans.length
      ? spawnSync('git', ['write-tree'], {
          cwd: repo,
          encoding: 'utf8',
          env: { ...process.env, GIT_INDEX_FILE: index },
        }).stdout.trim()
      : git('hash-object', '-t', 'tree', '-w', '/dev/null');
    const commit = spawnSync('git', ['commit-tree', tree, '-m', 'qa/plans'], {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    }).stdout.trim();
    git('update-ref', 'refs/remotes/origin/qa/plans', commit);
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'plan-workflow-'));
    writeFileSync(join(dir, 'output'), '');
    repo = join(dir, 'repo');
    mkdirSync(repo);
    git('init', '--quiet');
    symlinkSync(join(ROOT, 'ecosystem-qa'), join(repo, 'ecosystem-qa'));
    plansBranch([]);
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const run = (inputs: { line: string; version?: string; from?: string; ref?: string }) => {
    const { status, stdout, stderr } = spawnSync(
      'bash',
      ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script],
      {
        cwd: repo,
        encoding: 'utf8',
        env: {
          ...process.env,
          GITHUB_ACTIONS: 'true',
          GITHUB_OUTPUT: join(dir, 'output'),
          GITHUB_REF: inputs.ref ?? 'refs/heads/next',
          QA_DEFAULT_BRANCH: 'next',
          QA_LINE: inputs.line,
          QA_VERSION: inputs.version ?? '',
          QA_FROM: inputs.from ?? '',
        },
      }
    );
    return { status, stdout, stderr, output: readFileSync(join(dir, 'output'), 'utf8') };
  };

  it('writes the name of the plan and the inputs as outputs', () => {
    expect(run({ line: '12.9', version: '12.9.0-beta.2' })).toMatchObject({
      status: 0,
      output: 'name=12.9\nline=12.9\nversion=12.9.0-beta.2\nfrom=\n',
    });
  });

  it('names the plan of a patch after the patch', () => {
    expect(run({ line: '12.9', version: '12.9.3', from: '12.9.1' })).toMatchObject({
      status: 0,
      output: 'name=12.9.3\nline=12.9\nversion=12.9.3\nfrom=12.9.1\n',
    });
  });

  it('writes the start of the window that a patch takes without a given start', () => {
    expect(run({ line: '12.9', version: '12.9.3' })).toMatchObject({
      status: 0,
      output: 'name=12.9.3\nline=12.9\nversion=12.9.3\nfrom=12.9.2\n',
    });
  });

  it('refuses a start of the window on another line', () => {
    const ran = run({ line: '12.9', version: '12.9.3', from: '12.8.0' });

    expect(ran).toMatchObject({ status: 1, output: '' });
    expect(ran.stderr).toContain(
      '::error::from "12.8.0" is on the line 12.8, not on the line 12.9.'
    );
  });

  it('refuses a line that holds a command before it runs anything or writes an output', () => {
    const ran = run({ line: '12.9; echo injected', version: '' });

    expect(ran).toMatchObject({ status: 1, output: '' });
    expect(ran.stderr).toContain(
      '::error::line "12.9; echo injected" is not a release line such as 11.1.'
    );
    expect(ran.stdout).not.toContain('injected');
  });

  it('refuses a version of another line', () => {
    const ran = run({ line: '12.9', version: '12.8.0-rc.1' });

    expect(ran).toMatchObject({ status: 1, output: '' });
    expect(ran.stderr).toContain(
      '::error::version "12.8.0-rc.1" is on the line 12.8, not on the line 12.9.'
    );
  });

  it('refuses a line that qa/plans has a plan for, before the agent runs', () => {
    plansBranch(['12.9.md']);

    const ran = run({ line: '12.9' });

    expect(ran).toMatchObject({ status: 1, output: '' });
    expect(ran.stdout).toContain('::error::qa/plans has the plan 12.9.md already.');
  });

  it('refuses a checkout without qa/plans, which cannot tell whether the line has a plan', () => {
    git('update-ref', '-d', 'refs/remotes/origin/qa/plans');

    const ran = run({ line: '12.9' });

    expect(ran).toMatchObject({ status: 1, output: '' });
    expect(ran.stdout).toContain('::error::The checkout has no origin/qa/plans');
  });

  it('refuses a dispatch on another branch than the default branch', () => {
    const ran = run({ line: '12.9', ref: 'refs/heads/feature' });

    expect(ran).toMatchObject({ status: 1, output: '' });
    expect(ran.stdout).toContain('::error::Start this workflow on next');
  });
});

// The commands that hold the write token are stubs, which log what they were asked to do.
describe.skipIf(process.platform === 'win32')('the step that opens the plan PR', () => {
  const script = stepOf('push-pr', 'Commit the plan and open the PR').run!;
  let temp: string;
  let stubs: string;
  let checkout: string;
  beforeEach(() => {
    temp = mkdtempSync(join(tmpdir(), 'plan-workflow-'));
    stubs = join(temp, 'bin');
    checkout = join(temp, 'qa-plans');
    mkdirSync(stubs);
    mkdirSync(join(checkout, 'ecosystem-qa/plans'), { recursive: true });
    mkdirSync(join(temp, 'qa-plan-pr'));
    writeFileSync(join(temp, 'qa-plan-pr/12.9.md'), '# QA plan\n');
    writeFileSync(join(temp, 'qa-plan-pr/12.9.window.json'), '{}\n');
    writeFileSync(join(temp, 'qa-plan-pr/check.txt'), '1 entry.\n');
    const stub = (name: string, body: string) => {
      writeFileSync(
        join(stubs, name),
        `#!/usr/bin/env bash\necho "${name} $*" >>"$STUB_LOG"\n${body}\n`
      );
      chmodSync(join(stubs, name), 0o755);
    };
    stub(
      'gh',
      [
        'if [[ "$1 $2" == "pr list" ]]; then printf "%s" "$STUB_EXISTING"; fi',
        'if [[ "$1 $2" == "pr create" ]]; then',
        '  while (( $# )); do [[ "$1" == --body-file ]] && cp "$2" "$STUB_BODY"; shift; done',
        'fi',
      ].join('\n')
    );
    stub('git', '');
    stub('base64', 'echo encoded');
  });
  afterEach(() => {
    rmSync(temp, { recursive: true, force: true });
  });

  const run = (existing = '') => {
    const ran = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
      cwd: checkout,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${stubs}:${process.env.PATH}`,
        GH_TOKEN: 'a-token',
        GITHUB_REPOSITORY: 'storybookjs/storybook',
        GITHUB_RUN_ID: '42',
        GITHUB_SERVER_URL: 'https://github.com',
        QA_NAME: '12.9',
        RUNNER_TEMP: temp,
        STUB_BODY: join(temp, 'body-sent.md'),
        STUB_EXISTING: existing,
        STUB_LOG: join(temp, 'log'),
      },
    });
    const log = existsSync(join(temp, 'log')) ? readFileSync(join(temp, 'log'), 'utf8') : '';
    return { ...ran, log };
  };

  it('pushes the branch of the run and opens the PR against qa/plans', () => {
    const ran = run();

    expect(ran.status).toBe(0);
    expect(ran.log).toContain('git push --quiet --force origin HEAD:refs/heads/qa-plan/12.9-42');
    expect(ran.log).toContain(
      'gh pr create --repo storybookjs/storybook --base qa/plans --head qa-plan/12.9-42'
    );
    expect(ran.log).not.toContain('a-token');
  });

  it('ends a re-run whose PR is open already before it commits or pushes', () => {
    const ran = run('https://github.com/storybookjs/storybook/pull/1');

    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain(
      '::notice::This run opened https://github.com/storybookjs/storybook/pull/1 already.'
    );
    expect(ran.log).not.toMatch(/^git /m);
    expect(ran.log).not.toContain('gh pr create');
  });

  it('refuses a line that qa/plans has a plan for', () => {
    writeFileSync(join(checkout, 'ecosystem-qa/plans/12.9.md'), '# QA plan\n');

    const ran = run();

    expect(ran.status).toBe(1);
    expect(ran.stdout).toContain('::error::qa/plans has the plan 12.9.md already');
    expect(ran.log).not.toMatch(/^git push/m);
  });

  it('fences the check output with one backtick more than its longest run', () => {
    writeFileSync(join(temp, 'qa-plan-pr/check.txt'), 'a ````` b\n```\n');

    expect(run().status).toBe(0);
    const body = readFileSync(join(temp, 'body-sent.md'), 'utf8');
    expect(body).toContain('``````text\na ````` b\n```\n``````\n');
  });
});
