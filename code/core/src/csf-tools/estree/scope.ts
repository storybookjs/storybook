import { TYPE_KEYS, type E, type Node, childEntries, children, isNode } from './ast.ts';

export type BindingKind =
  | 'var'
  | 'let'
  | 'const'
  | 'function'
  | 'class'
  | 'import'
  | 'param'
  | 'other';

export interface Binding {
  name: string;
  kind: BindingKind;
  /** VariableDeclarator, FunctionDeclaration, ClassDeclaration, import specifier, or the pattern. */
  node: Node;
  /** VariableDeclaration or ImportDeclaration that owns `node`, when there is one. */
  declaration?: Node;
  identifier: E.BindingIdentifier;
  scope: Scope;
  /** False when the binding is declared twice or written after its declaration. */
  constant: boolean;
  /**
   * The identifiers that read or write the binding, in code or in a type such as `typeof Button`,
   * and statements too, as in Babel's `referencePaths`: the `ExportNamedDeclaration` or
   * `ExportDefaultDeclaration` of an exported declaration, and any TS declaration of the same name
   * in scope, such as an overload signature, a `type`, an `enum` or a `namespace`. An exported TS
   * declaration counts through its export statement.
   */
  references: Node[];
}

// The value a constant binding was declared with, as in `const name = value`. A destructured name
// holds only part of its initializer, so it has none.
export const constantInit = (binding: Binding | undefined) =>
  binding?.constant &&
  binding.node.type === 'VariableDeclarator' &&
  binding.node.id.type === 'Identifier'
    ? (binding.node.init ?? undefined)
    : undefined;

export class Scope {
  readonly bindings = new Map<string, Binding>();

  readonly node: Node;

  readonly parent: Scope | null;

  readonly isFunctionScope: boolean;

  constructor(node: Node, parent: Scope | null, isFunctionScope: boolean) {
    this.node = node;
    this.parent = parent;
    this.isFunctionScope = isFunctionScope;
  }

  lookup(name: string): Binding | undefined {
    return this.bindings.get(name) ?? this.parent?.lookup(name);
  }

  get functionScope(): Scope {
    return this.isFunctionScope || !this.parent ? this : this.parent.functionScope;
  }
}

export interface ScopeInfo {
  program: Scope;
  bindingOf(identifier: Node): Binding | undefined;
  scopeOf(node: Node): Scope;
  /** Every identifier name in the file, used to generate collision-free names. */
  names: Set<string>;
  /** Names the file reads without declaring them: globals and anything another scope provides. */
  unbound: Set<string>;
  /**
   * Subset of `unbound` read in value positions (runtime code, `typeof` type queries, and computed
   * signature keys), excluding names that only appear in TypeScript types.
   */
  unboundValues: Set<string>;
  /**
   * Top-level names of TypeScript declarations, which bind no `Binding`: type aliases, interfaces,
   * enums, namespaces, and functions without a body (`declare function` and overloads). A name can
   * be a binding as well, such as a `type X` next to a `const X`. `declare const` and `declare class`
   * are bindings, not listed here.
   */
  tsDeclarationNames: ReadonlySet<string>;
}

// The name a TS declaration's id declares: `namespace A.B {}` declares `A`, and
// `declare module 'x' {}` none.
const declaredName = (id: Node | null | undefined): string | undefined => {
  while (id?.type === 'TSQualifiedName') {
    id = id.left;
  }
  return id?.type === 'Identifier' ? id.name : undefined;
};

const TS_DECLARATIONS = new Set([
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
  'TSEnumDeclaration',
  'TSModuleDeclaration',
  'TSDeclareFunction',
]);

/**
 * Whether a reference is a TS declaration of the binding's name, such as `type Base = typeof Base`
 * next to `const Base`, which declares a type and cannot read or write the value.
 */
export const isTSDeclaration = (node: Node) => TS_DECLARATIONS.has(node.type);

// Declarations whose `export` counts as a reference to their own name, besides TS declarations.
const EXPORTED_DECLARATIONS = new Set([
  'FunctionDeclaration',
  'ClassDeclaration',
  'TSImportEqualsDeclaration',
]);

const FUNCTION_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

const LOOP_TYPES = new Set([
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
]);

