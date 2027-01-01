/**
 * Worker-thread entry point for docgen extraction.
 *
 * Spawned by {@link ./docgen-worker-client.ts} and kept alive until it is idle, so the TypeScript
 * program(s) each provider builds stay warm across requests. On `init` it imports
 * every {@link DocgenProviderDescriptor}'s module and folds them into a single provider chain; on
 * `extract` it runs that chain for the components of the request and posts their results back. Running here
 * keeps the synchronous, CPU-bound TypeScript work off the main event loop so it never starves the
 * Vite dev server during first render.
 */
import { parentPort } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

import { logger } from 'storybook/internal/node-logger';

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
  DocgenWorkerExtractResult,
  DocgenWorkerInitRequest,
  DocgenWorkerRequest,
  DocgenWorkerResponse,
} from './protocol.ts';

if (!parentPort) {
  throw new Error('docgen worker must be run as a worker thread');
}

// Capture into a const so TypeScript keeps the non-null narrowing inside the async handlers and the
// message listener below (it won't narrow the mutable `parentPort` binding across those closures).
const port = parentPort;

/** Identity provider that seeds the chain; the bottom of the stack has no docgen to contribute. */
const seedProvider: DocgenProvider = async (inputs) =>
  inputs.map(() => ({ status: 'fulfilled', value: undefined, dependencies: { files: [] } }));

/** Resolved once per worker on `init`; every `extract` awaits it. */
let providerPromise: Promise<DocgenProvider> | undefined;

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
    ? { payload: result.value, dependencies: result.dependencies }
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
  const settled = await settleList(inputs, async (all) => {
    if (!providerPromise) {
      throw new Error('docgen worker received an extract request before init');
    }
    return (await providerPromise)(all);
  });
  const results = settled.map(toResponseResult);
  try {
    port.postMessage({ type: 'extract', id, results } satisfies DocgenWorkerResponse);
  } catch {
    port.postMessage({
      type: 'extract',
      id,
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
