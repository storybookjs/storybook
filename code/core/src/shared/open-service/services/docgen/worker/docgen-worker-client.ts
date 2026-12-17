import { type ChildProcess, fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import { totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { getHeapStatistics } from 'node:v8';

import { logger } from 'storybook/internal/node-logger';

import type { DocgenFileDependency } from '../../../../../common/utils/docgen-trace.ts';
import { importMetaResolve } from '../../../../utils/module.ts';
import type { ErrorLike } from '../../module-graph/types.ts';
import type {
  DocgenProvider,
  DocgenProviderDescriptor,
  DocgenProviderInput,
  DocgenResult,
} from '../types.ts';
import type {
  DocgenResultCacheMeta,
  DocgenWorkerRequest,
  DocgenWorkerResponse,
} from './protocol.ts';

// Resolved via the export map, not a hard-coded dist path, so strict layouts like pnpm's work.
const WORKER_SPECIFIER = 'storybook/internal/docgen-worker';

const MB = 1024 * 1024;
// Twice Node's default ceiling, so a leaking worker still hits a limit.
const MAX_WORKER_HEAP_MB = 8192;

const INSPECT_FLAG = /^--(?:inspect|debug)(?:-(?:brk|port|wait))?(?:=|$)/;
const EVAL_FLAG = /^(?:-e|--eval|-p|--print)$/;
const EVAL_FLAG_EQ = /^--(?:eval|print)=/;
const MAX_OLD_SPACE_FLAG = /--max[-_]old[-_]space[-_]size(?:=|\s|$)/;

// Half, because the worker shares machine memory with the dev server.
function getWorkerHeapLimitMb(): number | undefined {
  const machine = totalmem();
  const available = Math.min(machine, process.constrainedMemory() || machine);
  const limitMb = Math.min(MAX_WORKER_HEAP_MB, Math.floor(available / MB / 2));
  return limitMb > getHeapStatistics().heap_size_limit / MB ? limitMb : undefined;
}

function buildWorkerExecArgv(): string[] {
  const execArgv: string[] = [];
  for (let i = 0; i < process.execArgv.length; i++) {
    const arg = process.execArgv[i];
    if (INSPECT_FLAG.test(arg) || EVAL_FLAG_EQ.test(arg)) {
      continue;
    }
    if (EVAL_FLAG.test(arg)) {
      i += 1;
      continue;
    }
    execArgv.push(arg);
  }
  const hasExplicitLimit =
    execArgv.some((arg) => MAX_OLD_SPACE_FLAG.test(arg)) ||
    MAX_OLD_SPACE_FLAG.test(process.env.NODE_OPTIONS ?? '');
  if (!hasExplicitLimit) {
    const limitMb = getWorkerHeapLimitMb();
    if (limitMb !== undefined) {
      execArgv.push(`--max-old-space-size=${limitMb}`);
    }
  }
  return execArgv;
}

export interface DocgenWorkerBatchResult {
  results: DocgenResult[];
  /** Parallel to `results`; present when the corresponding result is cacheable. */
  cache: (DocgenResultCacheMeta | undefined)[];
  files?: Record<string, DocgenFileDependency>;
  projects?: Record<string, string[]>;
}

interface Pending {
  resolve: (batch: DocgenWorkerBatchResult) => void;
  reject: (error: unknown) => void;
}

export interface DocgenWorkerClient {
  /**
   * The provider chain of the worker: one message for the components that a call asks for
   * together. It rejects when the worker cannot answer at all.
   */
  extract: DocgenProvider;
  /** Same as {@link extract}, plus optional freshness and tsconfig metadata for caching. */
  extractWithMeta: (inputs: readonly DocgenProviderInput[]) => Promise<DocgenWorkerBatchResult>;
  /**
   * Terminates an idle worker thread so the OS reclaims its V8 isolate and TypeScript programs.
   * No-op if no worker is running or if an extract is currently in flight; the next extract spawns
   * a fresh worker lazily.
   */
  terminate: () => Promise<void>;
}

function errorLikeToError(errorLike: ErrorLike): Error {
  const error = new Error(errorLike.message);
  if (errorLike.name) {
    error.name = errorLike.name;
  }
  if (errorLike.stack) {
    error.stack = errorLike.stack;
  }
  return error;
}

// One forked child process, never a pool: extraction serializes on a single warm TypeScript
// program, and using an OS process (rather than a worker_thread) guarantees the kernel reclaims
// 100% of V8 heaps, glibc malloc arenas, and native allocator pages when terminated.
class DocgenWorker implements DocgenWorkerClient {
  private readonly child: ChildProcess;
  private readonly pending = new Map<number, Pending>();
  private readonly ready: Promise<void>;
  private rejectReady: (error: unknown) => void = () => undefined;
  private nextId = 0;
  private inFlight = 0;
  private death: Error | undefined;
  private terminated = false;
  private served = false;

  constructor(scriptPath: string, descriptors: DocgenProviderDescriptor[]) {
    this.child = fork(scriptPath, [], {
      execArgv: buildWorkerExecArgv(),
      serialization: 'advanced',
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    this.child.on('message', (msg: DocgenWorkerResponse) => this.handleMessage(msg));
    this.child.on('error', (error) => this.fail(error));
    this.child.on('exit', (code, signal) => {
      if (!this.death && !this.terminated) {
        this.fail(
          new Error(
            `docgen worker exited unexpectedly with ${signal ? `signal ${signal}` : `code ${code}`}`
          )
        );
      }
    });

    this.ready = new Promise<void>((resolve, reject) => {
      this.rejectReady = reject;
      const onMessage = (msg: DocgenWorkerResponse) => {
        if (msg.type !== 'init') {
          return;
        }
        this.child.off('message', onMessage);
        if (msg.error) {
          reject(errorLikeToError(msg.error));
        } else {
          resolve();
        }
      };
      this.child.on('message', onMessage);
    });
    // Prevents an unhandled rejection; `extract` still awaits `ready` and surfaces the error.
    this.ready.catch(() => undefined);

    // Spawn is lazy, so an extract is always imminent: stay referenced until `ready` settles.
    this.ready.finally(() => this.keepProcessAliveWhileBusy()).catch(() => undefined);

    this.post({ type: 'init', descriptors, logLevel: logger.getLogLevel() });
  }

  /**
   * Whether a fresh worker would be worth spawning in this one's place.
   *
   * Only once it has served an extract: a worker that died without ever answering died of something
   * a replacement would hit again, and respawning would rebuild a multi-second TypeScript program
   * per request to fail the same way.
   */
  get replaceable(): boolean {
    return this.death !== undefined && this.served;
  }

  get busy(): boolean {
    return this.inFlight > 0;
  }

  async terminate(): Promise<void> {
    if (this.terminated || this.death) {
      return;
    }
    this.terminated = true;
    const exited =
      this.child.exitCode !== null || this.child.signalCode !== null
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            const onExit = () => {
              clearTimeout(timer);
              resolve();
            };
            const timer = setTimeout(() => {
              this.child.off('exit', onExit);
              resolve();
            }, 2_000);
            this.child.once('exit', onExit);
          });
    if (this.child.connected) {
      this.child.disconnect();
    }
    this.child.kill();
    await exited;
    this.unrefChild();
  }

  async extract(inputs: readonly DocgenProviderInput[]): Promise<DocgenResult[]> {
    return (await this.extractWithMeta(inputs)).results;
  }

  async extractWithMeta(inputs: readonly DocgenProviderInput[]): Promise<DocgenWorkerBatchResult> {
    if (this.death) {
      // Carries the death forward: the crash itself is one event, but every later extract fails on
      // it, so a bare "no longer running" is the only thing anyone downstream ever sees.
      throw new Error(`docgen worker is no longer running: ${this.death.message}`, {
        cause: this.death,
      });
    }
    this.inFlight += 1;
    try {
      await this.ready;
      return await new Promise<DocgenWorkerBatchResult>((resolve, reject) => {
        const id = this.nextId++;
        this.pending.set(id, { resolve, reject });
        this.keepProcessAliveWhileBusy();
        this.post({ type: 'extract', id, inputs });
      });
    } finally {
      this.inFlight -= 1;
    }
  }

  private refChild(): void {
    this.child.ref();
    this.child.channel?.ref?.();
  }

  private unrefChild(): void {
    this.child.unref();
    this.child.channel?.unref?.();
  }

  private keepProcessAliveWhileBusy(): void {
    if (this.pending.size > 0) {
      this.refChild();
    } else {
      this.unrefChild();
    }
  }

  private post(msg: DocgenWorkerRequest): void {
    this.child.send(msg);
  }

  private handleMessage(msg: DocgenWorkerResponse): void {
    if (msg.type !== 'extract') {
      return;
    }
    const pending = this.pending.get(msg.id);
    if (!pending) {
      return;
    }
    this.pending.delete(msg.id);
    this.served = true;
    this.keepProcessAliveWhileBusy();
    pending.resolve({
      results: msg.results.map((result) =>
        result.error
          ? { status: 'rejected', reason: errorLikeToError(result.error) }
          : { status: 'fulfilled', value: result.payload }
      ),
      cache: msg.results.map((result) => (result.error ? undefined : result.cache)),
      files: msg.files,
      projects: msg.projects,
    });
  }

  private fail(error: Error): void {
    if (this.death) {
      return;
    }
    logger.warn(`docgen worker died, so component docs are unavailable: ${error.message}`);
    this.death = error;
    // Without this, an `extract` awaiting `ready` hangs when the worker dies before `init`.
    this.rejectReady(error);
    this.rejectAllPending(error);
    if (this.child.connected) {
      this.child.disconnect();
    }
    this.child.kill();
  }

  private rejectAllPending(error: Error): void {
    for (const [, pending] of this.pending) {
      pending.reject(error);
    }
    this.pending.clear();
    this.unrefChild();
  }
}

function resolveWorkerScriptPath(): string | undefined {
  try {
    const scriptPath = fileURLToPath(importMetaResolve(WORKER_SPECIFIER));
    return existsSync(scriptPath) ? scriptPath : undefined;
  } catch {
    return undefined;
  }
}

// The thread is spawned on the first extract, not here: nothing extracts until a story renders, so
// an eager spawn would only contend with the dev server's cold start.
export function createDocgenWorkerClient(
  descriptors: DocgenProviderDescriptor[]
): DocgenWorkerClient | undefined {
  const scriptPath = resolveWorkerScriptPath();
  if (!scriptPath) {
    logger.debug(
      'docgen worker disabled: compiled worker script not found (running from source without a build?)'
    );
    return undefined;
  }

  let worker: DocgenWorker | undefined;

  const ensureWorker = (): DocgenWorker => {
    if (worker?.replaceable) {
      logger.debug('docgen worker died after serving requests; spawning a replacement');
      worker = undefined;
    }
    worker ??= new DocgenWorker(scriptPath, descriptors);
    return worker;
  };

  return {
    extract(inputs) {
      return ensureWorker().extract(inputs);
    },
    extractWithMeta(inputs) {
      return ensureWorker().extractWithMeta(inputs);
    },
    async terminate() {
      if (!worker || worker.busy) {
        return;
      }
      const current = worker;
      worker = undefined;
      await current.terminate();
    },
  };
}
