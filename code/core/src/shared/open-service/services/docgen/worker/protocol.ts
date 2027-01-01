/**
 * Message protocol between the docgen worker client (main thread) and the worker
 * ({@link ./docgen-worker.ts}). All payloads are structured-clone-safe so they can cross the
 * `postMessage` boundary.
 *
 * Responses are success/failure unions discriminated by the presence of an {@link ErrorLike}
 * `error` (mirroring `ModuleGraphStatus`), rather than an `ok` flag with nullable fields — a
 * response either carries its result or an error, never an ambiguous mix.
 */
import type { LogLevel } from 'storybook/internal/node-logger';

import type { ErrorLike } from '../../module-graph/types.ts';
import type {
  DocgenDependencies,
  DocgenPayload,
  DocgenProviderDescriptor,
  DocgenProviderInput,
} from '../types.ts';

/** Sent once, right after spawn, to compose the provider chain inside the worker. */
export interface DocgenWorkerInitRequest {
  type: 'init';
  descriptors: DocgenProviderDescriptor[];
  logLevel: LogLevel;
}

/**
 * Sent per call of the provider, to extract the docgen payloads of the components that the call
 * asks for together. The worker answers with one response, which `id` correlates.
 */
export interface DocgenWorkerExtractRequest {
  type: 'extract';
  id: number;
  inputs: readonly DocgenProviderInput[];
}

export type DocgenWorkerRequest = DocgenWorkerInitRequest | DocgenWorkerExtractRequest;

/** Chain composition succeeded; the worker is ready for extract requests. */
export interface DocgenWorkerInitSuccess {
  type: 'init';
  error?: undefined;
}

/** Chain composition failed; the worker is unusable. */
export interface DocgenWorkerInitFailure {
  type: 'init';
  error: ErrorLike;
}

export type DocgenWorkerInitResponse = DocgenWorkerInitSuccess | DocgenWorkerInitFailure;

/**
 * What the provider chain has for one input: its payload (absent when no provider produced
 * docgen) and what it was read from, or the `error` that its extraction threw.
 */
export type DocgenWorkerExtractResult =
  | { payload?: DocgenPayload; dependencies?: DocgenDependencies; error?: undefined }
  | { error: ErrorLike };

/** One result per input of the request, in the same order. */
export interface DocgenWorkerExtractResponse {
  type: 'extract';
  id: number;
  results: DocgenWorkerExtractResult[];
}

export type DocgenWorkerResponse = DocgenWorkerInitResponse | DocgenWorkerExtractResponse;
