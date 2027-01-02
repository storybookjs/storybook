import {
  isExportStory,
  isValidPreviewPath,
  storyNameFromExport,
  toId,
  toTestId,
} from 'storybook/internal/csf/csf-utils';
import { logger } from 'storybook/internal/node-logger';
import type {
  ComponentAnnotations,
  IndexInput,
  IndexInputStats,
  IndexedCSFFile,
  StoryAnnotations,
} from 'storybook/internal/types';

import { dedent } from 'ts-dedent';

import { Tag } from '../shared/constants/tags.ts';
import * as effects from '../common/utils/effects.ts';
import type { PrintResultType } from './PrintResultType.ts';
import {
  type CsfMutationDiagnostic,
  type CsfMutationResult,
  type CsfObject,
  type CsfObjectLookup,
  type CsfObjectOptions,
} from './CsfObject.ts';
import { discoverCsfObjects, discoverStory } from './CsfObjectDiscovery.ts';
import {
  type E,
  EstreeParseError,
  type Node,
  type SourceLocation,
  type Span,
  children,
  staticKey,
  isFunction,
  isIdentifier,
  isRegExpLiteral,
  isStringLiteral,
  locationOf,
  outerSpan,
  unwrapExpression,
  isCanonicalCsf2BindCall,
  withoutTypeCalls,
  isCsfFactoryCall,
  csfFactoryReceiver,
  type CsfFactoryCall,
} from './estree/ast.ts';
import {
  type GeneratedMap,
  type InputSourceMap,
  SourceEditor,
  appendStatement,
  insertStatementAfter,
} from './estree/editor.ts';
import { type ImportBindings, removeImport, setImport } from './estree/imports.ts';
import { constantInit, generateUid, isDeclared } from './estree/scope.ts';
import { findVarInitialization } from './findVarInitialization.ts';

type CsfMutationState = {
  diagnostics: CsfMutationDiagnostic[];
  changed: boolean;
};

const mutationStates = new WeakMap<CsfFile, CsfMutationState>();
const builtInTags = new Set<string>(Object.values(Tag));

export { isCanonicalCsf2BindCall, withoutTypeCalls, isCsfFactoryCall, csfFactoryReceiver };

function parseIncludeExclude(prop: Node) {
  if (prop.type === 'ArrayExpression') {
    return prop.elements.map((e) => {
      if (isStringLiteral(e)) {
        return e.value;
      }
      throw new Error(`Expected string literal: ${e}`);
    });
  }

  if (isStringLiteral(prop)) {
    return new RegExp(prop.value);
  }

  if (isRegExpLiteral(prop)) {
    return new RegExp(prop.regex.pattern, prop.regex.flags);
  }

  throw new Error(`Unknown include/exclude: ${prop}`);
}

function parseTags(prop: Node | null | undefined) {
  if (prop?.type !== 'ArrayExpression') {
    throw new Error('CSF: Expected tags array');
  }

  return prop.elements.map((e) => {
    if (isStringLiteral(e)) {
      return e.value;
    }
    throw new Error(`CSF: Expected tag to be string literal`);
  }) as Tag[];
}

function resolveTags(tags: Node, program: E.Program) {
  return parseTags(tags.type === 'Identifier' ? findVarInitialization(tags.name, program) : tags);
}

// Follow local variables, function declarations and TS wrappers to the value an expression names.
function resolveLocalValue(
  node: Node | null | undefined,
  program: E.Program,
  seen = new Set<string>()
): Node | null {
  const value = node ? unwrapExpression(node) : null;
  if (!value) {
    return null;
  }
  if (value.type !== 'Identifier') {
    return value;
  }
  if (seen.has(value.name)) {
    return null;
  }
  const nextSeen = new Set(seen);
  nextSeen.add(value.name);
  const variable = findVarInitialization(value.name, program);
  if (variable) {
    return resolveLocalValue(variable, program, nextSeen);
  }
  for (const statement of program.body) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'FunctionDeclaration' && declaration.id?.name === value.name) {
      return resolveLocalValue(declaration, program, nextSeen);
    }
  }
  return null;
}

type TagResolution = { tags: Tag[]; unresolved?: Node };

// Reads the string literals of a tag array and keeps the ones it can read when an element or spread
// cannot be resolved statically.
function readTagList(tags: Node, program: E.Program, seen = new Set<Node>()): TagResolution {
  const array = resolveLocalValue(tags, program);
  if (array?.type !== 'ArrayExpression' || seen.has(array)) {
    return { tags: [], unresolved: tags };
  }
  const nextSeen = new Set(seen);
  nextSeen.add(array);
  const resolved: Tag[] = [];
  let unresolved: Node | undefined;
  for (const element of array.elements) {
    if (!element) {
      unresolved ??= tags;
      continue;
    }
    if (element.type === 'SpreadElement') {
      const spread = readTagList(element.argument, program, nextSeen);
      resolved.push(...spread.tags);
      unresolved ??= spread.unresolved;
      continue;
    }
    const value = resolveLocalValue(element, program);
    if (isStringLiteral(value)) {
      resolved.push(value.value as Tag);
    } else {
      unresolved ??= element;
    }
  }
  return unresolved ? { tags: resolved, unresolved } : { tags: resolved };
}

// The tags a `Story.extend()` call inherits from its chain of parent stories, and whether one of
// them has a play function. A `meta.story()` call inherits nothing.
function extendedStoryTags(
  call: CsfFactoryCall,
  program: E.Program,
  visited = new Set<string>()
): { tags: Tag[]; play: boolean; unresolved?: Node } {
  if (call.callee.property.name !== 'extend') {
    return { tags: [], play: false };
  }
  // Follow `const Alias = Story` to the story
  const receiver = csfFactoryReceiver(call);
  let parentName = receiver.name;
  let parent: Node | null = null;
  while (!visited.has(parentName)) {
    visited.add(parentName);
    const init = findVarInitialization(parentName, program);
    parent = init && unwrapExpression(init);
    if (parent?.type !== 'Identifier') {
      break;
    }
    parentName = parent.name;
  }
  if (!isCsfFactoryCall(parent)) {
    return { tags: [], play: false, unresolved: receiver };
  }
  const inherited = extendedStoryTags(parent, program, visited);
  const configNode = parent.arguments[0];
  const config = configNode && resolveLocalValue(configNode, program);
  if (!configNode) {
    return inherited;
  }
  if (isFunction(config)) {
    return inherited;
  }
  if (config?.type !== 'ObjectExpression') {
    return { ...inherited, unresolved: inherited.unresolved ?? configNode };
  }
  const annotations = config.properties;
  const tags = annotations.find(
    (property): property is E.ObjectProperty =>
      property.type === 'Property' && staticKey(property) === 'tags' && !property.method
  );
  const tagsResolved = tags ? readTagList(tags.value, program) : { tags: [] };
  const unresolved =
    inherited.unresolved ??
    tagsResolved.unresolved ??
    (annotations.some((property) => property.type === 'SpreadElement') ? configNode : undefined);
  return {
    tags: [...inherited.tags, ...tagsResolved.tags],
    play:
      inherited.play ||
      annotations.some(
        (property) => property.type === 'Property' && staticKey(property) === 'play'
      ),
    ...(unresolved ? { unresolved } : {}),
  };
}

