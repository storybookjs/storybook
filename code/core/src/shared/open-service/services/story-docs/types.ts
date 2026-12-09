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
   * produced at all. The filled `markup` leaves out the same code, so `liveSnippet` returns it with
   * that too. It is for whoever maintains the story and for agents: no reader's UI shows it. An
   * `error` means the provider itself failed.
   */
  warning?: string;
  error?: StoryDocsError;
  /**
   * The snippet leaves out some of what the story draws, such as a property html cannot set. It
   * still follows the args, and is not typed in: typed code would draw the story without it.
   */
  partial?: true;
  /**
   * How the story is drawn, as the Storybook UI shows it: the part of `snippet` that draws it, such
   * as its JSX or its template, without the imports and the declaration around it, as the
   * project's Prettier writes it 80 columns wide. Where it follows the args it is a template, whose
   * holes the `liveSnippet` query fills with them; elsewhere it is code. Without it, the UI shows
   * all of `snippet`.
   */
  markup?: string | SnippetTemplate;
  /**
   * `markup` as Prettier writes it 30 columns wide, for a place without room for 80, such as a
   * phone, where it differs.
   */
  narrow?: string | SnippetTemplate;
}

/**
 * A story as its provider prints it. `withFormattedCode` of `storybook/internal/common` reads its
 * `markup` and `narrow` out of the `snippet`, the `template` and the `markupRange`, which the
 * service then leaves out.
 */
export interface PrintedStoryDoc extends StoryDoc {
  /**
   * The static `snippet` split into code and holes, each a place an arg prints with what the
   * snippet prints there; see `SnippetTemplate`. Joining its segments gives the snippet.
   */
  template?: SnippetTemplate;
  /**
   * Where `snippet` holds how the story is drawn: its JSX, its template or its markup, without the
   * imports and the declaration around it. Without it, all of `snippet` is.
   */
  markupRange?: MarkupRange;
}

/** A part of a story's `snippet`, from the offset `start` up to the offset `end`. */
export interface MarkupRange {
  start: number;
  end: number;
  /**
   * The part stands in a template literal of the snippet, as an Angular template does. What is
   * shown is the text the literal holds: without the `\` before a backtick, a `\` or a `${`.
   */
  templateLiteral?: boolean;
}

/** Story docs keyed by story id for O(1) lookup and fine-grained open-service subscriptions. */
export type StoryDocsById = Record<string, StoryDoc>;

/**
 * Story-docs payload returned by `core/story-docs`'s `storyDocs` query.
 *
 * Carries per-story snippets and descriptions. A provider either sets `import` or emits snippets
 * that already carry their own imports — see the story-docs service README for details.
 */
export interface StoryDocsPayload<Doc extends StoryDoc = StoryDoc> {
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
  stories: Record<string, Doc>;
  error?: StoryDocsError;
}

/**
 * The value of the `experimental_storyDocsProvider` preset chain. Each preset receives the next
 * provider and returns it with what it adds, such as `{ ...next, extract }`, so a field it does not
 * set stays.
 */
export interface StoryDocsProvider {
  /** Extracts one component's story docs, or `undefined` when it has none. */
  extract: (
    input: StoryDocsProviderInput
  ) => Promise<StoryDocsPayload<PrintedStoryDoc> | undefined>;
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
