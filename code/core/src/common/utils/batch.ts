import { AsyncLocalStorage } from 'node:async_hooks';

// What the batch that the caller runs in keeps, by the `batchLocal` that keeps it.
const batches = new AsyncLocalStorage<{ kept: Map<object, Map<object, unknown>> | undefined }>();

/**
 * Runs `work` as one batch: work that sees the files as they are at one moment, such as the docs
 * requests that arrived together. What a {@link batchLocal} keeps, it keeps until the batch ends, so
 * the stories of a library read and check the files they share once between them.
 *
 * A batch inside a batch is that batch.
 */
export async function asBatch<T>(work: () => T | Promise<T>): Promise<T> {
  return batches.getStore()?.kept ? work() : asNewBatch(work);
}

async function asNewBatch<T>(work: () => T | Promise<T>): Promise<T> {
  const batch: { kept: Map<object, Map<object, unknown>> | undefined } = { kept: new Map() };
  try {
    return await batches.run(batch, work);
  } finally {
    // What the batch started may run on after it, and then keeps nothing.
    batch.kept = undefined;
  }
}

/**
 * Something to keep for the length of a batch, such as what was read from a file. The function it
 * returns gives what `create` made for `key` in the batch that the caller runs in, which
 * {@link asBatch} starts. Outside a batch it gives `undefined`.
 */
export function batchLocal<TKey extends object, TValue>(create: (key: TKey) => TValue) {
  const self = {};
  return (key: TKey): TValue | undefined => {
    const kept = batches.getStore()?.kept;
    if (!kept) {
      return undefined;
    }
    let values = kept.get(self) as Map<TKey, TValue> | undefined;
    if (!values) {
      values = new Map();
      kept.set(self, values);
    }
    if (!values.has(key)) {
      values.set(key, create(key));
    }
    return values.get(key);
  };
}

interface Queued<TInput, TOutput> {
  input: TInput;
  resolve: (output: TOutput) => void;
  reject: (reason: unknown) => void;
}

const startAfterThisEventLoopTurn = (start: () => void) => setImmediate(start);

/**
 * Collects the calls that arrive close together and runs them as one batch, which starts after the
 * turn of the event loop in which the first arrived.
 *
 * A batch reads the disk after its last call arrived, so what it reads once is current for every
 * call in it. It therefore runs as a batch of its own, as {@link asBatch} starts one: the stories of
 * a library that are extracted together read the barrels of that library once.
 *
 * With `oneAtATime`, a batch waits for the one before it and takes every call that arrived until
 * then, for work that cannot run twice at once. Without it, a batch that takes long does not hold
 * up the calls after it.
 *
 * `runBatch` settles one result per input, in the same order.
 */
export function createBatcher<TInput, TOutput>(
  runBatch: (inputs: TInput[]) => Promise<PromiseSettledResult<TOutput>[]>,
  { oneAtATime = false }: { oneAtATime?: boolean } = {}
) {
  let queue: Queued<TInput, TOutput>[] = [];
  let starting = false;

  const run = async (batch: Queued<TInput, TOutput>[]) => {
    try {
      const results = await asNewBatch(() => runBatch(batch.map(({ input }) => input)));
      batch.forEach(({ resolve, reject }, index) => {
        const result = results[index];
        if (result.status === 'fulfilled') {
          resolve(result.value);
        } else {
          reject(result.reason);
        }
      });
    } catch (error) {
      batch.forEach(({ reject }) => reject(error));
    }
  };

  const runQueuedBatches = async () => {
    while (queue.length > 0) {
      const batch = queue;
      queue = [];
      const ran = run(batch);
      if (oneAtATime) {
        await ran;
      }
    }
    starting = false;
  };

  return (input: TInput) =>
    new Promise<TOutput>((resolve, reject) => {
      queue.push({ input, resolve, reject });
      if (!starting) {
        starting = true;
        startAfterThisEventLoopTurn(runQueuedBatches);
      }
    });
}
