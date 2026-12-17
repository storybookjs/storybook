/**
 * Child-process entry point for docgen extraction.
 *
 * Forked lazily by {@link ./docgen-worker-client.ts} so the synchronous, CPU-bound TypeScript work
 * stays off the main event loop and terminating the child returns 100% of its V8 heap, glibc
 * arenas, and native allocator memory to the OS. On `init` it imports every
 * {@link DocgenProviderDescriptor}'s module and folds them into a single provider chain; on
 * `extract` it runs that chain for the components of the request, collects per-project append-only
 * dependency snapshots when the entire chain is traced, and posts the results back.
 */
import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { logger } from 'storybook/internal/node-logger';
import { resolve } from 'pathe';

import {
  type DocgenSnapshotFileNode,
  isDocgenMiddlewareTraced,
  normalizeDocgenPathKey,
  runWithDocgenBatchTrace,
} from '../../../../../common/utils/docgen-trace.ts';
import { settleList } from '../../../../../common/utils/provider-list.ts';
import { getStoryImportPathFromEntry } from '../../../../../common/utils/select-component-entry.ts';
import { errorToErrorLike } from '../../module-graph/types.ts';
import type {
  DocgenMiddleware,
  DocgenProvider,
  DocgenProviderDescriptor,
  DocgenProviderInput,
  DocgenResult,
  DocgenWorkerModule,
} from '../types.ts';
import type {
  DocgenResultSnapshotRef,
  DocgenWorkerExtractRequest,
  DocgenWorkerExtractResponse,
  DocgenWorkerExtractResult,
  DocgenWorkerInitRequest,
  DocgenWorkerRequest,
  DocgenWorkerResponse,
} from './protocol.ts';

function isExecutedAsEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

export interface DocgenWorkerHost {
  send: (msg: DocgenWorkerResponse) => void;
  subscribe: (handler: (msg: DocgenWorkerRequest) => void) => void;
}

const isIpcClosedError = (error: unknown): boolean => {
  const code = (error as NodeJS.ErrnoException | null | undefined)?.code;
  return code === 'EPIPE' || code === 'ERR_IPC_CHANNEL_CLOSED';
};

const defaultWorkerHost = (): DocgenWorkerHost => {
  const send = process.send?.bind(process);
  if (!send) {
    throw new Error('docgen worker must be run as a forked child process');
  }
  // Exit immediately if the parent disconnects or exits so no orphan child process survives.
  process.on('disconnect', () => process.exit(0));
  return {
    send: (msg) => {
      if (!process.connected) {
        return;
      }
      try {
        // Passing a callback routes async IPC write failures (such as EPIPE when the parent
        // exits mid-extract) here instead of emitting an unhandled 'error' event on `process`.
        send(msg, undefined, undefined, (error) => {
          if (!error) {
            return;
          }
          if (isIpcClosedError(error)) {
            process.exit(0);
          }
          throw error;
        });
      } catch (error) {
        if (isIpcClosedError(error)) {
          process.exit(0);
        }
        throw error;
      }
    },
    subscribe: (handler) => {
      process.on('message', handler);
    },
  };
};

/** Identity provider that seeds the chain; the bottom of the stack has no docgen to contribute. */
const seedProvider: DocgenProvider = async (inputs) =>
  inputs.map(() => ({ status: 'fulfilled', value: undefined }));

interface ComposedProvider {
  provider: DocgenProvider;
  /** True only when every composed middleware explicitly declared itself traced. */
  cacheable: boolean;
}

/** Resolved once per worker on `init`; every `extract` awaits it. */
let providerPromise: Promise<ComposedProvider> | undefined;

interface ProjectSnapshotState {
  snapshotId: number;
  /** Signatures of every file already transmitted under `snapshotId`. */
  sentSignatures: Map<string, string>;
  /** Canonical signature of `sharedRoots` transmitted under `snapshotId`. */
  sharedRootsSignature: string;
}

const statDiskSafe = (filePath: string): { mtimeMs: number | undefined; size?: number } => {
  try {
    const stats = statSync(filePath, { throwIfNoEntry: false });
    return stats ? { mtimeMs: stats.mtimeMs, size: stats.size } : { mtimeMs: undefined };
  } catch {
    return { mtimeMs: undefined };
  }
};

