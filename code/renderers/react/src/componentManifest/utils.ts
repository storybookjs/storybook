// Object.groupBy polyfill
import { readFileSync, statSync } from 'node:fs';

import {
  findTsconfigPath as findTsconfigPathCommon,
  resolveImport,
} from 'storybook/internal/common';
import { type ReferenceModule, parseReferenceModule } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';

import * as find from 'empathic/find';

export const groupBy = <K extends PropertyKey, T>(
  items: T[],
  keySelector: (item: T, index: number) => K
) => {
  return items.reduce<Partial<Record<K, T[]>>>((acc = {}, item, index) => {
    const key = keySelector(item, index);
    if (!Array.isArray(acc[key])) {
      acc[key] = [];
    }
    acc[key].push(item);
    return acc;
  }, {});
};

/** Like {@link groupBy} but returns a `Map`, allowing non-PropertyKey keys. */
export function groupByToMap<T, K>(items: Iterable<T>, getKey: (item: T) => K): Map<K, T[]> {
  const result = new Map<K, T[]>();
  for (const item of items) {
    const key = getKey(item);
    const group = result.get(key);
    if (group) {
      group.push(item);
    } else {
      result.set(key, [item]);
    }
  }
  return result;
}

// This invariant allows for lazy evaluation of the message, which we need to avoid excessive computation.
export function invariant(
  condition: unknown,
  message?: string | (() => string)
): asserts condition {
  if (condition) {
    return;
  }
  throw new Error((typeof message === 'function' ? message() : message) ?? 'Invariant failed');
}

// Module-level cache stores: per-function caches keyed by derived string keys
let memoStore: WeakMap<object, Map<string, unknown>> = new WeakMap();
let asyncMemoStore: WeakMap<object, Map<string, Promise<unknown>>> = new WeakMap();

// Per-path cache for text file reads. Unlike the generic `cached` store, entries are keyed by file
// path and validated against the file's `mtimeMs`, so an edited file is re-read on the next access.
// The dev open-service re-extracts story docs on every navigation and file change; without mtime
// validation it would otherwise serve the source as it was the first time the file was read for the
// whole server lifetime (stale snippets after editing or renaming a story).
let textFileCache: Map<string, { mtimeMs: number; content: string }> = new Map();
// Parsed modules by path, each kept with the source it was parsed from. See `cachedParseReferenceModule`.
let moduleCache: Map<string, { source: string; module: ReferenceModule | undefined }> = new Map();

// Generic cache/memoization helper (synchronous only)
// - Caches by a derived key from the function arguments (must be a string)
// - Supports caching of `undefined` results (uses Map.has to distinguish)
// - Uses module-level store so multiple wrappers around the same function share cache
export const cached = <A extends unknown[], R>(
  fn: (...args: A) => R,
  opts: { key?: (...args: A) => string; name?: string } = {}
): ((...args: A) => R) => {
  const keyOf: (...args: A) => string =
    opts.key ??
    ((...args: A) => {
      try {
        // Prefer a stable string key based on the full arguments list
        return JSON.stringify(args);
      } catch {
        // Fallback: use the first argument if it is not serializable
        return String(args[0]);
      }
    });

  return (...args: A) => {
    const k = keyOf(...args);
    const name = fn.name || opts.name || 'anonymous';

    // Ensure store exists for this function
    let store = memoStore.get(fn);
    if (!store) {
      store = new Map<string, unknown>();
      memoStore.set(fn, store);
    }

    // Fast path: cached
    if (store.has(k)) {
      logger.verbose(`[cache] hit ${name} key=${k}`);
      return store.get(k) as R;
    }

    // Compute result with benchmarking
    const start = Date.now();
    const result = fn(...args);
    const duration = Date.now() - start;
    store.set(k, result as unknown);
    logger.verbose(`[cache] miss ${name} took ${duration}ms key=${k}`);
    return result;
  };
};

