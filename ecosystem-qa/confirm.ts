import './lib/installed.ts';

import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { join, resolve } from 'pathe';

import { loadEntries } from './lib/catalog.ts';
import { decide, readReplay, type Replay } from './lib/confirm.ts';
import { reportOf, type Confirmation } from './lib/confirm-report.ts';
import { cycleRepo, versionLine } from './lib/cycle.ts';
import { fail } from './lib/fail.ts';
import { investigate } from './lib/investigate.ts';
import { INSTALL_COMMAND, INSTALL_LIMIT_SECONDS, UPGRADE_ENV } from './lib/project-commands.ts';
import type { CatalogEntry } from './lib/schema.ts';
import { resolveBuild, upgradeTarget, type Target } from './lib/target.ts';

const REGRESSION_EXIT = 3;

const HELP = `Usage: node ecosystem-qa/confirm.ts --repo <catalog id> (--version <version> | --build <commit>) --control <stable version> --script <file> --title <text> --out <empty dir> [options]

Replays one finding on the version under test and on the last stable version, and says whether it is
a regression. No agent runs: the script decides each replay, and the harness decides the verdict.

Each version gets its own container: the project at the catalog commit, installed and upgraded once.
Every replay starts a fresh container from that state, so no replay sees what another one left.

The script runs with bash in the Storybook directory of the upgraded project. The log of the upgrade
is at $UPGRADE_LOG and its exit status in $UPGRADE_EXIT. The last line it prints in one of these
forms is its answer, and its exit status is ignored:
  qa-confirm: good                  the expected outcome
  qa-confirm: bad <symptom>         the outcome that the finding reports
  qa-confirm: untestable <reason>   this version cannot answer, such as when it lacks the feature

Verdicts:
  regression     fails in every replay on the version under test, passes in every one on the control
  pre-existing   fails the same way in every replay on both
  unconfirmed    does not fail the same way in every replay on the version under test
  undecided      one of the versions could not be tested, or the control fails in another way

Options:
  --runs <n>            Replays on each version (default: 3)
  --env <NAME=value>    A variable for the upgrade and the replays on both versions; repeatable
  --minutes <n>         Limit of one replay (default: 10)
  --image <name>        Docker image (default: sb-ecosystem-qa)

Writes <out>/confirm.json, <out>/report.md and the logs of each version. A regression comes with the
PRs that only the version under test has and the issues that look related, and exits ${REGRESSION_EXIT}.
Every other verdict exits 0, and an error exits 1.`;

const QA_DIR = fileURLToPath(new URL('.', import.meta.url));
const HOME = '/home/agent';
const WORKSPACE = `${HOME}/workspace`;
const EVIDENCE = `${HOME}/qa-evidence`;
const TOOLS = `${HOME}/qa-tools`;
const SCRIPT = `${HOME}/qa-replay.sh`;

const PREPARE = `
set -e
mkdir -p "$EVIDENCE" "$WORKSPACE"
cd "$WORKSPACE"
git init --quiet .
git remote add origin "https://github.com/$REPO"
git fetch --quiet --depth 1 origin "$COMMIT"
git checkout --quiet -B qa/start FETCH_HEAD
git config user.name 'Storybook Ecosystem QA'
git config user.email 'ecosystem-qa@storybook.js.org'
node "$TOOLS/timed.mjs" "--use-node$NODE_VERSION" "--limit-seconds=$LIMIT" "$EVIDENCE/install-seconds.txt" "$INSTALL"
if [ "$(cat "$EVIDENCE/install-exit.txt")" != 0 ]; then
  echo "The project install failed." >&2
  exit 1
fi
cd "$STORYBOOK_DIR"
status=0
timeout -k 10 "$LIMIT" bash -c "$UPGRADE" > "$EVIDENCE/upgrade.log" 2>&1 < /dev/null || status=$?
echo "$status" > "$EVIDENCE/upgrade-exit.txt"
git -C "$WORKSPACE" diff -- . ':(glob,exclude)**/*lock*' > "$EVIDENCE/upgrade.diff"
hash -r
read_version="require('storybook/package.json').version"
node -p "$read_version" > "$EVIDENCE/version.txt" 2>/dev/null \
  || yarn node -p "$read_version" > "$EVIDENCE/version.txt" 2>/dev/null \
  || echo none > "$EVIDENCE/version.txt"
`;

const wholeNumber = (flag: string, value: string): number =>
  /^[1-9]\d*$/.test(value) ? Number(value) : fail(`${flag} must be a whole number from 1.`);

