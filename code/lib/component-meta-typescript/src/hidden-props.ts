import type ts from 'typescript';

import type { DocgenTypeChecker, DocgenTypeScript } from './docgen-typescript.ts';

/**
 * The library types whose props are left out, as the component writes them: `ModalProps` for
 * `interface Props extends ModalProps`. `fileName` is where to read them and `count` how many are
 * left out.
 */
export type HiddenProps = { name: string; fileName: string; count: number }[];

type NodeGuards = Pick<DocgenTypeScript, 'isInterfaceDeclaration' | 'isTypeAliasDeclaration'>;
type TypeScript = NodeGuards &
  Pick<
    DocgenTypeScript,
    | 'ObjectFlags'
    | 'isIntersectionTypeNode'
    | 'isParenthesizedTypeNode'
    | 'isTypeLiteralNode'
    | 'isUnionTypeNode'
    | 'printNode'
  >;
type Checker = Pick<
  DocgenTypeChecker,
  | 'getBaseTypes'
  | 'getDeclaredTypeOfSymbol'
  | 'getSymbolAtLocation'
  | 'getTypeAtLocation'
  | 'typeToString'
>;

// Count inherited props per external file and per declaring type. Direct and inline props
// stay visible even when the component and its base types share a declaration file.
const LARGE_SOURCE_THRESHOLD = 30;

export function getParentDeclaration(
  typescript: NodeGuards,
  declaration: ts.Declaration | undefined
): ts.InterfaceDeclaration | ts.TypeAliasDeclaration | undefined {
  // Walk up the AST from the property's parent to find the enclosing named type.
  // Props declared in type literals inside intersections (e.g. `type T = { prop: X } & Base`)
  // have the chain: PropertySignature → TypeLiteralNode → IntersectionTypeNode → TypeAliasDeclaration
  let node: ts.Node | undefined = declaration?.parent;
  while (node) {
    if (typescript.isInterfaceDeclaration(node) || typescript.isTypeAliasDeclaration(node)) {
      return node;
    }
    node = node.parent;
  }

  return undefined;
}

