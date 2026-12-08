import type { StoryDoc, StoryDocsPayload, StoryDocsProviderInput } from 'storybook/internal/types';

import {
  formatCode,
  formattedTemplate,
  getStoryImportPathFromEntry,
} from 'storybook/internal/common';
import { sliceTemplate } from 'storybook/internal/docs-tools';
import { readMarkup } from 'storybook/open-service';
import path from 'pathe';

import { buildStoryDocsFromResolved } from '../componentManifest/buildReactComponentDocgen.ts';
import type { TypescriptOptions } from '../componentManifest/getComponentImports.ts';
import { resolveStoryFileComponents } from '../componentManifest/resolveComponents.ts';

// How wide the Storybook UI shows a story's markup, in columns: where there is room for it, and
// where there is not, such as on a phone.
const WIDE = 80;
const NARROW = 40;

export interface BuildStoryDocsContext {
  typescriptOptions?: Partial<TypescriptOptions>;
  /** Resolve a CSF import path to an absolute file path. Defaults to `process.cwd()` join. */
  resolvePath?: (importPath: string) => string;
}

/**
 * Build a {@link StoryDocsPayload} for the stories in one CSF story file.
 *
 * Uses {@link resolveStoryFileComponents} and {@link buildStoryDocsFromResolved} without running
 * RCM or any component docgen engine.
 */
export async function buildStoryDocsPayload(
  input: StoryDocsProviderInput,
  context: BuildStoryDocsContext
): Promise<StoryDocsPayload | undefined> {
  const storyFilePath = getStoryImportPathFromEntry(input.entry);
  if (!storyFilePath) {
    return undefined;
  }

  const resolvePath =
    context.resolvePath ?? ((importPath: string) => path.join(process.cwd(), importPath));
  const storyPath = resolvePath(storyFilePath);

  let resolved;
  try {
    resolved = await resolveStoryFileComponents({
      storyPath,
      title: input.entry.title,
      typescriptOptions: context.typescriptOptions,
      docgenEngine: 'react-component-meta',
    });
  } catch {
    return undefined;
  }

  const { csf, componentName, component, allComponents } = resolved;

  const payload = buildStoryDocsFromResolved({
    entry: input.entry,
    storyPath,
    storyFilePath,
    csf,
    componentName,
    component,
    allComponents,
    withTemplate: true,
  });
  const stories = await Promise.all(
    Object.entries(payload.stories).map(
      async ([id, story]) => [id, await withFormattedMarkup(story, storyPath)] as const
    )
  );
  return { ...payload, stories: Object.fromEntries(stories) };
}

// The story with its markup as the project's Prettier writes it; see `StoryDoc.formatted`. A story
// whose markup Prettier cannot write, or whose holes it cannot keep, is shown as it is printed.
async function withFormattedMarkup(story: StoryDoc, storyPath: string): Promise<StoryDoc> {
  const { snippet, template, markupRange } = story;
  if (snippet === undefined) {
    return story;
  }
  const range = markupRange ?? { start: 0, end: snippet.length };
  const markup = readMarkup(snippet.slice(range.start, range.end), snippet, range);
  const holes = template ? sliceTemplate(template, range.start, range.end) : [markup];
  const [wide, narrow] = await Promise.all(
    [WIDE, NARROW].map((width) => formatCode(storyPath, markup, width))
  );
  if (!holes || wide === undefined || narrow === undefined) {
    return story;
  }
  const formatted = {
    ...(wide !== markup && { wide: formattedTemplate(holes, wide) }),
    ...(narrow !== wide && { narrow: formattedTemplate(holes, narrow) }),
  };
  const forms = Object.values(formatted);
  return forms.length > 0 && forms.every(Boolean) ? { ...story, formatted } : story;
}
