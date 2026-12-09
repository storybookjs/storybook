// From the defining module, not the `types/modules/csf.ts` barrel: that barrel re-exports through
// the bare `storybook/internal/csf` specifier, which the portable `toolsets-docs` d.ts (this file
// is in its closure) must not reference — its guard allows no `storybook/*` imports.
import type { StrictArgTypes } from '../../../../csf/story.ts';
import type { IndexEntry } from '../../../../types/modules/indexer.ts';
import type { ExtractionDetail } from '../extraction-detail.ts';

/**
 * Caller-facing input to a docgen provider middleware.
 *
 * `entry` is the authoritative story-index entry for the requested component, selected with the
 * same rules as the React component manifest generator (`selectComponentEntriesByComponentId` in
 * `storybook/internal/common`): eligible story entries and attached docs, with story entries
 * preferred over attached docs for the same component id.
 */
export interface DocgenProviderInput {
  entry: IndexEntry;
  /**
   * The detail the caller needs; `full` when left out. A provider may ignore it and return a full
   * payload. A middleware that builds a new input for the provider below it copies this field.
   */
  detail?: DocgenDetail;
  /**
   * Asks for {@link DocgenPayload.storyComponents} of the entry's story file, the only field the
   * caller reads. Only a provider whose descriptor sets `storyComponents` receives such an input.
   */
  storyComponents?: boolean;
}

/**
 * How much of a component's docgen a caller needs. `basic` is what a parser reads from source: the
 * name, description, summary and JSDoc tags of the component. `full` adds what needs a type
 * checker: the props, and the docgen of the subcomponents.
 */
export type DocgenDetail = ExtractionDetail;

/** Free-form error attached to a payload or subcomponent. */
export interface DocgenError {
  name: string;
  message: string;
}

/** Compact JSDoc tag map: tag name → list of tag values (e.g. `@example a` → `{ example: ['a'] }`). */
export type DocgenJsDocTags = Record<string, string[]>;

/**
 * Docgen payload returned by `core/docgen`'s `docgen` query.
 *
 * Component-only fields (props, descriptions, subcomponents). Story snippets and file-level
 * imports live in `core/story-docs` when `docgenServer` is enabled.
 */
export interface DocgenPayload {
  id: string;
  /** Set by `core/docgen` on a payload it stores at `basic` detail, never by a provider. */
  detail?: DocgenDetail;
  name: string;
  /** CSF story file import path from the index entry (same as component manifest `path`). */
  path: string;
  description?: string;
  summary?: string;
  jsDocTags: DocgenJsDocTags;
  /** Renderer-converted argTypes derived from integration-specific docgen data at write time. */
  argTypes?: StrictArgTypes;
  /**
   * Framework-authored API documentation in Markdown, rendered verbatim in place of the props
   * section. Prefer `##` level headings for sections (Inputs, Outputs, Props, Events, Slots) and TS
   * types for structured data.
   */
  apiDescription?: string;
  /**
   * What the code of a story calls the component, where that is not `name`: an Angular component's
   * selector.
   */
  codeName?: string;
  /** Renderer id (e.g. `angular`), so a consumer knows which template syntax the component takes. */
  renderer?: string;
  subcomponents?: Record<string, DocgenSubcomponent>;
  /**
   * The components the story file can name in its code, by that name. Only on the answer to an input
   * that asks for it.
   */
  storyComponents?: Record<string, StoryComponent>;
  error?: DocgenError;
  [key: string]: unknown;
}

/** The docgen of one component a story file can name in its code. */
export interface StoryComponent {
  description?: string;
  /** The props of the component: for each its type, description, default and listed values. */
  argTypes: StrictArgTypes;
}

/** Component-level summary + docgen for one subcomponent. */
export interface DocgenSubcomponent {
  name: string;
  /** The file that declares the subcomponent, or the story file when it does not resolve. */
  path: string;
  description?: string;
  summary?: string;
  import?: string;
  jsDocTags: DocgenJsDocTags;
  /** Renderer-converted argTypes derived from integration-specific docgen data at write time. */
  argTypes?: StrictArgTypes;
  /** See {@link DocgenPayload.apiDescription}. */
  apiDescription?: string;
  /** See {@link DocgenPayload.renderer}. */
  renderer?: string;
  error?: DocgenError;
  [key: string]: unknown;
}

/**
 * A docgen provider: given a component's index entry, returns a complete {@link DocgenPayload} or
 * `undefined` when no docgen is available for the file.
 *
 * Providers are composed middleware-style inside the docgen worker — each wraps the previous one in
 * the chain and may delegate to it to merge with downstream output.
 *
 * **Merge convention.** When combining your output with downstream's, use spread
 * (`{ ...downstream, ...yourOverrides }`) and `downstream?.field ?? yours` rather than rebuilding
 * the payload field-by-field. Manual reconstruction silently drops any fields a future provider
 * (or future schema change) adds and your provider doesn't know about. `??` preserves explicit
 * values from downstream — including empty strings — so providers that intentionally set a field
 * are not overridden by a later provider's defaults.
 */
export type DocgenProvider = (input: DocgenProviderInput) => Promise<DocgenPayload | undefined>;

/**
 * Middleware that wraps the next provider in the docgen chain.
 *
 * The worker seeds the chain with an identity provider (returns `undefined`) and folds each
 * descriptor's middleware over it in registration order, so a later registrant wraps (and can
 * delegate to) the earlier ones.
 */
export type DocgenMiddleware = (nextDocgen: DocgenProvider) => DocgenProvider;

/**
 * Serializable descriptor a renderer or addon contributes via the `experimental_docgenProvider`
 * preset.
 *
 * Docgen extraction runs off the main thread in a long-lived worker owned by core. Because a
 * closure cannot cross a worker boundary, integrations describe their provider as data: a
 * `moduleSpecifier` pointing at a module that satisfies {@link DocgenWorkerModule}. Core collects
 * these descriptors (preserving preset order) and the worker imports and composes them.
 */
export interface DocgenProviderDescriptor<TOptions = unknown> {
  /** Absolute path to a module that exports {@link DocgenWorkerModule.createDocgenProvider}. */
  moduleSpecifier: string;
  /**
   * Configuration handed to the module's `createDocgenProvider`, for values the worker cannot
   * derive on its own (a workspace root, a tsconfig path, a framework option).
   *
   * The value is structured-cloned onto the worker thread, so it must be plain JSON-ish data.
   * Functions, closures and class instances are not permitted: they throw at `postMessage` time.
   */
  options?: TOptions;
  /**
   * Whether the module's provider answers an input that asks for `storyComponents`. Such an input
   * runs through a second chain, of the providers that set this, so the worker calls the module's
   * middleware once for each chain. `core/story-components` is registered when a provider sets it.
   */
  storyComponents?: boolean;
}

/**
 * Contract a worker-target docgen module must satisfy. The worker imports the descriptor's
 * `moduleSpecifier` and calls `createDocgenProvider()` once to build the middleware it folds into
 * the provider chain. Integrations implement only this factory — they never touch threading.
 */
export interface DocgenWorkerModule<TOptions = unknown> {
  createDocgenProvider: (options?: TOptions) => DocgenMiddleware | Promise<DocgenMiddleware>;
}
