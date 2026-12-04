import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  run: z.string().optional(),
});
const workflow = z
  .object({
    permissions: z.record(z.string(), z.string()),
    jobs: z.record(z.string(), z.object({ steps: z.array(Step) })),
  })
  .parse(parse(readFileSync(WORKFLOW, 'utf8')));
const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);

describe('the workflow that writes a QA plan', () => {
  it('grants nothing at the top, runs no expression inside a script, and pins every action', () => {
    expect(workflow.permissions).toEqual({});
    expect(steps.filter((step) => step.run?.includes('${{')).map(({ name }) => name)).toEqual([]);
    expect(
      steps.filter((step) => step.uses && !/@[0-9a-f]{40}$/.test(step.uses)).map(({ name }) => name)
    ).toEqual([]);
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

  const run = (inputs: { line: string; version?: string; ref?: string }) => {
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
        },
      }
    );
    return { status, stdout, stderr, output: readFileSync(join(dir, 'output'), 'utf8') };
  };

  it('writes the line and the version as outputs', () => {
    expect(run({ line: '12.9', version: '12.9.0-beta.2' })).toMatchObject({
      status: 0,
      output: 'line=12.9\nversion=12.9.0-beta.2\n',
    });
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