function groupBy<T, K>(items: T[], getKey: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = getKey(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}

// Generated declaration files such as Panda's styled-system can add hundreds of props even outside
// node_modules.
const isLibraryFile = (fileName: string) =>
  fileName.includes('node_modules') || fileName.endsWith('.d.ts');

const isMapped = (typescript: TypeScript, type: ts.Type) =>
  !!((type as ts.ObjectType).objectFlags & typescript.ObjectFlags.Mapped);

// The few props the component's own type selects with `Pick<HTMLButtonAttributes, 'disabled' | 'type'>`
// are its own choice, also next to a type that brings the rest of the same file. That holds for a
// small `Pick` a library names too, when the component writes that name. A `Pick` further inside a
// library type is the library's choice.
function pickedProps(typescript: TypeScript, checker: Checker, type: ts.Type): string[] {
  if (isMapped(typescript, type)) {
    const props = type.getProperties();
    return props.length > LARGE_SOURCE_THRESHOLD ? [] : props.map((prop) => prop.getName());
  }
  const declaration = (type.aliasSymbol ?? type.getSymbol())?.getDeclarations()?.[0];
  if (declaration && isLibraryFile(declaration.getSourceFile().fileName)) {
    return [];
  }
  if (type.isUnion() || type.isIntersection()) {
    return type.types.flatMap((member) => pickedProps(typescript, checker, member));
  }
  // `Props<T>` refers to the interface that declares the base types.
  const symbol = type.getSymbol();
  const declared = type.isClassOrInterface()
    ? type
    : symbol && checker.getDeclaredTypeOfSymbol(symbol);
  return declared?.isClassOrInterface()
    ? checker.getBaseTypes(declared).flatMap((base) => pickedProps(typescript, checker, base))
    : [];
}

// TypeScript prints a type nobody named in full. Longer than this, such as the `Omit` with dozens
// of keys that a library computes, it says little.
const MAX_PRINTED_LENGTH = 80;

type Parent = { type: ts.Type; name: string };

function memberNodes(typescript: TypeScript, node: ts.TypeNode): ts.TypeNode[] {
  if (typescript.isIntersectionTypeNode(node) || typescript.isUnionTypeNode(node)) {
    return node.types.flatMap((member) => memberNodes(typescript, member));
  }
  return typescript.isParenthesizedTypeNode(node) ? memberNodes(typescript, node.type) : [node];
}

// The library types the props type extends, as its declaration writes them: `ModalProps` in
// `interface Props extends ModalProps` and `Omit<HTMLInputAttributes, 'type'>` in an intersection.
function writtenParents(
  typescript: TypeScript,
  checker: Checker,
  type: ts.Type,
  seen = new Set<ts.Type>()
): Parent[] {
  if (seen.has(type)) {
    return [];
  }
  seen.add(type);
  // On one line and without comments, however the declaration is formatted.
  const written = (node: ts.TypeNode) =>
    typescript.printNode(node, (child, visitChildren) => visitChildren(child)).replace(/\s+/g, ' ');
  // A library type is a parent, and a type of the project is looked into in turn.
  const parentsOf = (parent: ts.Type, name: string | undefined) => {
    const alias = parent.aliasSymbol?.getDeclarations()?.[0];
    const local = alias && !isLibraryFile(alias.getSourceFile().fileName) ? alias : undefined;
    // `type Props = Omit<HTMLLabelAttributes, 'id'>` gives the library's `Omit` the local alias.
    const symbol = local ? parent.getSymbol() : (parent.aliasSymbol ?? parent.getSymbol());
    const declaration = symbol?.getDeclarations()?.[0];
    if (!declaration || !isLibraryFile(declaration.getSourceFile().fileName)) {
      return writtenParents(typescript, checker, parent, seen);
    }
    // The name of a local alias means nothing outside the component, so print what it stands for.
    const definition =
      local && typescript.isTypeAliasDeclaration(local) && !local.typeParameters?.length
        ? written(local.type)
        : name;
    // `{ ref?: Ref<Element> }` has no name to extend.
    return !definition || typescript.isTypeLiteralNode(declaration)
      ? []
      : [{ type: parent, name: definition }];
  };

  // `(props: ModalProps & { own?: string })` has no declaration to read.
  if (!type.aliasSymbol && (type.isUnion() || type.isIntersection())) {
    return type.types.flatMap((member) => {
      const printed = checker.typeToString(member);
      return parentsOf(member, printed.length > MAX_PRINTED_LENGTH ? undefined : printed);
    });
  }
  const declarations = (type.aliasSymbol ?? type.getSymbol())?.getDeclarations() ?? [];
  const nodes = declarations.flatMap((declaration): ts.TypeNode[] => {
    if (typescript.isInterfaceDeclaration(declaration)) {
      return (declaration.heritageClauses ?? []).flatMap((clause) => [...clause.types]);
    }
    // The members of a generic alias are written in terms of its type parameters.
    return typescript.isTypeAliasDeclaration(declaration) && !declaration.typeParameters?.length
      ? memberNodes(typescript, declaration.type)
      : [];
  });
  return nodes.flatMap((node) => parentsOf(checker.getTypeAtLocation(node), written(node)));
}

function propNames(type: ts.Type): string[] {
  return type.isUnion()
    ? type.types.flatMap(propNames)
    : type.getProperties().map((prop) => prop.getName());
}

function mostCommon(values: string[]): string {
  return [...groupBy(values, (value) => value)].toSorted(
    ([, a], [, b]) => b.length - a.length
  )[0][0];
}

/**
 * Find the props of `propsType` to leave out of the docs: those a library type brings by the dozen,
 * such as the attributes of `ButtonHTMLAttributes`. `hiddenProps` names the library types the
 * component extends that bring them.
 */
export function hideBulkProps(
  typescript: TypeScript,
  checker: Checker,
  properties: ts.Symbol[],
  propsType: ts.Type
): { hidden: Set<string>; hiddenProps: HiddenProps } {
  const direct = propsType.getSymbol();
  const alias = propsType.aliasSymbol;
  const picked = new Set(pickedProps(typescript, checker, propsType));
  const candidates = properties.flatMap((prop) => {
    if (picked.has(prop.getName())) {
      return [];
    }
    const origins = [];
    for (const declaration of prop.getDeclarations() ?? []) {
      const source = declaration.getSourceFile().fileName;
      if (!isLibraryFile(source)) {
        return [];
      }
      const parent = getParentDeclaration(typescript, declaration);
      const symbol = parent && checker.getSymbolAtLocation(parent.name);
      if (!symbol || symbol === direct || symbol === alias) {
        return [];
      }
      origins.push({ source, parent: symbol });
    }
    return origins.length ? [{ prop, origins }] : [];
  });

  // Count each prop once per file and once per interface, including module augmentations.
  const counts = new Map<string | ts.Symbol, number>();
  for (const { origins } of candidates) {
    for (const key of new Set(origins.flatMap(({ source, parent }) => [source, parent]))) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  // A small interface may redeclare a prop from a large one in either order of an intersection.
  const isBulk = (key: string | ts.Symbol) => (counts.get(key) ?? 0) > LARGE_SOURCE_THRESHOLD;
  const hidden = candidates.flatMap(({ prop, origins }) =>
    origins.every(({ source, parent }) => isBulk(source) || isBulk(parent))
      ? [{ name: prop.getName(), ...origins[0] }]
      : []
  );

  // Each hidden prop counts for the first type that brings it.
  const unclaimed = new Map(hidden.map((prop) => [prop.name, prop]));
  const hiddenProps: HiddenProps = [];
  for (const { type, name } of hidden.length
    ? writtenParents(typescript, checker, propsType)
    : []) {
    const claimed = [...new Set(propNames(type))].flatMap((prop) => unclaimed.get(prop) ?? []);
    if (claimed.length === 0) {
      continue;
    }
    claimed.forEach((prop) => unclaimed.delete(prop.name));
    const declaration = (type.aliasSymbol ?? type.getSymbol())?.getDeclarations()?.[0];
    hiddenProps.push({
      name,
      // `Omit` is declared by TypeScript, so point at the file that declares its props.
      fileName:
        declaration && !isMapped(typescript, type)
          ? declaration.getSourceFile().fileName
          : mostCommon(claimed.map(({ source }) => source)),
      count: claimed.length,
    });
  }
  // The other hidden props come from a type the declaration does not write, as with a library
  // component used directly. They are named by the type that declares them. Sorted, because the two
  // TypeScript APIs meet the props in a different order.
  const declared = Array.from(
    groupBy([...unclaimed.values()], ({ parent }) => parent),
    ([parent, props]) => ({
      name: parent.getName(),
      fileName: props[0].source,
      count: props.length,
    })
  ).toSorted(
    (a, b) =>
      a.fileName.localeCompare(b.fileName) || b.count - a.count || a.name.localeCompare(b.name)
  );

  return {
    hidden: new Set(hidden.map(({ name }) => name)),
    hiddenProps: [...hiddenProps, ...declared],
  };
}
