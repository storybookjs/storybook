import type ts from 'typescript';
import type { DocgenTypeChecker, DocgenTypeScript } from '@storybook/component-meta-typescript';

// TypeScript 7 sorts the members of a union, and TypeScript 6 orders them by when its checker first
// met each type. Docs show a union in the order its declaration gives, with `null` and `undefined`
// last, as TypeScript 6 prints them.

const NULLISH = ['null', 'undefined'];

const MAX_ALIAS_DEPTH = 5;

export function declaredUnionMembers(
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  node: ts.TypeNode | undefined,
  depth = 0
): string[] {
  if (!node || depth > MAX_ALIAS_DEPTH) {
    return [];
  }
  if (typescript.isParenthesizedTypeNode(node)) {
    return declaredUnionMembers(typescript, checker, node.type, depth);
  }
  if (typescript.isUnionTypeNode(node)) {
    return node.types.flatMap((member) => {
      const nested = declaredUnionMembers(typescript, checker, member, depth);
      return nested.length > 1 ? nested : [printTypeNode(typescript, checker, member)];
    });
  }
  if (typescript.isTypeReferenceNode(node) && !node.typeArguments) {
    const symbol = checker.getSymbolAtLocation(node.typeName);
    const aliased =
      symbol && symbol.flags & typescript.SymbolFlags.Alias
        ? checker.getAliasedSymbol(symbol)
        : symbol;
    const alias = aliased?.declarations?.find(typescript.isTypeAliasDeclaration);
    return alias ? declaredUnionMembers(typescript, checker, alias.type, depth + 1) : [];
  }
  return [];
}

/** The declared members of each of `nodes` in turn, without repeats. */
export function declaredMembersOf(
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  nodes: (ts.TypeNode | undefined)[]
): string[] {
  const members = nodes.flatMap((node) => {
    if (!node) {
      return [];
    }
    const union = declaredUnionMembers(typescript, checker, node);
    return union.length > 0 ? union : [printTypeNode(typescript, checker, node)];
  });
  return [...new Set(members)];
}

const printTypeNode = (
  typescript: DocgenTypeScript,
  checker: DocgenTypeChecker,
  node: ts.TypeNode
) =>
  checker.typeToString(
    checker.getTypeFromTypeNode(node),
    undefined,
    typescript.TypeFormatFlags.NoTruncation
  );

export function sortByDeclaration<Item>(
  items: Item[],
  declared: string[],
  textOf: (item: Item) => string
): Item[] {
  const position = (item: Item) => {
    const text = textOf(item);
    const nullish = NULLISH.indexOf(text);
    if (nullish !== -1) {
      return declared.length + 1 + nullish;
    }
    const index = declared.indexOf(text);
    return index === -1 ? declared.length : index;
  };
  // A union with no declaration to follow, such as the keys of an object, gets the order of
  // TypeScript 7 on TypeScript 6 too when it holds literals only, as the React docgen does.
  const undeclared = items.filter((item) => position(item) === declared.length);
  const byValue = undeclared.every((item) => literalValue(textOf(item)) !== undefined);
  return items.toSorted(
    (a, b) =>
      position(a) - position(b) ||
      (byValue ? compareLiterals(literalValue(textOf(a))!, literalValue(textOf(b))!) : 0)
  );
}

function literalValue(text: string): string | number | undefined {
  if (/^-?\d+(\.\d+)?$/.test(text)) {
    return Number(text);
  }
  if (!text.startsWith('"')) {
    return undefined;
  }
  try {
    return JSON.parse(text) as string;
  } catch {
    return undefined;
  }
}

function compareLiterals(a: string | number, b: string | number): number {
  if (typeof a === 'number' || typeof b === 'number') {
    return typeof a !== 'number' ? 1 : typeof b !== 'number' ? -1 : a - b;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

export function printInDeclaredOrder(text: string, declared: string[]): string {
  const members = splitUnion(text);
  return members.length < 2
    ? text
    : sortByDeclaration(members, declared, (member) => member).join(' | ');
}

// A function type such as `() => A | B` is one member: its ` | ` belongs to the return type.
function splitUnion(text: string): string[] {
  const members: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quote) {
      if (character === '\\') {
        index++;
      } else if (character === quote) {
        quote = undefined;
      }
    } else if (character === '"' || character === "'" || character === '`') {
      quote = character;
    } else if ('([{<'.includes(character)) {
      depth++;
    } else if (')]}'.includes(character) || (character === '>' && text[index - 1] !== '=')) {
      depth--;
    } else if (depth === 0 && text.startsWith('=>', index)) {
      return [text];
    } else if (depth === 0 && text.startsWith(' | ', index)) {
      members.push(text.slice(start, index));
      start = index + 3;
      index += 2;
    }
  }
  members.push(text.slice(start));
  return members;
}
