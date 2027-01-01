import { getStoryImportPathFromEntry, slash } from 'storybook/internal/common';
import type { DocgenDependencies, DocgenProviderInput } from 'storybook/internal/types';

import { dirname, resolve } from 'pathe';

import type { ComparedFiles } from './import-closure.ts';

/**
 * What the components of one call were read from: the files `compared` holds for their programs,
 * the `filesRead` outside a program, their story files, the tsconfigs, and the folders of them all
 * and of the files that the tsconfigs include.
 * The results of the call share the list, so an edit for one of them extracts them all again when
 * asked for.
 */
export const docgenDependencies = ({
  manager,
  inputs,
  compared,
  filesRead,
}: {
  manager: { getTsconfigs(): string[]; getIncludedFiles(): string[] };
  inputs: readonly DocgenProviderInput[];
  compared: ComparedFiles;
  filesRead: ReadonlySet<string>;
}): DocgenDependencies => {
  const tsconfigs = manager.getTsconfigs();
  const files = new Set([
    ...tsconfigs,
    ...inputs.flatMap(({ entry }) => {
      const importPath = getStoryImportPathFromEntry(entry);
      return importPath ? [resolve(importPath)] : [];
    }),
    // On Windows a module resolver gives backslashes, and TypeScript does not.
    ...Array.from(filesRead, slash),
    ...Array.from(compared.values(), (files) => [...files]).flat(),
  ]);
  const folders = foldersOf([...files, ...manager.getIncludedFiles()], tsconfigs.map(dirname));
  return { files: [...new Set([...files, ...folders])] };
};

// The folders in which a created tsconfig or declaration file can change the types: those of the
// files, and the ones above them up to the tsconfig, for a file in a new folder.
const foldersOf = (files: Iterable<string>, projectFolders: readonly string[]): Set<string> => {
  const folders = new Set<string>();
  for (const file of files) {
    // An import that finds no file reports the folder itself, which can be the one of the project.
    let folder = projectFolders.includes(file) ? file : dirname(file);
    while (file && !folders.has(folder)) {
      folders.add(folder);
      if (!projectFolders.some((projectFolder) => folder.startsWith(`${projectFolder}/`))) {
        break;
      }
      folder = dirname(folder);
    }
  }
  return folders;
};
