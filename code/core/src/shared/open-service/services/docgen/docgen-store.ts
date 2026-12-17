import { existsSync, statSync } from 'node:fs';

import { logger } from 'storybook/internal/node-logger';
import { dirname, join, resolve } from 'pathe';

import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import type { DocgenFileDependency } from '../../../../common/utils/docgen-trace.ts';
import {
  getStoryImportPathFromEntry,
  selectComponentEntriesByComponentId,
} from '../../../../common/utils/select-component-entry.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { slash } from '../../../utils/paths.ts';
import type { DocgenPayload, DocgenProviderInput, DocgenResult } from './types.ts';
import type { DocgenWorkerBatchResult, DocgenWorkerClient } from './worker/docgen-worker-client.ts';

const DEFAULT_DEV_IDLE_TIMEOUT_MS = 15_000;
const DEFAULT_BUILD_IDLE_TIMEOUT_MS = 1_000;
const DEFAULT_SWEEP_CHUNK_SIZE = 150;

interface FileNode extends DocgenFileDependency {
  /** Monotonic store clock value at which this file was last observed to change. */
  changedAt: number;
}

interface CachedDocgen {
  payload: DocgenPayload;
  entrySignature: string;
  entryFiles: string[];
  tsconfig?: string;
  extractedAt: number;
}

export interface DocgenStoreStats {
  cachedCount: number;
  trackedFileCount: number;
  sweptTsconfigs: string[];
}

export interface DocgenStore {
  /**
   * Docgen provider backed by the server-only cache and ephemeral worker.
   *
   * Fresh hits are served in memory without waking the worker. Misses run in the worker; in dev
   * mode, the first hit on a tsconfig sweeps the remaining uncached components of that same
   * tsconfig in the background (never touching other tsconfigs) and then terminates the worker so
   * the OS reclaims its TypeScript program memory.
   */
  extract: (inputs: readonly DocgenProviderInput[]) => Promise<DocgenResult[]>;
  /** Enables per-tsconfig background sweeps and edit-friendly idle timeouts (dev server only). */
  enableDevMode: () => void;
  /**
   * Evicts cached payloads for the given component ids. Passing `undefined` (when the module graph
   * reports a whole-project invalidation) clears the cache and sweep state.
   */
  invalidate: (componentIds?: Iterable<string>) => void;
  /** Resolves once all interactive and background worker tasks have drained. */
  waitForIdle: () => Promise<void>;
  /** Cancels timers/sweeps and terminates the worker if idle. */
  dispose: () => Promise<void>;
  getStats: () => DocgenStoreStats;
}

export interface DocgenStoreOptions {
  worker: DocgenWorkerClient;
  getIndex: () => Promise<StoryIndex>;
  workingDir: string;
  /** Idle duration (ms) before terminating the worker in dev when no sweep is running. */
  idleTimeoutMs?: number;
  /** Idle duration (ms) before terminating the worker outside dev (e.g. static builds). */
  buildIdleTimeoutMs?: number;
  /** Max components extracted per background tsconfig sweep chunk. */
  sweepChunkSize?: number;
  /** Override disk mtime reads in tests. */
  statMtime?: (filePath: string) => number | undefined;
  /** Override file existence checks in tests. */
  fileExists?: (filePath: string) => boolean;
}

const defaultStatMtime = (filePath: string): number | undefined =>
  statSync(filePath, { throwIfNoEntry: false })?.mtimeMs;

const entrySignatureOf = (entry: IndexEntry): string =>
  `${getStoryImportPathFromEntry(entry) ?? entry.importPath}\0${entry.title}`;

const sameImports = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/**
 * Creates the server-side docgen store that sits between `core/docgen` and the docgen worker.
 *
 * Extracted payloads (~10-25 MB for a large project) stay here on the Node server instead of being
 * pushed wholesale into `core/docgen`'s browser-synced open-service state, while the heavy
 * TypeScript worker (~850 MB-1 GB) is terminated as soon as its tsconfig sweep or edit burst ends.
 */
