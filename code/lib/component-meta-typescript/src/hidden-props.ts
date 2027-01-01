import type ts from 'typescript';

import type { DocgenTypeChecker, DocgenTypeScript } from './docgen-typescript.ts';

/**
 * The props left out, per library file that declares them: how many, and the types that declare them
 * there, such as `DOMAttributes` and `AriaAttributes` in the declaration file of `@types/react`.
 */
export type HiddenProps = { fileName: string; types: string[]; count: number }[];

type NodeGuards = Pick<DocgenTypeScript, 'isInterfaceDeclaration' | 'isTypeAliasDeclaration'>;
type TypeScript = NodeGuards & Pick<DocgenTypeScript, 'ObjectFlags'>;
type Checker = Pick<
  DocgenTypeChecker,
  'getBaseTypes' | 'getDeclaredTypeOfSymbol' | 'getSymbolAtLocation'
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

// The few props the component's own type selects with `Pick<HTMLButtonAttributes, 'disabled' | 'type'>`
// are its own choice, also next to a type that brings the rest of the same file. That holds for a
// small `Pick` a library names too, when the component writes that name. A `Pick` further inside a
// library type is the library's choice.
function pickedProps(typescript: TypeScript, checker: Checker, type: ts.Type): string[] {
  if ((type as ts.ObjectType).objectFlags & typescript.ObjectFlags.Mapped) {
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

/**
 * Find the props of `propsType` to leave out of the docs: those a library type brings by the dozen,
 * such as the attributes of `ButtonHTMLAttributes`. `hiddenProps` says where they are declared.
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

  // Sorted, because the two TypeScript APIs meet the props in a different order.
  const hiddenProps = Array.from(
    groupBy(hidden, ({ source }) => source),
    ([fileName, inFile]) => ({
      fileName,
      types: Array.from(
        groupBy(inFile, ({ parent }) => parent),
        ([parent, { length }]) => ({ name: parent.getName(), length })
      )
        .toSorted((a, b) => b.length - a.length || a.name.localeCompare(b.name))
        .map(({ name }) => name),
      count: inFile.length,
    })
  ).toSorted((a, b) => a.fileName.localeCompare(b.fileName));

  return {
    hidden: new Set(hidden.map(({ name }) => name)),
    hiddenProps,
  };
}
