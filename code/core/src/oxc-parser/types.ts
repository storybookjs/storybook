/**
 * A single import edge extracted from a source file. `specifier` is the literal token the
 * source used (e.g. `./foo`, `lodash`, `@scope/pkg`). `kind` distinguishes the three edge
 * flavours the oxc-parser surfaces: static `import`/`export`, dynamic `import()`, and
 * CommonJS `require()`.
 */
export interface ImportEdge {
  specifier: string;
  kind: 'static' | 'dynamic' | 'require';
  /**
   * For static named imports (`import { Foo, Bar } from 'mod'`) the set of names as they
   * appear in the source module (i.e. before any `as` rename). `'default'` is included for
   * default imports (`import X from 'mod'`). `null` for side-effect imports, namespace
   * imports (`import * as ns`), dynamic imports, and `require()` calls.
   *
   * A Set rather than an array because duplicate names carry no extra information and the
   * downstream barrel-follower only ever iterates the unique names.
   *
   * Used by the change-detection barrel-follower to short-circuit through re-export barrels
   * and connect a story directly to the source files of the specific symbols it needs,
   * preventing unrelated stories from being marked as related when a single component in a
   * large barrel changes.
   */
  importedNames: Set<string> | null;
  /**
   * True when the edge comes from `export … from` alone: the module passes the bindings on
   * without importing them for its own code.
   */
  reExport?: true;
}

/**
 * A single re-export entry extracted from a module.
 * Maps the name visible to consumers to its origin inside the barrel.
 */
export interface ReExportEntry {
  /** The specifier of the module that provides the binding. */
  specifier: string;
  /** The name of the binding in the source module (`'default'` for default imports). */
  importedName: string;
}

/**
 * What a module exports and where each export comes from.
 * Named re-exports are keyed by their exported name.
 * Wildcard specifiers come from `export * from '...'` statements.
 */
export interface BarrelInfo {
  named: Map<string, ReExportEntry>;
  wildcards: string[];
  /**
   * The names the module exports from its own scope: an exported declaration, `export { x }`
   * without `from`, and `'default'` for `export default`. Type exports are included.
   */
  declared: Set<string>;
}

/** What one oxc parse of a file yields: its import edges and its exports. */
export interface ParsedModule {
  edges: ImportEdge[];
  /** `null` when this parse did not read the exports, such as for a file too large to parse. */
  barrel: BarrelInfo | null;
}
