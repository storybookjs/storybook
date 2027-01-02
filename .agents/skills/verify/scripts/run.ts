import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

import { type Build, ensureBuild, staleness } from './build.ts';
import {
  type ProcessRef,
  findForeignInstances,
  isRunning,
  processRef,
  readRegistry,
  stop,
} from './instances.ts';
import { CODE_DIR, ROOT, Refusal, VERIFY_DIR, poll, readJson, writeJson } from './shared.ts';

export type Run = {
  id: string;
  launcherPid: number;
  attempt: number;
  head: string;
  url?: string;
  port?: number;
  server?: ProcessRef;
  browser?: ProcessRef;
  browserPort?: number;
};
type ReadyRun = Run & { url: string; port: number; browserPort: number };

const RUN_FILE = join(VERIFY_DIR, 'run.json');
const NO_RUN = 'This checkout has no Storybook that the verify driver started.';

export const runDir = (run: Run) => join(VERIFY_DIR, 'runs', run.id);
export const evidenceDir = (run: Run) => join(runDir(run), `attempt-${run.attempt}`);
const privateDir = (run: Run) => join(runDir(run), 'private');
const buildFile = (run: Run) => join(privateDir(run), 'build.json');

export const saveRun = (run: Run) => writeJson(RUN_FILE, run);
export const currentRun = () => readJson<Run>(RUN_FILE);

export function requireRun(): ReadyRun {
  const run = currentRun();
  if (!run?.url || !run.port || !run.browserPort) {
    throw new Refusal(NO_RUN, 'Run launch.');
  }
  return run as ReadyRun;
}

/** Keep the registry, settings and Vite cache away from every other Storybook on this machine. */
export const isolatedEnv = (run: Run): NodeJS.ProcessEnv => ({
  ...process.env,
  XDG_STATE_HOME: join(privateDir(run), 'state'),
  XDG_CONFIG_HOME: join(privateDir(run), 'config'),
  CACHE_DIR: join(VERIFY_DIR, 'cache'),
  STORYBOOK_DISABLE_TELEMETRY: '1',
});

function spawnDetached(
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; log: string }
) {
  const log = openSync(options.log, 'a');
  const child = spawn(command, args, { ...options, detached: true, stdio: ['ignore', log, log] });
  closeSync(log);
  child.unref();
  const ref = child.pid ? processRef(child.pid) : undefined;
  if (!ref) {
    throw new Refusal(`${command} did not start.`, `Read ${options.log}.`);
  }
  return ref;
}

const claimPort = (port: number) =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', () => {
      const owner = findForeignInstances().find((instance) => instance.port === port);
      reject(
        new Refusal(
          `Port ${port} is taken${owner ? ` by Storybook pid ${owner.pid}` : ''}.`,
          'Leave that process alone. Run launch without --port to get a free one.'
        )
      );
    });
    probe.listen(port, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === 'object' && address ? address.port : port));
    });
  });

const tail = (path: string) => readFileSync(path, 'utf8').trim().split('\n').slice(-25).join('\n');

export async function launch(
  options: { port?: number; viewport: string; attempt?: number; id?: string },
  log: (message: string) => void
): Promise<ReadyRun> {
  if (!existsSync(chromium.executablePath())) {
    throw new Refusal(
      `The Chromium that Playwright needs is missing: ${chromium.executablePath()}`,
      'Run: cd code && PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright install chromium'
    );
  }

  const previous = currentRun();
  if (previous) {
    const busy = [previous.server, previous.browser].some(isRunning);
    if (busy || processRef(previous.launcherPid)) {
      throw new Refusal(
        `This checkout already has a verify run: ${previous.id} ${previous.url ?? '(starting)'}.`,
        'Drive it, or run restart to pick up code changes, or cleanup to stop it.'
      );
    }
    await teardown(previous);
  }

  const run: Run = {
    id: options.id ?? new Date().toISOString().replace(/\D/g, '').slice(0, 14),
    launcherPid: process.pid,
    attempt: options.attempt ?? 1,
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  };
  writeJson(RUN_FILE, run, 'wx');

  try {
    const build = ensureBuild(log);
    mkdirSync(evidenceDir(run), { recursive: true });
    writeJson(buildFile(run), build);

    const port = await claimPort(options.port ?? 0);
    log(`starting Storybook on port ${port}`);
    const serverLog = join(runDir(run), 'server.log');
    const args = [
      'core/dist/bin/dispatcher.js',
      'dev',
      '--port',
      `${port}`,
      '--exact-port',
      '--ci',
      '--config-dir',
      './.storybook',
    ];
    run.server = spawnDetached(process.execPath, ['--max_old_space_size=4096', ...args], {
      cwd: CODE_DIR,
      env: isolatedEnv(run),
      log: serverLog,
    });
    run.port = port;
    saveRun(run);

    const url = await poll(async () => {
      if (!isRunning(run.server)) {
        throw new Refusal(
          `Storybook exited during startup:\n${tail(serverLog)}`,
          `Read ${serverLog}.`
        );
      }
      const record = ownRecord(run);
      return record && (await answers(record.url)) ? record.url : undefined;
    }, 120_000);
    if (!url) {
      throw new Refusal(
        `Storybook was not ready after 120 s:\n${tail(serverLog)}`,
        `Read ${serverLog}.`
      );
    }
    run.url = url;

    log('starting the browser');
    const profile = join(privateDir(run), 'profile');
    mkdirSync(profile, { recursive: true });
    run.browser = spawnDetached(
      chromium.executablePath(),
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        `--window-size=${options.viewport.replace('x', ',')}`,
        '--no-first-run',
        '--use-mock-keychain',
        '--lang=en-US',
        '--accept-lang=en-US',
        ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
        'about:blank',
      ],
      {
        cwd: ROOT,
        env: process.env,
        log: join(privateDir(run), 'browser.log'),
      }
    );
    saveRun(run);
    const portFile = join(profile, 'DevToolsActivePort');
    const browserPort = await poll(() => {
      if (!isRunning(run.browser)) {
        throw new Refusal(
          `The browser exited during startup:\n${tail(join(privateDir(run), 'browser.log'))}`,
          'Run launch again.'
        );
      }
      return existsSync(portFile) && Number(readFileSync(portFile, 'utf8').split('\n')[0]);
    }, 60_000);
    if (!browserPort) {
      throw new Refusal('The browser was not ready after 60 s.', 'Run launch again.');
    }
    run.browserPort = browserPort;
    saveRun(run);
    return run as ReadyRun;
  } catch (error) {
    await teardown(run);
    throw error;
  }
}

