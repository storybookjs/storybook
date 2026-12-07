import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { delimiter, join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../tools/sandbox-image.sh', import.meta.url));
const DOCKERFILE = fileURLToPath(new URL('../Dockerfile', import.meta.url));
const STAND_IN = fileURLToPath(new URL('./registry.stand-in.mjs', import.meta.url));
const REPOSITORY = 'ghcr.io/storybookjs/ecosystem-qa-sandbox';

interface Registry {
  calls: string[][];
  builds: { args: string[]; dockerfile: string }[];
  tags: Record<string, string>;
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
    writeFileSync(
      join(dir, 'bin/docker'),
      `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" "$@"\n`,
      {
        mode: 0o755,
      }
    );
    writeFileSync(
      join(dir, 'bin/id'),
      '#!/bin/sh\ncase "$1" in -u) echo "$STAND_IN_UID" ;; -g) echo "$STAND_IN_GID" ;; esac\n',
      { mode: 0o755 }
    );
    writeFileSync(state(), JSON.stringify({ calls: [], builds: [], tags: {} }));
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
      .calls.filter(([command]) => command === 'push')
      .map(([, name]) => name);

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

  it('hands on the digest of the tag it pushed', () => {
    const { status, outputs } = run(['publish']);

    expect(status).toBe(0);
    const [name] = pushedNames();
    expect(outputs).toEqual([`image=${REPOSITORY}@${registry().tags[name!]}`]);
  });
});
