import { statSync } from 'node:fs';

import { logger } from 'storybook/internal/node-logger';
import { resolve } from 'pathe';

import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import {
  type DocgenSnapshotFileNode,
  normalizeDocgenPathKey,
} from '../../../../common/utils/docgen-trace.ts';
import {
  getStoryImportPathFromEntry,
  selectComponentEntriesByComponentId,
} from '../../../../common/utils/select-component-entry.ts';
import type { IndexEntry, StoryIndex } from '../../../../types/modules/indexer.ts';
import { covers } from '../extraction-detail.ts';
import type { DocgenPayload, DocgenProviderInput, DocgenResult } from './types.ts';
import type { DocgenWorkerBatchResult, DocgenWorkerClient } from './worker/docgen-worker-client.ts';

const DEFAULT_IDLE_TIMEOUT_MS = 15_000;
const DEFAULT_BUILD_IDLE_TIMEOUT_MS = 1_000;
// Preemptible chunks keep interactive story clicks and MCP/CLI calls responsive during a dev sweep
// while still amortizing barrel parsing across components in the same tsconfig.
const DEFAULT_SWEEP_CHUNK_SIZE = 50;
// Stop retrying background sweeps for a tsconfig after consecutive failures (reset on `invalidate`
// or tsconfig edits) so a component that reliably crashes the worker cannot loop forever.
const MAX_SWEEP_FAILURES = 2;

export type DocgenStoreMode = 'build' | 'local' | 'dev';

export interface FileStamp {
  mtimeMs: number | undefined;
  size?: number;
}

/**
 * Append-only-until-change per-project dependency snapshot.
 *
 * A key in a snapshot is never overwritten: whenever any previously sent file or shared project
 * root changes, the worker allocates a new `snapshotId` so existing cached entries continue to
 * validate against the exact snapshot they were extracted with (no shared clock or graph mutation).
 */
interface DependencySnapshot {
  readonly files: Map<string, DocgenSnapshotFileNode>;
  sharedRoots: readonly string[];
}

interface CachedSnapshotRef {
  readonly snapshot: DependencySnapshot;
  readonly roots: readonly string[];
}

interface CachedEntry {
  readonly payload: DocgenPayload;
  readonly entrySignature: string;
  readonly refs: readonly CachedSnapshotRef[];
  readonly tsconfigKey?: string;
}

export interface DocgenStoreStats {
  cachedCount: number;
  sweptTsconfigs: string[];
}

export interface DocgenStore {
  /**
   * Docgen provider backed by the server-only cache and ephemeral worker child process.
   *
   * Fresh hits are served from memory without spawning the worker. Misses run in the worker; in
   * dev mode, the first cacheable hit on a tsconfig sweeps the remaining uncached components of
   * that same tsconfig in preemptible chunks (never touching other tsconfigs) and terminates the
   * worker so the OS reclaims its TypeScript program memory.
   */
  extract: (inputs: readonly DocgenProviderInput[]) => Promise<DocgenResult[]>;
  /** Enables per-tsconfig background sweeps (dev server only). */
  enableDevMode: () => void;
  /**
   * Evicts cached payloads for the given component ids and fences any in-flight extraction started
   * before this invalidation. Passing `undefined` clears the cache and sweep state; setting
   * `resetWorker: true` also terminates any warm worker before the next extraction so newly added
   * ambient declaration files (`.d.ts`) are picked up on fresh tsconfig parsing.
   */
  invalidate: (componentIds?: Iterable<string>, options?: { resetWorker?: boolean }) => void;
  /** Resolves once all interactive and background worker tasks have drained. */
  waitForIdle: () => Promise<void>;
  /** Cancels timers/sweeps, rejects queued tasks, and terminates the worker if idle. */
  dispose: () => Promise<void>;
  getStats: () => DocgenStoreStats;
}

