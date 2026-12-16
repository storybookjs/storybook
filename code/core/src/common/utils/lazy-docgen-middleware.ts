import { logger } from 'storybook/internal/node-logger';

import type {
  DocgenMiddleware,
  DocgenPayload,
  DocgenProvider,
  DocgenProviderInput,
} from '../../shared/open-service/services/docgen/types.ts';
import { createBatcher } from './batch.ts';
import { STORY_FILE_TEST_REGEXP, getStoryImportPathFromEntry } from './select-component-entry.ts';

interface BaseOptions<TManager> {
  /**
   * Story file paths this middleware extracts from; any other path passes through.
   * Defaults to CSF story files, so a renderer with its own story format (e.g. `.stories.svelte`)
   * must widen it.
   */
  storyFileTest?: RegExp;
  /**
   * Builds the renderer's extraction manager.
   * Called once, lazily, on the first eligible request and memoized for the worker's lifetime.
   * Return `undefined` to permanently pass through to the rest of the chain.
   */
  createManager: () => Promise<TManager | undefined>;
  /**
   * Builds the payload for `detail: 'basic'` from source, without the manager, so that a listing
   * never starts a type checker. Returns `undefined` to delegate the request downstream. Without
   * this option, a basic request is extracted in full.
   */
  extractBasic?: (
    input: DocgenProviderInput
  ) => DocgenPayload | undefined | Promise<DocgenPayload | undefined>;
}

interface ExtractOption<TManager> {
  /**
   * Extracts one payload
   * Returns `undefined` to delegate the request downstream
   */
  extract: (manager: TManager, input: DocgenProviderInput) => Promise<DocgenPayload | undefined>;
  /**
   * Runs before the requests that arrived close together are extracted, for what they share: such
   * as giving a program the files of them all, which then builds once. A failure is logged and the
   * requests are extracted without it.
   */
  beforeBatch?: (manager: TManager, inputs: DocgenProviderInput[]) => void | Promise<void>;
  extractBatch?: undefined;
}

interface ExtractBatchOption<TManager> {
  extract?: undefined;
  beforeBatch?: undefined;
  /**
   * Extracts the requests that arrived close together in one call. Settles one result per input,
   * in the same order; a fulfilled `undefined` delegates that request downstream. For a renderer
   * with setup that the components of a static build or an extract-all share.
   */
  extractBatch: (manager: TManager, inputs: DocgenProviderInput[]) => Promise<DocgenResult[]>;
}

export type LazyDocgenMiddlewareOptions<TManager> = BaseOptions<TManager> &
  (ExtractOption<TManager> | ExtractBatchOption<TManager>);

export type DocgenResult = PromiseSettledResult<DocgenPayload | undefined>;

/**
 * The middleware of a renderer's docgen. The requests that arrive close together are one batch, as
 * {@link createBatcher} makes them, whether the renderer extracts them one by one or in one call.
 */
export function createLazyDocgenMiddleware<TManager>({
  storyFileTest = STORY_FILE_TEST_REGEXP,
  createManager,
  extractBasic,
  extract,
  beforeBatch,
  extractBatch,
}: LazyDocgenMiddlewareOptions<TManager>): DocgenMiddleware {
  let managerPromise: Promise<TManager | undefined> | undefined;
  const getManager = () => (managerPromise ??= createManager());

  type Batcher = (input: DocgenProviderInput) => Promise<DocgenPayload | undefined>;
  const extractBasicInBatch: Batcher | undefined =
    extractBasic && createBatcher((inputs) => inputs.map(async (input) => extractBasic(input)));
  let extractInBatch: Batcher | undefined;

  const extractFull = async (input: DocgenProviderInput) => {
    const manager = await getManager();
    if (!manager) {
      return undefined;
    }
    extractInBatch ??= extract
      ? createBatcher(async (inputs) => {
          try {
            await beforeBatch?.(manager, inputs);
          } catch (error) {
            logger.debug(`Docgen could not prepare a batch of ${inputs.length}: ${error}`);
          }
          return inputs.map(async (each) => extract(manager, each));
        })
      : // One call extracts a whole batch with the manager, which the next batch must not disturb.
        createBatcher(
          (inputs) => {
            const results = extractBatch(manager, inputs);
            return inputs.map(async (_, index) => {
              const result = (await results)[index];
              if (result.status === 'rejected') {
                throw result.reason;
              }
              return result.value;
            });
          },
          { oneAtATime: true }
        );
    return extractInBatch(input);
  };

  return (nextDocgen: DocgenProvider): DocgenProvider =>
    async (input) => {
      const storyImportPath = getStoryImportPathFromEntry(input.entry);
      if (!storyImportPath || !storyFileTest.test(storyImportPath)) {
        return nextDocgen(input);
      }

      const ours =
        input.detail === 'basic' && extractBasicInBatch
          ? await extractBasicInBatch(input)
          : await extractFull(input);
      if (!ours) {
        return nextDocgen(input);
      }

      const downstream = await nextDocgen(input);
      return { ...downstream, ...ours };
    };
}
