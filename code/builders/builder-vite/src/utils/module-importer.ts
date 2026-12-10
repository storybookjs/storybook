import { inspect } from 'node:util';

import { ViteModuleImporterPathError } from 'storybook/internal/server-errors';
import type { Options } from 'storybook/internal/types';

import { genImport } from 'knitwork';
import { isAbsolute, normalize } from 'pathe';
import { dedent } from 'ts-dedent';

export async function getModuleImporter(options: Options): Promise<string | undefined> {
  const moduleImporter = await options.presets.apply<unknown>(
    'internal_moduleImporter',
    undefined,
    options
  );
  if (moduleImporter === undefined) {
    return undefined;
  }
  // The generated modules import the importer, so a relative path would resolve against them
  if (typeof moduleImporter !== 'string' || !isAbsolute(moduleImporter)) {
    throw new ViteModuleImporterPathError({ moduleImporter: inspect(moduleImporter) });
  }
  return normalize(moduleImporter);
}

// The export is checked on use, so a module without `importModule` gives an error Storybook shows,
// not a blank page
export function genModuleImporter(moduleImporter: string): { import: string; function: string } {
  return {
    import: genImport(moduleImporter, { name: '*', as: 'moduleImporter' }),
    function: dedent`
      function importModule(importPath, importFn) {
        if (typeof moduleImporter.importModule !== 'function') {
          throw new Error(${JSON.stringify(
            `The module importer ${moduleImporter} does not export an importModule function`
          )});
        }
        return moduleImporter.importModule(importPath, importFn);
      }
    `,
  };
}
