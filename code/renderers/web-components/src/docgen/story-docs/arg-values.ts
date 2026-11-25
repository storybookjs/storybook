import {
  type ESTree as E,
  type ESTreeNode as Node,
  type StoryConstants,
  calledMethodName,
  staticKey,
  oneLineTextOf,
  templateParts,
  unwrapExpression,
} from 'storybook/internal/csf-tools';

export type ArgValue =
  | { kind: 'value'; value: unknown }
  | { kind: 'function' }
  | { kind: 'unset' }
  | { kind: 'unresolved'; source: string };
export const FAILED = Symbol('failed');

export const isFunctionNode = (node: Node): boolean =>
  node.type === 'ArrowFunctionExpression' ||
  node.type === 'FunctionExpression' ||
  node.type === 'FunctionDeclaration';

// Value of a string, number, boolean or `null` literal, or `FAILED` for any other node.
export const primitiveLiteralValue = (node: Node): unknown => {
  if (node.type !== 'Literal') {
    return FAILED;
  }
  if (['string', 'number', 'boolean'].includes(typeof node.value)) {
    return node.value;
  }
  return node.value === null && !('regex' in node) && !('bigint' in node) ? null : FAILED;
};

// Reads only literals; a story's arg values go through `argEvaluator`.
export const evaluateArgValue = (node: Node): ArgValue => argValueOf(node, evaluate(node));

// HTML cannot declare the constants a story's args read, so an arg value is worked out instead.
export function argEvaluator(constants: StoryConstants): (node: Node) => ArgValue {
  const values = new Map<string, unknown>();
  const withConstants: Scope = {
    constant: (name) => {
      const declared = constants.declarations.get(name);
      if (!declared) {
        return NOT_A_CONSTANT;
      }
      if (!values.has(name)) {
        values.set(name, evaluate(declared.value, withConstants));
      }
      return values.get(name);
    },
  };
  // A value from another module reads its own names, so only one reading this file's reads them.
  return (node) =>
    argValueOf(node, evaluate(node, constants.readBy(node).size > 0 ? withConstants : COMPUTED));
}

const argValueOf = (node: Node, value: unknown): ArgValue => {
  if (value === FAILED) {
    const unwrapped = unwrapExpression(node);
    return isFunctionNode(unwrapped)
      ? { kind: 'function' }
      : { kind: 'unresolved', source: oneLineTextOf(node) };
  }
  if (value === undefined) {
    return { kind: 'unset' };
  }
  return { kind: 'value', value };
};

const NOT_A_CONSTANT = Symbol('not a constant');

// Without a scope only literals are read; with one, expressions are worked out too.
interface Scope {
  constant?: (name: string) => unknown;
}

const COMPUTED: Scope = {};

// A subset of the reading methods of core's `unchanging-binding.ts`.
const EVALUATED_METHODS = new Set(
  (
    'at charAt concat endsWith includes indexOf join lastIndexOf padEnd padStart repeat ' +
    'replace replaceAll slice startsWith substring toLowerCase toUpperCase trim trimEnd trimStart'
  ).split(' ')
);

const BINARY: Record<string, (left: unknown, right: unknown) => unknown> = {
  '+': (left, right) => (left as string) + (right as string),
  '-': (left, right) => (left as number) - (right as number),
  '*': (left, right) => (left as number) * (right as number),
  '/': (left, right) => (left as number) / (right as number),
  '%': (left, right) => (left as number) % (right as number),
  '===': (left, right) => left === right,
  '!==': (left, right) => left !== right,
  '<': (left, right) => (left as number) < (right as number),
  '<=': (left, right) => (left as number) <= (right as number),
  '>': (left, right) => (left as number) > (right as number),
  '>=': (left, right) => (left as number) >= (right as number),
};

const isPrimitive = (value: unknown) => value === null || typeof value !== 'object';

