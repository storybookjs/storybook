import type { E, Node } from '../../csf-tools/estree/ast.ts';
import { patternIdentifiers } from '../../csf-tools/estree/scope.ts';
import { parseReferenceModule } from '../../csf-tools/story-shape/reference-context.ts';
import type { ReferenceModule } from '../../csf-tools/story-shape/resolve-members.ts';
import { batchLocal } from './batch.ts';
import type { ModuleResolver } from './module-resolver.ts';

/** Where a module export comes from, after its re-exports are followed. */
export type ExportOrigin =
  /** A module namespace, as after `export * as UI from './ui'`. */
  | { kind: 'namespace'; importId: string; importer: string; path: string | undefined }
  /**
   * A binding that `filePath` declares under `localName` and exports as `exportName`. An anonymous
   * default export, or an export that the reader says the file owns, has the local name of the
   * export.
   */
  | { kind: 'declaration'; filePath: string; exportName: string; localName: string }
  /** The module, and every module it forwards to, was read and has no such export. */
  | { kind: 'missing' };

/** How `followExport` reads the modules it walks. */
export interface ExportReader {
  resolver: ModuleResolver;
  /** The JS a file exposes. The default parses the file as JS or TS. */
  readModule?: (filePath: string) => ReferenceModule | undefined;
  /** Whether a file owns an export that its JS does not write, as a `.svelte` file owns `default`. */
  ownsExport?: (filePath: string, exportName: string) => boolean;
  /**
   * The names the JS of a module exports, through `export *` too, or `undefined` when the module may
   * export more than can be listed. With it, `followExport` skips the modules an `export *` forwards
   * that do not export the name. See {@link createExportIndex}.
   */
  exportNames?: (filePath: string) => ReadonlySet<string> | undefined;
}

/**
 * A reader that reads each module once and remembers the names each exports. `reader` alone reads
 * every module that a barrel forwards before the one that has the export, again for every export
 * followed. With the index an export goes past the modules that were read already, straight to the
 * one that has it, so the exports followed through a barrel read each module once between them.
 *
 * The first export followed reads the modules on the way to it and no others, as `reader` alone
 * does: a module is listed once it was read.
 *
 * It never reads a file a second time, so it is for work that sees the files as they are at one
 * moment, such as the stories extracted in one batch. {@link exportIndexOf} gives the one of a batch.
 *
 * It lists the names that the JS of a module writes. A name that a file owns without writing it
 * (`ownsExport`) is found in that file and in a module that forwards the file itself, but not
 * through a second `export *` above that. The files that own a name today own `default`, which
 * `export *` never forwards.
 */
export function createExportIndex(reader: ExportReader): ExportReader {
  const readModule = reader.readModule ?? parseReferenceModule;
  const modules = new Map<string, ReferenceModule | undefined>();
  const names = new Map<string, ReadonlySet<string> | undefined>();
  const resolutions = new Map<string, string | Error>();
  // The modules whose names are being listed. One that forwards to itself through others may
  // export more than is listed so far.
  const listing = new Set<string>();

  const listNames: ListNames = (filePath) => {
    if (!modules.has(filePath)) {
      return NOT_READ;
    }
    if (names.has(filePath)) {
      return names.get(filePath);
    }
    if (listing.has(filePath)) {
      return undefined;
    }
    listing.add(filePath);
    try {
      const listed = listExportNames(index, filePath, listNames);
      if (listed !== NOT_READ) {
        names.set(filePath, listed);
      }
      return listed;
    } finally {
      listing.delete(filePath);
    }
  };

  const index: ExportReader = {
    ...reader,
    // A barrel names the same modules for every export followed through it.
    resolver: {
      ...reader.resolver,
      resolveFileSync: (fromFile, specifier) => {
        const key = `${fromFile}\0${specifier}`;
        let resolution = resolutions.get(key);
        if (resolution === undefined) {
          try {
            resolution = reader.resolver.resolveFileSync(fromFile, specifier);
          } catch (error) {
            resolution = error instanceof Error ? error : new Error(String(error));
          }
          resolutions.set(key, resolution);
        }
        if (typeof resolution !== 'string') {
          throw resolution;
        }
        return resolution;
      },
    },
    readModule: (filePath) => {
      if (!modules.has(filePath)) {
        modules.set(filePath, readModule(filePath));
      }
      return modules.get(filePath);
    },
    exportNames: (filePath) => {
      const listed = listNames(filePath);
      return listed === NOT_READ ? undefined : listed;
    },
  };
  return index;
}

// A module that was not read yet. It is followed as without an index, which reads it.
const NOT_READ = Symbol('not read');
type ListNames = (filePath: string) => ReadonlySet<string> | undefined | typeof NOT_READ;

