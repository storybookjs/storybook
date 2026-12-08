import { SourceType } from './shared.ts';

export type StoryDocsCodePanelParameters = {
  __isPortableStory?: boolean;
  docs?: {
    source?: {
      code?: string;
      type?: SourceType;
    };
  };
};

/**
 * Where a story's source snippet is generated. Exactly one runtime runs: `'preview'` registers each
 * renderer's source decorator, which builds the snippet while the story renders; `'server'`
 * (`features.docgenServer`) registers no source decorator and fills the snippet from the
 * story-docs service instead.
 */
export type SourceSnippetRuntime = 'preview' | 'server';

/** Read which runtime generates source snippets in this Storybook. */
export function getSourceSnippetRuntime(): SourceSnippetRuntime {
  return globalThis.FEATURES?.docgenServer ? 'server' : 'preview';
}

/**
 * Whether the preview story-docs hook should skip emitting a snippet for a story.
 *
 * It skips a story whose author chose its code, with `docs.source.code` or the `code` type, and
 * portable stories (vitest, playwright/jest portable): those have no manager and no OSA server
 * peer, so the `extractStoryDocs` remote command has no handler and would reject after the ack
 * timeout. Every other story emits, whether it takes args or not: the service reads how a story is
 * drawn from its file.
 */
export function shouldSkipStoryDocsEmit(parameters?: StoryDocsCodePanelParameters): boolean {
  const sourceParams = parameters?.docs?.source;

  if (parameters?.__isPortableStory) {
    return true;
  }

  return sourceParams?.code !== undefined || sourceParams?.type === SourceType.CODE;
}

/**
 * Whether the story page should keep the place of a story's code empty while it waits for a
 * story-docs service snippet instead of falling back to raw CSF (`originalSource`).
 *
 * True while the docgen server might still emit a snippet for the current story: either the story is
 * known to emit one, or it is not prepared yet so the emit decision, which depends on prepared
 * parameters, is still unknown in the manager. Holding the fallback during that window prevents
 * flashing raw CSF before the service snippet arrives for newly opened stories.
 */
export function shouldWaitForServiceSnippet(
  parameters: StoryDocsCodePanelParameters | undefined,
  storyPrepared: boolean | undefined
): boolean {
  if (getSourceSnippetRuntime() !== 'server') {
    return false;
  }
  return !storyPrepared || !shouldSkipStoryDocsEmit(parameters);
}
