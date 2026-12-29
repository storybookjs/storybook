import type { StoryDocsPayload, StoryDocsProviderInput } from 'storybook/internal/types';

import { getStoryImportPathFromEntry } from 'storybook/internal/common';
import path from 'pathe';

import { buildStoryDocsFromResolved } from '../componentManifest/buildReactComponentDocgen.ts';
import type { TypescriptOptions } from '../componentManifest/getComponentImports.ts';
import {
  type StoryReaders,
  resolveStoryFileComponents,
} from '../componentManifest/resolveComponents.ts';

export { createStoryReaders } from '../componentManifest/resolveComponents.ts';

export interface BuildStoryDocsContext {
  typescriptOptions?: Partial<TypescriptOptions>;
  /** Resolve a CSF import path to an absolute file path. Defaults to `process.cwd()` join. */
  resolvePath?: (importPath: string) => string;
  /** `typescript.docgenTsconfig`, made absolute, when it names a tsconfig. */
  docgenTsconfig?: string;
  /** The readers of the call that reads this story file with others. */
  readers?: StoryReaders;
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
      docgenTsconfig: context.docgenTsconfig,
      readers: context.readers,
    });
  } catch {
    return undefined;
  }

  const { csf, componentName, component, allComponents } = resolved;

  return buildStoryDocsFromResolved({
    entry: input.entry,
    storyPath,
    storyFilePath,
    csf,
    componentName,
    component,
    allComponents,
    withTemplate: true,
  });
}
