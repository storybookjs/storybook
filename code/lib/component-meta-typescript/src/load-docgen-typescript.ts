import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

import {
  type TypeScriptDocgenApi,
  type TypeScriptPackageForDocgen,
  type TypeScriptSpecifierForDocgen,
  getTypeScriptDocgenApi,
  isModuleNotFoundError,
  isTypeScriptUsableForDocgen,
  readTypeScriptPackageForDocgen,
} from 'storybook/internal/common';
import {
  TypeScriptMissingForDocgenError,
  TypeScriptWithoutCompilerApiError,
} from 'storybook/internal/server-errors';

import { dirname, join } from 'pathe';
import type ts from 'typescript';

import type { NativeTypeScriptModules } from './native/native-typescript.ts';

export type LoadedDocgenTypeScript =
  | { api: 'compiler'; typescript: typeof ts }
  | { api: 'native'; typescript: NativeTypeScriptModules };

const DOCGEN_APIS: readonly TypeScriptDocgenApi[] = ['compiler', 'native'];

export type ImportTypeScriptEntry = (subpath: string) => Promise<unknown>;

const NATIVE_ENTRY_POINTS = { sync: './sync', ast: './ast', factory: './ast/factory' } as const;

export async function loadNativeTypeScriptModules(
  importEntry: ImportTypeScriptEntry,
  packageDir: string
): Promise<NativeTypeScriptModules> {
  const [sync, ast, factory] = await Promise.all(
    Object.values(NATIVE_ENTRY_POINTS).map((subpath) => importEntry(subpath))
  );
  return { sync, ast, factory, packageDir } as NativeTypeScriptModules;
}

const typeScriptPackageDir = () =>
  dirname(createRequire(import.meta.url).resolve('typescript/package.json'));

export async function loadTypeScriptForDocgen(
  importEntry: ImportTypeScriptEntry,
  specifier?: string,
  packageDir: () => string = typeScriptPackageDir
): Promise<LoadedDocgenTypeScript> {
  let typescript: typeof ts & { typescriptVersion?: string };
  try {
    const imported = (await importEntry('.')) as typeof ts & {
      default?: typeof ts;
      typescriptVersion?: string;
    };
    typescript = imported.default ?? imported;
  } catch (cause) {
    if (isModuleNotFoundError(cause)) {
      throw new TypeScriptMissingForDocgenError({ cause, apis: DOCGEN_APIS });
    }
    throw cause;
  }
  // tsrs numbers its releases apart from the TypeScript version it ports, which decides the API.
  const version = typescript.typescriptVersion ?? typescript.version;
  if (!isTypeScriptUsableForDocgen(version, DOCGEN_APIS)) {
    throw new TypeScriptWithoutCompilerApiError({ version, apis: DOCGEN_APIS, specifier });
  }
  return getTypeScriptDocgenApi(version) === 'native'
    ? { api: 'native', typescript: await loadNativeTypeScriptModules(importEntry, packageDir()) }
    : { api: 'compiler', typescript };
}

// typescript's `exports` entries are paths, and tsrs's are `{ "default": path }`.
const exportTarget = (entry: unknown): unknown =>
  entry && typeof entry === 'object' ? (entry as { default?: unknown }).default : entry;

// A path is not a package specifier, so Node would not apply the package's `exports` to
// `<path>/sync`; the entry points are read from its package.json instead, for every specifier.
const importPackageEntry = (
  { version, packageDir, main, exports }: TypeScriptPackageForDocgen,
  subpath: string
): Promise<unknown> => {
  const entry = exports
    ? exportTarget(exports[subpath])
    : subpath === '.'
      ? (main ?? 'index.js')
      : undefined;
  if (typeof entry !== 'string') {
    throw new Error(
      `TypeScript ${version} at ${packageDir} has no "${subpath}" entry point that Storybook can import`
    );
  }
  return import(pathToFileURL(join(packageDir, entry)).href);
};

export function loadDocgenTypeScript(
  typeScriptSpecifier?: TypeScriptSpecifierForDocgen
): Promise<LoadedDocgenTypeScript> {
  if (typeScriptSpecifier) {
    const typeScriptPackage = readTypeScriptPackageForDocgen(typeScriptSpecifier, DOCGEN_APIS);
    return loadTypeScriptForDocgen(
      (subpath) => importPackageEntry(typeScriptPackage, subpath),
      typeScriptSpecifier.specifier,
      () => typeScriptPackage.packageDir
    );
  }
  return loadTypeScriptForDocgen((subpath) => import(`typescript${subpath.slice(1)}`));
}
