import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { join } from 'pathe';

import { decide, readReplay } from './confirm.ts';
import { cycleRepo } from './cycle.ts';
import { INSTALL_COMMAND, INSTALL_LIMIT_SECONDS, UPGRADE_ENV } from './project-commands.ts';
import type { CatalogEntry, Confirmation, Replay } from './schema.ts';
import { upgradeTarget, type Target } from './target.ts';

const QA_DIR = fileURLToPath(new URL('..', import.meta.url));
const HOME = '/home/agent';
const WORKSPACE = `${HOME}/workspace`;
const EVIDENCE = `${HOME}/qa-evidence`;
const HARNESS = `${HOME}/qa-harness`;
const SCRIPT = `${HOME}/qa-replay.sh`;

const MAX_OUTPUT = 64 * 1024;
const MAX_LOG = 10 * 1024 * 1024;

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
install() {
  node "$QA_TOOLS/timed.mjs" "--use-node$NODE_VERSION" "--limit-seconds=$LIMIT" "$EVIDENCE/install-seconds.txt" "$INSTALL"
  [ "$(cat "$EVIDENCE/install-exit.txt")" = 0 ]
}
# An install can fail by chance, and this one is the same for both versions.
if ! install && ! { git clean -ffdxq && install; }; then
  echo "The project install failed." >&2
  exit 1
fi
cd "$STORYBOOK_DIR"
status=0
timeout -k 10 "$LIMIT" bash -c "$UPGRADE" > "$EVIDENCE/upgrade.log" 2>&1 < /dev/null || status=$?
echo "$status" > "$EVIDENCE/upgrade-exit.txt"
git -C "$WORKSPACE" diff -- . ':(glob,exclude)**/*lock*' > "$EVIDENCE/upgrade.diff"
git -C "$WORKSPACE" add -A
git -C "$WORKSPACE" -c core.hooksPath=/dev/null commit --quiet --allow-empty -m 'qa: upgrade storybook'
hash -r
read_version="require('storybook/package.json').version"
node -p "$read_version" > "$EVIDENCE/version.txt" 2>/dev/null \
  || yarn node -p "$read_version" > "$EVIDENCE/version.txt" 2>/dev/null \
  || echo none > "$EVIDENCE/version.txt"
