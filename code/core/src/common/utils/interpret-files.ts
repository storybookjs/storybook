import { existsSync } from 'node:fs';
import { extname } from 'node:path';

import { storybookConfigExtensions } from '../../shared/constants/extensions.ts';
import {
  type ModuleResolver,
  createModuleResolver,
  defaultResolveConditionNames,
} from './module-resolver.ts';

const typescriptFallbackExtensions: Record<string, string[]> = {
  '.js': ['.ts', '.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
  '.jsx': ['.tsx'],
};

export const supportedExtensions = storybookConfigExtensions;

export function getInterpretedFile(pathToFile: string) {
  return supportedExtensions
    .map((ext) => (pathToFile.endsWith(ext) ? pathToFile : `${pathToFile}${ext}`))
    .find((candidate) => existsSync(candidate));
}

const createImportResolver = (conditions: string[]) =>
  createModuleResolver({
    extensions: [...supportedExtensions],
    mainFields: ['module', 'main'],
    conditionNames: [...conditions, ...defaultResolveConditionNames],
  });

// One resolver per set of conditions: a resolver caches its module resolutions.
const importResolvers = new Map<string, ModuleResolver>([['', createImportResolver([])]]);

const importResolverFor = (conditions: string[]) => {
  const key = conditions.join('\0');
  let resolver = importResolvers.get(key);
  if (!resolver) {
    resolver = createImportResolver(conditions);
    importResolvers.set(key, resolver);
  }
  return resolver;
};

export interface ResolveImportOptions {
  basedir: string;
  /** Conditions to match in `exports` and `imports` before the default ones. */
  conditions?: string[];
}

export function resolveImport(id: string, options: ResolveImportOptions): string {
  try {
    return resolveSync(id, options);
  } catch (error) {
    const ext = extname(id);

    // if we try to import a JavaScript file it might be that we are actually pointing to
    // a TypeScript file. This can happen in ES modules as TypeScript requires to import other
    // TypeScript files with .js extensions
    // https://www.typescriptlang.org/docs/handbook/esm-node.html#type-in-packagejson-and-new-extensions
    const fallbackExtensions = typescriptFallbackExtensions[ext];

    if (!fallbackExtensions) {
      throw error;
    }

    let fallbackError: unknown = error;
    const baseId = id.slice(0, -ext.length);

    for (const fallbackExtension of fallbackExtensions) {
      try {
        return resolveSync(`${baseId}${fallbackExtension}`, options);
      } catch (err) {
        fallbackError = err;
      }
    }

    throw fallbackError;
  }
}

function resolveSync(id: string, { basedir, conditions = [] }: ResolveImportOptions): string {
  return importResolverFor(conditions).resolveSync(basedir, id);
}
