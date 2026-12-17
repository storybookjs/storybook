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

import type { DocgenFileDependency } from '../../../../../common/utils/docgen-trace.ts';
import type { ErrorLike } from '../../module-graph/types.ts';
import type { DocgenPayload, DocgenProviderDescriptor, DocgenProviderInput } from '../types.ts';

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

/** Freshness metadata attached to a cacheable docgen result. */
export interface DocgenResultCacheMeta {
  /** Local disk paths of the component's entry files (story, component, preview, tsconfig). */
  entryFiles: string[];
  /** Configured tsconfig path that extracted this component, if any. */
  tsconfig?: string;
}

/**
 * What the provider chain has for one input: its payload (absent when no provider produced
 * docgen), optional freshness metadata when cacheable, or the `error` that its extraction threw.
 */
export type DocgenWorkerExtractResult =
  | { payload?: DocgenPayload; cache?: DocgenResultCacheMeta; error?: undefined }
  | { error: ErrorLike };

/** One result per input of the request, in the same order. */
export interface DocgenWorkerExtractResponse {
  type: 'extract';
  id: number;
  results: DocgenWorkerExtractResult[];
  /** Deduplicated local import graph for files read by cacheable results in this response. */
  files?: Record<string, DocgenFileDependency>;
  /** File lists (`commandLine.fileNames`) for tsconfigs seen for the first time by this worker. */
  projects?: Record<string, string[]>;
}

export type DocgenWorkerResponse = DocgenWorkerInitResponse | DocgenWorkerExtractResponse;
