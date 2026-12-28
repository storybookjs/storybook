import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const COMMAND = fileURLToPath(new URL('../write-plan.ts', import.meta.url));
const ARTIFACT = fileURLToPath(new URL('../plan-artifact.ts', import.meta.url));

describe('write-plan.ts --fake', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'write-plan-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const writePlan = (line: string, ...flags: string[]) =>
    spawnSync(
      process.execPath,
      [COMMAND, '--fake', '--line', line, ...flags, '--out', join(dir, 'out')],
      {
        encoding: 'utf8',
        env: { ...process.env, ECOSYSTEM_QA_FAKE: '1', GITHUB_STEP_SUMMARY: join(dir, 'summary') },
      }
    );

  it('hands over the four files of the fixture plan of 11.0', () => {
    expect(writePlan('11.0').status).toBe(0);
    expect(readdirSync(join(dir, 'out')).toSorted()).toEqual([
      '11.0.md',
      '11.0.window.json',
      'check.txt',
      'draft.json',
    ]);
  });

  it('refuses the plan of 11.0 for the line 11.1 and writes no output folder', () => {
    const { status, stderr } = writePlan('11.1');

    expect(status).toBe(1);
    expect(stderr).toContain('The plan is for the line 11.0, not for 11.1.');
    expect(existsSync(join(dir, 'out'))).toBe(false);
  });

  it.each([
    [['--from', '11.0.0'], 'v11.0.0'],
    [[], 'v11.0.1'],
  ])('hands over the patch plan 11.0.2 with %j, which plan-artifact accepts', (from, start) => {
    const flags = ['--version', '11.0.2', ...from];

    expect(writePlan('11.0', ...flags)).toMatchObject({ status: 0 });
    const out = join(dir, 'out');
    expect(readdirSync(out).toSorted()).toEqual([
      '11.0.2.md',
      '11.0.2.window.json',
      'check.txt',
      'draft.json',
    ]);
    expect(readFileSync(join(out, '11.0.2.md'), 'utf8')).toContain('| Version | 11.0.2 |');
    expect(JSON.parse(readFileSync(join(out, '11.0.2.window.json'), 'utf8'))).toMatchObject({
      from: start,
      to: 'v11.0.2',
    });
    const artifact = spawnSync(process.execPath, [ARTIFACT, '--line', '11.0', ...flags, out], {
      encoding: 'utf8',
    });
    expect(artifact).toMatchObject({ status: 0 });
  });
});
