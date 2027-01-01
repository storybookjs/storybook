import type {
  DocgenDependencies,
  DocgenMiddleware,
  DocgenPayload,
  DocgenProvider,
  DocgenProviderInput,
  DocgenResult,
} from '../../shared/open-service/services/docgen/types.ts';
import { overDownstream, settleList } from './provider-list.ts';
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
   * such as reading the barrel they all import from, and giving a program the files of them all. A
   * result with `dependencies` is reused until one of its files changes.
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
      // Without `extractBasic`, a basic input is extracted in full.
      const basic = extractBasic ? ours.filter((input) => input.detail === 'basic') : [];
      const full = extractBasic ? ours.filter((input) => input.detail !== 'basic') : ours;
      const [basicResults, fullResults] = await Promise.all([
        settleList(basic, extractBasic ?? extractFull),
        settleList(full, extractFull),
      ]);
      const resultOf = new Map<DocgenProviderInput, DocgenResult>([
        ...basic.map((input, index) => [input, basicResults[index]] as const),
        ...full.map((input, index) => [input, fullResults[index]] as const),
      ]);

      const downstream: DocgenResult[] = await settleList(inputs, nextDocgen);
      return inputs.map((input, index) => {
        const ours = resultOf.get(input);
        const below = downstream[index];
        return ours
          ? {
              ...overDownstream(ours, below, merge),
              dependencies: joinDependencies(ours.dependencies, below.dependencies),
            }
          : below;
      });
    };
}

// Known only when both are. The results of a call keep sharing one list when downstream read none.
const joinDependencies = (
  ours: DocgenDependencies | undefined,
  below: DocgenDependencies | undefined
): DocgenDependencies | undefined =>
  ours && below?.files.length ? { files: [...ours.files, ...below.files] } : below && ours;