// Generic cache/memoization helper for async functions
// - Caches the in-flight Promise so concurrent callers share work
// - Drops rejected Promises from the cache so retries can succeed
// - Uses a module-level store so multiple wrappers around the same function share cache
export const asyncCache = <A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  opts: { key?: (...args: A) => string; name?: string } = {}
): ((...args: A) => Promise<R>) => {
  const keyOf: (...args: A) => string =
    opts.key ??
    ((...args: A) => {
      try {
        return JSON.stringify(args);
      } catch {
        return String(args[0]);
      }
    });

  return (...args: A) => {
    const k = keyOf(...args);
    const name = fn.name || opts.name || 'anonymous';

    let store = asyncMemoStore.get(fn);
    if (!store) {
      store = new Map<string, Promise<unknown>>();
      asyncMemoStore.set(fn, store);
    }

    const existing = store.get(k);
    if (existing) {
      logger.verbose(`[cache] hit ${name} key=${k}`);
      return existing as Promise<R>;
    }

    const start = Date.now();
    const pending = fn(...args)
      .then((result) => {
        logger.verbose(`[cache] miss ${name} took ${Date.now() - start}ms key=${k}`);
        return result;
      })
      .catch((error) => {
        if (store.get(k) === pending) {
          store.delete(k);
        }
        logger.verbose(`[cache] miss ${name} failed after ${Date.now() - start}ms key=${k}`);
        throw error;
      });

    store.set(k, pending);
    return pending;
  };
};

export const invalidateCache = () => {
  // Reinitialize the module-level store
  memoStore = new WeakMap();
  asyncMemoStore = new WeakMap();
  textFileCache = new Map();
  moduleCache = new Map();
};

export const cachedReadFileSync = cached(readFileSync, { name: 'cachedReadFile' });

/**
 * Reads a UTF-8 text file, caching by path and invalidating when the file's `mtimeMs` changes.
 *
 * Repeated reads of an unchanged file (e.g. the manifest generator reading the same story file once
 * per component, or one static build) stay cached, while an edited file is re-read so dev-server
 * re-extraction observes fresh source. When the file's mtime cannot be read it is re-read every
 * time rather than risking a stale cache hit.
 */
export const cachedReadTextFileSync = (filePath: string): string => {
  let mtimeMs: number | undefined;
  try {
    mtimeMs = statSync(filePath).mtimeMs;
  } catch {
    mtimeMs = undefined;
  }

  if (mtimeMs !== undefined) {
    const entry = textFileCache.get(filePath);
    if (entry && entry.mtimeMs === mtimeMs) {
      return entry.content;
    }
  }

  const content = readFileSync(filePath, 'utf-8');
  if (mtimeMs !== undefined) {
    textFileCache.set(filePath, { mtimeMs, content });
  }
  return content;
};

/**
 * Parses a module as `parseReferenceModule` does, reusing the parse while the file's source stays
 * the same.
 *
 * Following a component to its declaration walks the barrels of its package. The story files of one
 * library import the same barrels, so without the cache every story file parses them again. The
 * file is read on every call and compared with the source of the cached parse: an edit can keep the
 * file's `mtimeMs` (a coarse filesystem clock, two quick writes), and a long-lived dev server must
 * not keep serving the old parse.
 */
export const cachedParseReferenceModule = (filePath: string): ReferenceModule | undefined => {
  let source: string;
  try {
    source = readFileSync(filePath, 'utf-8');
  } catch {
    moduleCache.delete(filePath);
    return undefined;
  }
  const entry = moduleCache.get(filePath);
  if (entry && entry.source === source) {
    return entry.module;
  }
  const module = parseReferenceModule(filePath, source);
  moduleCache.set(filePath, { source, module });
  return module;
};

export const cachedFindUp = cached(find.up, { name: 'findUp' });

/** Preserve `resolveImport` overloads at call sites after wrapping it in the generic cache helper. */
export const cachedResolveImport: typeof resolveImport = cached(resolveImport, {
  name: 'resolveImport',
}) as typeof resolveImport;

export const findTsconfigPath = cached(
  (cwd: string): string | undefined => findTsconfigPathCommon(cwd),
  {
    name: 'findTsconfigPath',
  }
);