const parseRequest = async () => {
  const { values } = parseArgs({
    options: {
      repo: { type: 'string' },
      version: { type: 'string' },
      build: { type: 'string' },
      control: { type: 'string' },
      script: { type: 'string' },
      title: { type: 'string' },
      out: { type: 'string' },
      runs: { type: 'string', default: '3' },
      minutes: { type: 'string', default: '10' },
      env: { type: 'string', multiple: true, default: [] },
      image: { type: 'string', default: 'sb-ecosystem-qa' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }
  const { repo, control, script, title, out } = values;
  if (!repo || !control || !script || !title || !out || !values.version === !values.build) {
    return fail(
      'Pass --repo, --control, --script, --title, --out, and one of --version and --build.',
      { help: HELP }
    );
  }
  const entry = loadEntries().find(({ id }) => id === repo) ?? fail(`No catalog entry "${repo}".`);
  if (!existsSync(script)) {
    return fail(`${script} does not exist.`);
  }
  const badEnv = values.env.find((pair) => !/^\w+=/.test(pair));
  if (badEnv) {
    return fail(`--env takes NAME=value, found "${badEnv}".`);
  }
  const outDir = resolve(out);
  if (existsSync(outDir) && readdirSync(outDir).length > 0) {
    return fail(`${outDir} is not empty. Delete it or pass another --out.`);
  }
  const candidate = await (async (): Promise<Target> => {
    if (!values.build) {
      return { version: values.version! };
    }
    const found = await resolveBuild(values.build);
    return 'refusal' in found
      ? fail(found.refusal)
      : { version: found.version, build: found.commit };
  })();
  try {
    versionLine(candidate.version);
    versionLine(control);
  } catch (error) {
    return fail((error as Error).message);
  }
  if (control.includes('-')) {
    return fail(`--control takes a stable version, found ${control}.`);
  }
  return {
    entry,
    candidate,
    control: { version: control } satisfies Target,
    script: resolve(script),
    title,
    outDir,
    runs: wholeNumber('--runs', values.runs),
    minutes: wholeNumber('--minutes', values.minutes),
    env: values.env,
    image: values.image,
  };
};

const request = await parseRequest();
type Request = typeof request;

const docker = (...args: string[]): string =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  }).trim();

const envFlags = (pairs: string[]) => pairs.flatMap((pair) => ['--env', pair]);

const runLogged = (args: string[], logFile: string): Promise<{ status: number; stdout: string }> =>
  new Promise((done, failed) => {
    const log = createWriteStream(logFile);
    const child = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      log.write(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => log.write(chunk));
    child.on('error', failed);
    child.on('close', (status) => log.end(() => done({ status: status ?? 1, stdout })));
  });

const containers = new Set<string>();
const snapshots = new Set<string>();

const quietly = (...args: string[]) => {
  try {
    docker(...args);
  } catch {
    // It is already gone.
  }
};

const cleanUp = () => {
  containers.forEach((name) => quietly('rm', '--force', name));
  snapshots.forEach((name) => quietly('image', 'rm', '--force', name));
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    cleanUp();
    process.exit(1);
  });
}

type Prepared = { snapshot: string; env: string[] } | { problem: string };

const prepare = async (
  { entry, env, image }: Request,
  target: Target,
  commit: string,
  name: string,
  dir: string
): Promise<Prepared> => {
  mkdirSync(dir, { recursive: true });
  containers.add(name);
  docker(
    'run',
    '--detach',
    '--init',
    '--name',
    name,
    '--volume',
    `${join(QA_DIR, 'tools')}:${TOOLS}:ro`,
    image
  );
  const { status } = await runLogged(
    [
      'exec',
      ...envFlags([
        ...Object.entries(UPGRADE_ENV).map(([key, value]) => `${key}=${value}`),
        ...env,
        ...Object.entries({
          EVIDENCE,
          WORKSPACE,
          TOOLS,
          REPO: cycleRepo(entry),
          COMMIT: commit,
          STORYBOOK_DIR: entry.storybookDir,
          NODE_VERSION: entry.node ? `=${entry.node}` : '',
          LIMIT: String(INSTALL_LIMIT_SECONDS),
          INSTALL: INSTALL_COMMAND[entry.packageManager],
          UPGRADE: `${upgradeTarget(target, entry.packageManager).cli} upgrade --yes`,
        }).map(([key, value]) => `${key}=${value}`),
      ]),
      name,
      'bash',
      '-c',
      PREPARE,
    ],
    join(dir, 'prepare.log')
  );
  quietly('cp', `${name}:${EVIDENCE}/.`, dir);
  if (status !== 0) {
    return { problem: `the project could not be prepared, see ${join(dir, 'prepare.log')}` };
  }
  const read = (file: string) => docker('exec', name, 'cat', `${EVIDENCE}/${file}`);
  const installed = read('version.txt');
  if (installed !== target.version) {
    return { problem: `the upgrade to ${target.version} left Storybook on ${installed}` };
  }
  const upgradeExit = read('upgrade-exit.txt');
  const snapshot = `${name}-ready`;
  docker('commit', '--pause=true', name, snapshot);
  snapshots.add(snapshot);
  quietly('rm', '--force', name);
  containers.delete(name);
  return { snapshot, env: [`UPGRADE_EXIT=${upgradeExit}`] };
};

