import { spawnSync } from 'node:child_process';
import {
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
      pushPr.steps.filter((step) => /\b(node|yarn|npm|npx|corepack)\b/.test(step.run ?? ''))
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
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'plan-workflow-'));
    writeFileSync(join(dir, 'output'), '');
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const run = (inputs: { line: string; version?: string; from?: string; ref?: string }) => {
    const { status, stdout, stderr } = spawnSync(
      'bash',
      ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script],
      {
        cwd: ROOT,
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

  it('refuses a dispatch on another branch than the default branch', () => {
    const ran = run({ line: '12.9', ref: 'refs/heads/feature' });

    expect(ran).toMatchObject({ status: 1, output: '' });
    expect(ran.stdout).toContain('::error::Start this workflow on next');
  });
});
