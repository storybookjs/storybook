import type { StoryIndex } from 'storybook/internal/types';

import { genDynamicImport, genObjectFromRawEntries } from 'knitwork';
import { normalize, relative, resolve } from 'pathe';
import { dedent } from 'ts-dedent';

import { getUniqueImportPaths } from './utils/unique-import-paths.ts';

/**
 * This function takes the story index and creates a mapping between the stories' relative paths to
 * the working directory and their dynamic imports. The import is done in an asynchronous function
 * to delay loading and to allow Vite to split the code into smaller chunks. It then creates a
 * function, `importFn(path)`, which resolves a path to an import function and this is called by
 * Storybook to fetch a story dynamically when needed.
 */
export function generateImportFnScriptCode(index: StoryIndex): string {
  const objectEntries: [path: string, importStatement: string][] = getUniqueImportPaths(index).map(
    (importPath) => {
      if (importPath.startsWith('virtual:')) {
        return [importPath, genDynamicImport(importPath)];
      }

      /**
       * Resolve the import path to an absolute path first. pathe's `relative()` resolves a
       * relative `to` argument against `process.cwd()` as returned by pathe's own `cwd()`,
       * which leaves a lowercase Windows drive letter as-is, while the `from` argument gets
       * its drive letter upper-cased. So on Windows, when the process was started from a
       * lowercase drive letter (e.g. `c:\...`), `relative()` decides the paths are on
       * different drives and returns an absolute path instead of a relative one. That
       * absolute path then never matches the relative `importPath` from the story index,
       * and every story fails with `importers[path] is not a function`. Resolving both
       * sides to absolute paths first makes the drive-letter casing consistent.
       * See https://github.com/storybookjs/storybook/issues/38062
       */
      const absoluteImportPath = resolve(process.cwd(), importPath);

      /**
       * Relative paths get passed either with no leading './' - e.g. 'src/Foo.stories.js', or with
       * a leading '../', e.g. '../src/Foo.stories.js'. We want to deal in importPaths relative to
       * the working dir, so we normalize
       */
      const relativePath = normalize(relative(process.cwd(), absoluteImportPath));
      const normalizedRelativePath = relativePath.startsWith('../')
        ? relativePath
        : `./${relativePath}`;

      const absolutePath = normalize(absoluteImportPath);

      return [normalizedRelativePath, genDynamicImport(absolutePath)];
    }
  );

  return dedent`
    const importers = ${genObjectFromRawEntries(objectEntries)};

    export async function importFn(path) {
      return await importers[path]();
    }
  `;
}
