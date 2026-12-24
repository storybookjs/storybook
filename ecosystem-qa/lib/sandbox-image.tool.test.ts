import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { delimiter, join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

const SCRIPT = fileURLToPath(new URL('../tools/sandbox-image.sh', import.meta.url));
const DOCKERFILE = fileURLToPath(new URL('../Dockerfile', import.meta.url));
const WORKFLOW = new URL('../../.github/workflows/ecosystem-qa-sweep.yml', import.meta.url);
const STAND_IN = fileURLToPath(new URL('./registry.stand-in.mjs', import.meta.url));
const REPOSITORY = 'ghcr.io/storybookjs/ecosystem-qa-sandbox';
const THIS_WORKFLOW = {
  repository: 'storybookjs/storybook',
  workflow: '.github/workflows/ecosystem-qa-sweep.yml',
};

const imageJobRefs = () => {
  const workflow = z
    .object({ jobs: z.object({ image: z.object({ if: z.string() }) }) })
    .parse(parse(readFileSync(WORKFLOW, 'utf8')));
  return [...workflow.jobs.image.if.matchAll(/github\.ref == '([^']+)'/g)].map(([, ref]) => ref!);
};

interface Attestation {
  repository: string;
  workflow: string;
  ref: string;
}

interface Registry {
  calls: string[][];
  builds: { args: string[]; dockerfile: string }[];
  tags: Record<string, string>;
  attested: Record<string, Attestation>;
  inspectError?: string;
}

describe.skipIf(process.platform === 'win32')('sandbox-image.sh', () => {
  let dir: string;
  const state = () => join(dir, 'registry.json');
  const registry = (): Registry => JSON.parse(readFileSync(state(), 'utf8'));
  const setRegistry = (change: Partial<Registry>) =>
    writeFileSync(state(), JSON.stringify({ ...registry(), ...change }));

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ecosystem-qa-sandbox-image-'));
    mkdirSync(join(dir, 'tools'));
    mkdirSync(join(dir, 'bin'));
    copyFileSync(SCRIPT, join(dir, 'tools/sandbox-image.sh'));
    copyFileSync(DOCKERFILE, join(dir, 'Dockerfile'));
    for (const tool of ['docker', 'gh']) {
      writeFileSync(
        join(dir, 'bin', tool),
        `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" ${tool} "$@"\n`,
        { mode: 0o755 }
      );
    }
    writeFileSync(
      join(dir, 'bin/id'),
      '#!/bin/sh\ncase "$1" in -u) echo "$STAND_IN_UID" ;; -g) echo "$STAND_IN_GID" ;; esac\n',
      { mode: 0o755 }
    );
    writeFileSync(state(), JSON.stringify({ calls: [], builds: [], tags: {}, attested: {} }));
    writeFileSync(join(dir, 'output'), '');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (args: string[], env: Record<string, string> = {}) => {
    const result = spawnSync('bash', [join(dir, 'tools/sandbox-image.sh'), ...args], {
      encoding: 'utf8',
      env: {
        PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`,
        REGISTRY_STAND_IN_STATE: state(),
        GITHUB_OUTPUT: join(dir, 'output'),
        GITHUB_REPOSITORY: 'storybookjs/storybook',
        GH_TOKEN: 'made-up-token',
        GITHUB_ACTOR: 'made-up-actor',
        CLAUDE_CODE_VERSION: '2.1.312',
        CODEX_VERSION: '0.166.0',
        STAND_IN_UID: '1001',
        STAND_IN_GID: '118',
        ...env,
      },
    });
    return {
      status: result.status,
      stderr: result.stderr,
      outputs: readFileSync(join(dir, 'output'), 'utf8').trim().split('\n').filter(Boolean),
    };
  };
  const pushedNames = () =>
    registry()
      .calls.filter(([tool, command]) => tool === 'docker' && command === 'push')
      .map(([, , name]) => name);
  const tagName = () => {
    expect(run(['publish']).status).toBe(0);
    const [name] = pushedNames();
    setRegistry({ calls: [], builds: [] });
    writeFileSync(join(dir, 'output'), '');
    return name!;
  };
  const planted = `sha256:${'1'.repeat(64)}`;

  it('builds from the Dockerfile with the agent user and the agent CLI versions', () => {
    expect(run(['build', 'sb-ecosystem-qa']).status).toBe(0);

    expect(registry().builds).toEqual([
      {
        args: [
          'build',
          ...['--build-arg', 'AGENT_UID=1001', '--build-arg', 'AGENT_GID=118'],
          ...['--build-arg', 'CLAUDE_CODE_VERSION=2.1.312', '--build-arg', 'CODEX_VERSION=0.166.0'],
          ...['-t', 'sb-ecosystem-qa', '-'],
        ],
        dockerfile: readFileSync(DOCKERFILE, 'utf8'),
      },
    ]);
  });

  it('pushes under a tag that every input of the build changes', () => {
    const tagged = (env: Record<string, string> = {}) => {
      setRegistry({ tags: {}, calls: [] });
      expect(run(['publish'], env).status).toBe(0);
      return pushedNames()[0];
    };
    const base = tagged();
    const changed = [
      tagged({ CLAUDE_CODE_VERSION: '2.1.313' }),
      tagged({ CODEX_VERSION: '0.167.0' }),
      tagged({ STAND_IN_UID: '1002' }),
      tagged({ STAND_IN_GID: '119' }),
    ];
    writeFileSync(join(dir, 'Dockerfile'), `${readFileSync(DOCKERFILE, 'utf8')}\nRUN true\n`);
    changed.push(tagged());

    expect(base).toMatch(new RegExp(`^${REPOSITORY}:[0-9a-f]{16}$`));
    expect(new Set([base, ...changed]).size).toBe(6);
  });

  it('ends red without a build or an image when the registry cannot say whether the tag exists', () => {
    setRegistry({
      inspectError:
        'failed to do request: Head "https://ghcr.io/v2/storybookjs/ecosystem-qa-sandbox/manifests/x": dial tcp: lookup ghcr.io: no such host',
    });
    const { status, stderr, outputs } = run(['publish']);

    expect({ status, outputs, builds: registry().builds, pushed: pushedNames() }).toEqual({
      status: 1,
      outputs: [],
      builds: [],
      pushed: [],
    });
    expect(stderr).toContain('lookup ghcr.io: no such host');
  });

  it('hands on the digest it pushed, and names it for the attestation', () => {
    const { status, outputs } = run(['publish']);

    expect(status).toBe(0);
    const digest = registry().tags[pushedNames()[0]!];
    expect(outputs).toEqual([`image=${REPOSITORY}@${digest}`, `pushed=${digest}`]);
  });

  it('hands on a tag that a protected run attested, without a build', () => {
    const name = tagName();
    const digest = registry().tags[name]!;
    setRegistry({ attested: { [digest]: { ...THIS_WORKFLOW, ref: 'refs/heads/next' } } });

    expect(run(['publish'])).toMatchObject({
      status: 0,
      outputs: [`image=${REPOSITORY}@${digest}`, 'pushed='],
    });
    expect(registry().builds).toEqual([]);
  });

  it('builds and pushes again over a tag without an attestation of a protected run, and hands on only its own digest', () => {
    const name = tagName();
    setRegistry({
      tags: { [name]: planted },
      attested: { [planted]: { ...THIS_WORKFLOW, ref: 'refs/heads/feature' } },
    });

    const { status, outputs } = run(['publish']);

    expect(status).toBe(0);
    const rebuilt = registry().tags[name]!;
    expect(rebuilt).not.toBe(planted);
    expect(outputs).toEqual([`image=${REPOSITORY}@${rebuilt}`, `pushed=${rebuilt}`]);
    expect(registry().builds).toHaveLength(1);
  });

  it('verifies an image that this workflow attested on each ref the image job runs on', () => {
    expect(imageJobRefs()).toEqual(['refs/heads/next', 'refs/heads/qa/plans']);
    for (const ref of imageJobRefs()) {
      setRegistry({ attested: { [planted]: { ...THIS_WORKFLOW, ref } } });
      expect(run(['verify', `${REPOSITORY}@${planted}`]).status).toBe(0);
    }
  });

  it.each([
    ['another branch', { ...THIS_WORKFLOW, ref: 'refs/heads/feature' }],
    [
      'another workflow',
      { ...THIS_WORKFLOW, workflow: '.github/workflows/other.yml', ref: 'refs/heads/next' },
    ],
    [
      'another repository',
      { ...THIS_WORKFLOW, repository: 'someone/storybook', ref: 'refs/heads/next' },
    ],
  ])('refuses an image that %s attested', (_, attestation) => {
    setRegistry({ attested: { [planted]: attestation } });

    const { status, stderr } = run(['verify', `${REPOSITORY}@${planted}`]);

    expect(status).toBe(1);
    expect(stderr).toContain(
      `No attestation says that .github/workflows/ecosystem-qa-sweep.yml of storybookjs/storybook built ${REPOSITORY}@${planted} on refs/heads/next or refs/heads/qa/plans.`
    );
  });

  it('refuses an image without an attestation', () => {
    expect(run(['verify', `${REPOSITORY}@${planted}`]).status).toBe(1);
  });
});
