import { getStoryImportPathFromEntry } from 'storybook/internal/common';
import type { DocgenDependencies, DocgenProviderInput } from 'storybook/internal/types';

import { resolve } from 'pathe';

import type { ComparedFiles } from './import-closure.ts';

/**
 * What the components of one call were read from: the files `compared` holds for their programs,
 * the `filesRead` outside a program, their story files, and the files of the projects. The results
 * of the call share the list, so an edit for one of them extracts them all again when asked for.
 */
export const docgenDependencies = ({
  manager,
  inputs,
  compared,
  filesRead,
}: {
  manager: { projectFiles(): string[] | undefined };
  inputs: readonly DocgenProviderInput[];
  compared: ComparedFiles;
  filesRead: ReadonlySet<string>;
}): DocgenDependencies | undefined => {
  const projectFiles = manager.projectFiles();
  const storyFiles = inputs.flatMap(({ entry }) => {
    const importPath = getStoryImportPathFromEntry(entry);
    return importPath ? [resolve(importPath)] : [];
  });
  return (
    projectFiles && {
      files: [
        ...new Set([
          ...projectFiles,
          ...storyFiles,
          ...filesRead,
          ...Array.from(compared.values(), (files) => [...files]).flat(),
        ]),
      ],
    }
  );
};
