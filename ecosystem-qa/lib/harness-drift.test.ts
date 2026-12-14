import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

const SCRIPT = fileURLToPath(new URL('../tools/harness-drift.sh', import.meta.url));
const WORKFLOWS = new URL('../../.github/workflows/', import.meta.url);
const SWEEP = 'ecosystem-qa-sweep.yml';

const readWorkflow = (file: string): unknown =>
  parse(readFileSync(new URL(file, WORKFLOWS), 'utf8'));

const comparedPaths = () =>
  execFileSync('bash', [SCRIPT, '--paths'], { encoding: 'utf8' }).trim().split('\n');

describe('harness-drift.sh', () => {
  it('compares the paths that start the workflow for a pull request', () => {
    const workflow = z
      .object({ on: z.object({ pull_request: z.object({ paths: z.array(z.string()) }) }) })
      .parse(readWorkflow('ecosystem-qa-pr.yml'));

    expect(comparedPaths().toSorted()).toEqual(workflow.on.pull_request.paths.toSorted());
  });

  it('compares the shared sweep workflow and every workflow that calls it', () => {
    const Workflow = z.object({
      jobs: z.record(z.string(), z.object({ uses: z.string().optional() })),
    });
    const callers = readdirSync(WORKFLOWS).filter(
      (file) =>
        /\.ya?ml$/.test(file) &&
        Object.values(Workflow.parse(readWorkflow(file)).jobs).some(
          ({ uses }) =>
            uses === `$/.github/workflows/${SWEEP}` || uses === `./.github/workflows/${SWEEP}`
        )
    );

    expect(callers.toSorted()).toEqual(['ecosystem-qa-static.yml', 'ecosystem-qa.yml']);
    expect(comparedPaths()).toEqual(
      expect.arrayContaining([SWEEP, ...callers].map((file) => `.github/workflows/${file}`))
    );
  });
});
