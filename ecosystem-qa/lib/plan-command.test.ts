import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { join } from 'pathe';
import { describe, expect, it } from 'vitest';

import { renderPlan } from './plan-layout.ts';
import { parsePlan } from './plan-parse.ts';
import { planHash } from './plan-runs.ts';

const COMMAND = fileURLToPath(new URL('../plan.ts', import.meta.url));
const FIXTURE = parsePlan(readFileSync(new URL('./plan.fixture.md', import.meta.url), 'utf8'));

const planOutputs = (text: string, batch: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'qa-plan-outputs-')), 'manual-only.md');
  writeFileSync(file, text);
  return {
    file,
    ...spawnSync(
      process.execPath,
      [COMMAND, '--plan', file, '--batch', batch, '--engines', 'claude', '--outputs'],
      { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '' } }
    ),
  };
};

describe('plan.ts --outputs', () => {
  it('runs nothing, and names the plan and its hash, for a plan whose every PR is manual QA or no QA', () => {
    const text = renderPlan({ ...FIXTURE, entries: [], groups: [], discovered: [] });
    const { file, status, stdout, stderr } = planOutputs(text, '1');

    expect(status).toBe(0);
    expect(stdout.trim().split('\n')).toEqual([
      'matrix={"include":[]}',
      `plan=${file}`,
      `plan_hash=${planHash(text)}`,
      'batches=0',
    ]);
    expect(stderr).toContain(
      `${file} has no batch, because every PR of it is manual QA or no QA, so the sweep runs nothing.`
    );
  });

  it('names the runner of its Docker jobs for the image job', () => {
    const { status, stdout } = planOutputs(renderPlan(FIXTURE), '1');

    expect(status).toBe(0);
    expect(stdout.trim().split('\n')).toContain('docker_runner=ubuntu-latest');
  });

  it('still refuses a batch that a plan with batches does not have', () => {
    const { file, status, stderr } = planOutputs(renderPlan(FIXTURE), '4');

    expect(status).toBe(1);
    expect(stderr).toContain(`${file} has no batch 4, only 1 to 3.`);
  });
});

describe('plan.ts --repos --outputs', () => {
  const sweep = (os: string, ...outputs: string[]) =>
    spawnSync(
      process.execPath,
      [COMMAND, '--repos', 'mealdrop', '--os', os, '--engines', 'claude', ...outputs],
      { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '' } }
    );

  it('prints the matrix and the runner of its Docker jobs, on which the image job builds the image', () => {
    const { status, stdout } = sweep('linux,windows', '--outputs');

    expect(status).toBe(0);
    expect(stdout.trim().split('\n')).toEqual([
      `matrix=${sweep('linux,windows').stdout.trim()}`,
      'docker_runner=ubuntu-latest',
    ]);
  });

  it('names no runner when no job of the matrix runs in Docker', () => {
    expect(sweep('windows', '--outputs').stdout.trim().split('\n')[1]).toBe('docker_runner=');
  });
});