const evaluate = (node: Node, scope?: Scope): unknown | typeof FAILED => {
  let unwrapped = unwrapExpression(node);
  // `lines?.length` reads as `lines.length`: a missing object fails either way.
  while (unwrapped.type === 'ChainExpression') {
    unwrapped = unwrapExpression(unwrapped.expression);
  }
  const read = (child: Node) => evaluate(child, scope);
  if (scope) {
    const constant =
      unwrapped.type === 'Identifier' && scope.constant
        ? scope.constant(unwrapped.name)
        : NOT_A_CONSTANT;
    if (constant !== NOT_A_CONSTANT) {
      return constant;
    }
    const computed = readConstantExpression(unwrapped, read);
    if (computed !== FAILED) return computed;
  }
  const literal = primitiveLiteralValue(unwrapped);
  if (literal !== FAILED) return literal;
  if (unwrapped.type === 'Identifier' && unwrapped.name === 'undefined') return undefined;
  if (unwrapped.type === 'UnaryExpression' && unwrapped.operator === 'void') return undefined;
  if (
    unwrapped.type === 'UnaryExpression' &&
    (unwrapped.operator === '-' || unwrapped.operator === '+') &&
    unwrapped.argument.type === 'Literal' &&
    typeof unwrapped.argument.value === 'number'
  ) {
    return unwrapped.operator === '-' ? -unwrapped.argument.value : unwrapped.argument.value;
  }
  const parts = templateParts(unwrapped);
  if (parts && parts.expressions.length === 0) {
    return parts.quasis[0] ?? FAILED;
  }
  if (isFunctionNode(unwrapped)) return FAILED;
  if (unwrapped.type === 'ArrayExpression') return evaluateArray(unwrapped, read);
  if (unwrapped.type === 'ObjectExpression') return evaluateObject(unwrapped, read);
  return FAILED;
};

const readConstantExpression = (
  node: Node,
  read: (child: Node) => unknown
): unknown | typeof FAILED => {
  const parts = templateParts(node);
  if (parts) {
    let text = parts.quasis[0] ?? '';
    for (const [index, expression] of parts.expressions.entries()) {
      const value = read(expression);
      if (value === FAILED || !isPrimitive(value)) return FAILED;
      text += String(value) + (parts.quasis[index + 1] ?? '');
    }
    return text;
  }
  if (node.type === 'MemberExpression') {
    const object = read(node.object);
    const key = node.computed
      ? read(node.property)
      : node.property.type === 'Identifier'
        ? node.property.name
        : FAILED;
    if (object === FAILED || object === null || object === undefined || key === FAILED) {
      return FAILED;
    }
    if (typeof key !== 'string' && typeof key !== 'number') return FAILED;
    return Object.hasOwn(Object(object), key)
      ? (object as Record<string | number, unknown>)[key]
      : FAILED;
  }
  if (node.type === 'CallExpression') {
    const method = calledMethodName(node.callee);
    const callee = unwrapExpression(node.callee);
    if (!method || !EVALUATED_METHODS.has(method) || callee.type !== 'MemberExpression') {
      return FAILED;
    }
    const receiver = read(callee.object);
    const args = node.arguments.map((argument) =>
      argument.type === 'SpreadElement' ? FAILED : read(argument)
    );
    if (
      (typeof receiver !== 'string' && !Array.isArray(receiver)) ||
      args.some((value) => value === FAILED || !isPrimitive(value))
    ) {
      return FAILED;
    }
    const fn = (receiver as unknown as Record<string, unknown>)[method];
    if (typeof fn !== 'function') return FAILED;
    try {
      return fn.apply(receiver, args);
    } catch {
      // `'a'.repeat(-1)` throws in the story too.
      return FAILED;
    }
  }
  if (node.type === 'BinaryExpression' && Object.hasOwn(BINARY, node.operator)) {
    const left = read(node.left);
    const right = read(node.right);
    if (left === FAILED || right === FAILED || !isPrimitive(left) || !isPrimitive(right)) {
      return FAILED;
    }
    const result = BINARY[node.operator](left, right);
    // `NaN` and `Infinity` have no form a snippet can print everywhere.
    return typeof result === 'number' && !Number.isFinite(result) ? FAILED : result;
  }
  return FAILED;
};

const evaluateArray = (
  node: E.ArrayExpression,
  read: (child: Node) => unknown
): unknown[] | typeof FAILED => {
  const values: unknown[] = [];
  for (const element of node.elements) {
    if (element === null || element.type === 'SpreadElement') {
      return FAILED;
    }
    const value = read(element);
    if (value === FAILED) {
      return FAILED;
    }
    values.push(value);
  }
  return values;
};
const evaluateObject = (
  node: E.ObjectExpression,
  read: (child: Node) => unknown
): Record<string, unknown> | typeof FAILED => {
  const values: Record<string, unknown> = {};
  for (const property of node.properties) {
    if (
      property.type !== 'Property' ||
      property.method ||
      property.kind !== 'init' ||
      property.computed
    ) {
      return FAILED;
    }
    const key = staticKey(property);
    const value = read(property.value);
    if (key === undefined || value === FAILED) {
      return FAILED;
    }
    values[key] = value;
  }
  return values;
};
