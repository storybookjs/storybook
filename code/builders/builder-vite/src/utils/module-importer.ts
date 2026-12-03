import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';

import {
  ViteModuleImporterPathError,
  ViteModuleImportersNotArrayError,
} from 'storybook/internal/server-errors';
import type { Options } from 'storybook/internal/types';

import { genImport } from 'knitwork';
import { isAbsolute, normalize } from 'pathe';
import { dedent } from 'ts-dedent';

// A module listed twice keeps its last place, so the main config, which presets apply last, can move
// a framework's importer
export async function getModuleImporters(options: Options): Promise<string[]> {
  const moduleImporters = await options.presets.apply<unknown>(
    'internal_moduleImporters',
    [],
    options
  );
  if (!Array.isArray(moduleImporters)) {
    throw new ViteModuleImportersNotArrayError({ moduleImporters: inspect(moduleImporters) });
  }
  const specifiers = moduleImporters.map(toSpecifier);
  return specifiers.filter((specifier, index) => specifiers.lastIndexOf(specifier) === index);
}

function toSpecifier(moduleImporter: unknown): string {
  if (typeof moduleImporter !== 'string' || moduleImporter === '') {
    throw new ViteModuleImporterPathError({ moduleImporter: inspect(moduleImporter) });
  }
  if (moduleImporter.startsWith('file:')) {
    return normalize(fileURLToPath(moduleImporter));
  }
  if (isAbsolute(moduleImporter)) {
    return normalize(moduleImporter);
  }
  // The generated modules import the importer, so a relative path would resolve against them, and
  // a URL other than `file:` is not a module of the project
  if (moduleImporter.startsWith('.') || /^[a-z][a-z\d+.-]+:/i.test(moduleImporter)) {
    throw new ViteModuleImporterPathError({ moduleImporter: inspect(moduleImporter) });
  }
  return moduleImporter;
}

// The export is checked on use, so a module without `importModule` fails one import with an error
// Storybook shows, not the whole preview
export function genModuleImporterImports(moduleImporters: string[]): string {
  const imports = moduleImporters.map((specifier, index) =>
    genImport(specifier, { name: '*', as: `moduleImporter_${index}` })
  );
  return dedent`
    ${imports.join('\n')}

    function importModuleOf(moduleImporter, specifier) {
      if (typeof moduleImporter.importModule !== 'function') {
        throw new Error(\`The module importer \${specifier} does not export an importModule function\`);
      }
      return moduleImporter.importModule;
    }
  `;
}

// The last importer is the outermost, and every link is async so an importer can rely on a promise
export function genImportThroughModuleImporters(
  moduleImporters: string[],
  importPath: string,
  importFn: string
): string {
  const importModule = (index: number) =>
    `importModuleOf(moduleImporter_${index}, ${JSON.stringify(moduleImporters[index])})`;
  let next = importFn;
  for (let index = 0; index < moduleImporters.length - 1; index++) {
    next = `async (path) => ${importModule(index)}(path, ${next})`;
  }
  return `${importModule(moduleImporters.length - 1)}(${importPath}, ${next})`;
}
