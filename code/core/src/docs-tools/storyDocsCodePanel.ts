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
 * Whether a story's code is not the story-docs service's to say: its author chose it, with
 * `docs.source.code` or the `code` type, or it is a portable story (vitest, playwright/jest
 * portable), which has no manager and no server peer to ask. The preview story-docs hook emits
 * nothing for such a story, and its story page does not follow the service.
 */
export function shouldSkipStoryDocsEmit(parameters?: StoryDocsCodePanelParameters): boolean {
  const sourceParams = parameters?.docs?.source;

  if (parameters?.__isPortableStory) {
    return true;
  }

  return sourceParams?.code !== undefined || sourceParams?.type === SourceType.CODE;
}

/**
 * The warning of a story the service has no markup of, as it stands with the story's source as
 * written, which the docs page and the story page show in its place.
 */
export const sourceInsteadWarning = (warning: string | undefined): string | undefined =>
  warning && `${warning} Showing the story source instead.`;