function parseTestTags(optionsNode: Node | null | undefined, program: E.Program): TagResolution {
  if (!optionsNode) {
    return { tags: [] };
  }
  const options = resolveLocalValue(optionsNode, program);
  if (options?.type !== 'ObjectExpression') {
    return { tags: [], unresolved: optionsNode };
  }
  const tagsProp = options.properties.find(
    (property): property is E.ObjectProperty =>
      property.type === 'Property' && staticKey(property) === 'tags' && !property.method
  );
  const hasSpread = options.properties.some((property) => property.type === 'SpreadElement');
  if (!tagsProp) {
    return hasSpread ? { tags: [], unresolved: optionsNode } : { tags: [] };
  }
  const resolved = readTagList(tagsProp.value, program);
  const unresolved = resolved.unresolved ?? (hasSpread ? optionsNode : undefined);
  return unresolved ? { tags: resolved.tags, unresolved } : { tags: resolved.tags };
}

/** Anything an error can point at: a node with a location, or nothing. */
export type Located = { loc?: SourceLocation | null } | null | undefined;

const formatLocation = (node: Located, fileName?: string) => {
  let loc = '';
  if (node?.loc) {
    const { line, column } = node.loc.start;
    loc = `(line ${line}, col ${column})`;
  }
  return `${fileName || ''} ${loc}`.trim();
};

export const isModuleMock = (importPath: string) => MODULE_MOCK_REGEX.test(importPath);

const isArgsStory = (init: Node, isTopLevel: boolean, csf: CsfFile) => {
  let storyFn: Node | null = init;
  // export const Foo = Bar.bind({})
  if (isTopLevel && isCanonicalCsf2BindCall(init)) {
    const boundIdentifier = init.callee.object.name;
    const template = findVarInitialization(boundIdentifier, csf.program);
    if (template) {
      csf._templates[boundIdentifier] = template;
      storyFn = template;
    }
  }
  if (storyFn?.type === 'ArrowFunctionExpression' || storyFn?.type === 'FunctionDeclaration') {
    return storyFn.params.length > 0;
  }
  return false;
};

const parseExportsOrder = (init: Node | null) => {
  if (init?.type === 'ArrayExpression') {
    return init.elements.map((item) => {
      if (isStringLiteral(item)) {
        return item.value;
      }
      throw new Error(`Expected string literal named export: ${item}`);
    });
  }
  throw new Error(`Expected array of string literals: ${init}`);
};

const sortExports = (exportByName: Record<string, any>, order: string[]) => {
  return order.reduce(
    (acc, name) => {
      const namedExport = exportByName[name];

      if (namedExport) {
        acc[name] = namedExport;
      }
      return acc;
    },
    {} as Record<string, any>
  );
};

const hasMount = (play: Node | undefined) => {
  if (
    play?.type === 'ArrowFunctionExpression' ||
    play?.type === 'FunctionDeclaration' ||
    // Object methods are stored as their function expression.
    play?.type === 'FunctionExpression'
  ) {
    const [arg] = play.params;
    if (arg?.type === 'ObjectPattern') {
      return arg.properties.some((prop) => prop.type === 'Property' && staticKey(prop) === 'mount');
    }
  }
  return false;
};

