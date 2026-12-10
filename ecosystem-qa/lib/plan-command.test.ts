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

  it('still refuses a batch that a plan with batches does not have', () => {
    const { file, status, stderr } = planOutputs(renderPlan(FIXTURE), '4');

    expect(status).toBe(1);
    expect(stderr).toContain(`${file} has no batch 4, only 1 to 3.`);
  });
});
