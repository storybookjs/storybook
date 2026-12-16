import { logger } from 'storybook/internal/node-logger';

import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import { overDownstream } from '../../../../common/utils/provider-list.ts';
import {
  STORY_FILE_TEST_REGEXP,
  getStoryImportPathFromEntry,
} from '../../../../common/utils/select-component-entry.ts';
import { getService } from '../../server.ts';
import type { DocgenPayload, DocgenProviderDescriptor } from '../docgen/types.ts';
import type {
  StoryDocsProvider,
  StoryDocsProviderInput,
  StoryDocsProviderPreset,
  StoryDocsResult,
} from './types.ts';

export interface WorkerGatedStoryDocsProviderOptions {
  /** Name shown in the debug log when a story file cannot be read, such as `Vue`. */
  label: string;
  /** Absolute path of the docgen worker module that must be registered for this provider to run. */
  docgenWorker: string;
  /** Story files this provider reads. Defaults to CSF story files. */
  storyFileTest?: RegExp;
  /**
   * Reads the story files that a call asks for together: one result per input, in the same order.
   * A result of `undefined` hands the story to the next provider.
   */
  build: (inputs: readonly StoryDocsProviderInput[]) => Promise<StoryDocsResult[]>;
  /** The provider's {@link StoryDocsProvider.printHole}: the printer for the templates `build` writes. */
  printHole?: string;
}

/**
 * Create an `experimental_storyDocsProvider` preset that only runs when the renderer's docgen worker
 * is registered, and merges its payload over the next provider's.
 *
 * A story file the provider cannot read falls back to the next provider and is logged at debug level.
 */
export function createWorkerGatedStoryDocsProvider({
  label,
  docgenWorker,
  storyFileTest = STORY_FILE_TEST_REGEXP,
  build,
  printHole,
}: WorkerGatedStoryDocsProviderOptions): StoryDocsProviderPreset {
  return async (nextStoryDocs, options): Promise<StoryDocsProvider> => {
    const descriptors = await options.presets.apply<DocgenProviderDescriptor[]>(
      'experimental_docgenProvider',
      []
    );
    if (!descriptors.some((descriptor) => descriptor.moduleSpecifier === docgenWorker)) {
      return nextStoryDocs;
    }

    const isOurs = ({ entry }: StoryDocsProviderInput) => {
      const storyImportPath = getStoryImportPathFromEntry(entry);
      return !!storyImportPath && storyFileTest.test(storyImportPath);
    };
    // A story file that cannot be read goes to the next provider.
    const orLogged = ({ entry }: StoryDocsProviderInput, result: StoryDocsResult) => {
      if (result.status === 'fulfilled') {
        return result;
      }
      logger.debug(
        `${label} story snippets are unavailable for ${getStoryImportPathFromEntry(entry)}: ${
          result.reason instanceof Error ? result.reason.message : String(result.reason)
        }`
      );
      return undefined;
    };

    const extract: StoryDocsProvider['extract'] = async (inputs) => {
      const ours = inputs.filter(isOurs);
      const built: StoryDocsResult[] =
        ours.length > 0
          ? await build(ours).catch((reason) => ours.map(() => ({ status: 'rejected', reason })))
          : [];
      const resultOf = new Map(ours.map((input, index) => [input, orLogged(input, built[index])]));
      const downstream = await nextStoryDocs.extract(inputs);
      return inputs.map((input, index) => overDownstream(resultOf.get(input), downstream[index]));
    };
    return { ...nextStoryDocs, extract, ...(printHole && { printHole }) };
  };
}

/**
 * The docgen of the components that `inputs` are the story files of, by component id, extracted in
 * one call of the docgen service. A component that failed, or that has no docgen, is left out. For
 * a provider whose story docs need the docgen of their component.
 */
export async function extractDocgenOf(
  inputs: readonly StoryDocsProviderInput[]
): Promise<Map<string, DocgenPayload>> {
  const ids = [...new Set(inputs.map(({ entry }) => getComponentIdFromEntry(entry)))];
  const payloads = await getService('core/docgen', { internal: true }).commands.extractSomeDocgen({
    ids,
  });
  return new Map(payloads.map((payload) => [payload.id, payload]));
}