let nextSnapshotId = 1;
let projectSnapshots = new WeakMap<object, ProjectSnapshotState>();
let pendingRetiredSnapshots: number[] = [];
let projectSnapshotFinalizer = new FinalizationRegistry<number>((snapshotId) => {
  pendingRetiredSnapshots.push(snapshotId);
});

const nodeSignature = (node: DocgenSnapshotFileNode): string =>
  `${node.mtimeMs ?? ''}\0${node.size ?? ''}\0${node.imports.join('\0')}`;

async function composeProvider(descriptors: DocgenProviderDescriptor[]): Promise<ComposedProvider> {
  let provider = seedProvider;
  let tracedCount = 0;
  for (const descriptor of descriptors) {
    const moduleUrl = pathToFileURL(descriptor.moduleSpecifier).href;
    const mod = (await import(moduleUrl)) as Partial<DocgenWorkerModule>;
    if (typeof mod.createDocgenProvider !== 'function') {
      throw new Error(
        `docgen worker module "${descriptor.moduleSpecifier}" does not export createDocgenProvider`
      );
    }
    const middleware: DocgenMiddleware = await mod.createDocgenProvider(descriptor.options);
    if (isDocgenMiddlewareTraced(middleware)) {
      tracedCount += 1;
    }
    provider = middleware(provider);
  }
  const cacheable = descriptors.length > 0 && tracedCount === descriptors.length;
  if (tracedCount > 0 && !cacheable) {
    logger.debug(
      '[docgen-worker] Disabling server-side docgen cache because an untraced custom docgen provider is registered.'
    );
  }
  return { provider, cacheable };
}

async function handleInit(
  { descriptors, logLevel }: DocgenWorkerInitRequest,
  send: (msg: DocgenWorkerResponse) => void
): Promise<void> {
  try {
    nextSnapshotId = 1;
    projectSnapshots = new WeakMap();
    pendingRetiredSnapshots = [];
    const retiredBucket = pendingRetiredSnapshots;
    projectSnapshotFinalizer = new FinalizationRegistry<number>((snapshotId) => {
      retiredBucket.push(snapshotId);
    });
    // Provider modules share this logger instance, so set the forwarded level before importing them.
    logger.setLogLevel(logLevel);
    providerPromise = composeProvider(descriptors);
    const { cacheable } = await providerPromise;
    send({ type: 'init', cacheable });
  } catch (error) {
    providerPromise = undefined;
    send({
      type: 'init',
      error: errorToErrorLike(error),
    });
  }
}

const toResponseResult = (result: DocgenResult): DocgenWorkerExtractResult =>
  result.status === 'fulfilled'
    ? { payload: result.value }
    : { error: errorToErrorLike(result.reason) };

// A payload that cannot cross to the main thread, such as one with a function in it, is the error
// of its own input.
const orCloneError = (result: DocgenWorkerExtractResult): DocgenWorkerExtractResult => {
  try {
    structuredClone(result);
    return result;
  } catch (error) {
    return { error: errorToErrorLike(error) };
  }
};