const ownRecord = (run: Run) =>
  readRegistry(join(privateDir(run), 'state/storybook')).find(
    (record) => record.pid === run.server?.pid && record.port === run.port
  );

const answers = (url: string) =>
  fetch(`${url}/index.json`, { signal: AbortSignal.timeout(20_000) }).then(
    (response) => response.ok,
    () => false
  );

export type Check = { check: string; ok: boolean; detail: string; next?: string };

const list = (items: string[]) =>
  `${items.slice(0, 8).join(', ')}${items.length > 8 ? ` and ${items.length - 8} more` : ''}`;

/** Read-only. Decides whether an instance is ours, alive, and running the code in this checkout. */
export async function doctor(url?: string): Promise<Check[]> {
  const run = currentRun();
  if (url) {
    const port = Number(new URL(url).port || 80);
    if (port !== run?.port) {
      const owner = findForeignInstances().find((instance) => instance.port === port);
      return [
        {
          check: 'ownership',
          ok: false,
          detail: `${url} was not started by this verify run${owner ? `. It belongs to pid ${owner.pid}` : ''}.`,
          next: `Leave it alone. ${run?.url ? `Drive ${run.url}, which this run started.` : 'Run launch to start your own.'}`,
        },
      ];
    }
  }
  if (!run?.server) {
    return [{ check: 'ownership', ok: false, detail: NO_RUN, next: 'Run launch.' }];
  }

  const alive = isRunning(run.server);
  const registered = alive && ownRecord(run) !== undefined;
  const checks: Check[] = [
    {
      check: 'ownership',
      ok: registered,
      detail: registered
        ? `pid ${run.server.pid} serves ${run.url} and was started by this run`
        : `The Storybook this run started (pid ${run.server.pid}) ${alive ? `does not hold port ${run.port}` : 'is no longer running'}.`,
      next: `Read ${join(runDir(run), 'server.log')}, then run restart.`,
    },
  ];

  const drift = staleness(readJson<Build>(buildFile(run))!);
  const fresh = drift.sources.length === 0 && drift.dist.length === 0;
  checks.push({
    check: 'build',
    ok: fresh,
    detail: fresh
      ? 'the running server was built from the current sources'
      : drift.sources.length > 0
        ? `STALE BUILD: changed since this server was built: ${list(drift.sources)}`
        : `STALE BUILD: recompiled while this server was running: ${list(drift.dist)}`,
    next: 'Run restart. It compiles and starts the server again.',
  });

  if (registered) {
    const ok = await answers(run.url!);
    checks.push({
      check: 'index',
      ok,
      detail: ok ? 'the story index loads' : `${run.url}/index.json fails`,
      next: `Read ${join(runDir(run), 'server.log')}.`,
    });
  }
  const browserOk = isRunning(run.browser);
  checks.push({
    check: 'browser',
    ok: browserOk,
    detail: browserOk ? `pid ${run.browser!.pid}` : 'the browser is gone',
    next: 'Run restart.',
  });

  return checks.map(({ next, ...check }) => (check.ok ? check : { ...check, next }));
}

export async function requireHealthy() {
  const run = requireRun();
  const failed = (await doctor()).filter(({ ok }) => !ok);
  if (failed.length > 0) {
    throw new Refusal(failed.map(({ detail }) => detail).join('\n'), failed[0].next!);
  }
  return run;
}

/** Stop what the run started and remove its scratch state. Evidence stays. */
export async function teardown(run: Run) {
  const browser = await stop(run.browser);
  const server = await stop(run.server);
  const left = [...browser.left, ...server.left];
  if (left.length > 0) {
    throw new Refusal(
      `These processes of the run did not stop: ${left.join(', ')}.`,
      'Run cleanup again.'
    );
  }
  rmSync(privateDir(run), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  rmSync(RUN_FILE, { force: true });
  return { stopped: [...browser.stopped, ...server.stopped], left };
}
