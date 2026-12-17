/**
 * Child-process entry point for docgen extraction (also supports `worker_threads` `parentPort`).
 *
 * Forked lazily by {@link ./docgen-worker-client.ts} so the synchronous, CPU-bound TypeScript work
 * stays off the main event loop and terminating the child returns 100% of its V8 heap, glibc
 * arenas, and native allocator memory to the OS. On `init` it imports every
 * {@link DocgenProviderDescriptor}'s module and folds them into a single provider chain; on
 * `extract` it runs that chain for the components of the request, collects per-input dependency
 * traces for server-side caching, and posts the results back.
 */
import { parentPort } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

import { logger } from 'storybook/internal/node-logger';

import {
  type DocgenFileDependency,
  runWithDocgenBatchTrace,
} from '../../../../../common/utils/docgen-trace.ts';
import { settleList } from '../../../../../common/utils/provider-list.ts';
import { errorToErrorLike } from '../../module-graph/types.ts';
import type {
  DocgenMiddleware,
  DocgenProvider,
  DocgenProviderDescriptor,
  DocgenResult,
  DocgenWorkerModule,
} from '../types.ts';
import type {
  DocgenWorkerExtractRequest,
  DocgenWorkerExtractResponse,
  DocgenWorkerExtractResult,
  DocgenWorkerInitRequest,
  DocgenWorkerRequest,
  DocgenWorkerResponse,
} from './protocol.ts';

interface WorkerMessagePort {
  on(event: 'message', listener: (msg: DocgenWorkerRequest) => void): void;
  postMessage(msg: DocgenWorkerResponse): void;
}

function resolveWorkerPort(): WorkerMessagePort {
  const threadPort = parentPort;
  if (threadPort) {
    return {
      on: (event, listener) => threadPort.on(event, listener),
      postMessage: (msg) => threadPort.postMessage(msg),
    };
  }
  const send = process.send?.bind(process);
  if (send) {
    // Exit immediately if the parent disconnects or exits so no orphan child process survives.
    process.on('disconnect', () => process.exit(0));
    return {
      on: (event, listener) => process.on(event, listener),
      postMessage: (msg) => send(msg),
    };
  }
  throw new Error('docgen worker must be run as a child process or worker thread');
}

const port = resolveWorkerPort();

/** Identity provider that seeds the chain; the bottom of the stack has no docgen to contribute. */
const seedProvider: DocgenProvider = async (inputs) =>
  inputs.map(() => ({ status: 'fulfilled', value: undefined }));

/** Resolved once per worker on `init`; every `extract` awaits it. */
let providerPromise: Promise<DocgenProvider> | undefined;

/** Tsconfigs whose file lists have already been sent to the main thread by this worker. */
const sentProjects = new Set<string>();

/** File dependency signatures already sent to the main thread by this worker. */
const sentFiles = new Map<string, string>();

const fileDependencySignature = (dep: DocgenFileDependency): string =>
  `${dep.mtimeMs ?? ''}\0${dep.hasMissingImport ? 1 : 0}\0${dep.imports.join('\0')}`;

async function composeProvider(descriptors: DocgenProviderDescriptor[]): Promise<DocgenProvider> {
  let provider = seedProvider;
  for (const descriptor of descriptors) {
    const moduleUrl = pathToFileURL(descriptor.moduleSpecifier).href;
    const mod = (await import(moduleUrl)) as Partial<DocgenWorkerModule>;
    if (typeof mod.createDocgenProvider !== 'function') {
      throw new Error(
        `docgen worker module "${descriptor.moduleSpecifier}" does not export createDocgenProvider`
      );
    }
    const middleware: DocgenMiddleware = await mod.createDocgenProvider(descriptor.options);
    provider = middleware(provider);
  }
  return provider;
}

async function handleInit({ descriptors, logLevel }: DocgenWorkerInitRequest): Promise<void> {
  try {
    sentProjects.clear();
    sentFiles.clear();
    // Provider modules share this logger instance, so set the forwarded level before importing them.
    logger.setLogLevel(logLevel);
    providerPromise = composeProvider(descriptors);
    await providerPromise;
    port.postMessage({ type: 'init' } satisfies DocgenWorkerResponse);
  } catch (error) {
    providerPromise = undefined;
    port.postMessage({
      type: 'init',
      error: errorToErrorLike(error),
    } satisfies DocgenWorkerResponse);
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
async function handleExtract({ id, inputs }: DocgenWorkerExtractRequest): Promise<void> {
  const { value: settled, trace } = await runWithDocgenBatchTrace(() =>
    settleList(inputs, async (all) => {
      if (!providerPromise) {
        throw new Error('docgen worker received an extract request before init');
      }
      return (await providerPromise)(all);
    })
  );
  let hasCacheable = false;
  const results = settled.map((result, index): DocgenWorkerExtractResult => {
    if (result.status === 'rejected') {
      return toResponseResult(result);
    }
    const input = inputs[index];
    const inputTrace = trace.inputs.get(input);
    const cacheable =
      input.detail !== 'basic' &&
      result.value !== undefined &&
      !result.value.error &&
      inputTrace !== undefined &&
      inputTrace.payload === result.value &&
      inputTrace.entryFiles.size > 0;
    if (!cacheable) {
      return { payload: result.value };
    }
    hasCacheable = true;
    return {
      payload: result.value,
      cache: {
        entryFiles: [...inputTrace.entryFiles],
        ...(inputTrace.tsconfig ? { tsconfig: inputTrace.tsconfig } : {}),
      },
    };
  });
  const newFiles: [string, DocgenFileDependency][] = [];
  if (hasCacheable) {
    for (const [filePath, dep] of trace.files) {
      const signature = fileDependencySignature(dep);
      if (sentFiles.get(filePath) !== signature) {
        sentFiles.set(filePath, signature);
        newFiles.push([filePath, dep]);
      }
    }
  }
  const files = newFiles.length > 0 ? Object.fromEntries(newFiles) : undefined;
  const newProjects: [string, string[]][] = [];
  if (hasCacheable) {
    for (const [tsconfig, fileNames] of trace.projects) {
      if (!sentProjects.has(tsconfig)) {
        sentProjects.add(tsconfig);
        newProjects.push([tsconfig, fileNames]);
      }
    }
  }
  const projects = newProjects.length > 0 ? Object.fromEntries(newProjects) : undefined;
  const response: DocgenWorkerExtractResponse = {
    type: 'extract',
    id,
    results,
    ...(files ? { files } : {}),
    ...(projects ? { projects } : {}),
  };
  try {
    port.postMessage(response);
  } catch {
    port.postMessage({
      ...response,
      results: results.map(orCloneError),
    } satisfies DocgenWorkerResponse);
  }
}

port.on('message', (msg: DocgenWorkerRequest) => {
  switch (msg.type) {
    case 'init':
      void handleInit(msg);
      return;
    case 'extract':
      void handleExtract(msg);
      return;
    default: {
      const _exhaustive: never = msg;
      throw new Error(`docgen worker received unknown message: ${JSON.stringify(_exhaustive)}`);
    }
  }
});