// One message is one call of the provider chain, for all the components it asks for.
async function handleExtract(
  { id, inputs, knownProjects }: DocgenWorkerExtractRequest,
  send: (msg: DocgenWorkerResponse) => void
): Promise<void> {
  // Stamp each input's story file BEFORE the provider runs: renderers like React read CSF story
  // files straight from disk up front (before TypeScript `refreshImports`), so a mid-batch edit
  // could otherwise pair old CSF metadata with a new TypeScript stamp.
  const preStoryStamps = new Map<
    DocgenProviderInput,
    { absPath: string; mtimeMs: number | undefined; size?: number }
  >();
  for (const input of inputs) {
    const storyImportPath = getStoryImportPathFromEntry(input.entry);
    if (storyImportPath) {
      const absPath = resolve(storyImportPath);
      const stamp = statDiskSafe(absPath);
      preStoryStamps.set(input, { absPath, mtimeMs: stamp.mtimeMs, size: stamp.size });
    }
  }

  let chainCacheable = false;
  const { value: settled, trace } = await runWithDocgenBatchTrace(() =>
    settleList(inputs, async (all) => {
      if (!providerPromise) {
        throw new Error('docgen worker received an extract request before init');
      }
      const composed = await providerPromise;
      chainCacheable = composed.cacheable;
      return composed.provider(all);
    })
  );

  // Detect any barrel/module read directly from disk during story resolution that changed before
  // the batch finished (e.g. edited between up-front CSF resolution and TypeScript extraction).
  let batchPreReadChanged = false;
  if (chainCacheable && trace.preReadStamps.size > 0) {
    for (const [diskPath, preStamp] of trace.preReadStamps) {
      const postStamp = statDiskSafe(diskPath);
      if (postStamp.mtimeMs !== preStamp.mtimeMs || postStamp.size !== preStamp.size) {
        batchPreReadChanged = true;
        break;
      }
      if (preStamp.mtimeMs !== undefined) {
        const normalizedPath = normalizeDocgenPathKey(diskPath);
        for (const projectTrace of trace.projects.values()) {
          const recorded =
            projectTrace.files.get(diskPath) ?? projectTrace.files.get(normalizedPath);
          if (
            recorded &&
            (recorded.mtimeMs !== preStamp.mtimeMs ||
              (recorded.size !== undefined && recorded.size !== preStamp.size))
          ) {
            batchPreReadChanged = true;
            break;
          }
        }
        if (batchPreReadChanged) {
          break;
        }
      }
    }
  }

  // Determine which projects are referenced by at least one cacheable result in this batch.
  const cacheableByIndex = settled.map((result, index) => {
    if (
      !chainCacheable ||
      batchPreReadChanged ||
      result.status === 'rejected' ||
      !result.value ||
      result.value.error
    ) {
      return false;
    }
    const input = inputs[index];
    const inputTrace = trace.inputs.get(input);
    if (
      input.detail === 'basic' ||
      inputTrace === undefined ||
      inputTrace.uncacheable ||
      inputTrace.rootsByProject.size === 0
    ) {
      return false;
    }
    const preStory = preStoryStamps.get(input);
    if (preStory) {
      const postStory = statDiskSafe(preStory.absPath);
      if (postStory.mtimeMs !== preStory.mtimeMs || postStory.size !== preStory.size) {
        return false;
      }
      if (preStory.mtimeMs !== undefined) {
        const normalizedStory = normalizeDocgenPathKey(preStory.absPath);
        for (const project of inputTrace.rootsByProject.keys()) {
          const projectTrace = trace.projects.get(project);
          const recorded =
            projectTrace?.files.get(preStory.absPath) ?? projectTrace?.files.get(normalizedStory);
          if (
            recorded &&
            (recorded.mtimeMs !== preStory.mtimeMs ||
              (recorded.size !== undefined && recorded.size !== preStory.size))
          ) {
            return false;
          }
        }
      }
    }
    return true;
  });

  const referencedProjects = new Set<object>();
  for (let index = 0; index < inputs.length; index++) {
    if (!cacheableByIndex[index]) {
      continue;
    }
    const inputTrace = trace.inputs.get(inputs[index])!;
    for (const project of inputTrace.rootsByProject.keys()) {
      referencedProjects.add(project);
    }
  }

  // For each referenced project, either append new files to its active append-only snapshot OR
  // allocate a fresh snapshotId when any previously sent file or shared root set changed.
  const snapshotIdByProject = new Map<object, number>();
  const snapshots: Record<number, Record<string, DocgenSnapshotFileNode>> = {};
  const snapshotRoots: Record<number, string[]> = {};
  const retiredSnapshots = pendingRetiredSnapshots.splice(0);
  const knownProjectSet = new Set(knownProjects?.map(normalizeDocgenPathKey));
  const projects: Record<string, string[]> = {};

  for (const project of referencedProjects) {
    const projectTrace = trace.projects.get(project);
    if (!projectTrace) {
      continue;
    }
    const sharedRoots = projectTrace.sharedRoots ? [...projectTrace.sharedRoots].sort() : [];
    const sharedRootsSig = sharedRoots.join('\0');
    let state = projectSnapshots.get(project);
    if (state) {
      let mutated = state.sharedRootsSignature !== sharedRootsSig;
      if (!mutated) {
        for (const [filePath, node] of projectTrace.files) {
          const prevSig = state.sentSignatures.get(filePath);
          if (prevSig !== undefined && prevSig !== nodeSignature(node)) {
            mutated = true;
            break;
          }
        }
      }
      if (mutated) {
        projectSnapshotFinalizer.unregister(state);
        retiredSnapshots.push(state.snapshotId);
        state = undefined;
      }
    }
    if (!state) {
      state = {
        snapshotId: nextSnapshotId++,
        sentSignatures: new Map(),
        sharedRootsSignature: sharedRootsSig,
      };
      projectSnapshots.set(project, state);
      projectSnapshotFinalizer.register(project, state.snapshotId, state);
      if (sharedRoots.length > 0) {
        snapshotRoots[state.snapshotId] = sharedRoots;
      }
    }

    const delta: Record<string, DocgenSnapshotFileNode> = {};
    let hasDelta = false;
    for (const [filePath, node] of projectTrace.files) {
      if (!state.sentSignatures.has(filePath)) {
        state.sentSignatures.set(filePath, nodeSignature(node));
        delta[filePath] = node;
        hasDelta = true;
      }
    }
    if (hasDelta) {
      snapshots[state.snapshotId] = delta;
    }
    snapshotIdByProject.set(project, state.snapshotId);

    if (projectTrace.tsconfig) {
      const normalizedTsconfig = normalizeDocgenPathKey(projectTrace.tsconfig);
      if (!knownProjectSet.has(normalizedTsconfig)) {
        const ownedFiles = projectTrace.getOwnedFileNames?.() ?? projectTrace.fileNames;
        if (ownedFiles) {
          projects[normalizedTsconfig] = ownedFiles.map(normalizeDocgenPathKey);
        }
      }
    }
  }

  const results = settled.map((result, index): DocgenWorkerExtractResult => {
    if (result.status === 'rejected') {
      return toResponseResult(result);
    }
    if (!cacheableByIndex[index]) {
      return { payload: result.value };
    }
    const inputTrace = trace.inputs.get(inputs[index])!;
    const refs: DocgenResultSnapshotRef[] = [];
    for (const [project, roots] of inputTrace.rootsByProject) {
      const snapshotId = snapshotIdByProject.get(project);
      if (snapshotId !== undefined && roots.size > 0) {
        refs.push({ snapshotId, roots: [...roots] });
      }
    }
    if (refs.length === 0) {
      return { payload: result.value };
    }
    const rawTsconfig =
      inputTrace.tsconfigs.size === 1 ? inputTrace.tsconfigs.values().next().value : undefined;
    const tsconfig = rawTsconfig ? normalizeDocgenPathKey(rawTsconfig) : undefined;
    return {
      payload: result.value,
      cache: {
        refs,
        ...(tsconfig ? { tsconfig } : {}),
      },
    };
  });

  const hasSnapshots = Object.keys(snapshots).length > 0;
  const hasSnapshotRoots = Object.keys(snapshotRoots).length > 0;
  const hasRetiredSnapshots = retiredSnapshots.length > 0;
  const hasProjects = Object.keys(projects).length > 0;
  const response: DocgenWorkerExtractResponse = {
    type: 'extract',
    id,
    results,
    ...(hasSnapshots ? { snapshots } : {}),
    ...(hasSnapshotRoots ? { snapshotRoots } : {}),
    ...(hasRetiredSnapshots ? { retiredSnapshots } : {}),
    ...(hasProjects ? { projects } : {}),
  };
  try {
    send(response);
  } catch {
    send({
      ...response,
      results: results.map(orCloneError),
    });
  }
}

export function startDocgenWorker(host: DocgenWorkerHost = defaultWorkerHost()): void {
  host.subscribe((msg: DocgenWorkerRequest) => {
    switch (msg.type) {
      case 'init':
        void handleInit(msg, host.send);
        return;
      case 'extract':
        void handleExtract(msg, host.send);
        return;
      default: {
        const _exhaustive: never = msg;
        throw new Error(`docgen worker received unknown message: ${JSON.stringify(_exhaustive)}`);
      }
    }
  });
}

if (isExecutedAsEntry()) {
  startDocgenWorker();
}
