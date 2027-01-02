import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { CODE_DIR, poll, readJson } from './shared.ts';

export type RegistryRecord = { pid: number; port: number; url: string; storybookPath?: string };
export type ProcessRef = { pid: number; startedAt: string };

export function readRegistry(stateDir: string): RegistryRecord[] {
  const dir = join(stateDir, 'instances');
  try {
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson<RegistryRecord>(join(dir, name)))
      .filter((record) => record !== undefined);
  } catch {
    return [];
  }
}

/** Running Storybooks that this driver did not start, from the registries every dev server writes. */
export function findForeignInstances() {
  const stateDirs = new Set([join(homedir(), '.storybook')]);
  if (process.env.XDG_STATE_HOME) {
    stateDirs.add(join(process.env.XDG_STATE_HOME, 'storybook'));
  }
  return [...stateDirs]
    .flatMap(readRegistry)
    .filter((record) => processRef(record.pid))
    .map((record) => ({
      pid: record.pid,
      port: record.port,
      url: record.url,
      sameCheckout: record.storybookPath === join(CODE_DIR, 'core'),
    }));
}

function listProcesses() {
  return execFileSync('ps', ['-axo', 'pid=,ppid=,pgid=,stat=,lstart='], {
    encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C' },
  })
    .trim()
    .split('\n')
    .map((line) => {
      const [pid, ppid, pgid, stat, ...started] = line.trim().split(/\s+/);
      return { pid: +pid, ppid: +ppid, pgid: +pgid, stat, startedAt: started.join(' ') };
    })
    .filter(({ stat }) => !stat.startsWith('Z'));
}

/** A pid alone can be reused, so a process is identified by its pid and start time. */
export function processRef(pid: number): ProcessRef | undefined {
  const found = listProcesses().find((entry) => entry.pid === pid);
  return found && { pid, startedAt: found.startedAt };
}

export const isRunning = (ref: ProcessRef | undefined) =>
  ref !== undefined && processRef(ref.pid)?.startedAt === ref.startedAt;

/** The process, its descendants, and what is left of the process group it was started to lead. */
function family(leader: ProcessRef): ProcessRef[] {
  const processes = listProcesses();
  const current = processes.find(({ pid }) => pid === leader.pid);
  if (current && current.startedAt !== leader.startedAt) {
    return [];
  }
  const pids = new Set(processes.filter(({ pgid }) => pgid === leader.pid).map(({ pid }) => pid));
  for (let size = -1; size !== pids.size;) {
    size = pids.size;
    processes.filter(({ ppid }) => pids.has(ppid)).forEach(({ pid }) => pids.add(pid));
  }
  return processes
    .filter(({ pid }) => pids.has(pid))
    .map(({ pid, startedAt }) => ({ pid, startedAt }));
}

/** Stop a process this run started and everything below it. Returns what survived. */
export async function stop(leader: ProcessRef | undefined) {
  if (!leader) {
    return { stopped: [], left: [] };
  }
  const members = family(leader);
  const signal = (name: NodeJS.Signals, targets: ProcessRef[]) =>
    targets.filter(isRunning).forEach(({ pid }) => {
      try {
        process.kill(pid, name);
      } catch {}
    });
  const allGone = () => !members.some(isRunning);

  signal(
    'SIGTERM',
    members.filter(({ pid }) => pid === leader.pid)
  );
  await poll(allGone, 3000);
  signal('SIGTERM', members);
  await poll(allGone, 2000);
  signal('SIGKILL', members);
  await poll(allGone, 2000);
  return {
    stopped: members.filter((member) => !isRunning(member)).map(({ pid }) => pid),
    left: members.filter(isRunning).map(({ pid }) => pid),
  };
}
