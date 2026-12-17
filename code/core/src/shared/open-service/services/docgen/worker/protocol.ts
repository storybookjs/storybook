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

import type { DocgenSnapshotFileNode } from '../../../../../common/utils/docgen-trace.ts';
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
  /**
   * Normalized tsconfig paths whose `commandLine.fileNames` the store already holds. The worker
   * omits `projects[tsconfig]` for these so one side (the store) owns project-list invalidation.
   */
  knownProjects?: string[];
}

export type DocgenWorkerRequest = DocgenWorkerInitRequest | DocgenWorkerExtractRequest;

/** Chain composition succeeded; the worker is ready for extract requests. */
export interface DocgenWorkerInitSuccess {
  type: 'init';
  /** True when every middleware in the composed chain is explicitly traced and safe to cache. */
  cacheable?: boolean;
  error?: undefined;
}

/** Chain composition failed; the worker is unusable. */
export interface DocgenWorkerInitFailure {
  type: 'init';
  error: ErrorLike;
}

export type DocgenWorkerInitResponse = DocgenWorkerInitSuccess | DocgenWorkerInitFailure;

/** Root files within one project-scoped dependency snapshot. */
export interface DocgenResultSnapshotRef {
  /** Worker-scoped immutable-until-change snapshot id. */
  snapshotId: number;
  /** Per-component entry root paths within that snapshot (story, component, preview). */
  roots: string[];
}

/** Freshness metadata attached to a cacheable docgen result. */
export interface DocgenResultCacheMeta {
  /** One entry per touched TypeScript project (almost always 1). */
  refs: DocgenResultSnapshotRef[];
  /**
   * Normalized tsconfig path (`normalizeDocgenPathKey`) that extracted this component, when a
   * single tsconfig handled it.
   */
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
  /**
   * Append-only file-node deltas per `snapshotId` referenced by cacheable results in this response.
   * When any previously sent file in a project changes, the worker allocates a new `snapshotId` and
   * sends a fresh self-contained graph under that id so older snapshots remain immutable.
   */
  snapshots?: Record<number, Record<string, DocgenSnapshotFileNode>>;
  /**
   * Project-wide roots per `snapshotId` (tsconfig, its `extends` chain, and local ambient `.d.ts`
   * files), transmitted once when a `snapshotId` is created instead of repeated on every result.
   */
  snapshotRoots?: Record<number, string[]>;
  /**
   * Snapshot ids superseded by a newer snapshot (or whose project was collected) that will never
   * receive further deltas or references from this worker. The store removes them from its active
   * lookup while existing cached entries retain direct references to older snapshots they still use.
   */
  retiredSnapshots?: number[];
  /**
   * Normalized owned file lists (`normalizeDocgenPathKey`) keyed by normalized tsconfig path for
   * tsconfigs not listed in `request.knownProjects`.
   */
  projects?: Record<string, string[]>;
}

export type DocgenWorkerResponse = DocgenWorkerInitResponse | DocgenWorkerExtractResponse;
