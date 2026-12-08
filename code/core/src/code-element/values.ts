import type { SyntaxNode } from '@lezer/common';
import { parser } from '@lezer/javascript';

import type { CodeValue } from './types.ts';

// The parser of CodeMirror's `tsxLanguage`, so the reader and the editor read code alike.
export const javascript = parser.configure({ dialect: 'jsx ts' });

export const childrenOf = (node: SyntaxNode) => {
  const nodes: SyntaxNode[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    nodes.push(child);
  }
  return nodes;
};

// An expression as the value it writes out, and as its code where it says anything else.
export function readExpression(expression: string): CodeValue {
  const code = expression.trim();
  // In parentheses `{ a: 1 }` is an object, not a block.
  const text = `(${code})`;
  const tree = javascript.parse(text);
  let sound = true;
  tree.iterate({
    enter: ({ type }) => {
      sound &&= !type.isError;
    },
  });
  const parentheses = tree.topNode.firstChild?.firstChild;
  const [, node, ...rest] = parentheses ? childrenOf(parentheses) : [];
  const whole =
    sound &&
    parentheses?.name === 'ParenthesizedExpression' &&
    parentheses.to === text.length &&
    rest.length === 1;
  return (whole && node && literal(node, text)) || { code };
}

function literal(node: SyntaxNode, text: string): { value: unknown } | undefined {
  const code = text.slice(node.from, node.to);
  switch (node.name) {
    case 'String':
      return string(code);
    case 'Number':
      return number(code);
    case 'UnaryExpression': {
      const [sign, operand, ...rest] = childrenOf(node);
      const positive =
        sign && text[sign.from] === '-' && operand?.name === 'Number' && rest.length === 0
          ? number(text.slice(operand.from, operand.to))
          : undefined;
      return positive && { value: -positive.value };
    }
    case 'ParenthesizedExpression': {
      const [, inner, ...rest] = childrenOf(node);
      return inner && rest.length === 1 ? literal(inner, text) : undefined;
    }
    case 'BooleanLiteral':
      return { value: code === 'true' };
    case 'null':
      return { value: null };
    case 'VariableName':
      return code === 'undefined' ? { value: undefined } : undefined;
    case 'ArrayExpression': {
      const items = members(node)?.map((item) => literal(item, text));
      return items?.every((item) => item !== undefined)
        ? { value: items.map((item) => item.value) }
        : undefined;
    }
    case 'ObjectExpression': {
      const entries = members(node)?.map((property) => entry(property, text));
      return entries?.every((item) => item !== undefined)
        ? { value: Object.fromEntries(entries) }
        : undefined;
    }
    default:
      return undefined;
  }
}

// What stands between the brackets of an array or an object, or nothing where it is more than
// members with a comma between them: an array with a hole reads as code.
function members(node: SyntaxNode) {
  const parts = childrenOf(node).slice(1, -1);
  return parts.some((part, index) => (part.name === ',') !== (index % 2 === 1))
    ? undefined
    : parts.filter((part) => part.name !== ',');
}

function entry(property: SyntaxNode, text: string): [string, unknown] | undefined {
  const [key, colon, value, ...rest] = childrenOf(property);
  if (property.name !== 'Property' || colon?.name !== ':' || !value || rest.length > 0) {
    return undefined;
  }
  const code = text.slice(key.from, key.to);
  const name = key.name === 'PropertyDefinition' ? { value: code } : literal(key, text);
  const item = literal(value, text);
  // `__proto__: x`, quoted or not, sets the prototype of the object instead of a property.
  return name && item && String(name.value) !== '__proto__'
    ? [String(name.value), item.value]
    : undefined;
}

function number(code: string) {
  const value = Number(code.replaceAll('_', ''));
  return Number.isNaN(value) ? undefined : { value };
}

const ESCAPES: Record<string, string> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: '\b',
  f: '\f',
  v: '\v',
  0: '\0',
};

function string(code: string) {
  try {
    const value = code
      .slice(1, -1)
      .replace(
        /\\(?:u\{([\da-fA-F]+)\}|u([\da-fA-F]{4})|x([\da-fA-F]{2})|(\r\n|[^]))/g,
        (_, point?: string, unit?: string, byte?: string, character = '') =>
          character
            ? // A backslash before a line break carries the string on to the next line.
              /[\r\n\u2028\u2029]/.test(character)
              ? ''
              : (ESCAPES[character] ?? character)
            : String.fromCodePoint(parseInt((point ?? unit ?? byte)!, 16))
      );
    return { value };
  } catch {
    // `\u{…}` names no character beyond the last code point.
    return undefined;
  }
}

const ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', '\u00a0'],
]);

const REFERENCE = /&(?:#x([\da-fA-F]+)|#(\d+)|(\w+));/g;

// Text of markup with its character references read, or nothing where one is not read here: one
// of the two thousand named ones that are not listed, or a number that is no character.
export function decodeEntities(text: string): string | undefined {
  const characters = [...text.matchAll(REFERENCE)].map(([, hex, decimal, name]) => {
    const point = parseInt(hex ?? decimal, hex ? 16 : 10);
    return name ? ENTITIES.get(name) : point <= 0x10ffff ? String.fromCodePoint(point) : undefined;
  });
  return characters.includes(undefined)
    ? undefined
    : text.replace(REFERENCE, () => characters.shift()!);
}