export interface DocgenStoreOptions {
  worker: Pick<DocgenWorkerClient, 'extractWithMeta' | 'terminate'>;
  getIndex: () => Promise<StoryIndex>;
  workingDir: string;
  /**
   * Operating mode:
   * - `'build'`: static build (no background sweep, short `buildIdleTimeoutMs` so worker memory is
   *   freed before preview bundling).
   * - `'local'`: standalone CLI / local SDK without dev server (no background sweep, full
   *   `idleTimeoutMs` so long-lived local SDK sessions stay warm).
   * - `'dev'`: Storybook dev server, MCP, and attached CLI (per-tsconfig background sweep +
   *   immediate worker teardown after sweep).
   *
   * Defaults to `'local'`.
   */
  mode?: DocgenStoreMode;
  /** Idle duration (ms) before terminating the worker in dev/local when no sweep is running. */
  idleTimeoutMs?: number;
  /** Idle duration (ms) before terminating the worker in static builds. */
  buildIdleTimeoutMs?: number;
  /** Max components extracted per background tsconfig sweep chunk. */
  sweepChunkSize?: number;
  /** Override disk stat reads in tests. */
  statFile?: (filePath: string) => FileStamp;
}

const defaultStatFile = (filePath: string): FileStamp => {
  try {
    const stats = statSync(filePath, { throwIfNoEntry: false });
    return stats ? { mtimeMs: stats.mtimeMs, size: stats.size } : { mtimeMs: undefined };
  } catch {
    // Treat transient OS stat errors (e.g. EACCES/EPERM/EBUSY on Windows during saves) as changed.
    return { mtimeMs: undefined };
  }
};

const entrySignatureOf = (entry: IndexEntry): string =>
  `${getStoryImportPathFromEntry(entry) ?? entry.importPath}\0${entry.title}`;

const stampsMatch = (recorded: FileStamp, disk: FileStamp): boolean =>
  disk.mtimeMs === recorded.mtimeMs && (recorded.size === undefined || disk.size === recorded.size);

/**
 * Creates the server-side docgen store that sits between `core/docgen` and the docgen worker.
 *
 * Extracted payloads (~10-25 MB for a large project) stay here on the Node server instead of being
 * pushed wholesale into `core/docgen`'s browser-synced open-service state, while the heavy
 * TypeScript worker (~430 MB-1+ GB) is terminated as soon as its tsconfig sweep or edit burst ends.
 */
