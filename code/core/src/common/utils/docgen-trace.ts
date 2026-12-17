import { AsyncLocalStorage } from 'node:async_hooks';

/** Serializable freshness node for one local file read during docgen extraction. */
export interface DocgenFileDependency {
  /** Disk modification time (`statSync().mtimeMs`) at extraction time; `undefined` if unreadable. */
  mtimeMs: number | undefined;
  /** Local (non-`node_modules`) disk file paths directly imported or re-exported by this file. */
  imports: string[];
  /**
   * True when this file had an unresolved local code import during extraction. Any component
   * reaching this file is treated as uncacheable so a newly created file is picked up next time.
   */
  hasMissingImport?: boolean;
}

/** Per-input dependency trace collected inside the worker during one extraction call. */
export interface DocgenInputTrace {
  /** Disk paths of entry files for this component (story, component, preview, tsconfig). */
  entryFiles: Set<string>;
  /** Configured tsconfig path that extracted this component, if any. */
  tsconfig?: string;
  /** Exact payload object returned by the traced renderer, to detect outer middleware overrides. */
  payload?: unknown;
}

/** Batch-scoped dependency trace shared across all inputs of one worker `extract` call. */
export interface DocgenBatchTrace {
  /** Deduplicated local import graph walked during this batch. */
  files: Map<string, DocgenFileDependency>;
  /** File lists (`commandLine.fileNames`) per configured tsconfig touched in this batch. */
  projects: Map<string, string[]>;
  /** Per-input traces keyed by the `DocgenProviderInput` passed to {@link traceDocgenInput}. */
  inputs: Map<object, DocgenInputTrace>;
}

interface TraceStores {
  batch: AsyncLocalStorage<DocgenBatchTrace>;
  input: AsyncLocalStorage<DocgenInputTrace>;
}

const TRACE_SYMBOL = Symbol.for('storybook.docgen.trace');

function getTraceStores(): TraceStores {
  const holder = globalThis as { [key: symbol]: TraceStores | undefined };
  holder[TRACE_SYMBOL] ??= {
    batch: new AsyncLocalStorage<DocgenBatchTrace>(),
    input: new AsyncLocalStorage<DocgenInputTrace>(),
  };
  return holder[TRACE_SYMBOL];
}

/**
 * Runs one batch docgen extraction while collecting per-input dependency traces and a deduplicated
 * local import graph across every traced renderer in the worker.
 */
export async function runWithDocgenBatchTrace<T>(
  fn: () => Promise<T>
): Promise<{ value: T; trace: DocgenBatchTrace }> {
  const trace: DocgenBatchTrace = {
    files: new Map(),
    projects: new Map(),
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
  const inputTrace = activeBatch.inputs.get(input) ?? { entryFiles: new Set<string>() };
  activeBatch.inputs.set(input, inputTrace);
  const value = await inputStore.run(inputTrace, fn);
  inputTrace.payload = value;
  return value;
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