const indexOfBatch = batchLocal(createExportIndex);

/**
 * The {@link createExportIndex} of `reader` for the batch that the caller runs in, so that the
 * stories of one batch read the barrels they share once. Outside a batch it is an index of the
 * caller's own. Pass the same `reader` object on every call, as the batch finds the index by it.
 */
export function exportIndexOf(reader: ExportReader): ExportReader {
  // An index is its own index.
  return reader.exportNames ? reader : (indexOfBatch(reader) ?? createExportIndex(reader));
}

// The names the module at `filePath` exports, type-only ones too. `undefined` when the module, or
// one it forwards with `export *`, cannot be read, so it may export any name. `NOT_READ` when one
// it forwards was not read yet.
function listExportNames(
  reader: ExportReader,
  filePath: string,
  listNames: ListNames
): ReturnType<ListNames> {
  const body = (reader.readModule ?? parseReferenceModule)(filePath)?.editor.program.body;
  // A module with no ES export syntax, such as CommonJS, may still export a name.
  if (!body?.some((statement) => statement.type.startsWith('Export'))) {
    return undefined;
  }
  const names = new Set<string>();
  for (const statement of body) {
    if (statement.type === 'ExportDefaultDeclaration') {
      names.add('default');
    } else if (statement.type === 'ExportNamedDeclaration') {
      statement.specifiers.forEach((specifier) => names.add(moduleExportName(specifier.exported)));
      declaredNames(statement.declaration).forEach((name) => names.add(name));
    } else if (statement.type === 'ExportAllDeclaration' && statement.exported) {
      names.add(moduleExportName(statement.exported));
    } else if (statement.type === 'ExportAllDeclaration') {
      const target = resolveFileOrUndefined(reader.resolver, filePath, statement.source.value);
      const forwarded = target ? listNames(target) : undefined;
      if (forwarded === undefined || forwarded === NOT_READ) {
        return forwarded;
      }
      // `export *` forwards every name but `default`.
      forwarded.forEach((name) => name !== 'default' && names.add(name));
    }
  }
  return names;
}

/**
 * Follows the export `exportName` of the module at `filePath` through re-exports and imports, as a
 * barrel writes them, to the namespace or declaration it comes from. `undefined` when a module on
 * the way cannot be resolved or read, so whether the export exists is not known.
 */
export function followExport(
  reader: ExportReader,
  filePath: string,
  exportName: string,
  seen = new Set<string>()
): ExportOrigin | undefined {
  if (reader.ownsExport?.(filePath, exportName)) {
    return { kind: 'declaration', filePath, exportName, localName: exportName };
  }
  // Two barrels can re-export each other with `export *`, which would never end. A name that leads
  // back to itself declares nothing.
  const key = `${filePath}#${exportName}`;
  if (seen.has(key)) {
    return { kind: 'missing' };
  }
  seen.add(key);

  const module = (reader.readModule ?? parseReferenceModule)(filePath);
  if (!module) {
    return undefined;
  }
  const forward = (specifier: string, name: string) => {
    const target = resolveFileOrUndefined(reader.resolver, filePath, specifier);
    return target ? followExport(reader, target, name, seen) : undefined;
  };

  // A module with no ES export syntax, such as CommonJS, may still export the name.
  if (!module.editor.program.body.some((statement) => statement.type.startsWith('Export'))) {
    return undefined;
  }

  // An explicit export wins over `export *` wherever it is written, so the stars are tried last.
  const stars: string[] = [];
  for (const statement of module.editor.program.body) {
    if (statement.type === 'ExportAllDeclaration' && statement.exportKind !== 'type') {
      const specifier = statement.source.value;
      if (!statement.exported) {
        stars.push(specifier);
      } else if (moduleExportName(statement.exported) === exportName) {
        return {
          kind: 'namespace',
          importId: specifier,
          importer: filePath,
          path: resolveFileOrUndefined(reader.resolver, filePath, specifier),
        };
      }
      continue;
    }

    if (statement.type === 'ExportDefaultDeclaration' && exportName === 'default') {
      return statement.declaration.type === 'Identifier'
        ? followBinding(reader, module, statement.declaration.name, seen, exportName)
        : { kind: 'declaration', filePath, exportName, localName: exportName };
    }

    if (
      statement.type !== 'ExportNamedDeclaration' ||
      (statement.exportKind === 'type' && !isAmbientValue(statement.declaration))
    ) {
      continue;
    }
    // A declared export also shadows any `export *` of the same name.
    if (statement.declaration && declares(statement.declaration, exportName)) {
      return { kind: 'declaration', filePath, exportName, localName: exportName };
    }
    const specifier = statement.specifiers.find(
      (candidate) =>
        candidate.exportKind !== 'type' && moduleExportName(candidate.exported) === exportName
    );
    if (!specifier) {
      continue;
    }
    const localName = moduleExportName(specifier.local);
    return statement.source
      ? forward(statement.source.value, localName)
      : followBinding(reader, module, localName, seen, exportName);
  }

  // `export *` forwards every name but `default`.
  if (exportName === 'default') {
    return { kind: 'missing' };
  }
  let unknown = false;
  for (const specifier of stars) {
    const target = resolveFileOrUndefined(reader.resolver, filePath, specifier);
    // A module that lists its names without this one is known not to export it.
    if (
      target &&
      !reader.ownsExport?.(target, exportName) &&
      reader.exportNames?.(target)?.has(exportName) === false
    ) {
      continue;
    }
    const found = target ? followExport(reader, target, exportName, seen) : undefined;
    if (found === undefined) {
      unknown = true;
    } else if (found.kind !== 'missing') {
      return found;
    }
  }
  return unknown ? undefined : { kind: 'missing' };
}