const BLOCK_SCOPE_TYPES = new Set([
  'TSModuleBlock',
  'BlockStatement',
  'StaticBlock',
  'SwitchStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'CatchClause',
  'ClassExpression',
  'ClassDeclaration',
]);

// TS nodes that hold runtime code and are visited like any other expression or declaration.
export const TS_EXPRESSIONS = new Set([
  'TSModuleDeclaration',
  'TSModuleBlock',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'TSInstantiationExpression',
  'TSExportAssignment',
  'TSParameterProperty',
  'TSEnumDeclaration',
  'TSEnumBody',
  'TSEnumMember',
  'TSImportEqualsDeclaration',
  'TSAbstractMethodDefinition',
  'TSAbstractPropertyDefinition',
  'TSAbstractAccessorProperty',
]);

// TS nodes that only describe types. A `TS*` node in neither set is an error rather than a guess:
// treating a renamed runtime node as a type would silently drop references.
export const TS_TYPES = new Set([
  'TSAnyKeyword',
  'TSArrayType',
  'TSBigIntKeyword',
  'TSBooleanKeyword',
  'TSCallSignatureDeclaration',
  'TSClassImplements',
  'TSConditionalType',
  'TSConstructSignatureDeclaration',
  'TSConstructorType',
  'TSDeclareFunction',
  'TSEmptyBodyFunctionExpression',
  'TSExternalModuleReference',
  'TSFunctionType',
  'TSImportType',
  'TSIndexSignature',
  'TSIndexedAccessType',
  'TSInferType',
  'TSInterfaceBody',
  'TSInterfaceDeclaration',
  'TSInterfaceHeritage',
  'TSIntersectionType',
  'TSIntrinsicKeyword',
  'TSJSDocNonNullableType',
  'TSJSDocNullableType',
  'TSJSDocUnknownType',
  'TSLiteralType',
  'TSMappedType',
  'TSMethodSignature',
  'TSNamedTupleMember',
  'TSNamespaceExportDeclaration',
  'TSNeverKeyword',
  'TSNullKeyword',
  'TSNumberKeyword',
  'TSObjectKeyword',
  'TSOptionalType',
  'TSPropertySignature',
  'TSQualifiedName',
  'TSRestType',
  'TSStringKeyword',
  'TSSymbolKeyword',
  'TSTemplateLiteralType',
  'TSThisType',
  'TSTupleType',
  'TSTypeAliasDeclaration',
  'TSTypeAnnotation',
  'TSTypeLiteral',
  'TSTypeOperator',
  'TSTypeParameter',
  'TSTypeParameterDeclaration',
  'TSTypeParameterInstantiation',
  'TSTypePredicate',
  'TSTypeQuery',
  'TSTypeReference',
  'TSUndefinedKeyword',
  'TSUnionType',
  'TSUnknownKeyword',
  'TSVoidKeyword',
]);

const assertKnown = (node: Node) => {
  if (node.type.startsWith('TS') && !TS_EXPRESSIONS.has(node.type) && !TS_TYPES.has(node.type)) {
    throw new Error(`Scope analysis does not know the ${node.type} node type`);
  }
};

// A `: Type` annotation counts no references, but a node in it may still be unknown.
const assertKnownWithin = (node: Node) => {
  for (const child of childEntries(node)) {
    assertKnown(child.node);
    assertKnownWithin(child.node);
  }
};

const isCompatTag = (name: string) => /^[a-z]/.test(name) || name.includes('-');

// Identifiers a binding pattern declares, plus the expressions nested in it (defaults, keys,
// decorators).
const patternParts = (pattern: Node, ids: E.BindingIdentifier[], expressions: Node[]) => {
  const annotation = (pattern as { typeAnnotation?: Node | null }).typeAnnotation;
  if (annotation) {
    expressions.push(annotation);
  }
  for (const decorator of (pattern as { decorators?: Node[] }).decorators ?? []) {
    expressions.push(decorator);
  }
  switch (pattern.type) {
    case 'Identifier':
      ids.push(pattern as E.BindingIdentifier);
      return;
    case 'ObjectPattern':
      for (const property of pattern.properties) {
        if (property.type === 'RestElement') {
          patternParts(property.argument, ids, expressions);
        } else {
          if (property.computed) {
            expressions.push(property.key);
          }
          patternParts(property.value, ids, expressions);
        }
      }
      return;
    case 'ArrayPattern':
      for (const element of pattern.elements) {
        if (element) {
          patternParts(element, ids, expressions);
        }
      }
      return;
    case 'RestElement':
      patternParts(pattern.argument, ids, expressions);
      return;
    case 'AssignmentPattern':
      patternParts(pattern.left, ids, expressions);
      expressions.push(pattern.right);
      return;
    case 'TSParameterProperty':
      patternParts(pattern.parameter, ids, expressions);
      return;
    default:
      // Member expressions in assignment patterns (`[a.b] = c`) are expressions, not declarations.
      expressions.push(pattern);
  }
};

