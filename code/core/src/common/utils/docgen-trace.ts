import { AsyncLocalStorage } from 'node:async_hooks';

import { slash } from '../../shared/utils/paths.ts';

/**
 * Normalizes a filesystem path into a canonical cross-platform map key (POSIX slashes and
 * lowercased Windows drive letter) shared across the docgen worker protocol and server store.
 */
export const normalizeDocgenPathKey = (filePath: string): string =>
  slash(filePath).replace(/^[A-Z]:/, (drive) => drive.toLowerCase());

/** Serializable freshness node for one local file inside a project-scoped dependency snapshot. */
export interface DocgenSnapshotFileNode {
  /** Disk modification time (`statSync().mtimeMs`) at extraction time; `undefined` if unreadable. */
  mtimeMs: number | undefined;
  /** Disk file size (`statSync().size`) at extraction time; `undefined` if unreadable. */
  size?: number;
  /** Local (non-`node_modules`) disk file paths directly referenced by this file in this project. */
  imports: string[];
}

/** Per-project dependency trace collected inside the worker during one batch extraction. */
export interface DocgenProjectTrace {
  /** Configured tsconfig path, if any. */
  tsconfig?: string;
  /** Owned file list for this tsconfig (used for dev sweeps), when supplied eagerly. */
  fileNames?: string[];
  /** Lazy supplier for owned file names so ownership filtering only runs when the store needs it. */
  getOwnedFileNames?: () => string[];
  /** Deduplicated local dependency graph walked inside this project during this batch. */
  files: Map<string, DocgenSnapshotFileNode>;
}

/** Per-input dependency trace collected inside the worker during one extraction call. */
export interface DocgenInputTrace {
  /**
   * Entry roots per touched project (`project -> Set<diskPath>`), including story/component/preview
   * files, the tsconfig `extends` chain, and local `.d.ts` ambient roots.
   */
  rootsByProject: Map<object, Set<string>>;
  /** Configured tsconfig path(s) touched by this component's extraction. */
  tsconfigs: Set<string>;
  /**
   * True when an unresolved local code import or mid-extraction file change prevents safely
   * caching this component's payload.
   */
  uncacheable: boolean;
}

/** Batch-scoped dependency trace shared across all inputs of one worker `extract` call. */
export interface DocgenBatchTrace {
  /** Per-project dependency graphs, keyed by the project object so two tsconfigs never collide. */
  projects: Map<object, DocgenProjectTrace>;
  /** Memoized `extends` chains per tsconfig for this batch. */
  tsconfigChains: Map<string, string[]>;
  /** Per-input traces keyed by the `DocgenProviderInput` passed to {@link traceDocgenInput}. */
  inputs: Map<object, DocgenInputTrace>;
}

interface TraceStores {
  batch: AsyncLocalStorage<DocgenBatchTrace>;
  input: AsyncLocalStorage<DocgenInputTrace>;
  tracedMiddlewares: WeakSet<object>;
}

const TRACE_SYMBOL = Symbol.for('storybook.docgen.trace');

function getTraceStores(): TraceStores {
  const holder = globalThis as { [key: symbol]: TraceStores | undefined };
  holder[TRACE_SYMBOL] ??= {
    batch: new AsyncLocalStorage<DocgenBatchTrace>(),
    input: new AsyncLocalStorage<DocgenInputTrace>(),
    tracedMiddlewares: new WeakSet<object>(),
  };
  return holder[TRACE_SYMBOL];
}

/**
 * Explicitly marks a docgen middleware as participating in freshness tracing so the worker knows
 * caching is safe when every middleware in the composed chain is traced (and disables caching when
 * any untraced custom `experimental_docgenProvider` is present).
 */
export function markDocgenMiddlewareTraced<T extends object>(middleware: T): T {
  getTraceStores().tracedMiddlewares.add(middleware);
  return middleware;
}

/** Returns true when `middleware` was explicitly marked traced via {@link markDocgenMiddlewareTraced}. */
export function isDocgenMiddlewareTraced(middleware: object): boolean {
  return getTraceStores().tracedMiddlewares.has(middleware);
}

/**
 * Runs one batch docgen extraction while collecting per-input, per-project dependency traces across
 * every traced renderer in the worker.
 */
export async function runWithDocgenBatchTrace<T>(
  fn: () => Promise<T>
): Promise<{ value: T; trace: DocgenBatchTrace }> {
  const trace: DocgenBatchTrace = {
    projects: new Map(),
    tsconfigChains: new Map(),
    inputs: new Map(),
  };
  const value = await getTraceStores().batch.run(trace, fn);
  return { value, trace };
}

/**
 * Binds one `DocgenProviderInput` to its own trace slot across async boundaries so concurrent
 * extractions inside a batch attribute their `refreshImports` dependencies to the right component.
 *
 * When no batch trace is active, invokes `fn` directly with no allocation.
 */
export async function traceDocgenInput<T>(input: object, fn: () => T | Promise<T>): Promise<T> {
  const { batch, input: inputStore } = getTraceStores();
  const activeBatch = batch.getStore();
  if (!activeBatch) {
    return fn();
  }
  const inputTrace = activeBatch.inputs.get(input) ?? {
    rootsByProject: new Map<object, Set<string>>(),
    tsconfigs: new Set<string>(),
    uncacheable: false,
  };
  activeBatch.inputs.set(input, inputTrace);
  return inputStore.run(inputTrace, fn);
}

/** Returns the active batch and input trace when inside a traced worker extraction. */
export function getActiveDocgenTrace():
  | { batch: DocgenBatchTrace; input: DocgenInputTrace }
  | undefined {
  const { batch, input } = getTraceStores();
  const activeBatch = batch.getStore();
  const activeInput = input.getStore();
  return activeBatch && activeInput ? { batch: activeBatch, input: activeInput } : undefined;
}
