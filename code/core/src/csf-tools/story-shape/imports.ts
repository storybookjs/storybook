import { type E, type Node, children } from '../estree/ast.ts';
import type { SourceEditor } from '../estree/editor.ts';

export interface ImportBinding {
  /** Module specifier the local name is imported from. */
  importId: string;
  /** Original export name; `'default'` or `'*'` for default/namespace imports. */
  importName: string;
  /** True when the binding comes from `import type` or `import { type X }`. */
  isTypeOnly?: boolean;
}

/** True for `import { type X }` specifiers, which carry no runtime binding. */
export const isTypeSpecifier = (
  s: E.ImportSpecifier | E.ImportDefaultSpecifier | E.ImportNamespaceSpecifier
): boolean => s.type === 'ImportSpecifier' && s.importKind === 'type';

/** Exported name behind an import specifier, incl. string-named exports. */
export const importedName = (im: E.ModuleExportName): string =>
  im.type === 'Identifier' ? im.name : (im as E.StringLiteral).value;

export interface CollectImportBindingsOptions {
  /** Include `import type` declarations and inline `type` specifiers. Defaults to `false`. */
  includeTypes?: boolean;
}

/** Map of local identifier → import binding for a file's imports (type-only skipped by default). */
export function collectImportBindings(
  program: E.Program,
  options?: CollectImportBindingsOptions
): Map<string, ImportBinding> {
  const includeTypes = options?.includeTypes ?? false;
  const localToImport = new Map<string, ImportBinding>();

  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') {
      continue;
    }
    const declarationIsType = statement.importKind === 'type';
    if (declarationIsType && !includeTypes) {
      continue;
    }
    const importId = statement.source.value;
    for (const s of statement.specifiers) {
      const specifierIsType = declarationIsType || isTypeSpecifier(s);
      if (specifierIsType && !includeTypes) {
        continue;
      }
      // Keep a value binding if one is already recorded for the same local name.
      const existing = localToImport.get(s.local.name);
      if (existing && !existing.isTypeOnly && specifierIsType) {
        continue;
      }
      const typeFlag = specifierIsType ? { isTypeOnly: true as const } : {};
      if (s.type === 'ImportDefaultSpecifier') {
        localToImport.set(s.local.name, { importId, importName: 'default', ...typeFlag });
      } else if (s.type === 'ImportNamespaceSpecifier') {
        localToImport.set(s.local.name, { importId, importName: '*', ...typeFlag });
      } else {
        localToImport.set(s.local.name, {
          importId,
          importName: importedName(s.imported),
          ...typeFlag,
        });
      }
    }
  }

  return localToImport;
}

function rootTypeIdentifier(node: Node | null | undefined): string | undefined {
  let target = node;
  while (target?.type === 'TSQualifiedName' || target?.type === 'MemberExpression') {
    target = target.type === 'TSQualifiedName' ? target.left : target.object;
  }
  return target?.type === 'Identifier' ? target.name : undefined;
}

function typeParamName(param: Node | null | undefined): string | undefined {
  if (!param || param.type !== 'TSTypeParameter') {
    return undefined;
  }
  const name = (param as { name?: Node | string }).name;
  if (typeof name === 'string') {
    return name;
  }
  return name?.type === 'Identifier' ? name.name : undefined;
}

function collectBlockTypeDeclarations(body: readonly Node[], target: Set<string>) {
  for (const stmt of body) {
    const decl =
      (stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration') &&
      stmt.declaration
        ? (stmt.declaration as Node)
        : stmt;
    if (
      decl.type === 'TSTypeAliasDeclaration' ||
      decl.type === 'TSInterfaceDeclaration' ||
      decl.type === 'TSEnumDeclaration' ||
      decl.type === 'TSModuleDeclaration'
    ) {
      const id = (decl as { id?: Node | null }).id;
      if (id?.type === 'Identifier') {
        target.add(id.name);
      }
    }
  }
}

/**
 * Names a snippet references without declaring them, covering both runtime/JSX references
 * (`editor.scopes.unbound`) and TypeScript `: Type` annotations, while respecting local value
 * bindings, local TS declarations, and scoped type parameters.
 */
export function collectUnboundIdentifiers(editor: SourceEditor): Set<string> {
  const unbound = new Set<string>();
  const topLevelTypeDecls = editor.scopes.tsDeclarationNames;
  for (const name of editor.scopes.unbound) {
    if (!topLevelTypeDecls.has(name)) {
      unbound.add(name);
    }
  }

  const visitAnnotation = (node: Node, typeScope: ReadonlySet<string>) => {
    let nextTypeScope = typeScope;
    const typeParams = (node as { typeParameters?: { params?: Node[] } | null }).typeParameters
      ?.params;
    if (typeParams && typeParams.length > 0) {
      const extended = new Set(typeScope);
      for (const param of typeParams) {
        const name = typeParamName(param);
        if (name) {
          extended.add(name);
        }
      }
      nextTypeScope = extended;
    }
    if (node.type === 'TSMappedType' || node.type === 'TSInferType') {
      const name = typeParamName((node as { typeParameter?: Node | null }).typeParameter);
      if (name) {
        const extended = new Set(nextTypeScope);
        extended.add(name);
        nextTypeScope = extended;
      }
    }

    switch (node.type) {
      case 'TSTypeReference': {
        const name = rootTypeIdentifier(node.typeName);
        if (
          name &&
          name !== 'const' &&
          !nextTypeScope.has(name) &&
          !editor.scopes.scopeOf(node).lookup(name)
        ) {
          unbound.add(name);
        }
        break;
      }
      case 'TSTypeQuery': {
        const name = rootTypeIdentifier(node.exprName);
        if (name && !editor.scopes.scopeOf(node).lookup(name)) {
          unbound.add(name);
        }
        break;
      }
      case 'TSClassImplements':
      case 'TSInterfaceHeritage': {
        const name = rootTypeIdentifier(node.expression);
        if (name && !nextTypeScope.has(name) && !editor.scopes.scopeOf(node).lookup(name)) {
          unbound.add(name);
        }
        break;
      }
    }

    for (const child of children(node)) {
      visitAnnotation(child, nextTypeScope);
    }
  };

  const visit = (node: Node, typeScope: ReadonlySet<string>) => {
    let nextTypeScope = typeScope;
    const typeParams = (node as { typeParameters?: { params?: Node[] } | null }).typeParameters
      ?.params;
    if (typeParams && typeParams.length > 0) {
      const extended = new Set(typeScope);
      for (const param of typeParams) {
        const name = typeParamName(param);
        if (name) {
          extended.add(name);
        }
      }
      nextTypeScope = extended;
    }
    if (node.type === 'BlockStatement' || node.type === 'TSModuleBlock') {
      const extended = new Set(nextTypeScope);
      collectBlockTypeDeclarations(node.body as Node[], extended);
      nextTypeScope = extended;
    }

    if (node.type === 'TSTypeAnnotation') {
      visitAnnotation(node, nextTypeScope);
      return;
    }

    for (const child of children(node)) {
      visit(child, nextTypeScope);
    }
  };

  visit(editor.program, new Set(topLevelTypeDecls));
  return unbound;
}