export function createDocgenStore({
  worker,
  getIndex,
  workingDir,
  mode: initialMode = 'local',
  idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  buildIdleTimeoutMs = DEFAULT_BUILD_IDLE_TIMEOUT_MS,
  sweepChunkSize = DEFAULT_SWEEP_CHUNK_SIZE,
  statFile = defaultStatFile,
}: DocgenStoreOptions): DocgenStore {
  const cache = new Map<string, CachedEntry>();
  const tsconfigFiles = new Map<string, Set<string>>();
  const sweptTsconfigs = new Set<string>();
  const activeSweeps = new Map<string, number>();
  const sweepFailuresByTsconfig = new Map<string, number>();

  const safeStatFile = (filePath: string): FileStamp => {
    try {
      return statFile(filePath);
    } catch {
      return { mtimeMs: undefined };
    }
  };

  // Active append-only snapshots keyed by the worker's `snapshotId` for the currently alive worker.
  // Cleared whenever the worker respawns or terminates; cached entries retain their own references.
  let activeWorkerGeneration = -1;
  let activeSnapshots = new Map<number, DependencySnapshot>();
  let chainCacheable = true;
  let lastFullBatchUncached = false;

  // Generation fence preventing an in-flight extraction from writing stale data after `invalidate`.
  let invalidationGen = 0;
  let globalInvalidatedGen = 0;
  const invalidatedGenById = new Map<string, number>();
  const invalidatedGenByTsconfig = new Map<string, number>();

  let mode: DocgenStoreMode = initialMode;
  let disposed = false;
  let running = false;
  let terminateAfterDrain = false;
  let resetWorkerPending = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let idleWaiters: Array<() => void> = [];

  const interactiveQueue: Array<{ run: () => Promise<void>; cancel: (reason: Error) => void }> = [];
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

  const terminateWorker = async (): Promise<void> => {
    activeSnapshots.clear();
    activeWorkerGeneration = -1;
    try {
      await worker.terminate();
    } catch (error) {
      logger.debug(
        `[docgen-store] Worker termination failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  };

  const scheduleIdleTermination = () => {
    clearIdleTimer();
    if (disposed) {
      return;
    }
    // Without cached payloads, every request after a termination is a cold start. That happens with
    // an untraced provider chain, and when an import that every component depends on is unresolved.
    if (mode !== 'build' && (!chainCacheable || lastFullBatchUncached)) {
      return;
    }
    const timeoutMs = mode === 'build' ? buildIdleTimeoutMs : idleTimeoutMs;
    if (timeoutMs <= 0) {
      void terminateWorker();
      return;
    }
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (!running && interactiveQueue.length === 0 && backgroundQueue.length === 0) {
        void terminateWorker();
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
    let terminatedInDrain = false;
    try {
      while (!disposed) {
        if (resetWorkerPending) {
          resetWorkerPending = false;
          await terminateWorker();
          terminatedInDrain = true;
        }
        // Foreground story clicks / edits / MCP & CLI calls always run ahead of background chunks.
        const interactive = interactiveQueue.shift();
        if (interactive) {
          terminatedInDrain = false;
          await interactive.run();
          continue;
        }
        const background = backgroundQueue.shift();
        if (background) {
          terminatedInDrain = false;
          try {
            await background();
          } catch (error) {
            logger.debug(
              `[docgen-store] Background task failed: ${
                error instanceof Error ? error.message : String(error)
              }`
            );
          }
          continue;
        }
        if (terminateAfterDrain) {
          terminateAfterDrain = false;
          await terminateWorker();
          terminatedInDrain = true;
          // Re-check queues in case a request arrived while waiting for the worker to exit.
          continue;
        }
        break;
      }
      if (disposed) {
        terminateAfterDrain = false;
        resetWorkerPending = false;
        await terminateWorker();
        terminatedInDrain = true;
      }
    } finally {
      running = false;
      if (!disposed) {
        if (interactiveQueue.length > 0 || backgroundQueue.length > 0 || resetWorkerPending) {
          void drain();
        } else if (!terminatedInDrain) {
          scheduleIdleTermination();
        }
      }
      if (!running && interactiveQueue.length === 0 && backgroundQueue.length === 0) {
        notifyIdleWaiters();
      }
    }
  };

  const enqueueInteractive = <T>(work: () => Promise<T>): Promise<T> => {
    if (disposed) {
      return Promise.reject(new Error('docgen store has been disposed'));
    }
    return new Promise<T>((resolve, reject) => {
      interactiveQueue.push({
        run: async () => {
          try {
            resolve(await work());
          } catch (error) {
            reject(error);
          }
        },
        cancel: reject,
      });
      void drain();
    });
  };

  const enqueueBackground = (work: () => Promise<void>): void => {
    if (disposed) {
      return;
    }
    backgroundQueue.push(work);
    void drain();
  };

  const isSnapshotSubgraphFresh = (
    snapshot: DependencySnapshot,
    roots: readonly string[],
    statMemo: Map<string, FileStamp>,
    subgraphFreshMemo: Map<DependencySnapshot, Map<string, boolean>>
  ): boolean => {
    let snapMemo = subgraphFreshMemo.get(snapshot);
    if (!snapMemo) {
      snapMemo = new Map();
      subgraphFreshMemo.set(snapshot, snapMemo);
    }

    const visited = new Set<string>();
    const newlyVerified: string[] = [];
    const queue = [...roots];
    while (queue.length > 0) {
      const filePath = queue.pop()!;
      if (visited.has(filePath)) {
        continue;
      }
      const memoized = snapMemo.get(filePath);
      if (memoized === true) {
        continue;
      }
      if (memoized === false) {
        return false;
      }
      visited.add(filePath);

      const node = snapshot.files.get(filePath);
      if (!node) {
        snapMemo.set(filePath, false);
        return false;
      }
      let disk = statMemo.get(filePath);
      if (!disk) {
        disk = safeStatFile(filePath);
        statMemo.set(filePath, disk);
      }
      if (!stampsMatch(node, disk)) {
        snapMemo.set(filePath, false);
        return false;
      }
      newlyVerified.push(filePath);
      for (const imported of node.imports) {
        if (!visited.has(imported)) {
          queue.push(imported);
        }
      }
    }

    // All files reachable from `roots` (and every transitive cycle inside them) matched disk.
    for (const filePath of newlyVerified) {
      snapMemo.set(filePath, true);
    }
    return true;
  };

  const isEntryFresh = (
    cached: CachedEntry,
    entry: IndexEntry,
    statMemo: Map<string, FileStamp>,
    subgraphFreshMemo: Map<DependencySnapshot, Map<string, boolean>>
  ): boolean => {
    if (cached.entrySignature !== entrySignatureOf(entry)) {
      return false;
    }
    for (const ref of cached.refs) {
      if (
        !isSnapshotSubgraphFresh(ref.snapshot, ref.roots, statMemo, subgraphFreshMemo) ||
        (ref.snapshot.sharedRoots.length > 0 &&
          !isSnapshotSubgraphFresh(
            ref.snapshot,
            ref.snapshot.sharedRoots,
            statMemo,
            subgraphFreshMemo
          ))
      ) {
        return false;
      }
    }
    return true;
  };

  // Independent of `isEntryFresh` walk order: explicitly stats any `.json` root (tsconfig + extends)
  // so editing a tsconfig alongside a source file still resets sweep state and project file lists.
  const hasChangedTsconfigRoot = (
    cached: CachedEntry,
    statMemo: Map<string, FileStamp>
  ): boolean => {
    const checkRoots = (snapshot: DependencySnapshot, roots: readonly string[]): boolean => {
      for (const root of roots) {
        if (!root.endsWith('.json')) {
          continue;
        }
        const node = snapshot.files.get(root);
        if (!node) {
          continue;
        }
        let disk = statMemo.get(root);
        if (!disk) {
          disk = safeStatFile(root);
          statMemo.set(root, disk);
        }
        if (!stampsMatch(node, disk)) {
          return true;
        }
      }
      return false;
    };
    for (const ref of cached.refs) {
      if (
        checkRoots(ref.snapshot, ref.snapshot.sharedRoots) ||
        checkRoots(ref.snapshot, ref.roots)
      ) {
        return true;
      }
    }
    return false;
  };

  const recordBatch = (
    inputs: readonly DocgenProviderInput[],
    batch: DocgenWorkerBatchResult,
    startGen: number
  ): Set<string> => {
    const newTsconfigs = new Set<string>();
    chainCacheable = batch.chainCacheable;
    // The worker never caches `basic` or error payloads, so they say nothing about cacheability.
    const extractedFull = inputs.some((input, index) => {
      const result = batch.results[index];
      return (
        input.detail !== 'basic' &&
        result.status === 'fulfilled' &&
        result.value &&
        !result.value.error
      );
    });
    if (extractedFull) {
      lastFullBatchUncached = !batch.cache.some(Boolean);
    }

    if (batch.workerGeneration !== activeWorkerGeneration) {
      activeWorkerGeneration = batch.workerGeneration;
      activeSnapshots = new Map();
    }

    const getOrCreateSnapshot = (snapshotId: number): DependencySnapshot => {
      let snap = activeSnapshots.get(snapshotId);
      if (!snap) {
        snap = { files: new Map(), sharedRoots: [] };
        activeSnapshots.set(snapshotId, snap);
      }
      return snap;
    };

    if (batch.snapshots) {
      for (const [rawId, nodes] of Object.entries(batch.snapshots)) {
        const snap = getOrCreateSnapshot(Number(rawId));
        for (const [filePath, node] of Object.entries(nodes)) {
          snap.files.set(filePath, node);
        }
      }
    }

    if (batch.snapshotRoots) {
      for (const [rawId, sharedRoots] of Object.entries(batch.snapshotRoots)) {
        getOrCreateSnapshot(Number(rawId)).sharedRoots = sharedRoots;
      }
    }

    if (batch.retiredSnapshots) {
      for (const snapshotId of batch.retiredSnapshots) {
        activeSnapshots.delete(snapshotId);
      }
    }

    if (globalInvalidatedGen > startGen) {
      return newTsconfigs;
    }

    if (batch.projects) {
      for (const [tsconfig, fileNames] of Object.entries(batch.projects)) {
        const key = normalizeDocgenPathKey(tsconfig);
        if ((invalidatedGenByTsconfig.get(key) ?? 0) > startGen) {
          continue;
        }
        tsconfigFiles.set(key, new Set(fileNames.map(normalizeDocgenPathKey)));
      }
    }

    for (let index = 0; index < inputs.length; index++) {
      const input = inputs[index];
      const result = batch.results[index];
      const cacheMeta = batch.cache[index];
      if (!cacheMeta || result.status !== 'fulfilled' || !result.value) {
        continue;
      }
      const id = getComponentIdFromEntry(input.entry);
      if ((invalidatedGenById.get(id) ?? 0) > startGen) {
        continue;
      }

      const refs: CachedSnapshotRef[] = [];
      let missingSnapshot = false;
      for (const ref of cacheMeta.refs) {
        const snapshot = activeSnapshots.get(ref.snapshotId);
        if (!snapshot) {
          missingSnapshot = true;
          break;
        }
        refs.push({ snapshot, roots: ref.roots });
      }
      if (missingSnapshot || refs.length === 0) {
        continue;
      }

      const tsconfigKey = cacheMeta.tsconfig
        ? normalizeDocgenPathKey(cacheMeta.tsconfig)
        : undefined;
      cache.set(id, {
        payload: result.value,
        entrySignature: entrySignatureOf(input.entry),
        refs,
        tsconfigKey,
      });

      if (
        tsconfigKey &&
        !sweptTsconfigs.has(tsconfigKey) &&
        !activeSweeps.has(tsconfigKey) &&
        (sweepFailuresByTsconfig.get(tsconfigKey) ?? 0) < MAX_SWEEP_FAILURES &&
        tsconfigFiles.has(tsconfigKey)
      ) {
        newTsconfigs.add(tsconfigKey);
      }
    }

    return newTsconfigs;
  };

  const scheduleTsconfigSweep = (tsconfigKey: string): void => {
    if (
      disposed ||
      mode !== 'dev' ||
      sweptTsconfigs.has(tsconfigKey) ||
      activeSweeps.has(tsconfigKey) ||
      (sweepFailuresByTsconfig.get(tsconfigKey) ?? 0) >= MAX_SWEEP_FAILURES
    ) {
      return;
    }
    const filesInTsconfig = tsconfigFiles.get(tsconfigKey);
    if (!filesInTsconfig) {
      return;
    }
    const sweepGen = invalidationGen;
    activeSweeps.set(tsconfigKey, sweepGen);
    const releaseActiveSweep = () => {
      if (activeSweeps.get(tsconfigKey) === sweepGen) {
        activeSweeps.delete(tsconfigKey);
      }
    };
    const isSweepInvalidated = () =>
      globalInvalidatedGen > sweepGen ||
      (invalidatedGenByTsconfig.get(tsconfigKey) ?? 0) > sweepGen;

    enqueueBackground(async () => {
      try {
        const index = await getIndex().catch(() => undefined);
        if (!index || disposed || isSweepInvalidated()) {
          releaseActiveSweep();
          return;
        }
        const statMemo = new Map<string, FileStamp>();
        const subgraphFreshMemo = new Map<DependencySnapshot, Map<string, boolean>>();
        const remaining: DocgenProviderInput[] = [];
        for (const [id, entry] of selectComponentEntriesByComponentId(
          Object.values(index.entries)
        )) {
          const cached = cache.get(id);
          if (cached && isEntryFresh(cached, entry, statMemo, subgraphFreshMemo)) {
            continue;
          }
          const storyImportPath = getStoryImportPathFromEntry(entry);
          if (!storyImportPath) {
            continue;
          }
          // `filesInTsconfig` already reflects the worker manager's authoritative tsconfig ownership
          // (respecting nested tsconfigs, project references, and explicit `docgenTsconfig`).
          const absStoryPath = resolve(workingDir, storyImportPath);
          if (!filesInTsconfig.has(normalizeDocgenPathKey(absStoryPath))) {
            continue;
          }
          remaining.push({ entry, detail: 'full' });
        }

        if (remaining.length === 0) {
          releaseActiveSweep();
          if (!isSweepInvalidated()) {
            sweepFailuresByTsconfig.delete(tsconfigKey);
            sweptTsconfigs.add(tsconfigKey);
            // Nothing left to sweep in this tsconfig — release the worker once the queue drains.
            terminateAfterDrain = true;
          }
          return;
        }

        let failed = false;
        for (let offset = 0; offset < remaining.length; offset += sweepChunkSize) {
          const chunk = remaining.slice(offset, offset + sweepChunkSize);
          const isLastChunk = offset + sweepChunkSize >= remaining.length;
          enqueueBackground(async () => {
            if (disposed || isSweepInvalidated()) {
              if (isLastChunk) {
                releaseActiveSweep();
              }
              return;
            }
            const chunkStatMemo = new Map<string, FileStamp>();
            const chunkSubgraphMemo = new Map<DependencySnapshot, Map<string, boolean>>();
            const pending = chunk.filter((input) => {
              const cached = cache.get(getComponentIdFromEntry(input.entry));
              return !(
                cached && isEntryFresh(cached, input.entry, chunkStatMemo, chunkSubgraphMemo)
              );
            });
            if (pending.length > 0) {
              const startGen = invalidationGen;
              try {
                const batch = await worker.extractWithMeta(pending, {
                  knownProjects: [...tsconfigFiles.keys()],
                });
                recordBatch(pending, batch, startGen);
              } catch (error) {
                failed = true;
                logger.debug(
                  `[docgen-store] Background sweep chunk for ${tsconfigKey} failed: ${
                    error instanceof Error ? error.message : String(error)
                  }`
                );
              }
            }
            if (isLastChunk) {
              releaseActiveSweep();
              if (!disposed && !isSweepInvalidated()) {
                if (failed) {
                  sweepFailuresByTsconfig.set(
                    tsconfigKey,
                    (sweepFailuresByTsconfig.get(tsconfigKey) ?? 0) + 1
                  );
                } else {
                  sweepFailuresByTsconfig.delete(tsconfigKey);
                  sweptTsconfigs.add(tsconfigKey);
                  // Sweep complete: terminate the worker as soon as any pending interactive calls finish.
                  terminateAfterDrain = true;
                }
              }
            }
          });
        }
      } catch (error) {
        releaseActiveSweep();
        throw error;
      }
    });
  };

  return {
    async extract(inputs) {
      if (inputs.length === 0) {
        return [];
      }

      const statMemo = new Map<string, FileStamp>();
      const subgraphFreshMemo = new Map<DependencySnapshot, Map<string, boolean>>();
      const results = new Array<DocgenResult>(inputs.length);
      const missIndices: number[] = [];
      const misses: DocgenProviderInput[] = [];

      for (let index = 0; index < inputs.length; index++) {
        const input = inputs[index];
        const id = getComponentIdFromEntry(input.entry);
        const cached = cache.get(id);
        const fresh =
          cached !== undefined && isEntryFresh(cached, input.entry, statMemo, subgraphFreshMemo);
        if (fresh && covers(cached.payload.detail ?? 'full', input.detail ?? 'full')) {
          results[index] = { status: 'fulfilled', value: cached.payload };
        } else {
          if (cached && !fresh) {
            cache.delete(id);
            if (cached.tsconfigKey && hasChangedTsconfigRoot(cached, statMemo)) {
              invalidationGen += 1;
              invalidatedGenByTsconfig.set(cached.tsconfigKey, invalidationGen);
              sweptTsconfigs.delete(cached.tsconfigKey);
              activeSweeps.delete(cached.tsconfigKey);
              sweepFailuresByTsconfig.delete(cached.tsconfigKey);
              tsconfigFiles.delete(cached.tsconfigKey);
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
        const startGen = invalidationGen;
        const result = await worker.extractWithMeta(misses, {
          knownProjects: [...tsconfigFiles.keys()],
        });
        const newTsconfigs = recordBatch(misses, result, startGen);
        if (mode === 'dev') {
          for (const tsconfigKey of newTsconfigs) {
            scheduleTsconfigSweep(tsconfigKey);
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
      mode = 'dev';
    },

    invalidate(componentIds, options) {
      invalidationGen += 1;
      if (!componentIds) {
        globalInvalidatedGen = invalidationGen;
        invalidatedGenById.clear();
        invalidatedGenByTsconfig.clear();
        cache.clear();
        sweptTsconfigs.clear();
        activeSweeps.clear();
        sweepFailuresByTsconfig.clear();
        tsconfigFiles.clear();
      } else {
        for (const id of componentIds) {
          invalidatedGenById.set(id, invalidationGen);
          cache.delete(id);
        }
      }
      if (options?.resetWorker && !disposed) {
        resetWorkerPending = true;
        if (!running) {
          void drain();
        }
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
      const disposeError = new Error('docgen store has been disposed');
      for (const queued of interactiveQueue.splice(0)) {
        queued.cancel(disposeError);
      }
      backgroundQueue.length = 0;
      activeSweeps.clear();
      await terminateWorker();
      notifyIdleWaiters();
    },

    getStats() {
      return {
        cachedCount: cache.size,
        sweptTsconfigs: [...sweptTsconfigs],
      };
    },
  };
}
