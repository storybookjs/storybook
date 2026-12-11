import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { delimiter, join } from 'pathe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { inspectedImageProblem, playwrightProblem } from './sandbox-image.ts';

const AS_LINUX = `data:text/javascript,Object.defineProperty(process, 'platform', { value: 'linux' })`;
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('playwrightProblem', () => {
  it('accepts an image built for the installed Playwright', () => {
    expect(playwrightProblem('sb-ecosystem-qa', '1.58.2', '1.58.2')).toBeUndefined();
  });

  it('names both versions when the image has another Playwright', () => {
    expect(playwrightProblem('sb-ecosystem-qa', '1.57.0', '1.58.2')).toBe(
      'The image sb-ecosystem-qa has Playwright 1.57.0, and ecosystem-qa has Playwright 1.58.2. Build the image again as ecosystem-qa/README.md says.'
    );
  });

  it('names the missing label and the installed version when the image has no label', () => {
    expect(playwrightProblem('sb-ecosystem-qa', undefined, '1.58.2')).toBe(
      'The image sb-ecosystem-qa has no org.js.storybook.ecosystem-qa.playwright label, and ecosystem-qa has Playwright 1.58.2. Build the image again as ecosystem-qa/README.md says.'
    );
  });
});

describe('inspectedImageProblem', () => {
  const inspected = (status: number | null, stdout: string, stderr = '') => ({
    status,
    stdout,
    stderr,
  });

  it('reads the Playwright label of the image', () => {
    const labels = '{"org.js.storybook.ecosystem-qa.playwright":"1.57.0"}\n';
    expect(inspectedImageProblem('sb-ecosystem-qa', inspected(0, labels), '1.58.2')).toBe(
      playwrightProblem('sb-ecosystem-qa', '1.57.0', '1.58.2')
    );
    expect(inspectedImageProblem('sb-ecosystem-qa', inspected(0, 'null\n'), '1.58.2')).toBe(
      playwrightProblem('sb-ecosystem-qa', undefined, '1.58.2')
    );
  });

  it("names Docker's reason when Docker cannot read the image", () => {
    expect(
      inspectedImageProblem(
        'sb-ecosystem-qa',
        inspected(1, '', 'Error response from daemon: No such image: sb-ecosystem-qa\n'),
        '1.58.2'
      )
    ).toBe(
      'Docker cannot read the image sb-ecosystem-qa (Error response from daemon: No such image: sb-ecosystem-qa). Build it as ecosystem-qa/README.md says.'
    );
  });

  it('names the exit status when Docker fails without a message', () => {
    expect(inspectedImageProblem('sb-ecosystem-qa', inspected(125, ''), '1.58.2')).toBe(
      'Docker cannot read the image sb-ecosystem-qa (exit status 125). Build it as ecosystem-qa/README.md says.'
    );
  });

  it('names the error when Docker does not start', () => {
    expect(
      inspectedImageProblem(
        'sb-ecosystem-qa',
        { ...inspected(null, ''), error: new Error('spawnSync docker ENOENT') },
        '1.58.2'
      )
    ).toBe(
      'Docker cannot read the image sb-ecosystem-qa (spawnSync docker ENOENT). Build it as ecosystem-qa/README.md says.'
    );
  });

  it.each(['not json\nat all\n', '["a list"]\n'])(
    'says in one line that Docker printed %j instead of the labels',
    (stdout) => {
      expect(inspectedImageProblem('sb-ecosystem-qa', inspected(0, stdout), '1.58.2')).toBe(
        `Docker printed ${JSON.stringify(stdout.trim())} instead of the labels of the image sb-ecosystem-qa. Build it as ecosystem-qa/README.md says.`
      );
    }
  );
});

// run.ts finds `docker` on PATH, so a shell script there stands in for the daemon.
describe.skipIf(process.platform === 'win32')('run.ts with --sandbox docker', () => {
  let dir: string;
  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'ecosystem-qa-image-')));
    // A run that gets past the image check stops here instead of cloning from GitHub.
    mkdirSync(join(dir, 'clone'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const runWith = (docker: string, { keyInEnvironment = false } = {}) => {
    writeFileSync(join(dir, 'docker'), `#!/bin/sh\n${docker}\n`, { mode: 0o755 });
    const run = spawnSync(
      process.execPath,
      [
        // run.ts takes the key out of its environment on Linux only.
        ...(keyInEnvironment ? ['--import', AS_LINUX] : []),
        fileURLToPath(new URL('../run.ts', import.meta.url)),
        ...['--repo', 'mealdrop', '--version', '11.0.0', '--engine', 'claude'],
        ...['--sandbox', 'docker', '--out', join(dir, 'out'), '--clone-dir', join(dir, 'clone')],
        ...(keyInEnvironment ? [] : ['--key-stdin']),
      ],
      {
        encoding: 'utf8',
        input: 'not-a-key',
        env: {
          ...process.env,
          PATH: `${dir}${delimiter}${process.env.PATH}`,
          ...(keyInEnvironment ? { ANTHROPIC_API_KEY: 'made-up-key', GITHUB_ACTIONS: '' } : {}),
        },
      }
    );
    return { status: run.status, wroteOutput: existsSync(join(dir, 'out')) };
  };
  const labels = (version: string) =>
    `echo '{"org.js.storybook.ecosystem-qa.playwright":"${version}"}'`;

  it('ends before it writes its output when the image has another Playwright', () => {
    expect(runWith(labels('1.57.0'))).toEqual({ status: 1, wroteOutput: false });
  });

  it('ends before it writes its output when the image has no labels', () => {
    expect(runWith('echo null')).toEqual({ status: 1, wroteOutput: false });
  });

  it('ends before it writes its output when Docker cannot read the image', () => {
    expect(runWith('echo "No such image: sb-ecosystem-qa" >&2; exit 1')).toEqual({
      status: 1,
      wroteOutput: false,
    });
  });

  it('ends before it writes its output when Docker prints no labels', () => {
    expect(runWith('echo not json')).toEqual({ status: 1, wroteOutput: false });
  });

  it('starts the docker CLI of the image check without the key', () => {
    const installed = createRequire(import.meta.url)('playwright/package.json').version;
    const seen = join(dir, 'seen');
    runWith(`echo "\${ANTHROPIC_API_KEY:-no key}" >> "${seen}"; ${labels(installed)}`, {
      keyInEnvironment: true,
    });

    expect(readFileSync(seen, 'utf8')).toBe('no key\n');
  });

  it('writes its output when the image has the installed Playwright', () => {
    const installed = createRequire(import.meta.url)('playwright/package.json').version;
    expect(runWith(labels(installed))).toEqual({ status: 1, wroteOutput: true });
  });
});

describe('Dockerfile', () => {
  it('builds for the Playwright that package.json pins', () => {
    const pin = JSON.parse(read('../package.json')).dependencies.playwright;
    const [, buildArg] = read('../Dockerfile').match(/^ARG PLAYWRIGHT_VERSION=(\S+)$/m) ?? [];
    expect(buildArg).toBe(pin);
  });
});
