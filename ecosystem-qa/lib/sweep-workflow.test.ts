import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

const WORKFLOW = new URL('../../.github/workflows/ecosystem-qa-sweep.yml', import.meta.url);
const COMMIT = 'f9e865bbbaeadec2b9424fd816043e2c9bda7de6';

const workflow = z
  .object({
    jobs: z.record(
      z.string(),
      z.object({ steps: z.array(z.object({ name: z.string(), run: z.string().optional() })) })
    ),
  })
  .parse(parse(readFileSync(WORKFLOW, 'utf8')));
const scriptOf = (job: string, name: string) =>
  workflow.jobs[job]!.steps.find((step) => step.name === name)!.run!;

// The steps run with a stub node that logs each call and answers build.ts and plan.ts.
describe.skipIf(process.platform === 'win32')('a sweep of a build', () => {
  let temp: string;
  beforeEach(() => {
    temp = mkdtempSync(join(tmpdir(), 'sweep-workflow-'));
    mkdirSync(join(temp, 'bin'));
    writeFileSync(
      join(temp, 'bin/node'),
      [
        '#!/bin/bash',
        `printf '%s\\n' "$*" >> "${temp}/node.log"`,
        `case "$1" in`,
        `  ecosystem-qa/build.ts) printf 'build=${COMMIT}\\nversion=11.1.0-alpha.2\\n' ;;`,
        `  ecosystem-qa/plan.ts) printf 'matrix={"include":[]}\\n' ;;`,
        'esac',
      ].join('\n')
    );
    chmodSync(join(temp, 'bin/node'), 0o755);
  });
  afterEach(() => {
    rmSync(temp, { recursive: true, force: true });
  });

  const run = (script: string, env: Record<string, string>) => {
    const ran = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
      encoding: 'utf8',
      env: {
        PATH: `${temp}/bin:${process.env.PATH}`,
        GITHUB_OUTPUT: join(temp, 'output'),
        ...env,
      },
    });
    const read = (name: string) => {
      try {
        return readFileSync(join(temp, name), 'utf8');
      } catch {
        return '';
      }
    };
    return { ...ran, output: read('output'), node: read('node.log') };
  };

  const matrix = (env: Record<string, string>) =>
    run(scriptOf('plan', 'Build the repo x os x engine matrix'), {
      QA_KIND: 'static',
      QA_REPO: 'mealdrop',
      QA_OS: 'linux',
      QA_ENGINES: 'claude',
      QA_TIER: 'must',
      QA_DRY: 'true',
      QA_CHAIN: 'false',
      QA_VERSION: '',
      ...env,
    });

  it('resolves the build of a static sweep and hands its commit and version to the runs', () => {
    const { status, output, node } = matrix({ QA_BUILD: 'https://pkg.pr.new/storybook@f9e865b' });

    expect(status).toBe(0);
    expect(output).toContain(`\nbuild=${COMMIT}\n`);
    expect(output).toContain('\nversion=11.1.0-alpha.2\n');
    expect(node.split('\n')[0]).toBe('ecosystem-qa/build.ts https://pkg.pr.new/storybook@f9e865b');
  });

  it('checks the version of the build of a plan sweep against the plan', () => {
    const { status, node } = matrix({
      QA_KIND: 'plan',
      QA_PLAN: '11.1.md',
      QA_BATCH: '1',
      QA_BUILD: 'f9e865b',
    });

    expect(status).toBe(0);
    expect(node).toContain(
      'ecosystem-qa/plan.ts --plan ecosystem-qa/plans/11.1.md --batch 1 --engines claude --outputs --version 11.1.0-alpha.2'
    );
  });

  it.each([
    ['a version too', { QA_VERSION: '11.1.0-alpha.2' }],
    ['the push of a plan', { QA_KIND: 'plan-push' }],
  ])('refuses a build with %s before it resolves anything', (_case, env) => {
    const { status, stdout, node } = matrix({ QA_BUILD: 'f9e865b', ...env });

    expect(status).toBe(1);
    expect(stdout).toContain('::error::build goes with a static or plan sweep, without a version');
    expect(node).toBe('');
  });

  it('writes an empty build for a sweep of a release', () => {
    const { status, output } = matrix({ QA_VERSION: '11.1.0-alpha.2', QA_BUILD: '' });

    expect(status).toBe(0);
    expect(output).toContain('\nbuild=\n');
  });

  it.each([
    [COMMIT, `--build ${COMMIT}`],
    ['', '--version 11.1.0-alpha.2'],
  ])('runs the agent on the build %j, or else on the version', (build, target) => {
    const { status, node } = run(scriptOf('runner', 'Run the QA agent'), {
      QA_REPO: 'mealdrop',
      QA_VERSION: '11.1.0-alpha.2',
      QA_BUILD: build,
      QA_ENGINE: 'claude',
      QA_SANDBOX: 'docker',
      QA_RUN_DIR: join(temp, 'run'),
      RUNNER_TEMP: temp,
      QA_TIER: 'must',
    });

    expect(status).toBe(0);
    expect(node).toMatch(/^ecosystem-qa\/run\.ts --repo mealdrop .*--engine claude /);
    expect(node).toContain(target);
    expect(node.match(/--(version|build) /g)).toHaveLength(1);
  });

  it('reports a batch of a build with that build, which starts the next batch on it', () => {
    const { status, node } = run(scriptOf('track', 'Report the batch and start the next one'), {
      QA_RESULTS: 'results',
      QA_PLAN: 'ecosystem-qa/plans/11.1.md',
      QA_BATCH: '1',
      QA_VERSION: '11.1.0-alpha.2',
      QA_BUILD: COMMIT,
      QA_PLANNED: '{"include":[]}',
      QA_DRY: 'true',
      QA_CHAIN: 'true',
      GITHUB_RUN_ID: '1',
      GITHUB_REPOSITORY: 'storybookjs/storybook',
    });

    expect(status).toBe(0);
    expect(node).toContain(`--version 11.1.0-alpha.2 --planned {"include":[]}`);
    expect(node).toContain(`--build ${COMMIT}`);
  });
});