`;

export interface Project {
  entry: CatalogEntry;
  commit: string;
  // Variables for the upgrade and the replays on both versions, as NAME=value.
  env: string[];
}

type Arm = { snapshot: string; upgradeExit: string } | { problem: string };

export interface PreparedProject {
  project: Project;
  name: string;
  candidate: Target;
  control: Target;
  arms: { candidate: Arm; control: Arm };
}

const ROLES = ['candidate', 'control'] as const;

const docker = (...args: string[]): string =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  }).trim();

const quietly = (...args: string[]) => {
  try {
    docker(...args);
  } catch {
    // It is already gone.
  }
};

const envFlags = (pairs: string[]) => pairs.flatMap((pair) => ['--env', pair]);
const pairsOf = (env: Record<string, string>) =>
  Object.entries(env).map(([key, value]) => `${key}=${value}`);

// The tools load Playwright from the node_modules directory next to theirs.
const HARNESS_VOLUMES = ['tools', 'node_modules'].flatMap((dir) => [
  '--volume',
  `${join(QA_DIR, dir)}:${HARNESS}/${dir}:ro`,
]);

const runLogged = (args: string[], logFile: string): Promise<{ status: number; stdout: string }> =>
  new Promise((done, failed) => {
    const log = createWriteStream(logFile);
    const child = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let logged = 0;
    const write = (chunk: Buffer) => {
      logged += chunk.length;
      if (logged <= MAX_LOG) {
        log.write(chunk);
      }
    };
    child.stdout.on('data', (chunk: Buffer) => {
      stdout = (stdout + chunk.toString()).slice(-MAX_OUTPUT);
      write(chunk);
    });
    child.stderr.on('data', write);
    child.on('error', failed);
    child.on('close', (status) => log.end(() => done({ status: status ?? 1, stdout })));
  });

let started = 0;
const containers = new Set<string>();
const snapshots = new Set<string>();

export const removeAll = () => {
  containers.forEach((name) => quietly('rm', '--force', name));
  snapshots.forEach((name) => quietly('image', 'rm', '--force', name));
  containers.clear();
  snapshots.clear();
};

export const removeAllOnSignal = () => {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      removeAll();
      process.exit(1);
    });
  }
};

const prepareArm = async (
  { entry, commit, env }: Project,
  target: Target,
  image: string,
  name: string,
  dir: string
): Promise<Arm> => {
  mkdirSync(dir, { recursive: true });
  containers.add(name);
  docker('run', '--detach', '--init', '--name', name, ...HARNESS_VOLUMES, image);
  const { status } = await runLogged(
    [
      'exec',
      ...envFlags([
        ...pairsOf(UPGRADE_ENV),
        ...env,
        ...pairsOf({
          EVIDENCE,
          WORKSPACE,
          QA_TOOLS: `${HARNESS}/tools`,
          REPO: cycleRepo(entry),
          COMMIT: commit,
          STORYBOOK_DIR: entry.storybookDir,
          NODE_VERSION: entry.node ? `=${entry.node}` : '',
          LIMIT: String(INSTALL_LIMIT_SECONDS),
          INSTALL: INSTALL_COMMAND[entry.packageManager],
          UPGRADE: `${upgradeTarget(target, entry.packageManager).cli} upgrade --yes`,
        }),
      ]),
      name,
      'bash',
      '-c',
      PREPARE,
    ],
    join(dir, 'prepare.log')
  );
  if (status !== 0) {
    return { problem: `the project could not be installed and upgraded to ${target.version}` };
  }
  const read = (file: string) => docker('exec', name, 'cat', `${EVIDENCE}/${file}`);
  const installed = read('version.txt');
  if (installed !== target.version) {
    return { problem: `the upgrade to ${target.version} left Storybook on ${installed}` };
  }
  const upgradeExit = read('upgrade-exit.txt');
  const snapshot = `${name}-ready`;
  docker('commit', name, snapshot);
  snapshots.add(snapshot);
  return { snapshot, upgradeExit };
};

const copyLogs = (name: string, dir: string) => {
  for (const file of ['install.log', 'upgrade.log', 'upgrade.diff', 'version.txt']) {
    try {
      const text = docker('exec', name, 'head', '-c', String(MAX_LOG), `${EVIDENCE}/${file}`);
      writeFileSync(join(dir, file), text);
    } catch {
      // The project did not get that far.
    }
  }
};

// Install the project and upgrade it to both versions, each in a container of its own. A version that
// cannot be prepared is a problem of that arm, so the other findings go on.
export const prepareProject = async (
  project: Project,
  { candidate, control }: { candidate: Target; control: Target },
  { image, dir }: { image: string; dir: string }
): Promise<PreparedProject> => {
  const name = `sb-qa-confirm-${project.entry.id}-${process.pid}-${Date.now()}`;
  const targets = { candidate, control };
  const [forCandidate, forControl] = await Promise.all(
    ROLES.map(async (role): Promise<Arm> => {
      const container = `${name}-${role}`;
      const roleDir = join(dir, role);
      try {
        const arm = await prepareArm(project, targets[role], image, container, roleDir);
        copyLogs(container, roleDir);
        return arm;
      } catch (error) {
        return { problem: (error as Error).message.split('\n')[0]! };
      } finally {
        quietly('rm', '--force', container);
        containers.delete(container);
      }
    })
  );
  return {
    project,
    name,
    candidate,
    control,
    arms: { candidate: forCandidate!, control: forControl! },
  };
};

const replayOnce = async (
  { entry, env }: Project,
  arm: { snapshot: string; upgradeExit: string },
  { script, minutes }: { script: string; minutes: number },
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
      ...HARNESS_VOLUMES,
      '--volume',
      `${script}:${SCRIPT}:ro`,
      '--workdir',
      join(WORKSPACE, entry.storybookDir),
      ...envFlags([
        ...pairsOf(UPGRADE_ENV),
        ...env,
        ...pairsOf({
          QA_TOOLS: `${HARNESS}/tools`,
          UPGRADE_LOG: `${EVIDENCE}/upgrade.log`,
          UPGRADE_EXIT: arm.upgradeExit,
        }),
      ]),
      '--entrypoint',
      'bash',
      arm.snapshot,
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

export interface ReplayOptions {
  // An absolute path.
  script: string;
  runs: number;
  minutes: number;
  dir: string;
}

// Replay one finding on both versions, every time from the upgraded state, and decide what it is.
export const confirmFinding = async (
  { project, name, candidate, control, arms }: PreparedProject,
  { script, runs, minutes, dir }: ReplayOptions
): Promise<Confirmation> => {
  const replays: Confirmation['replays'] = { candidate: [], control: [] };
  for (const role of ROLES) {
    mkdirSync(join(dir, role), { recursive: true });
    const arm = arms[role];
    if ('problem' in arm) {
      replays[role].push({ result: 'untestable', reason: arm.problem });
    }
  }
  // One at a time: two dev servers that compete for memory could fail for that reason alone.
  for (let index = 1; index <= runs; index += 1) {
    for (const role of ROLES) {
      const arm = arms[role];
      if ('snapshot' in arm) {
        const result = await replayOnce(
          project,
          arm,
          { script, minutes },
          `${name}-${role}-${++started}`,
          join(dir, role, `replay-${index}.log`)
        );
        replays[role].push(result);
        console.log(`${role} ${index}/${runs}: ${JSON.stringify(result)}`);
      }
    }
  }
  return { ...decide(replays.candidate, replays.control), candidate, control, replays };
};