export function createDocgenStore({
  worker,
  getIndex,
  workingDir,
  idleTimeoutMs = DEFAULT_DEV_IDLE_TIMEOUT_MS,
  buildIdleTimeoutMs = DEFAULT_BUILD_IDLE_TIMEOUT_MS,
  sweepChunkSize = DEFAULT_SWEEP_CHUNK_SIZE,
  statMtime = defaultStatMtime,
  fileExists = existsSync,
}: DocgenStoreOptions): DocgenStore {
  const cache = new Map<string, CachedDocgen>();
  const fileGraph = new Map<string, FileNode>();
  const tsconfigFiles = new Map<string, Set<string>>();
  const sweptTsconfigs = new Set<string>();

  let clock = 1;
  let devMode = false;
  let disposed = false;
  let running = false;
  let terminateAfterDrain = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let idleWaiters: Array<() => void> = [];

  const interactiveQueue: Array<() => Promise<void>> = [];
  const backgroundQueue: Array<() => Promise<void>> = [];

  const clearIdleTimer = () => {
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer);
      idleTimer = undefined;
    }
  };

  const notifyIdleWaiters = () => {
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) {
      resolve();
    }
  };

  const scheduleIdleTermination = () => {
    clearIdleTimer();
    if (disposed) {
      return;
    }
    const timeoutMs = devMode ? idleTimeoutMs : buildIdleTimeoutMs;
    if (timeoutMs <= 0) {
      void worker.terminate();
      return;
    }
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (!running && interactiveQueue.length === 0 && backgroundQueue.length === 0) {
        void worker.terminate();
      }
    }, timeoutMs);
    idleTimer.unref?.();
  };

  const drain = async (): Promise<void> => {
    if (running) {
      return;
    }
    running = true;
    clearIdleTimer();
    try {
      while (!disposed && (interactiveQueue.length > 0 || backgroundQueue.length > 0)) {
        // Foreground story clicks / edits / manifest calls always run ahead of background chunks.
        const task = interactiveQueue.shift() ?? backgroundQueue.shift()!;
        await task();
      }
    } finally {
      running = false;
      const shouldTerminateNow = terminateAfterDrain;
      terminateAfterDrain = false;
      if (disposed || shouldTerminateNow) {
        await worker.terminate();
      } else {
        scheduleIdleTermination();
      }
      if (!running && interactiveQueue.length === 0 && backgroundQueue.length === 0) {
        notifyIdleWaiters();
      }
    }
  };

  const enqueueInteractive = <T>(work: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      interactiveQueue.push(async () => {
        try {
          resolve(await work());
        } catch (error) {
          reject(error);
        }
      });
      void drain();
    });

  const enqueueBackground = (work: () => Promise<void>): void => {
    if (disposed) {
      return;
    }
    backgroundQueue.push(work);
    void drain();
  };

  const isEntryFresh = (
    cached: CachedDocgen,
    entry: IndexEntry,
    fileFreshMemo: Map<string, boolean>
  ): boolean => {
    if (cached.entrySignature !== entrySignatureOf(entry)) {
      return false;
    }
    const visited = new Set<string>();
    const queue = [...cached.entryFiles];
    while (queue.length > 0) {
      const filePath = queue.pop()!;
      if (visited.has(filePath)) {
        continue;
      }
      visited.add(filePath);
      const node = fileGraph.get(filePath);
      if (!node || node.hasMissingImport || node.changedAt > cached.extractedAt) {
        return false;
      }
      let fresh = fileFreshMemo.get(filePath);
      if (fresh === undefined) {
        fresh = statMtime(filePath) === node.mtimeMs;
        fileFreshMemo.set(filePath, fresh);
      }
      if (!fresh) {
        return false;
      }
      for (const imported of node.imports) {
        if (!visited.has(imported)) {
          queue.push(imported);
        }
      }
    }
    return true;
  };

  const recordBatch = (
    inputs: readonly DocgenProviderInput[],
    batch: DocgenWorkerBatchResult
  ): Set<string> => {
    const newTsconfigs = new Set<string>();

    if (batch.projects) {
      for (const [tsconfig, fileNames] of Object.entries(batch.projects)) {
        tsconfigFiles.set(tsconfig, new Set(fileNames));
      }
    }

    if (batch.files) {
      // If any previously tracked file changed on disk, bump the monotonic clock once so cached
      // entries extracted before this batch invalidate whenever their graph reaches that file.
      let bumped = false;
      for (const [filePath, dep] of Object.entries(batch.files)) {
        const existing = fileGraph.get(filePath);
        if (
          existing &&
          (existing.mtimeMs !== dep.mtimeMs ||
            Boolean(existing.hasMissingImport) !== Boolean(dep.hasMissingImport) ||
            !sameImports(existing.imports, dep.imports))
        ) {
          if (!bumped) {
            clock += 1;
            bumped = true;
          }
          fileGraph.set(filePath, { ...dep, changedAt: clock });
        } else if (!existing) {
          fileGraph.set(filePath, { ...dep, changedAt: clock });
        }
      }
    }

    const batchClock = clock;
    for (let index = 0; index < inputs.length; index++) {
      const input = inputs[index];
      const result = batch.results[index];
      const cacheMeta = batch.cache[index];
      if (!cacheMeta || result.status !== 'fulfilled' || !result.value) {
        continue;
      }
      const id = getComponentIdFromEntry(input.entry);
      const entryFiles = new Set(cacheMeta.entryFiles);
      const storyImportPath = getStoryImportPathFromEntry(input.entry);
      if (storyImportPath) {
        const absStoryPath = slash(resolve(workingDir, storyImportPath));
        entryFiles.add(absStoryPath);
        if (!fileGraph.has(absStoryPath)) {
          fileGraph.set(absStoryPath, {
            mtimeMs: statMtime(absStoryPath),
            imports: [],
            changedAt: batchClock,
          });
        }
      }
      cache.set(id, {
        payload: result.value,
        entrySignature: entrySignatureOf(input.entry),
        entryFiles: [...entryFiles],
        tsconfig: cacheMeta.tsconfig,
        extractedAt: batchClock,
      });
      if (
        cacheMeta.tsconfig &&
        !sweptTsconfigs.has(cacheMeta.tsconfig) &&
        tsconfigFiles.has(cacheMeta.tsconfig)
      ) {
        newTsconfigs.add(cacheMeta.tsconfig);
      }
    }

    return newTsconfigs;
  };

  const hasCloserTsconfig = (
    filePath: string,
    tsconfigDir: string,
    dirCache: Map<string, boolean>
  ): boolean => {
    let dir = slash(dirname(filePath));
    const root = slash(tsconfigDir);
    while (dir !== root && dir.length > root.length) {
      let hasConfig = dirCache.get(dir);
      if (hasConfig === undefined) {
        hasConfig =
          fileExists(join(dir, 'tsconfig.json')) || fileExists(join(dir, 'jsconfig.json'));
        dirCache.set(dir, hasConfig);
      }
      if (hasConfig) {
        return true;
      }
      const parent = slash(dirname(dir));
      if (parent === dir) {
        break;
      }
      dir = parent;
    }
    return false;
  };

  const scheduleTsconfigSweep = (tsconfig: string): void => {
    if (disposed || !devMode || sweptTsconfigs.has(tsconfig)) {
      return;
    }
    const filesInTsconfig = tsconfigFiles.get(tsconfig);
    if (!filesInTsconfig) {
      return;
    }
    sweptTsconfigs.add(tsconfig);

    enqueueBackground(async () => {
      const index = await getIndex().catch(() => undefined);
      if (!index || disposed) {
        return;
      }
      const tsconfigDir = dirname(tsconfig);
      const dirCache = new Map<string, boolean>();
      const remaining: DocgenProviderInput[] = [];
      for (const [id, entry] of selectComponentEntriesByComponentId(Object.values(index.entries))) {
        if (cache.has(id)) {
          continue;
        }
        const storyImportPath = getStoryImportPathFromEntry(entry);
        if (!storyImportPath) {
          continue;
        }
        const absStoryPath = slash(resolve(workingDir, storyImportPath));
        if (
          filesInTsconfig.has(absStoryPath) &&
          !hasCloserTsconfig(absStoryPath, tsconfigDir, dirCache)
        ) {
          remaining.push({ entry, detail: 'full' });
        }
      }

      if (remaining.length === 0) {
        // Nothing left to sweep in this tsconfig — release the worker once the queue drains.
        terminateAfterDrain = true;
        return;
      }

      for (let offset = 0; offset < remaining.length; offset += sweepChunkSize) {
        const chunk = remaining.slice(offset, offset + sweepChunkSize);
        const isLastChunk = offset + sweepChunkSize >= remaining.length;
        enqueueBackground(async () => {
          if (disposed) {
            return;
          }
          const pending = chunk.filter((input) => !cache.has(getComponentIdFromEntry(input.entry)));
          if (pending.length > 0) {
            try {
              const batch = await worker.extractWithMeta(pending);
              recordBatch(pending, batch);
            } catch (error) {
              logger.debug(
                `[docgen-store] Background sweep chunk for ${tsconfig} failed: ${
                  error instanceof Error ? error.message : String(error)
                }`
              );
            }
          }
          if (isLastChunk) {
            // Sweep complete: terminate the worker as soon as any pending interactive calls finish.
            terminateAfterDrain = true;
          }
        });
      }
    });
  };

  return {
    async extract(inputs) {
      if (inputs.length === 0) {
        return [];
      }

      const fileFreshMemo = new Map<string, boolean>();
      const results = new Array<DocgenResult>(inputs.length);
      const missIndices: number[] = [];
      const misses: DocgenProviderInput[] = [];

      for (let index = 0; index < inputs.length; index++) {
        const input = inputs[index];
        const id = getComponentIdFromEntry(input.entry);
        const cached = cache.get(id);
        if (cached && isEntryFresh(cached, input.entry, fileFreshMemo)) {
          results[index] = { status: 'fulfilled', value: cached.payload };
        } else {
          if (cached) {
            cache.delete(id);
            if (cached.tsconfig && fileFreshMemo.get(cached.tsconfig) === false) {
              sweptTsconfigs.delete(cached.tsconfig);
              tsconfigFiles.delete(cached.tsconfig);
            }
          }
          missIndices.push(index);
          misses.push(input);
        }
      }

      if (misses.length === 0) {
        return results;
      }

      const batch = await enqueueInteractive(async () => {
        const result = await worker.extractWithMeta(misses);
        const newTsconfigs = recordBatch(misses, result);
        if (devMode) {
          for (const tsconfig of newTsconfigs) {
            scheduleTsconfigSweep(tsconfig);
          }
        }
        return result;
      });
      for (let index = 0; index < missIndices.length; index++) {
        results[missIndices[index]] = batch.results[index];
      }

      return results;
    },

    enableDevMode() {
      devMode = true;
    },

    invalidate(componentIds) {
      if (!componentIds) {
        cache.clear();
        sweptTsconfigs.clear();
        tsconfigFiles.clear();
        return;
      }
      for (const id of componentIds) {
        cache.delete(id);
      }
    },

    waitForIdle() {
      if (!running && interactiveQueue.length === 0 && backgroundQueue.length === 0) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        idleWaiters.push(resolve);
      });
    },

    async dispose() {
      disposed = true;
      clearIdleTimer();
      interactiveQueue.length = 0;
      backgroundQueue.length = 0;
      await worker.terminate();
      notifyIdleWaiters();
    },

    getStats() {
      return {
        cachedCount: cache.size,
        trackedFileCount: fileGraph.size,
        sweptTsconfigs: [...sweptTsconfigs],
      };
    },
  };
}