const MODULE_MOCK_REGEX = /^[.\/#].*\.mock($|\.[^.]*$)/i;

export interface CsfOptions {
  fileName?: string;
  makeTitle: (userTitle: string) => string;
  /**
   * If an inline meta is detected e.g. `export default { title: 'foo' }` it will be transformed
   * into a constant format e.g. `const _meta = { title: 'foo' }; export default _meta;`
   */
  transformInlineMeta?: boolean;
}

export class NoMetaError extends Error {
  constructor(message: string, ast: Located, fileName?: string) {
    const msg = message.trim();
    super(dedent`
      CSF: ${msg} ${formatLocation(ast, fileName)}

      More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export
    `);
    this.name = this.constructor.name;
  }
}

export class MultipleMetaError extends Error {
  constructor(message: string, ast: Located, fileName?: string) {
    super(dedent`
      CSF: ${message} ${formatLocation(ast, fileName)}

      More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export
    `);
    this.name = this.constructor.name;
  }
}

export class MixedFactoryError extends Error {
  constructor(message: string, ast: Located, fileName?: string) {
    super(dedent`
      CSF: ${message} ${formatLocation(ast, fileName)}

      More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export
    `);
    this.name = this.constructor.name;
  }
}

export class BadMetaError extends Error {
  constructor(message: string, ast: Located, fileName?: string) {
    super(dedent`
      CSF: ${message} ${formatLocation(ast, fileName)}

      More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export
    `);
    this.name = this.constructor.name;
  }
}

export interface StaticMeta extends Pick<
  ComponentAnnotations,
  'id' | 'title' | 'includeStories' | 'excludeStories' | 'tags'
> {
  component?: string;
}

export interface StaticStory extends Pick<StoryAnnotations, 'name' | 'parameters' | 'tags'> {
  /** The name the story is exported as: `B` for `export { A as B }`. */
  exportName: string;
  id: string;
  localName?: string;
  /** Whether the story is a CSF factory call, such as `meta.story({})` or `Primary.extend({})`. */
  factory: boolean;
  __stats: IndexInputStats;
}

export interface StoryTest {
  node: Node;
  function: Node;
  name: string;
  id: string;
  tags: string[];
  parent: { node: Node | undefined };
}

/** The import a meta's `component` refers to: `imported` is `'default'` for a default import. */
export interface CsfComponentImport {
  source: string;
  imported: string;
  local: string;
}

export class CsfFile {
  /**
   * Edit the file's source directly, for edits `objects()` has no path for. A commit parses and
   * indexes the file again, so nodes read before it are stale.
   */
  editor: SourceEditor;

  _options: CsfOptions;

  _rawComponentPath?: string;

  _componentImportSpecifier?: E.ImportSpecifier | E.ImportDefaultSpecifier;

  _meta?: StaticMeta;

  _stories: Record<string, StaticStory> = {};

  _metaAnnotations: Record<string, Node> = {};

  _storyExports: Record<string, E.VariableDeclarator | E.Function> = {};

  // The `export` statement of each story (the declaration for `export { X as Y }`).
  _storyStatements: Record<string, E.ExportNamedDeclaration | Node> = {};

  _metaStatement: Node | undefined;

  _metaNode: E.ObjectExpression | undefined;

  _metaVariableName: string | undefined;

  _metaIsFactory: boolean | undefined;

  _metaFactoryCall: E.CallExpression | undefined;

  /**
   * True when the CSF factory configuration could not be resolved to an object literal in this
   * file, so `_metaNode` is a stand-in that is not part of the AST. Writes to it are discarded.
   */
  _metaNodeIsSynthetic: boolean | undefined;

  _storyAnnotations: Record<string, Record<string, Node>> = {};

  _storyFactoryCalls: Record<string, CsfFactoryCall> = {};

  // Parent-chain nodes whose tags could not be read statically, by story export name.
  _unresolvedStoryTags: Record<string, Node> = {};

  _templates: Record<string, Node> = {};

  _namedExportsOrder?: string[];

  imports: string[];

  _tests: StoryTest[] = [];

  // Why the last commit left the index empty: its code is valid JS the CSF indexer rejects.
  _indexError: unknown;

  constructor(code: string, options: CsfOptions) {
    this.editor = new SourceEditor(code, options.fileName, () => this._reindex());
    this._options = options;
    this.imports = [];
    mutationStates.set(this, { diagnostics: [], changed: false });
  }

  /** Read the program of the current parse. */
  get program(): E.Program {
    return this.editor.program;
  }

  /** @deprecated Use `editor`. */
  get _editor(): SourceEditor {
    return this.editor;
  }

  /** @deprecated Use `program`. */
  get _program(): E.Program {
    return this.program;
  }

  get _code(): string {
    return this.editor.code;
  }

  _loc(node: Span | undefined): Located {
    return node ? { loc: locationOf(this.editor.code, node.start, node.end) } : undefined;
  }

  /**
   * Read diagnostics from object discovery and mutations. Check them before writing
   * because a file can contain both successful edits and unsupported targets.
   *
   * @example
   * ```ts
   * const [story] = csf.objects({ meta: false });
   * story.set(['args', 'old'], 1);
   * story.set(['args', 'current'], 2);
   * story.rename(['args', 'old'], 'current');
   * csf.mutationDiagnostics.map(({ code }) => code); // ['occupied-destination']
   * ```
   */
  get mutationDiagnostics(): readonly CsfMutationDiagnostic[] {
    return [...mutationStates.get(this)!.diagnostics];
  }

  /**
   * Report whether a mutation has changed this story file.
   *
   * @example
   * ```ts
   * csf.changed; // false, before any edits
   * const [story] = csf.objects({ meta: false });
   * story.set(['args', 'disabled'], true);
   * csf.changed; // true
   * ```
   */
  get changed() {
    return mutationStates.get(this)!.changed;
  }

  /**
   * Discover editors for the meta and stories; a story's CSF2 annotation assignments are its fields.
   * A story whose value it cannot read, such as `export const A = makeStory()`, gets an editor that
   * reads nothing, removes a field its value does not show as a no-op, and refuses any other edit.
   * Other unsupported targets are skipped and reported in `mutationDiagnostics`.
   *
   * @example
   * ```ts
   * const csf = loadCsf('export default {}; export const Primary = {};', {
   *   makeTitle: () => 'Example',
   * }).parse();
   * const [story] = csf.objects({ meta: false });
   * story.set(['args', 'disabled'], true);
   * story.getValue(['args']); // { disabled: true }
   * csf.changed; // true
   * ```
   */
  objects(options: CsfObjectOptions = {}): readonly CsfObject[] {
    const state = mutationStates.get(this)!;
    return discoverCsfObjects(
      this,
      options,
      (diagnostic) => state.diagnostics.push(diagnostic),
      () => this._markChanged()
    );
  }

  /**
   * Find the editor of the story exported as `exportName`, as `objects()` would give it, or the
   * diagnostic that says why it has none, which is added to `mutationDiagnostics` as well. Unlike
   * `objects()`, it refuses a story whose value it cannot read. Returns
   * `undefined` when the file has no story of that name. A story that shares its object with
   * another story, such as `Secondary` in `export { Primary as Secondary }` or `export const
   * Secondary = Primary`, has none: it is refused as `aliased-story`, naming `Primary`, whose
   * editor edits both. An automigration that edits through `storyObject` handles `ok: false`.
   *
   * @example
   * ```ts
   * const csf = loadCsf('export default {}; export const Primary = {};', {
   *   makeTitle: () => 'Example',
   * }).parse();
   * const found = csf.storyObject('Primary');
   * if (found?.ok) {
   *   found.object.set(['args', 'disabled'], true);
   * }
   * ```
   */
  storyObject(exportName: string): CsfObjectLookup | undefined {
    const state = mutationStates.get(this)!;
    return discoverStory(
      this,
      exportName,
      (diagnostic) => state.diagnostics.push(diagnostic),
      () => this._markChanged()
    );
  }

  // The transaction running, if any, resets the flag when it rolls back, also when it was started
  // on `editor` directly.
  _markChanged() {
    const state = mutationStates.get(this)!;
    if (!state.changed) {
      state.changed = true;
      this.editor._onRollback(() => {
        state.changed = false;
      });
    }
  }

  /**
   * Add import bindings of a module, like `ConfigFile.setImport`: a string as the default import,
   * an array of names or `'name as alias'` as named imports, `{ namespace }` as a namespace import
   * and `null` as a side-effect import. A binding a value import of the module has already is
   * skipped; one only a type-only import has becomes a value import. An edit that leaves a file the
   * CSF indexer rejects is refused with an `invalid-csf` diagnostic.
   *
   * @example
   * ```ts
   * csf.setImport(['expect', 'userEvent'], 'storybook/test'); // { ok: true, changed: true }
   * csf.setImport(['expect'], 'storybook/test'); // { ok: true, changed: false }
   * ```
   *
   * @throws When a name is neither an identifier nor `'name as alias'`.
   */
  setImport(importSpecifier: ImportBindings, fromImport: string): CsfMutationResult {
    return this._editImports(fromImport, (editor) =>
      setImport(editor, importSpecifier, fromImport)
    );
  }

  /**
   * Remove import and `require` bindings of a module, like `ConfigFile.removeImport`. A removal
   * that leaves a file the CSF indexer rejects, such as one whose `export { Button }` loses its
   * binding, is refused with an `invalid-csf` diagnostic.
   *
   * @example
   * ```ts
   * csf.removeImport(['fn'], 'storybook/test'); // { ok: true, changed: true }
   * ```
   *
   * @throws When a name is neither an identifier nor `'name as alias'`.
   */
  removeImport(importSpecifier: ImportBindings, fromImport: string): CsfMutationResult {
    return this._editImports(fromImport, (editor) =>
      removeImport(editor, importSpecifier, fromImport)
    );
  }

  // Runs in a transaction of its own, so a refused or throwing edit leaves the file as it was.
  _editImports(fromImport: string, edit: (editor: SourceEditor) => boolean): CsfMutationResult {
    let result: CsfMutationResult = { ok: true, changed: false };
    this.editor.transaction(() => {
      try {
        result = { ok: true, changed: edit(this.editor) };
      } catch (error) {
        if (error !== this._indexError) {
          throw error;
        }
        const reason = error instanceof Error ? error.message : String(error);
        const diagnostic: CsfMutationDiagnostic = {
          code: 'invalid-csf',
          target: { kind: 'file' },
          path: [],
          message: `Edited the imports of '${fromImport}', but the result is not valid CSF: ${reason}`,
        };
        mutationStates.get(this)!.diagnostics.push(diagnostic);
        result = { ok: false, changed: false, diagnostic };
        return false;
      }
    });
    if (!result.ok) {
      this.editor._refuse();
    } else if (result.changed) {
      this._markChanged();
    }
    return result;
  }

  /**
   * Apply mutations together: when `fn` throws, returns `false`, or any mutation in it returns
   * `{ ok: false }`, every edit made in it is rolled back. Its diagnostics stay, to report why.
   * Returns whether the edits were kept.
   *
   * @example
   * ```ts
   * const [story] = csf.objects({ meta: false });
   * const migrated = csf.transaction(() => {
   *   story.remove(['parameters', 'msw']);
   *   story.set(['beforeEach'], parseExpression('mockHandlers'));
   * });
   * // false, and the file as it was, when `beforeEach` cannot be set
   * ```
   */
  transaction(fn: () => boolean | void): boolean {
    return this.editor.transaction(fn);
  }

  /**
   * Append a statement, given as source, to the end of the file. It is not committed: `formatCsf`
   * prints it with the other pending edits.
   */
  appendStatement(code: string) {
    appendStatement(this.editor, code);
  }

  /** @deprecated Use `appendStatement`. */
  _appendStatement(code: string) {
    this.appendStatement(code);
  }

  _reset() {
    this._rawComponentPath = undefined;
    this._componentImportSpecifier = undefined;
    this._meta = undefined;
    this._stories = {};
    this._metaAnnotations = {};
    this._storyExports = {};
    this._storyStatements = {};
    this._metaStatement = undefined;
    this._metaNode = undefined;
    this._metaVariableName = undefined;
    this._metaIsFactory = undefined;
    this._metaFactoryCall = undefined;
    this._metaNodeIsSynthetic = undefined;
    this._storyAnnotations = {};
    this._storyFactoryCalls = {};
    this._unresolvedStoryTags = {};
    this._templates = {};
    this._namedExportsOrder = undefined;
    this.imports = [];
    this._tests = [];
    this._indexError = undefined;
  }

  _reindex() {
    this._reset();
    try {
      this.parse();
    } catch (error) {
      this._reset();
      this._indexError = error;
      throw error;
    }
  }

  _assertIndexed() {
    if (this._indexError) {
      throw this._indexError;
    }
  }

  _parseTitle(value: Node) {
    const node =
      value.type === 'Identifier' ? findVarInitialization(value.name, this.program) : value;
    if (isStringLiteral(node)) {
      return node.value;
    }
    if (node?.type === 'TSSatisfiesExpression' && isStringLiteral(node.expression)) {
      return node.expression.value;
    }

    throw new Error(dedent`
      CSF: unexpected dynamic title ${formatLocation(this._loc(node ?? undefined), this._options.fileName)}

      More info: https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#string-literal-titles
    `);
  }

  _parseMeta(declaration: E.ObjectExpression, program: E.Program) {
    if (this._metaNode) {
      throw new MultipleMetaError(
        'multiple meta objects',
        this._loc(declaration),
        this._options.fileName
      );
    }
    this._metaNode = declaration;
    const meta: StaticMeta = {};
    for (const p of declaration.properties) {
      const key = staticKey(p);
      if (p.type !== 'Property' || key === undefined) {
        continue;
      }
      this._metaAnnotations[key] = p.value;

      if (key === 'title') {
        meta.title = this._parseTitle(p.value);
      } else if (key === 'includeStories' || key === 'excludeStories') {
        (meta as any)[key] = parseIncludeExclude(p.value);
      } else if (key === 'component') {
        const n = p.value;
        if (n.type === 'Identifier') {
          const id = n.name;
          const importStmt = program.body.find(
            (stmt): stmt is E.ImportDeclaration =>
              stmt.type === 'ImportDeclaration' &&
              stmt.specifiers.some((spec) => spec.local.name === id)
          );
          if (importStmt) {
            // Example: `import { ComponentImport } from './path-to-component'`
            // const meta = { component: ComponentImport };
            // Sets:
            // - _rawComponentPath = './path-to-component'
            // - _componentImportSpecifier = ComponentImport
            const specifier = importStmt.specifiers.find((spec) => spec.local.name === id);
            if (specifier) {
              this._rawComponentPath = importStmt.source.value;
              if (
                specifier.type === 'ImportSpecifier' ||
                specifier.type === 'ImportDefaultSpecifier'
              ) {
                this._componentImportSpecifier = specifier;
              }
            }
          }
        }
        meta.component = this.editor.source(p.value);
      } else if (key === 'tags') {
        let node: Node | null = p.value;
        if (node.type === 'Identifier') {
          node = findVarInitialization(node.name, this.program);
        }
        meta.tags = parseTags(node);
      } else if (key === 'id') {
        if (isStringLiteral(p.value)) {
          meta.id = p.value.value;
        } else {
          throw new Error(`Unexpected component id: ${p.value}`);
        }
      }
    }
    this._meta = meta;
  }

  getStoryExport(key: string): Node {
    this._assertIndexed();
    let node: Node | null = this._storyExports[key];
    node = node?.type === 'VariableDeclarator' ? node.init : node;
    if (isCanonicalCsf2BindCall(node)) {
      node = this._templates[node.callee.object.name];
    }
    return node as Node;
  }

  _metaObjectFrom(decl: Node | null | undefined): E.ObjectExpression | undefined {
    if (decl?.type === 'ObjectExpression') {
      // export default { ... };
      return decl;
    }
    if (
      // export default { ... } as Meta<...>
      // export default { ... } satisfies Meta<...>
      (decl?.type === 'TSAsExpression' || decl?.type === 'TSSatisfiesExpression') &&
      decl.expression.type === 'ObjectExpression'
    ) {
      return decl.expression;
    }
    if (
      // export default { ... } satisfies Meta as Meta<...>
      decl?.type === 'TSAsExpression' &&
      decl.expression.type === 'TSSatisfiesExpression' &&
      decl.expression.expression.type === 'ObjectExpression'
    ) {
      return decl.expression.expression;
    }
    return undefined;
  }

  _visitExportDefault(node: E.ExportDefaultDeclaration) {
    const isVariableReference = node.declaration.type === 'Identifier';

    let decl: Node | null | undefined;
    if (
      this._options.transformInlineMeta &&
      !isVariableReference &&
      node.declaration.type !== 'FunctionDeclaration' &&
      node.declaration.type !== 'ClassDeclaration' &&
      node.declaration.type !== 'TSInterfaceDeclaration'
    ) {
      /**
       * Transform inline default exports into a constant declaration as it is needed for the
       * Vitest plugin to compose stories using CSF1 through CSF3 should not be needed at all once
       * we move to CSF4 entirely
       *
       * `export default {};`
       *
       * Becomes
       *
       * `const _meta = {}; export default _meta;`
       */
      const metaName = generateUid(this.editor.scopes, 'meta');
      this._metaVariableName = metaName;
      const { declaration } = node;
      this.editor.edits.overwrite(node.start, outerSpan(declaration).start, `const ${metaName} = `);
      insertStatementAfter(this.editor, node, `export default ${metaName};`);
      this._metaStatement = node;
      decl = declaration;
    } else if (isVariableReference) {
      // const meta = { ... };
      // export default meta;
      const variableName = (node.declaration as E.IdentifierReference).name;
      this._metaVariableName = variableName;
      const statement = this.program.body.find(
        (candidate): candidate is E.VariableDeclaration =>
          candidate.type === 'VariableDeclaration' &&
          candidate.declarations.some((d) => isIdentifier(d.id, variableName))
      );
      this._metaStatement = statement;
      decl = statement?.declarations.find((d) => isIdentifier(d.id, variableName))?.init;
    } else {
      this._metaStatement = node;
      decl = node.declaration;
    }

    const metaNode = this._metaObjectFrom(decl);
    if (metaNode) {
      this._parseMeta(metaNode, this.program);
    }

    if (this._metaStatement && !this._metaNode) {
      throw new NoMetaError(
        'default export must be an object',
        this._loc(this._metaStatement),
        this._options.fileName
      );
    }
  }

  _visitExportNamed(node: E.ExportNamedDeclaration, isTopLevel: boolean) {
    const { declaration } = node;
    let declarations: (E.VariableDeclarator | E.Function)[] | undefined;
    if (declaration?.type === 'VariableDeclaration') {
      declarations = declaration.declarations;
    } else if (declaration?.type === 'FunctionDeclaration') {
      declarations = [declaration];
    }
    if (declarations) {
      // export const X = ...;
      for (const decl of declarations) {
        const id = decl.id;
        if (id?.type !== 'Identifier') {
          continue;
        }
        const exportName = id.name;
        if (exportName === '__namedExportsOrder' && decl.type === 'VariableDeclarator') {
          this._namedExportsOrder = parseExportsOrder(decl.init);
          continue;
        }

        // Determine the story node, unwrapping TS expressions
        let storyNode: Node | null | undefined;
        if (decl.type === 'VariableDeclarator') {
          const init = decl.init;
          if (init?.type === 'TSAsExpression' && init.expression.type === 'TSSatisfiesExpression') {
            // { ... } satisfies Meta<...> as Meta<...>
            storyNode = init.expression.expression;
          } else if (init?.type === 'TSAsExpression' || init?.type === 'TSSatisfiesExpression') {
            // { ... } as Meta<...>
            // { ... } satisfies Meta<...>
            storyNode = init.expression;
          } else {
            storyNode = init;
          }
        } else {
          storyNode = decl;
        }

        // Check if this is a factory story (meta.story() or meta.extend())
        let storyIsFactory = false;
        if (isCsfFactoryCall(storyNode)) {
          storyIsFactory = true;
          this._storyFactoryCalls[exportName] = storyNode;
          storyNode = storyNode.arguments[0] as Node | undefined;
        }

        // Skip non-factory exports in factory files
        if (this._metaIsFactory && !storyIsFactory) {
          continue;
        }

        if (!this._metaIsFactory && storyIsFactory) {
          if (this._metaNode) {
            throw new MixedFactoryError(
              'expected non-factory story',
              this._loc(storyNode ?? undefined),
              this._options.fileName
            );
          } else {
            throw new BadMetaError(
              'meta() factory must be imported from .storybook/preview configuration',
              this._loc(storyNode ?? undefined),
              this._options.fileName
            );
          }
        }

        // Now we know this is a valid story, register it
        this._storyExports[exportName] = decl;
        this._storyStatements[exportName] = node;
        let name = storyNameFromExport(exportName);
        if (this._storyAnnotations[exportName]) {
          logger.warn(`Unexpected annotations for "${exportName}" before story declaration`);
        } else {
          this._storyAnnotations[exportName] = {};
        }

        const parameters: { [key: string]: any } = {};
        if (storyNode?.type === 'ObjectExpression') {
          parameters.__isArgsStory = true; // assume default render is an args story
          // CSF3 object export
          for (const p of storyNode.properties) {
            const key = staticKey(p);
            if (p.type !== 'Property' || key === undefined) {
              continue;
            }
            if (p.method) {
              this._storyAnnotations[exportName][key] = p.value;
              continue;
            }
            if (key === 'render') {
              parameters.__isArgsStory = isArgsStory(p.value, isTopLevel, this);
            } else if (key === 'name' && isStringLiteral(p.value)) {
              name = p.value.value;
            } else if (key === 'storyName' && isStringLiteral(p.value)) {
              logger.warn(
                `Unexpected usage of "storyName" in "${exportName}". Please use "name" instead.`
              );
            } else if (key === 'parameters' && p.value.type === 'ObjectExpression') {
              const idProperty = p.value.properties.find(
                (property): property is E.ObjectProperty =>
                  property.type === 'Property' && staticKey(property) === '__id'
              );
              if (idProperty) {
                parameters.__id = (idProperty.value as E.StringLiteral).value;
              }
            }
            this._storyAnnotations[exportName][key] = p.value;
          }
        } else {
          parameters.__isArgsStory = storyNode ? isArgsStory(storyNode, isTopLevel, this) : false;
        }
        this._stories[exportName] = {
          exportName,
          id: 'FIXME',
          name,
          parameters,
          factory: storyIsFactory,
          __stats: {
            factory: storyIsFactory,
          },
        };
      }
    } else if (node.specifiers.length > 0) {
      // export { X as Y }
      for (const specifier of node.specifiers) {
        if (specifier.local.type !== 'Identifier') {
          continue;
        }
        const exportName =
          specifier.exported.type === 'Identifier'
            ? specifier.exported.name
            : (specifier.exported as E.StringLiteral).value;
        const localName = specifier.local.name;
        if (isTopLevel && !node.source && !isDeclared(this.editor, specifier.local)) {
          throw new EstreeParseError(
            `Export '${localName}' is not defined`,
            this._options.fileName,
            locationOf(this._code, specifier.local.start, specifier.local.start)
          );
        }
        const decl = isTopLevel ? findVarInitialization(localName, this.program) : specifier.local;

        if (exportName === 'default') {
          this._metaVariableName = localName;
          const metaNode = this._metaObjectFrom(decl);
          if (metaNode && isTopLevel) {
            this._parseMeta(metaNode, this.program);
          }
        } else {
          const annotations = {} as Record<string, Node>;
          let storyNode: Node | null | undefined = decl;
          let storyIsFactory = false;
          const unwrappedDecl = unwrapExpression(decl);
          if (this._metaIsFactory && isCsfFactoryCall(unwrappedDecl)) {
            storyIsFactory = true;
            this._storyFactoryCalls[exportName] = unwrappedDecl;
            storyNode = unwrappedDecl.arguments[0] as Node | undefined;
          }
          // A story from another file is kept: its declaration isn't in this file
          const isImported =
            !!node.source || this.editor.scopes.bindingOf(specifier.local)?.kind === 'import';
          if (this._metaIsFactory && !storyIsFactory && !isImported) {
            continue;
          }
          if (storyNode?.type === 'ObjectExpression') {
            for (const p of storyNode.properties) {
              const key = staticKey(p);
              if (p.type === 'Property' && key !== undefined) {
                annotations[key] = p.value;
              }
            }
          }
          this._storyAnnotations[exportName] = annotations;
          this._storyStatements[exportName] = decl as Node;
          // A story of another file has its name there, and the preview takes an empty name as none
          const ownName =
            !node.source && isStringLiteral(annotations.name) && annotations.name.value;
          this._stories[exportName] = {
            exportName,
            id: 'FIXME',
            name: ownName || storyNameFromExport(exportName),
            localName,
            parameters: {},
            factory: storyIsFactory,
            __stats: storyIsFactory ? { factory: true } : {},
          };
        }
      }
    }
  }

  _visitExpressionStatement(node: E.ExpressionStatement, isTopLevel: boolean) {
    const { expression } = node;
    // B.storyName = 'some string';
    if (
      isTopLevel &&
      expression.type === 'AssignmentExpression' &&
      expression.left.type === 'MemberExpression' &&
      expression.left.object.type === 'Identifier' &&
      expression.left.property.type === 'Identifier'
    ) {
      const exportName = expression.left.object.name;
      const annotationKey = expression.left.property.name;
      const annotationValue = expression.right;

      if (this._storyAnnotations[exportName]) {
        this._storyAnnotations[exportName][annotationKey] = annotationValue;
      }

      if (annotationKey === 'storyName' && isStringLiteral(annotationValue)) {
        const storyName = annotationValue.value;
        const story = this._stories[exportName];

        if (story) {
          story.name = storyName;
        }
      }
    }
    // B.test('foo', () => {})
    // B.test('foo', context, () => {})
    if (
      expression.type === 'CallExpression' &&
      expression.callee.type === 'MemberExpression' &&
      expression.callee.object.type === 'Identifier' &&
      expression.callee.property.type === 'Identifier' &&
      expression.callee.property.name === 'test' &&
      expression.arguments.length >= 2 &&
      isStringLiteral(expression.arguments[0])
    ) {
      const exportName = expression.callee.object.name;
      const testName = expression.arguments[0].value;
      const testFunction =
        expression.arguments.length === 2 ? expression.arguments[1] : expression.arguments[2];
      const testArguments = expression.arguments.length === 2 ? null : expression.arguments[1];
      const { tags, unresolved } = parseTestTags(testArguments, this.program);
      if (unresolved) {
        logger.warn(
          `Could not read the tags of test "${testName}" on story "${exportName}", so its tags may be missing from the index. Define its options and tags inline or in a local constant: ${formatLocation(this._loc(unresolved), this._options.fileName)}`
        );
      }

      this._tests.push({
        function: testFunction,
        name: testName,
        node: expression,
        // can't set id because meta title isn't available yet
        // so it's set later on
        id: 'FIXME',
        tags,
        parent: { node: this._storyStatements[exportName] },
      });

      // TODO: fix this when stories fail
      this._stories[exportName].__stats.tests = true;
    }
  }

  _visitCallExpression(node: E.CallExpression, ancestors: Node[]) {
    const { callee } = node;
    if (isIdentifier(callee, 'storiesOf')) {
      throw new Error(dedent`
        Unexpected \`storiesOf\` usage: ${formatLocation(this._loc(node), this._options.fileName)}.

        \`storiesOf\` was removed in Storybook 8.0. Write stories in CSF instead.
      `);
    }
    if (
      callee.type === 'MemberExpression' &&
      isIdentifier(callee.property, 'meta') &&
      !callee.computed
    ) {
      // Find the root object for factory pattern:
      // - preview.meta() => preview
      // - preview.type().meta() => preview
      let rootObject: Node = callee.object;
      if (rootObject.type === 'CallExpression' && rootObject.callee.type === 'MemberExpression') {
        rootObject = rootObject.callee.object;
      }

      if (rootObject.type === 'Identifier') {
        const configCandidate = this.editor.scopes.bindingOf(rootObject);
        const configParent = configCandidate?.declaration;
        if (configParent?.type === 'ImportDeclaration') {
          if (isValidPreviewPath(configParent.source.value)) {
            this._metaIsFactory = true;
            this._metaFactoryCall = node;
            this._metaStatement = ancestors.find((ancestor) => ancestor.type !== 'Program');
            const metaDeclarator = ancestors.findLast(
              (ancestor): ancestor is E.VariableDeclarator => ancestor.type === 'VariableDeclarator'
            );

            // find the name of the meta variable declaration
            // e.g. const foo = preview.meta({ ... });
            // otherwise fallback to meta
            this._metaVariableName =
              metaDeclarator?.id.type === 'Identifier' ? metaDeclarator.id.name : 'meta';
            const [argument] = node.arguments;
            const argumentBinding =
              argument?.type === 'Identifier' ? this.editor.scopes.bindingOf(argument) : undefined;
            const argumentNode = argumentBinding ? constantInit(argumentBinding) : argument;
            const unwrappedArgument = argumentNode && unwrapExpression(argumentNode as Node);
            if (unwrappedArgument?.type === 'ObjectExpression') {
              this._parseMeta(unwrappedArgument, this.program);
            } else {
              this._metaNodeIsSynthetic = true;
              this._parseMeta(
                { type: 'ObjectExpression', properties: [], start: node.start, end: node.start },
                this.program
              );
            }
          } else if (rootObject.name === 'preview') {
            // Only throw if the variable is named "preview" - this indicates
            // the user is trying to use CSF Factories but with a wrong import path.
            // Other .meta() calls (e.g., Zod v4's .meta()) are silently ignored.
            throw new BadMetaError(
              'meta() factory must be imported from .storybook/preview configuration',
              this._loc(configParent),
              this._options.fileName
            );
          }
        }
      }
    }
  }

  parse() {
    const visit = (node: Node, ancestors: Node[]) => {
      const parent = ancestors.at(-1);
      const isTopLevel = parent?.type === 'Program';
      switch (node.type) {
        case 'ImportDeclaration':
          this.imports.push(node.source.value);
          return;
        case 'ExportDefaultDeclaration':
          this._visitExportDefault(node);
          break;
        case 'ExportNamedDeclaration':
          this._visitExportNamed(node, isTopLevel);
          break;
        case 'ExpressionStatement':
          this._visitExpressionStatement(node, isTopLevel);
          break;
        case 'CallExpression':
          this._visitCallExpression(node, ancestors);
          break;
      }
      ancestors.push(node);
      const sorted = children(node, { skipTypes: true }).sort(
        (a, b) => (a as Node & { start: number }).start - (b as Node & { start: number }).start
      );
      for (const child of sorted) {
        visit(child, ancestors);
      }
      ancestors.pop();
    };
    visit(this.program, []);

    if (!this._meta) {
      // The program node starts at its first statement, not at the start of the file.
      throw new NoMetaError(
        'missing default export',
        this._loc({ start: 0, end: 0 }),
        this._options.fileName
      );
    }

    // default export can come at any point in the file, so we do this post processing last
    const entries = Object.entries(this._stories);
    this._meta.title = this._options.makeTitle(this._meta?.title as string);
    if (this._metaAnnotations.play) {
      this._meta.tags = [...(this._meta.tags || []), Tag.PLAY_FN];
    }
    this._stories = entries.reduce(
      (acc, [key, story]) => {
        if (!isExportStory(key, this._meta as StaticMeta)) {
          return acc;
        }
        const id =
          story.parameters?.__id ??
          toId((this._meta?.id || this._meta?.title) as string, storyNameFromExport(key));
        const parameters: Record<string, any> = { ...story.parameters, __id: id };

        const { includeStories } = this._meta || {};
        if (
          key === '__page' &&
          (entries.length === 1 || (Array.isArray(includeStories) && includeStories.length === 1))
        ) {
          parameters.docsOnly = true;
        }
        acc[key] = { ...story, id, parameters };
        const storyAnnotations = this._storyAnnotations[key];
        const { tags, play } = storyAnnotations;
        const factoryCall = this._storyFactoryCalls[key];
        const inherited = factoryCall
          ? extendedStoryTags(factoryCall, this.program)
          : { tags: [] as Tag[], play: false };
        if (inherited.unresolved) {
          this._unresolvedStoryTags[key] = inherited.unresolved;
          logger.warn(
            `Could not read the tags that story "${key}" inherits, so its tags may be missing from the index. Define its parent's tags inline or in a local constant: ${formatLocation(this._loc(inherited.unresolved), this._options.fileName)}`
          );
        }
        if (tags || inherited.tags.length > 0) {
          acc[key].tags = [...inherited.tags, ...(tags ? resolveTags(tags, this.program) : [])];
        }
        if (play || inherited.play) {
          acc[key].tags = [...(acc[key].tags || []), Tag.PLAY_FN];
        }
        const stats = acc[key].__stats;
        ['play', 'render', 'loaders', 'beforeEach', 'globals', 'tags'].forEach((annotation) => {
          stats[annotation as keyof IndexInputStats] =
            !!storyAnnotations[annotation] || !!this._metaAnnotations[annotation];
        });
        stats.userTags = [...(this._meta?.tags ?? []), ...(acc[key].tags ?? [])].some((tag) => {
          const name = tag.startsWith('!') ? tag.slice(1) : tag;
          return !!name.trim() && !builtInTags.has(name);
        });
        const storyExport = this.getStoryExport(key);
        stats.storyFn = !!(
          storyExport?.type === 'ArrowFunctionExpression' ||
          storyExport?.type === 'FunctionDeclaration'
        );
        stats.mount = hasMount(storyAnnotations.play ?? this._metaAnnotations.play);
        stats.moduleMock = !!this.imports.find((fname) => isModuleMock(fname));

        const storyNode = this._storyStatements[key];
        const storyTests = this._tests.filter((t) => t.parent.node === storyNode);
        if (storyTests.length > 0) {
          // TODO: [test-syntax] if we want to add a tag for the story that contains tests, this is the place for it
          // acc[key].tags = [...(acc[key].tags || []), 'story-with-tests'];

          stats.tests = true;
          storyTests.forEach((test) => {
            test.id = toTestId(id, test.name);
          });
        }

        return acc;
      },
      {} as Record<string, StaticStory>
    );

    Object.keys(this._storyExports).forEach((key) => {
      if (!isExportStory(key, this._meta as StaticMeta)) {
        delete this._storyExports[key];
        delete this._storyAnnotations[key];
        delete this._storyStatements[key];
      }
    });

    if (this._namedExportsOrder) {
      const unsortedExports = Object.keys(this._storyExports);
      this._storyExports = sortExports(this._storyExports, this._namedExportsOrder);
      this._stories = sortExports(this._stories, this._namedExportsOrder);

      const sortedExports = Object.keys(this._storyExports);
      if (unsortedExports.length !== sortedExports.length) {
        throw new Error(
          `Missing exports after sort: ${unsortedExports.filter(
            (key) => !sortedExports.includes(key)
          )}`
        );
      }
    }

    return this as CsfFile & IndexedCSFFile;
  }

  public get meta() {
    this._assertIndexed();
    return this._meta;
  }

  /**
   * Read the import the meta's `component` refers to, or `undefined` when `component` is not an
   * identifier bound by a default or named import, such as a local component, a namespace import or
   * member, or `Button as any`.
   *
   * @example
   * ```ts
   * const csf = loadCsf(
   *   "import { Button as B } from './Button';\nexport default { component: B };",
   *   { makeTitle: () => 'Example' }
   * ).parse();
   * csf.componentImport; // { source: './Button', imported: 'Button', local: 'B' }
   * ```
   */
  public get componentImport(): CsfComponentImport | undefined {
    this._assertIndexed();
    const specifier = this._componentImportSpecifier;
    if (!specifier || this._rawComponentPath === undefined) {
      return undefined;
    }
    const imported =
      specifier.type === 'ImportDefaultSpecifier'
        ? 'default'
        : specifier.imported.type === 'Identifier'
          ? specifier.imported.name
          : specifier.imported.value;
    return { source: this._rawComponentPath, imported, local: specifier.local.name };
  }

  public get stories() {
    this._assertIndexed();
    return Object.values(this._stories);
  }

  public getStoryTests(story: string | Node) {
    this._assertIndexed();
    const storyNode = typeof story === 'string' ? this._storyStatements[story] : story;
    if (!storyNode) {
      return [];
    }
    return this._tests.filter((t) => t.parent.node === storyNode);
  }

  public get indexInputs(): IndexInput[] {
    this._assertIndexed();
    const { fileName } = this._options;
    if (!fileName) {
      throw new Error(
        dedent`Cannot automatically create index inputs with CsfFile.indexInputs because the CsfFile instance was created without a the fileName option.
        Either add the fileName option when creating the CsfFile instance, or create the index inputs manually.`
      );
    }

    const index: IndexInput[] = [];

    // don't remove any duplicates or negations -- tags will be combined in the index
    const metaTags = this._meta?.tags ?? [];

    Object.entries(this._stories).map(([exportName, story]) => {
      const tags = [...metaTags, ...(story.tags ?? [])];
      const storyInput = {
        rawComponentPath: this._rawComponentPath,
        exportName,
        title: this.meta?.title,
        metaId: this.meta?.id,
        tags,
        metaTags: [...metaTags],
        __id: story.id,
        __stats: story.__stats,
      };

      const tests = this.getStoryTests(exportName);
      const hasTests = tests.length > 0;

      index.push({
        ...storyInput,
        type: 'story',
        subtype: 'story',
        name: story.name,
      });

      if (hasTests) {
        tests.forEach((test) => {
          index.push({
            ...storyInput,
            // TODO implementent proper title => path behavior in `transformStoryIndexToStoriesHash`
            // title: `${storyInput.title}/${story.name}`,
            type: 'story',
            subtype: 'test',
            name: test.name,
            parent: story.id,
            parentName: story.name,
            tags: [
              ...storyInput.tags,
              // this tag comes before test tags so users can invert if they like
              `!${Tag.AUTODOCS}`,
              ...test.tags,
              // this tag comes after test tags so users can't change it
              Tag.TEST_FN,
            ],
            __id: test.id,
          });
        });
      }
    });

    return index;
  }
}

// Children in source order; type annotations are skipped since CSF never reads them.
export const loadCsf = (code: string, options: CsfOptions) => new CsfFile(code, options);

/**
 * A source map that carries the content of its sources, as Rollup's types expect. An entry is `null`
 * only when an input map carried none, which Rollup, Vite and webpack accept at runtime.
 */
export type CsfSourceMap = Omit<GeneratedMap, 'sourcesContent'> & {
  sourcesContent: string[];
};

export interface FormatCsfOptions {
  sourceMaps?: boolean;
  /** Source name the map refers to; defaults to the file name the CSF was loaded with. */
  sourceFileName?: string;
  /** Map of the loaded code to its original, when it came from an earlier transform. */
  inputSourceMap?: InputSourceMap;
}

/**
 * Print the file with its pending edits. With `sourceMaps`, returns the code and a hi-res source map
 * from the loaded code to the output.
 */
export function formatCsf(
  csf: CsfFile,
  options: FormatCsfOptions & { sourceMaps: true }
): { code: string; map: CsfSourceMap };
export function formatCsf(
  csf: CsfFile,
  options?: FormatCsfOptions & { sourceMaps?: false }
): string;
export function formatCsf(
  csf: CsfFile,
  options?: FormatCsfOptions
): { code: string; map: CsfSourceMap } | string;
export function formatCsf(
  csf: CsfFile,
  options: FormatCsfOptions = { sourceMaps: false }
): { code: string; map: CsfSourceMap } | string {
  const code = csf.editor.toString();
  if (!options.sourceMaps) {
    return code;
  }
  return {
    code,
    map: csf.editor.generateMap({
      source: options.sourceFileName ?? csf._options.fileName,
      inputSourceMap: options.inputSourceMap,
    }) as unknown as CsfSourceMap,
  };
}

/**
 * Print the file with its pending edits. Untouched code is kept as written, except that every line
 * ends like the first one: CRLF when that is CRLF, `\n` otherwise.
 */
export const printCsf = (csf: CsfFile): PrintResultType => {
  const code = csf.editor.toString();
  return { code, toString: () => code };
};

export const readCsf = async (fileName: string, options: CsfOptions) => {
  const code = await effects.readFile(fileName);
  return loadCsf(code, { ...options, fileName });
};

export const writeCsf = async (csf: CsfFile, fileName?: string) => {
  const fname = fileName || csf._options.fileName;

  if (!fname) {
    throw new Error('Please specify a fileName for writeCsf');
  }
  await effects.writeFile(fname, printCsf(csf).code);
};

export { isFunction };
