import type { SnippetTemplate } from '../../../../docs-tools/snippetTemplate.ts';
import type { Options } from '../../../../types/modules/core-common.ts';
import type { IndexEntry } from '../../../../types/modules/indexer.ts';

/**
 * Caller-facing input to a story-docs provider middleware.
 *
 * `entry` is a story-index entry of the CSF file to extract. A component whose stories are spread
 * over several files is extracted once per file, so a provider must not assume `entry` is the one
 * `selectComponentEntriesByComponentId` (in `storybook/internal/common`) selects for the component.
 */
export interface StoryDocsProviderInput {
  entry: IndexEntry;
}

/** Free-form error attached to a story snippet entry. */
export interface StoryDocsError {
  name: string;
  message: string;
}

/** Snippet + metadata for one story under a component. */
export interface StoryDoc {
  id: string;
  name: string;
  snippet?: string;
  description?: string;
  summary?: string;
  /**
   * What a static pass could not resolve, in the source text it was written as. Next to a
   * `snippet` it marks the example as partial; on its own it says why no static snippet could be
   * produced at all. A filled template leaves out the same code, so it is shown with it too. An
   * `error` means the provider itself failed.
   */
  warning?: string;
  error?: StoryDocsError;
  /**
   * The static `snippet` split into code and holes, each a place an arg prints with what the
   * snippet prints there; see `SnippetTemplate`. Joining its segments gives the snippet. Once the
   * args differ from the story's initial args, the `liveSnippet` query fills it through the
   * renderer's registered `PrintHole`, so the snippet follows the controls.
   */
  template?: SnippetTemplate;
}

/** Story docs keyed by story id for O(1) lookup and fine-grained open-service subscriptions. */
export type StoryDocsById = Record<string, StoryDoc>;

/**
 * Story-docs payload returned by `core/story-docs`'s `storyDocs` query.
 *
 * Carries per-story snippets and descriptions. A provider either sets `import` or emits snippets
 * that already carry their own imports — see the story-docs service README for details.
 */
export interface StoryDocsPayload {
  id: string;
  name: string;
  /** CSF story file import path from the index entry. */
  path: string;
  /**
   * Import statement(s) prepended to every story snippet in docs.
   *
   * Left unset by providers whose snippets are self-contained, which is what new providers should
   * do; prepending to such a snippet would put an import block above source that already imports.
   */
  import?: string;
  stories: StoryDocsById;
  error?: StoryDocsError;
}

/** What a provider has for one story file, or the reason its extraction failed. */
export type StoryDocsResult = PromiseSettledResult<StoryDocsPayload | undefined>;

/**
 * The value of the `experimental_storyDocsProvider` preset chain. Each preset receives the next
 * provider and returns it with what it adds, such as `{ ...next, extract }`, so a field it does not
 * set stays.
 */
export interface StoryDocsProvider {
  /**
   * Extracts the story docs of the story files that a caller asks for together: one result per
   * input, in the same order, with `undefined` for one that has none. What the inputs of a call
   * share, such as the barrel their components are imported from, a provider reads once.
   */
  extract: (inputs: readonly StoryDocsProviderInput[]) => Promise<StoryDocsResult[]>;
  /**
   * Absolute path of a module that registers, with `registerPrintHole` when imported, the hole
   * printer for the templates `extract` writes. With `features.experimentalLiveServerSnippets`,
   * core imports it on the server and adds it to the manager entries; the renderer registers the
   * same printer in the preview.
   */
  printHole?: string;
}

/**
 * Preset signature for `experimental_storyDocsProvider`.
 */
export type StoryDocsProviderPreset = (
  nextStoryDocs: StoryDocsProvider,
  options: Options
) => StoryDocsProvider | Promise<StoryDocsProvider>;