/**
 * Follows the name `localName` binds in `module` to the namespace or declaration it comes from, as
 * `followExport` follows an export. `exportName` is the name `module` exports the binding under,
 * when it does.
 */
export function followBinding(
  reader: ExportReader,
  module: ReferenceModule,
  localName: string,
  seen = new Set<string>(),
  exportName = localName
): ExportOrigin | undefined {
  const binding = findImport(module.editor.program, localName);
  switch (binding.kind) {
    case 'namespace':
      return {
        kind: 'namespace',
        importId: binding.importId,
        importer: module.filePath,
        path: resolveFileOrUndefined(reader.resolver, module.filePath, binding.importId),
      };
    case 'import': {
      const target = resolveFileOrUndefined(reader.resolver, module.filePath, binding.importId);
      return target ? followExport(reader, target, binding.exportName, seen) : undefined;
    }
    case 'local':
      return { kind: 'declaration', filePath: module.filePath, exportName, localName };
    case 'unsupported':
      return undefined;
    default: {
      const unhandled: never = binding;
      throw new Error(`Unhandled binding ${JSON.stringify(unhandled)}`);
    }
  }
}

export function resolveFileOrUndefined(
  resolver: ModuleResolver,
  fromFile: string,
  specifier: string
): string | undefined {
  try {
    return resolver.resolveFileSync(fromFile, specifier);
  } catch {
    return undefined;
  }
}

export type ImportBinding =
  | { kind: 'import'; importId: string; exportName: string }
  | { kind: 'namespace'; importId: string }
  | { kind: 'local' }
  | { kind: 'unsupported' };

export function findImport(program: E.Program, localName: string): ImportBinding {
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') {
      continue;
    }

    for (const specifier of statement.specifiers) {
      if (specifier.local.name !== localName) {
        continue;
      }

      // A type-only import binds nothing documentable, but the name is still imported rather than
      // declared here.
      if (statement.importKind === 'type') {
        return { kind: 'unsupported' };
      }

      const importId = statement.source.value;
      if (specifier.type === 'ImportNamespaceSpecifier') {
        return { kind: 'namespace', importId };
      }
      if (specifier.type === 'ImportDefaultSpecifier') {
        return { kind: 'import', importId, exportName: 'default' };
      }
      if (specifier.importKind === 'type') {
        return { kind: 'unsupported' };
      }
      return {
        kind: 'import',
        importId,
        exportName: moduleExportName(specifier.imported),
      };
    }
  }

  return { kind: 'local' };
}

// `export declare const`, as a declaration file writes a value: a type-only export to a parser, but
// the declaration of the value to whoever reads its docs.
function isAmbientValue(declaration: Node | null | undefined): boolean {
  return (
    !!declaration &&
    'declare' in declaration &&
    declaration.declare === true &&
    ['VariableDeclaration', 'ClassDeclaration', 'TSDeclareFunction'].includes(declaration.type)
  );
}

// The names a declaration binds.
function declaredNames(declaration: Node | null | undefined): string[] {
  if (declaration?.type === 'VariableDeclaration') {
    // A destructuring pattern can bind a name anywhere inside it.
    return declaration.declarations.flatMap((declarator) =>
      patternIdentifiers(declarator.id).map((identifier) => identifier.name)
    );
  }
  // Functions, classes, enums and TS namespaces name themselves in `id`.
  return declaration && 'id' in declaration && declaration.id?.type === 'Identifier'
    ? [declaration.id.name]
    : [];
}

export const declares = (declaration: Node, name: string): boolean =>
  declaredNames(declaration).includes(name);

// A specifier can write the name as a string, as in `export { a as 'b' }`.
export function moduleExportName(node: E.ModuleExportName): string {
  return node.type === 'Identifier' ? node.name : (node as E.StringLiteral).value;
}
