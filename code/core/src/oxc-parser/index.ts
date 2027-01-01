import {
  parseSync as oxcRawParseSync,
  type Class,
  type Declaration,
  type Function,
  type VariableDeclaration,
} from 'oxc-parser';

import { collectBarrelInfo, oxcParse } from './parse.ts';
import type { BarrelInfo, ImportEdge, ParsedModule, ReExportEntry } from './types.ts';
import { disposeOxcParsePool, getOxcParsePool } from './worker-pool.ts';

export type { BarrelInfo, ImportEdge, ParsedModule, ReExportEntry } from './types.ts';

/**
 * Parses a file with oxc-parser, using the worker pool when available and falling back to
 * inline {@link oxcParse} otherwise. Returns the import edges and, from the same parse, the
 * re-exports.
 */
export async function parseModuleWithOxc(filePath: string, source: string): Promise<ParsedModule> {
  const pool = getOxcParsePool();
  if (!pool) {
    return oxcParse(filePath, source);
  }
  try {
    return await pool.parse(filePath, source);
  } catch {
    // Worker-level failure: fall back to inline so a single bad pool doesn't break the
    // whole build. The pool logs its own debug line; callers get the inline error if the
    // parse is genuinely malformed.
    return oxcParse(filePath, source);
  }
}

/**
 * Import edges of a file. Plugin parsers (Vue/Svelte) that use `ctx.parseScriptWithOxc`
 * route through here, so SFC script blocks get the same off-thread treatment as plain JS/TS
 * files.
 */
export async function parseWithOxc(filePath: string, source: string): Promise<ImportEdge[]> {
  return (await parseModuleWithOxc(filePath, source)).edges;
}

export { disposeOxcParsePool };

/**
 * Parses the exports of a module: its named re-exports, its wildcard re-export specifiers and
 * the names it exports from its own scope. Named re-exports are keyed by exported name;
 * wildcard specifiers come from `export * from '...'` and `export type * from '...'`
 * statements. Used by the barrel chain-follower so it can recurse through `export *` hops when
 * a requested name is not found as a direct named re-export, and stop at the module that
 * declares the name.
 *
 * Type re-exports (`export type { Foo } from '...'`) are intentionally included:
 * consumers may import type-shaped names without the `type` keyword, and those
 * names still need to be chain-followed to their source files so the barrel itself
 * is not added as a fallback dep (which would cause false-positive change signals).
 */
export async function parseBarrelInfo(filePath: string, source: string): Promise<BarrelInfo> {
  let parseResult: Awaited<ReturnType<typeof oxcRawParseSync>>;
  try {
    parseResult = oxcRawParseSync(filePath, source);
  } catch {
    return { named: new Map(), wildcards: [], declared: new Set() };
  }
  const moduleInfo = parseResult.module;
  if (!moduleInfo) {
    return { named: new Map(), wildcards: [], declared: new Set() };
  }
  return collectBarrelInfo(moduleInfo.staticExports);
}

/** Adds the binding name(s) introduced by a top-level declaration node to `names`. */
function collectDeclaredNames(
  node: VariableDeclaration | Class | Function | Declaration,
  names: Set<string>
): void {
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
    if (node.id?.name) {
      names.add(node.id.name);
    }
    return;
  }
  if (node.type === 'VariableDeclaration' && Array.isArray(node.declarations)) {
    for (const declarator of node.declarations) {
      const { id } = declarator;
      // Only simple identifier bindings are referenceable by name (skip destructuring patterns).
      if (id?.type === 'Identifier' && id.name) {
        names.add(id.name);
      }
    }
  }
}

/**
 * Names declared locally in this module — top-level `var`/`let`/`const`, function and class
 * declarations, including those introduced via `export <declaration>`. Imports and re-exports
 * (`export { X } from '...'`, `export * from '...'`) are excluded because their bindings live in
 * another module and are not referenceable identifiers here.
 *
 * Used by the Vue docgen plugin to decide whether a generated `.__docgenInfo` assignment can
 * safely target a name without producing a reference to an undefined binding.
 */
export async function parseLocalBindings(filePath: string, source: string): Promise<Set<string>> {
  let parseResult: Awaited<ReturnType<typeof oxcRawParseSync>>;
  try {
    parseResult = oxcRawParseSync(filePath, source);
  } catch {
    return new Set();
  }
  const body = parseResult.program?.body;
  if (!Array.isArray(body)) {
    return new Set();
  }

  const names = new Set<string>();

  for (const statement of body) {
    const node = statement;
    if (
      node.type === 'VariableDeclaration' ||
      node.type === 'FunctionDeclaration' ||
      node.type === 'ClassDeclaration'
    ) {
      collectDeclaredNames(node, names);
    } else if (node.type === 'ExportNamedDeclaration' && node.declaration && !node.source) {
      // `export const X` / `export function X` / `export class X` — a local declaration.
      // Specifier-only (`export { X }`) and re-exports (with a `source`) introduce no binding here.
      collectDeclaredNames(node.declaration, names);
    }
  }

  return names;
}

/**
 * Local names bound by static default imports, mapped to their module specifier. Type-only
 * imports are excluded because they introduce no runtime binding.
 *
 * @example
 *
 * ```ts
 * // import _sfc_main from './Tab.vue?vue&type=script&lang.ts';
 * await parseDefaultImports(id, src);
 * // Map { '_sfc_main' => './Tab.vue?vue&type=script&lang.ts' }
 * ```
 */
export async function parseDefaultImports(
  filePath: string,
  source: string
): Promise<Map<string, string>> {
  let parseResult: Awaited<ReturnType<typeof oxcRawParseSync>>;
  try {
    parseResult = oxcRawParseSync(filePath, source);
  } catch {
    return new Map();
  }
  const moduleInfo = parseResult.module;
  if (!moduleInfo) {
    return new Map();
  }

  const map = new Map<string, string>();

  for (const staticImport of moduleInfo.staticImports) {
    for (const entry of staticImport.entries) {
      if (entry.isType || entry.importName.kind !== 'Default') {
        continue;
      }
      map.set(entry.localName.value, staticImport.moduleRequest.value);
    }
  }

  return map;
}

export async function parseReExports(
  filePath: string,
  source: string
): Promise<Map<string, ReExportEntry>> {
  let parseResult: Awaited<ReturnType<typeof oxcRawParseSync>>;
  try {
    parseResult = oxcRawParseSync(filePath, source);
  } catch {
    return new Map();
  }
  const moduleInfo = parseResult.module;
  if (!moduleInfo) {
    return new Map();
  }

  const map = new Map<string, ReExportEntry>();

  for (const staticExport of moduleInfo.staticExports) {
    for (const entry of staticExport.entries) {
      if (entry.isType || !entry.moduleRequest) {
        continue;
      }
      // export * from '...' has no exportName (kind === 'None') — skip wildcards.
      if (entry.exportName.kind === 'None') {
        continue;
      }
      const exportedName = entry.exportName.name;
      if (!exportedName) {
        continue;
      }
      const specifier = entry.moduleRequest.value;
      if (entry.importName.kind !== 'Name' || !entry.importName.name) {
        continue; // All / AllButDefault wildcards — skip
      }
      const importedName = entry.importName.name;
      map.set(exportedName, { specifier, importedName });
    }
  }

  return map;
}