const replay = async (
  { entry, env, minutes, script }: Request,
  prepared: { snapshot: string; env: string[] },
  name: string,
  logFile: string
): Promise<Replay> => {
  containers.add(name);
  let stopped = false;
  const limit = setTimeout(() => {
    stopped = true;
    quietly('rm', '--force', name);
  }, minutes * 60_000);
  const { stdout } = await runLogged(
    [
      'run',
      '--rm',
      '--init',
      '--name',
      name,
      '--volume',
      `${join(QA_DIR, 'tools')}:${TOOLS}:ro`,
      '--volume',
      `${script}:${SCRIPT}:ro`,
      '--workdir',
      join(WORKSPACE, entry.storybookDir),
      ...envFlags([
        ...Object.entries(UPGRADE_ENV).map(([key, value]) => `${key}=${value}`),
        ...env,
        ...prepared.env,
        `UPGRADE_LOG=${EVIDENCE}/upgrade.log`,
      ]),
      '--entrypoint',
      'bash',
      prepared.snapshot,
      SCRIPT,
    ],
    logFile
  );
  clearTimeout(limit);
  containers.delete(name);
  return stopped
    ? { result: 'untestable', reason: `the script did not end within ${minutes} minutes` }
    : readReplay(stdout);
};

const commitOf = (entry: CatalogEntry): string => {
  if (/^[0-9a-f]{40}$/.test(entry.ref)) {
    return entry.ref;
  }
  const url = `https://github.com/${cycleRepo(entry)}`;
  const [sha] = execFileSync('git', ['ls-remote', url, `refs/heads/${entry.ref}`], {
    encoding: 'utf8',
  }).split('\t');
  return sha || fail(`${url} has no branch ${entry.ref}.`);
};

const confirm = async (): Promise<Confirmation> => {
  const { entry, candidate, control, outDir, runs, title } = request;
  mkdirSync(outDir, { recursive: true });
  const commit = commitOf(entry);
  const run = `sb-qa-confirm-${entry.id}-${process.pid}`;
  const arms = { candidate, control };
  const roles = ['candidate', 'control'] as const;
  console.log(`Preparing ${entry.repo} at ${commit} on both versions.`);
  const [forCandidate, forControl] = await Promise.all(
    roles.map((role) => prepare(request, arms[role], commit, `${run}-${role}`, join(outDir, role)))
  );
  const prepared = { candidate: forCandidate!, control: forControl! };
  const replays: Confirmation['replays'] = { candidate: [], control: [] };
  for (const role of roles) {
    const arm = prepared[role];
    if ('problem' in arm) {
      replays[role].push({ result: 'untestable', reason: arm.problem });
    }
  }
  // One at a time: two dev servers that compete for memory could fail for that reason alone.
  for (let index = 1; index <= runs; index += 1) {
    for (const role of roles) {
      const arm = prepared[role];
      if ('snapshot' in arm) {
        const result = await replay(
          request,
          arm,
          `${run}-${role}-${index}`,
          join(outDir, role, `replay-${index}.log`)
        );
        replays[role].push(result);
        console.log(`${role} ${index}/${runs}: ${JSON.stringify(result)}`);
      }
    }
  }
  const decision = decide(replays.candidate, replays.control);
  const symptom = replays.candidate.find((result) => result.result === 'bad')?.symptom ?? '';
  return {
    ...decision,
    title,
    repo: entry.repo,
    commit,
    candidate,
    control,
    replays,
    ...(decision.verdict === 'regression'
      ? {
          investigation: investigate(
            resolve(QA_DIR, '..'),
            candidate,
            control.version,
            `${title} ${symptom}`
          ),
        }
      : {}),
  };
};

try {
  const confirmation = await confirm();
  const report = reportOf(confirmation);
  writeFileSync(join(request.outDir, 'confirm.json'), `${JSON.stringify(confirmation, null, 2)}\n`);
  writeFileSync(join(request.outDir, 'report.md'), report);
  console.log(`\n${report}`);
  if (confirmation.verdict === 'regression') {
    if (process.env.GITHUB_ACTIONS) {
      console.log(`::error title=Regression::${request.title.replaceAll(/\s+/g, ' ')}`);
    }
    process.exitCode = REGRESSION_EXIT;
  }
} finally {
  cleanUp();
}
