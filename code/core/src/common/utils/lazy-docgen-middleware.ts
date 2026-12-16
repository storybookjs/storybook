import type {
  DocgenMiddleware,
  DocgenPayload,
  DocgenProvider,
  DocgenProviderInput,
  DocgenResult,
} from '../../shared/open-service/services/docgen/types.ts';
import { overDownstream } from './provider-list.ts';
import { STORY_FILE_TEST_REGEXP, getStoryImportPathFromEntry } from './select-component-entry.ts';

export type { DocgenResult };

export interface LazyDocgenMiddlewareOptions<TManager> {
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
   * Extracts the inputs that a call asks for in full: one result per input, in the same order. A
   * fulfilled `undefined` delegates that input downstream. What the inputs share, it does once:
   * such as reading the barrel they all import from, and giving a program the files of them all.
   */
  extract: (manager: TManager, inputs: readonly DocgenProviderInput[]) => Promise<DocgenResult[]>;
  /**
   * Extracts the inputs that a call asks for at `detail: 'basic'`, from source and without the
   * manager, so that a listing never starts a type checker. As `extract` in every other way.
   * Without this option, a basic input is extracted in full.
   */
  extractBasic?: (inputs: readonly DocgenProviderInput[]) => Promise<DocgenResult[]>;
  /**
   * Joins the payload of this middleware with the one from downstream. By default the fields of
   * this middleware win.
   */
  merge?: (ours: DocgenPayload, downstream: DocgenPayload | undefined) => DocgenPayload;
}

// The results of `extract` for `inputs`. When the call itself fails, each input fails with it.
async function settleAll(
  inputs: readonly DocgenProviderInput[],
  extract: (inputs: readonly DocgenProviderInput[]) => Promise<DocgenResult[]>
): Promise<DocgenResult[]> {
  if (inputs.length === 0) {
    return [];
  }
  try {
    return await extract(inputs);
  } catch (reason) {
    return inputs.map(() => ({ status: 'rejected', reason }));
  }
}

/**
 * The middleware of a renderer's docgen. Of the inputs that a call asks for, it extracts the ones
 * from its own story files, in one call of `extract` and one of `extractBasic`, and joins each
 * payload with the one from downstream.
 */
export function createLazyDocgenMiddleware<TManager>({
  storyFileTest = STORY_FILE_TEST_REGEXP,
  createManager,
  extract,
  extractBasic,
  merge,
}: LazyDocgenMiddlewareOptions<TManager>): DocgenMiddleware {
  let managerPromise: Promise<TManager | undefined> | undefined;
  const getManager = () => (managerPromise ??= createManager());

  const isOurs = (input: DocgenProviderInput) => {
    const storyImportPath = getStoryImportPathFromEntry(input.entry);
    return !!storyImportPath && storyFileTest.test(storyImportPath);
  };

  const extractFull = async (inputs: readonly DocgenProviderInput[]): Promise<DocgenResult[]> => {
    const manager = await getManager();
    return manager
      ? extract(manager, inputs)
      : inputs.map(() => ({ status: 'fulfilled', value: undefined }));
  };

  return (nextDocgen: DocgenProvider): DocgenProvider =>
    async (inputs) => {
      const ours = inputs.filter(isOurs);
      const isBasic = (input: DocgenProviderInput) => input.detail === 'basic' && !!extractBasic;
      const basic = ours.filter(isBasic);
      const full = ours.filter((input) => !isBasic(input));
      const [basicResults, fullResults] = await Promise.all([
        settleAll(basic, async (basicInputs) => extractBasic?.(basicInputs) ?? []),
        settleAll(full, extractFull),
      ]);
      const resultOf = new Map<DocgenProviderInput, DocgenResult>([
        ...basic.map((input, index) => [input, basicResults[index]] as const),
        ...full.map((input, index) => [input, fullResults[index]] as const),
      ]);

      const downstream = await nextDocgen(inputs);
      return inputs.map((input, index) =>
        overDownstream(resultOf.get(input), downstream[index], merge)
      );
    };
}