const declarationStatements = (node: Node): Node[] => {
  switch (node.type) {
    case 'Program':
    case 'BlockStatement':
    case 'StaticBlock':
    case 'TSModuleBlock':
      return node.body as Node[];
    case 'SwitchStatement':
      return node.cases.flatMap((switchCase) => switchCase.consequent);
    default:
      return [];
  }
};

export const analyzeScopes = (program: E.Program): ScopeInfo => {
  const identifierBindings = new Map<Node, Binding>();
  const nodeScopes = new Map<Node, Scope>();
  const names = new Set<string>();
  const violations: { scope: Scope; identifier: E.IdentifierReference }[] = [];
  const references: { scope: Scope; identifier: Node; name: string; isType?: boolean }[] = [];
  const valueOnlyReferences: { scope: Scope; name: string }[] = [];

  const declare = (
    scope: Scope,
    identifier: E.BindingIdentifier,
    kind: BindingKind,
    node: Node,
    declaration?: Node
  ) => {
    names.add(identifier.name);
    // A body declaration that redeclares a parameter or the function's own name reuses its binding,
    // like Babel.
    const owner =
      scope.node.type === 'BlockStatement' &&
      scope.parent?.isFunctionScope &&
      (scope.parent.node as E.Function).body === scope.node
        ? scope.parent
        : undefined;
    const existing = scope.bindings.get(identifier.name) ?? owner?.bindings.get(identifier.name);
    if (existing) {
      existing.constant = false;
      identifierBindings.set(identifier, existing);
      return;
    }
    const binding: Binding = {
      name: identifier.name,
      kind,
      node,
      declaration,
      identifier,
      scope,
      constant: true,
      references: [],
    };
    scope.bindings.set(identifier.name, binding);
    identifierBindings.set(identifier, binding);
  };

  const declareVariable = (scope: Scope, declaration: E.VariableDeclaration) => {
    const kind: BindingKind =
      declaration.kind === 'var' ? 'var' : declaration.kind === 'const' ? 'const' : 'let';
    for (const declarator of declaration.declarations) {
      const ids: E.BindingIdentifier[] = [];
      patternParts(declarator.id, ids, []);
      for (const id of ids) {
        declare(scope, id, kind, declarator, declaration);
      }
    }
  };

  // Hoists `var` declarations to the enclosing function scope without crossing functions.
  const hoistVars = (scope: Scope, node: Node) => {
    for (const child of children(node)) {
      if (
        FUNCTION_TYPES.has(child.type) ||
        child.type.startsWith('TS') ||
        child.type.startsWith('Class') ||
        child.type.endsWith('Expression')
      ) {
        continue;
      }
      if (child.type === 'VariableDeclaration' && child.kind === 'var') {
        declareVariable(scope, child);
      }
      hoistVars(scope, child);
    }
  };

  const declareLexical = (scope: Scope, node: Node) => {
    for (const statement of declarationStatements(node)) {
      const declaration =
        (statement.type === 'ExportNamedDeclaration' ||
          statement.type === 'ExportDefaultDeclaration') &&
        statement.declaration
          ? (statement.declaration as Node)
          : statement;
      if (declaration.type === 'VariableDeclaration' && declaration.kind !== 'var') {
        declareVariable(scope, declaration);
      } else if (
        (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') &&
        declaration.id
      ) {
        declare(
          scope,
          declaration.id,
          declaration.type === 'FunctionDeclaration' ? 'function' : 'class',
          declaration
        );
      } else if (declaration.type === 'ImportDeclaration') {
        for (const specifier of declaration.specifiers) {
          declare(scope, specifier.local, 'import', specifier, declaration);
        }
      } else if (declaration.type === 'TSImportEqualsDeclaration') {
        declare(scope, declaration.id, 'import', declaration);
      }
    }
  };

  const enterScope = (node: Node, parent: Scope | null): Scope => {
    const isFunction = FUNCTION_TYPES.has(node.type);
    const scope = new Scope(node, parent, isFunction);
    nodeScopes.set(node, scope);
    if (isFunction) {
      const fn = node as E.Function | E.ArrowFunctionExpression;
      if (fn.type === 'FunctionExpression' && fn.id) {
        declare(scope, fn.id, 'function', fn);
      }
      for (const param of fn.params) {
        const ids: E.BindingIdentifier[] = [];
        patternParts(param, ids, []);
        for (const id of ids) {
          declare(scope, id, 'param', param);
        }
      }
      // The body declares into its own scope, so a parameter default cannot see a body binding.
      if (fn.body?.type === 'BlockStatement') {
        const body = new Scope(fn.body, scope, false);
        nodeScopes.set(fn.body, body);
        hoistVars(body, fn.body);
        declareLexical(body, fn.body);
      }
    } else if (node.type === 'ClassExpression' && node.id) {
      declare(scope, node.id, 'class', node);
    } else if (node.type === 'CatchClause' && node.param) {
      const ids: E.BindingIdentifier[] = [];
      patternParts(node.param, ids, []);
      for (const id of ids) {
        declare(scope, id, 'param', node.param);
      }
    } else if (
      (node.type === 'ForStatement' && node.init?.type === 'VariableDeclaration') ||
      ((node.type === 'ForInStatement' || node.type === 'ForOfStatement') &&
        node.left.type === 'VariableDeclaration')
    ) {
      const declaration = (
        node.type === 'ForStatement' ? node.init : node.left
      ) as E.VariableDeclaration;
      if (declaration.kind !== 'var') {
        declareVariable(scope, declaration);
      }
    } else {
      if (node.type === 'TSModuleBlock' || node.type === 'StaticBlock') {
        hoistVars(scope, node);
      }
      declareLexical(scope, node);
      if (loopDepth > 0) {
        // A function declared in a loop body is declared again on every iteration.
        for (const binding of scope.bindings.values()) {
          if (binding.kind === 'function') {
            binding.constant = false;
          }
        }
      }
    }
    return scope;
  };

  const markWrites = (target: Node, scope: Scope) => {
    const ids: E.BindingIdentifier[] = [];
    const expressions: Node[] = [];
    patternParts(target, ids, expressions);
    for (const id of ids) {
      names.add(id.name);
      // A write keeps the binding alive as much as a read does.
      references.push({ scope, identifier: id, name: id.name });
      violations.push({ scope, identifier: id as unknown as E.IdentifierReference });
    }
    for (const expression of expressions) {
      visit(expression, scope);
    }
  };

  const visitPattern = (pattern: Node, scope: Scope) => {
    const expressions: Node[] = [];
    patternParts(pattern, [], expressions);
    for (const expression of expressions) {
      visit(expression, scope);
    }
  };

  const visitChildren = (node: Node, scope: Scope, skip?: Set<string>) => {
    for (const child of childEntries(node)) {
      if (skip?.has(child.key)) {
        continue;
      }
      visit(child.node, scope);
    }
  };

  const rootIdentifier = (
    node: Node | null | undefined
  ): Extract<Node, { type: 'Identifier' }> | undefined => {
    let target = node;
    while (target?.type === 'TSQualifiedName' || target?.type === 'MemberExpression') {
      target = target.type === 'TSQualifiedName' ? target.left : target.object;
    }
    return target?.type === 'Identifier' ? target : undefined;
  };

  const reference = (node: Node | null | undefined, scope: Scope, isType = false) => {
    const target = rootIdentifier(node);
    if (target) {
      names.add(target.name);
      references.push({ scope, identifier: target, name: target.name, isType });
    }
  };

  // Value reads (`typeof x`, computed signature keys) inside `: Type` annotations do not enter
  // `references` (preserving Babel parity for `unbound`), but still count in `unboundValues`.
  const collectTypeAnnotationValues = (node: Node, scope: Scope): void => {
    if (node.type === 'TSTypeQuery') {
      const target = rootIdentifier(node.exprName);
      if (target) {
        valueOnlyReferences.push({ scope, name: target.name });
      }
    } else if (
      (node.type === 'TSPropertySignature' || node.type === 'TSMethodSignature') &&
      node.computed
    ) {
      const target = rootIdentifier(node.key);
      if (target) {
        valueOnlyReferences.push({ scope, name: target.name });
      }
    }
    for (const child of childEntries(node)) {
      collectTypeAnnotationValues(child.node, scope);
    }
  };

  // Babel counts the names a type refers to (`satisfies Meta<typeof Button>`) as references,
  // except inside `: Type` annotations.
  const visitType = (node: Node, scope: Scope): void => {
    assertKnown(node);
    switch (node.type) {
      case 'TSDeclareFunction':
        reserveName(node.id);
        break;
      case 'TSTypeAnnotation':
        assertKnownWithin(node);
        collectTypeAnnotationValues(node, scope);
        return;
      case 'TSTypeReference':
        if (node.typeName.type !== 'Identifier' || node.typeName.name !== 'const') {
          reference(node.typeName, scope, true);
        }
        break;
      case 'TSTypeQuery':
        reference(node.exprName, scope, false);
        break;
      case 'TSClassImplements':
      case 'TSInterfaceHeritage':
        reference(node.expression, scope, true);
        break;
      case 'TSImportType':
        reference(node.qualifier, scope, true);
        break;
      case 'TSPropertySignature':
        if (node.computed) {
          reference(node.key, scope, false);
        }
        break;
      case 'TSMethodSignature':
        // Babel also counts a method signature's name and its parameter names.
        reference(node.key, scope, !node.computed);
        node.params.forEach((param) => reference(param, scope, true));
        break;
      case 'TSFunctionType':
      case 'TSConstructorType':
      case 'TSCallSignatureDeclaration':
      case 'TSConstructSignatureDeclaration':
        node.params.forEach((param) => reference(param, scope, true));
        break;
    }
    for (const child of childEntries(node)) {
      if (child.node.type.startsWith('TS') || TYPE_KEYS.has(child.key)) {
        visitType(child.node, scope);
      } else if (child.node.type !== 'Identifier') {
        visitType(child.node, scope);
      }
    }
  };

  // Enums, namespaces and ambient functions bind no name in the analysis, but a generated name
  // must not collide with theirs.
  const reserveName = (id: Node | null | undefined) => {
    const name = declaredName(id);
    if (name !== undefined) {
      names.add(name);
    }
  };

  let loopDepth = 0;

  const visit = (node: Node, scope: Scope): void => {
    const savedLoopDepth = loopDepth;
    loopDepth = FUNCTION_TYPES.has(node.type) ? 0 : loopDepth + (LOOP_TYPES.has(node.type) ? 1 : 0);
    try {
      visitNode(node, scope);
    } finally {
      loopDepth = savedLoopDepth;
    }
  };

  const visitNode = (node: Node, scope: Scope): void => {
    if (node.type.startsWith('TS') && !TS_EXPRESSIONS.has(node.type)) {
      visitType(node, scope);
      return;
    }
    let current = scope;
    if (node !== program && (FUNCTION_TYPES.has(node.type) || BLOCK_SCOPE_TYPES.has(node.type))) {
      // A function body block shares the function's scope.
      if (!(node.type === 'BlockStatement' && nodeScopes.get(node))) {
        current = enterScope(node, scope);
      }
    }
    const typeScope = FUNCTION_TYPES.has(node.type) ? current : scope;
    for (const key of TYPE_KEYS) {
      const value = (node as unknown as Record<string, unknown>)[key];
      for (const item of Array.isArray(value) ? value : [value]) {
        if (isNode(item)) {
          visitType(item, typeScope);
        }
      }
    }

    switch (node.type) {
      case 'Identifier':
        names.add(node.name);
        references.push({ scope: current, identifier: node, name: node.name });
        return;
      case 'JSXIdentifier':
        if (!isCompatTag(node.name)) {
          names.add(node.name);
          references.push({ scope: current, identifier: node, name: node.name });
        }
        return;
      case 'JSXMemberExpression':
        if (node.object.type === 'JSXIdentifier') {
          names.add(node.object.name);
          references.push({ scope: current, identifier: node.object, name: node.object.name });
        } else {
          visit(node.object, current);
        }
        return;
      case 'MetaProperty':
        return;
      case 'JSXAttribute':
        if (node.value) {
          visit(node.value, current);
        }
        return;
      case 'MemberExpression':
        visit(node.object, current);
        if (node.computed) {
          visit(node.property, current);
        } else if (node.property.type === 'Identifier') {
          names.add(node.property.name);
        }
        return;
      case 'Property':
        if (node.computed) {
          visit(node.key, current);
        } else if (node.key.type === 'Identifier') {
          names.add(node.key.name);
        }
        visit(node.value, current);
        return;
      case 'MethodDefinition':
      case 'PropertyDefinition':
      case 'AccessorProperty':
        for (const decorator of node.decorators ?? []) {
          visit(decorator, current);
        }
        if (node.computed) {
          visit(node.key, current);
        }
        if (node.value) {
          visit(node.value, current);
        }
        return;
      case 'LabeledStatement':
        visit(node.body, current);
        return;
      case 'BreakStatement':
      case 'ContinueStatement':
        return;
      case 'ImportDeclaration':
        for (const specifier of node.specifiers) {
          names.add(specifier.local.name);
        }
        return;
      case 'ExportNamedDeclaration':
        if (node.declaration) {
          visit(node.declaration, current);
        } else if (!node.source) {
          for (const specifier of node.specifiers) {
            if (specifier.local.type === 'Identifier') {
              visit(specifier.local, current);
            }
          }
        }
        return;
      case 'ExportAllDeclaration':
        return;
      case 'VariableDeclarator':
        visitPattern(node.id, current);
        if (node.init) {
          visit(node.init, current);
        }
        return;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        for (const param of node.params) {
          visitPattern(param, current);
        }
        if (node.body) {
          if (node.body.type === 'BlockStatement') {
            const body = nodeScopes.get(node.body) ?? current;
            for (const statement of node.body.body) {
              visit(statement, body);
            }
          } else {
            visit(node.body, current);
          }
        }
        return;
      case 'ClassDeclaration':
      case 'ClassExpression':
        for (const decorator of node.decorators ?? []) {
          visit(decorator, current);
        }
        if (node.superClass) {
          visit(node.superClass, current);
        }
        visit(node.body, current);
        return;
      case 'CatchClause':
        if (node.param) {
          visitPattern(node.param, current);
        }
        visit(node.body, current);
        return;
      case 'AssignmentExpression':
        if (node.left.type === 'Identifier' || node.left.type.endsWith('Pattern')) {
          markWrites(node.left, current);
        } else {
          visit(node.left, current);
        }
        visit(node.right, current);
        return;
      case 'UpdateExpression':
        if (node.argument.type === 'Identifier') {
          markWrites(node.argument, current);
        } else {
          visit(node.argument, current);
        }
        return;
      case 'ForInStatement':
      case 'ForOfStatement':
        if (node.left.type === 'VariableDeclaration') {
          visit(node.left, current);
        } else {
          markWrites(node.left, current);
        }
        visit(node.right, current);
        visit(node.body, current);
        return;
      case 'TSParameterProperty':
        visitPattern(node.parameter, current);
        return;
      case 'SwitchStatement':
        // The discriminant is evaluated before the switch's own scope exists.
        visit(node.discriminant, scope);
        for (const switchCase of node.cases) {
          visit(switchCase, current);
        }
        return;
      case 'TSAbstractMethodDefinition':
      case 'TSAbstractPropertyDefinition':
      case 'TSAbstractAccessorProperty':
        for (const decorator of node.decorators ?? []) {
          visit(decorator, current);
        }
        if (node.computed) {
          visit(node.key, current);
        }
        return;
      case 'TSImportEqualsDeclaration':
        // `import X = NS.Y` reads `NS`; `import X = require('y')` reads nothing.
        if (node.moduleReference.type !== 'TSExternalModuleReference') {
          reference(node.moduleReference, current);
        }
        return;
      case 'TSEnumDeclaration':
        reserveName(node.id);
        visit(node.body, current);
        return;
      case 'TSModuleDeclaration':
        reserveName(node.id);
        if (node.body) {
          visit(node.body, current);
        }
        return;
      case 'TSEnumMember':
        if (node.initializer) {
          visit(node.initializer, current);
        }
        return;
      default:
        visitChildren(node, current, TYPE_KEYS);
    }
  };

  const declaredProgramScope = enterScope(program, null);
  hoistVars(declaredProgramScope, program);
  for (const statement of program.body) {
    visit(statement as Node, declaredProgramScope);
  }

  const unbound = new Set<string>();
  const unboundValues = new Set<string>();
  for (const { scope, identifier, name, isType } of references) {
    const binding = scope.lookup(name);
    if (binding) {
      binding.references.push(identifier);
      identifierBindings.set(identifier, binding);
    } else if (identifier.type !== 'ExportNamedDeclaration') {
      unbound.add(name);
      if (!isType) {
        unboundValues.add(name);
      }
    }
  }
  for (const { scope, name } of valueOnlyReferences) {
    if (!scope.lookup(name)) {
      unboundValues.add(name);
    }
  }
  // Like Babel, an `export` of a declaration counts as a reference to the bindings it declares,
  // and a TS declaration (an overload, `type X`, `enum X`) as one to the binding of its name.
  for (const [block, scope] of nodeScopes) {
    for (const statement of declarationStatements(block)) {
      const exported =
        (statement.type === 'ExportNamedDeclaration' ||
          statement.type === 'ExportDefaultDeclaration') &&
        !!statement.declaration;
      const declaration = exported ? (statement.declaration as Node) : statement;
      const declared: string[] = [];
      if (declaration.type === 'VariableDeclaration' && exported) {
        const ids: E.BindingIdentifier[] = [];
        for (const declarator of declaration.declarations) {
          patternParts(declarator.id, ids, []);
        }
        declared.push(...ids.map((id) => id.name));
      } else if (
        TS_DECLARATIONS.has(declaration.type) ||
        (exported && EXPORTED_DECLARATIONS.has(declaration.type))
      ) {
        const name = declaredName((declaration as { id?: Node | null }).id);
        if (name !== undefined) {
          declared.push(name);
        }
      }
      for (const name of declared) {
        scope.lookup(name)?.references.push(statement);
      }
    }
  }
  for (const { scope, identifier } of violations) {
    const binding = scope.lookup(identifier.name);
    if (binding) {
      binding.constant = false;
      identifierBindings.set(identifier, binding);
    }
  }

  const tsDeclarationNames = new Set<string>();
  for (const statement of program.body) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
        ? (statement.declaration as Node | null)
        : statement;
    if (
      !declaration ||
      !TS_DECLARATIONS.has(declaration.type) ||
      (declaration.type === 'TSModuleDeclaration' && declaration.kind === 'global')
    ) {
      continue;
    }
    const name = declaredName((declaration as { id?: Node | null }).id);
    if (name !== undefined) {
      tsDeclarationNames.add(name);
    }
  }

  return {
    program: declaredProgramScope,
    names,
    unbound,
    unboundValues,
    tsDeclarationNames,
    bindingOf: (identifier) => identifierBindings.get(identifier),
    scopeOf: (node) => {
      // Linear over scopes; only write paths ask.
      let best = declaredProgramScope;
      for (const [span, scope] of nodeScopes) {
        if (
          span.start <= node.start &&
          node.end <= span.end &&
          span.end - span.start < best.node.end - best.node.start
        ) {
          best = scope;
        }
      }
      return best;
    },
  };
};

/** Generate an unused name: `_meta`, `_meta2`, `_meta3`, … */
export const generateUid = (info: ScopeInfo, name: string) => {
  let uid = `_${name}`;
  for (let index = 2; info.names.has(uid); index++) {
    uid = `_${name}${index}`;
  }
  info.names.add(uid);
  return uid;
};

/** Whether the name an `export { local }` refers to is declared in the module. */
export const isDeclared = (module: { scopes: ScopeInfo }, local: E.IdentifierReference) =>
  !!module.scopes.bindingOf(local) || module.scopes.tsDeclarationNames.has(local.name);
