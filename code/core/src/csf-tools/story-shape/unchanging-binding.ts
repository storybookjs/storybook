import { isValidPreviewPath } from 'storybook/internal/csf/csf-utils';

import {
  type Node,
  calledMethodName,
  isFunction,
  isTSWrapper,
  isValueWrapper,
  textOf,
  unwrapExpression,
  walk,
  isCsfFactoryCall,
  csfFactoryReceiver,
  withoutTypeCalls,
} from '../estree/ast.ts';
import { type Binding, constantInit, metaCallImport, patternIdentifiers } from '../estree/scope.ts';
import type { SourceEditor } from '../estree/editor.ts';
import type { ReferenceContext } from './resolve-members.ts';

// `flat`: an array or object literal of primitives the file only reads.
export type UnchangingKind = 'primitive' | 'function' | 'flat';

const ARRAY_READING_METHODS = new Set(
  (
    'at concat entries every filter find findIndex findLast findLastIndex flat flatMap forEach ' +
    'includes indexOf join keys lastIndexOf map reduce reduceRight slice some toReversed ' +
    'toSorted toSpliced toString values with'
  ).split(' ')
);

// The callback parameter that receives the array itself: `forEach((item, index, array) => …)`.
const ARRAY_PARAMETER: Record<string, number> = {
  every: 2,
  filter: 2,
  find: 2,
  findIndex: 2,
  findLast: 2,
  findLastIndex: 2,
  flatMap: 2,
  forEach: 2,
  map: 2,
  reduce: 3,
  reduceRight: 3,
  some: 2,
};

const ARRAY_PRIMITIVE_METHODS = new Set('at includes indexOf join lastIndexOf'.split(' '));

const PRIMITIVE_METHODS = new Set(
  (
    'at charAt charCodeAt codePointAt concat endsWith includes indexOf lastIndexOf ' +
    'localeCompare normalize padEnd padStart repeat replace replaceAll search slice startsWith ' +
    'substring toFixed toLocaleString toLowerCase toPrecision toString toUpperCase trim trimEnd ' +
    'trimStart valueOf'
  ).split(' ')
);

const READING_FUNCTIONS = new Set(
  (
    'Array.from Array.isArray Boolean JSON.stringify Number Object.entries Object.keys ' +
    'Object.values String console.debug console.error console.info console.log console.warn ' +
    'expect structuredClone'
  ).split(' ')
);

const COPYING_CONSTRUCTORS = new Set(['Map', 'Set']);

const STORY_RUNNING_METHODS = new Set(['play', 'run', 'test']);

// Modules whose `expect` reads the value it is given.
const TEST_MODULES = new Set(['@storybook/test', 'storybook/test', 'vitest']);

const PRIMITIVE_GLOBALS = new Set(['Infinity', 'NaN', 'undefined']);

// Whether the story file declares the callee's root name, as a local `expect` would.
const declaresCallee = (callee: Node, { editor }: ReferenceContext): boolean => {
  let root = unwrapExpression(callee);
  while (root.type === 'MemberExpression') {
    root = unwrapExpression(root.object);
  }
  if (root.type !== 'Identifier') {
    return true;
  }
  const binding = editor.scopes.bindingOf(root);
  const source =
    binding?.kind === 'import' && binding.declaration?.type === 'ImportDeclaration'
      ? binding.declaration.source.value
      : undefined;
  return binding !== undefined && !(source !== undefined && TEST_MODULES.has(source));
};

const isTypePosition = (parent: Node): boolean =>
  parent.type.startsWith('TS') && !isTSWrapper(parent);

interface Analysis {
  ctx: ReferenceContext;
  kinds: Map<Binding, UnchangingKind | undefined>;
  // A cycle back to a binding being classified leaves it without a kind.
  visiting: Set<Binding>;
  // A cycle back to a binding being checked as story config counts as config.
  configs: Set<Binding>;
}

// The kind of a binding whose declared value cannot have changed by the time a story renders.
export function unchangingKind(
  binding: Binding,
  ctx: ReferenceContext
): UnchangingKind | undefined {
  return kindOfBinding(binding, { ctx, kinds: new Map(), visiting: new Set(), configs: new Set() });
}

function kindOfBinding(binding: Binding, analysis: Analysis): UnchangingKind | undefined {
  if (analysis.kinds.has(binding)) {
    return analysis.kinds.get(binding);
  }
  // A `var` is `undefined` to the code above it, which no declaration in the snippet reproduces.
  if (
    !binding.constant ||
    binding.kind === 'var' ||
    binding.node.type !== 'VariableDeclarator' ||
    binding.node.id.type !== 'Identifier' ||
    !binding.node.init ||
    analysis.visiting.has(binding)
  ) {
    return undefined;
  }

  analysis.visiting.add(binding);
  let kind = kindOfValue(unwrapExpression(binding.node.init), analysis);
  // A function can be given properties, as `format.prefix = 'a'` does.
  if (
    (kind === 'flat' && !binding.references.every((reference) => readsFlat(reference, analysis))) ||
    (kind !== undefined && isVisiblyChanged(binding, analysis.ctx))
  ) {
    kind = undefined;
  }
  analysis.visiting.delete(binding);
  analysis.kinds.set(binding, kind);
  return kind;
}

function kindOfValue(node: Node, analysis: Analysis): UnchangingKind | undefined {
  const value = unwrapExpression(node);
  const kindOf = (child: Node) => kindOfValue(child, analysis);
  const isPrimitive = (child: Node) => kindOf(child) === 'primitive';
  const kindOfHolder = (child: Node) => {
    const holder = unwrapExpression(child);
    const binding =
      holder.type === 'Identifier'
        ? analysis.ctx.editor.scopes.program.bindings.get(holder.name)
        : undefined;
    return binding ? kindOfBinding(binding, analysis) : kindOf(holder);
  };

  if (isFunction(value)) {
    return 'function';
  }

  switch (value.type) {
    case 'Literal':
      return 'regex' in value && value.regex ? undefined : 'primitive';

    case 'TemplateLiteral':
    case 'BinaryExpression':
      return 'primitive';

    case 'UnaryExpression':
      return value.operator === 'delete' ? undefined : 'primitive';

    case 'Identifier': {
      const binding = analysis.ctx.editor.scopes.program.bindings.get(value.name);
      if (!binding) {
        return PRIMITIVE_GLOBALS.has(value.name) ? 'primitive' : undefined;
      }
      // Another name for an array is a second way to change it.
      const kind = kindOfBinding(binding, analysis);
      return kind === 'flat' ? undefined : kind;
    }

    case 'MemberExpression': {
      const holder = kindOfHolder(value.object);
      return holder === 'flat' || holder === 'primitive' ? 'primitive' : undefined;
    }

    case 'CallExpression': {
      const callee = unwrapExpression(value.callee);
      const method = calledMethodName(callee);
      if (method === undefined || callee.type !== 'MemberExpression') {
        return undefined;
      }
      const receiver = kindOfHolder(callee.object);
      const methods =
        receiver === 'flat'
          ? ARRAY_PRIMITIVE_METHODS
          : receiver === 'primitive'
            ? PRIMITIVE_METHODS
            : undefined;
      return methods?.has(method) ? 'primitive' : undefined;
    }

    case 'ArrayExpression':
      return value.elements.every(
        (element) => element !== null && element.type !== 'SpreadElement' && isPrimitive(element)
      )
        ? 'flat'
        : undefined;

    case 'ObjectExpression':
      return value.properties.every(
        (property) =>
          property.type === 'Property' &&
          property.kind === 'init' &&
          !property.method &&
          !property.computed &&
          isPrimitive(property.value)
      )
        ? 'flat'
        : undefined;

    default:
      return undefined;
  }
}

// `lines` in `lines.items[0]`: the member read it starts, and how many members deep that goes.
function memberRead(reference: Node, { editor }: ReferenceContext) {
  let read = reference;
  let depth = 0;
  let parent = editor.parentOf(read);
  while (parent) {
    if (parent.type === 'MemberExpression' && parent.object === read) {
      depth += 1;
    } else if (!isValueWrapper(parent)) {
      break;
    }
    read = parent;
    parent = editor.parentOf(read);
  }
  return { read, depth, parent };
}

// `lines[0] = 'z'`, `[lines[0]] = ['z']`, `for (lines[0] of other)`, `lines.length += 1`.
function isWritten(read: Node, parent: Node, { editor }: ReferenceContext): boolean {
  switch (parent.type) {
    case 'AssignmentExpression':
    case 'AssignmentPattern':
    case 'ForInStatement':
    case 'ForOfStatement':
      return parent.left === read;
    case 'UpdateExpression':
    case 'ArrayPattern':
    case 'RestElement':
      return true;
    case 'UnaryExpression':
      return parent.operator === 'delete';
    case 'Property':
      // `{ [KEY]: value } = …` writes `value`; its computed key is only read.
      return parent.value === read && editor.parentOf(parent)?.type === 'ObjectPattern';
    default:
      return false;
  }
}

// The statements that export a binding count among its references.
const isExport = (node: Node): boolean => node.type.startsWith('Export');

function readsFlat(reference: Node, analysis: Analysis): boolean {
  if (reference.type !== 'Identifier') {
    return isExport(reference);
  }
  const { ctx } = analysis;
  const { read, depth, parent } = memberRead(reference, ctx);
  if (!parent) {
    return false;
  }
  if (isTypePosition(parent) || isExport(parent)) {
    return true;
  }
  if (isWritten(read, parent, ctx)) {
    return false;
  }

  if (parent.type === 'CallExpression' && parent.callee === read) {
    // `lines[0].trim()` calls a primitive's method; `lines.join()` has to be a method that reads.
    if (depth > 1) {
      return true;
    }
    const method = depth === 1 ? calledMethodName(read) : undefined;
    return (
      method !== undefined &&
      ARRAY_READING_METHODS.has(method) &&
      !handsOnArray(parent, ARRAY_PARAMETER[method])
    );
  }

  return depth > 0 || readsWhole(read, analysis);
}

function handsOnArray(call: Node & { type: 'CallExpression' }, position: number | undefined) {
  return position !== undefined && reachesParameter(call.arguments[0], position);
}

// Whether a callback can reach what it is given as its `position` parameter.
function reachesParameter(argument: Node | undefined, position: number): boolean {
  const callback = argument && unwrapExpression(argument);
  return (
    callback !== undefined &&
    (!isFunction(callback) ||
      callback.params.length > position ||
      callback.params.some((param) => param.type === 'RestElement') ||
      // `function () { arguments[2].push('b'); }` reaches the array without naming a parameter.
      (callback.type !== 'ArrowFunctionExpression' &&
        contains(callback, (child) => child.type === 'Identifier' && child.name === 'arguments')))
  );
}

// `JSON.stringify(lines, (key, value) => …)` hands `lines` to the replacer as `value` and `this`.
function replacerReaches(
  call: Node & { type: 'CallExpression' },
  value: Node,
  { editor }: ReferenceContext
): boolean {
  const replacer = call.arguments[1] && unwrapExpression(call.arguments[1]);
  return (
    call.arguments[0] === value &&
    replacer !== undefined &&
    replacer.type !== 'Literal' &&
    !(
      replacer.type === 'Identifier' &&
      replacer.name === 'undefined' &&
      !editor.scopes.bindingOf(replacer)
    ) &&
    replacer.type !== 'ArrayExpression' &&
    (reachesParameter(replacer, 1) ||
      (replacer.type === 'FunctionExpression' &&
        contains(replacer, (child) => child.type === 'ThisExpression')))
  );
}

function contains(root: Node, matches: (child: Node) => boolean): boolean {
  let found = false;
  walk(root, (child) => {
    if (found) {
      return false;
    }
    found = matches(child);
  });
  return found;
}

function readsWhole(value: Node, analysis: Analysis): boolean {
  const { editor } = analysis.ctx;
  let node = value;

  for (;;) {
    const parent = editor.parentOf(node);
    if (!parent) {
      return false;
    }

    switch (parent.type) {
      case 'LogicalExpression':
        node = parent;
        continue;
      case 'ConditionalExpression':
        if (parent.test === node) {
          return true;
        }
        node = parent;
        continue;

      // A spread copies the primitives, wherever it is.
      case 'SpreadElement':
      case 'BinaryExpression':
      case 'UnaryExpression':
      case 'ExpressionStatement':
        return true;

      case 'IfStatement':
        return parent.test === node;

      case 'ForInStatement':
      case 'ForOfStatement':
        return parent.right === node;

      case 'MemberExpression':
        return parent.property === node && parent.computed;

      // A tag is a function that gets the value itself.
      case 'TemplateLiteral':
        return editor.parentOf(parent)?.type !== 'TaggedTemplateExpression';

      case 'CallExpression': {
        const callee = textOf(parent.callee);
        return (
          parent.callee !== node &&
          READING_FUNCTIONS.has(callee) &&
          !declaresCallee(parent.callee, analysis.ctx) &&
          !(callee === 'JSON.stringify' && replacerReaches(parent, node, analysis.ctx)) &&
          // `Array.from(items, mapFn, lines)` makes `lines` the map function's `this`.
          !(callee === 'Array.from' && parent.arguments[2] === node)
        );
      }

      case 'NewExpression':
        return (
          parent.callee !== node &&
          !declaresCallee(parent.callee, analysis.ctx) &&
          parent.callee.type === 'Identifier' &&
          COPYING_CONSTRUCTORS.has(parent.callee.name)
        );

      case 'ArrayExpression':
      case 'Property':
        return isStoryConfig(node, analysis);

      default:
        if (isValueWrapper(parent)) {
          node = parent;
          continue;
        }
        return false;
    }
  }
}

/** Whether a value belongs to a story or meta config, also through `export default meta`. */
export const isInStoryConfig = (value: Node, editor: SourceEditor): boolean =>
  isStoryConfig(value, {
    ctx: { editor, filePath: editor.fileName ?? '' },
    kinds: new Map(),
    visiting: new Set(),
    configs: new Set(),
  });

// Storybook only reads the configs it is given.
function isStoryConfig(value: Node, analysis: Analysis): boolean {
  const { editor } = analysis.ctx;
  let node = value;

  for (;;) {
    const parent = editor.parentOf(node);
    if (!parent) {
      return false;
    }

    switch (parent.type) {
      case 'ArrayExpression':
      case 'ObjectExpression':
      case 'SpreadElement':
        node = parent;
        continue;

      case 'Property':
        if (parent.value !== node || editor.parentOf(parent)?.type !== 'ObjectExpression') {
          return false;
        }
        node = parent;
        continue;

      case 'ExportDefaultDeclaration':
        return true;

      case 'CallExpression':
        // `preview.meta({ args: { lines } })`: what holds the result decides, as for a literal.
        if (parent.callee === node || !isFactoryCall(parent, analysis.ctx)) {
          return false;
        }
        node = parent;
        continue;

      case 'VariableDeclarator': {
        const holder =
          parent.init === node && parent.id.type === 'Identifier'
            ? editor.scopes.bindingOf(parent.id)
            : undefined;
        return (
          holder !== undefined &&
          holder.scope === editor.scopes.program &&
          holdsStoryConfig(holder, analysis)
        );
      }

      default:
        if (isValueWrapper(parent)) {
          node = parent;
          continue;
        }
        return false;
    }
  }
}

function holdsStoryConfig(binding: Binding, analysis: Analysis): boolean {
  if (!binding.constant) {
    return false;
  }
  if (analysis.configs.has(binding)) {
    return true;
  }

  analysis.configs.add(binding);
  const given = binding.references.every((reference) => {
    if (reference.type !== 'Identifier') {
      return isExport(reference);
    }
    const { read, depth, parent } = memberRead(reference, analysis.ctx);
    if (!parent) {
      return false;
    }
    if (isTypePosition(parent) || isExport(parent)) {
      return true;
    }
    if (parent.type === 'CallExpression' && parent.callee === read) {
      const method = depth === 1 ? calledMethodName(read) : undefined;
      // `meta.story()` copies the meta's args; `S.test()`, `S.play()` and `S.run()` run the story.
      return (
        method !== undefined &&
        ((STORY_RUNNING_METHODS.has(method) &&
          isFactoryCall(constantInit(binding), analysis.ctx)) ||
          (isFactoryCall(parent, analysis.ctx) && isStoryConfig(parent, analysis)))
      );
    }
    return (
      (parent.type === 'SpreadElement' ||
        parent.type === 'ArrayExpression' ||
        parent.type === 'Property') &&
      isStoryConfig(read, analysis)
    );
  });
  analysis.configs.delete(binding);
  return given;
}

// `preview.meta()` on the preview import, or `.story()` and `.extend()` on what one returns.
function isFactoryCall(
  node: Node | undefined,
  ctx: ReferenceContext,
  visiting: Set<Binding> = new Set()
): boolean {
  if (!node) {
    return false;
  }
  const metaImport = metaCallImport(node, ctx.editor.scopes);
  if (metaImport && isValidPreviewPath(metaImport.source.value)) {
    return true;
  }
  if (!isCsfFactoryCall(node)) {
    return false;
  }
  let receiver: Node = csfFactoryReceiver(node);
  while (receiver.type === 'Identifier') {
    const binding = ctx.editor.scopes.bindingOf(receiver);
    const init = constantInit(binding);
    if (!binding || !init || visiting.has(binding)) {
      return false;
    }
    visiting.add(binding);
    receiver = withoutTypeCalls(unwrapExpression(init));
  }
  return isFactoryCall(receiver, ctx, visiting);
}

const CHANGING_METHODS = new Set(
  'add clear copyWithin delete fill pop push reverse set shift sort splice unshift update'.split(
    ' '
  )
);

const CHANGING_FUNCTIONS = new Set(
  'Object.assign Object.defineProperties Object.defineProperty Object.setPrototypeOf Reflect.defineProperty Reflect.set Reflect.deleteProperty'.split(
    ' '
  )
);

/**
 * Whether the story file changes a binding's value where it can see it: directly or through an
 * alias, but not inside a function the value is passed to. Only the references `counts` accepts
 * can change it.
 */
export function isVisiblyChanged(
  binding: Binding,
  ctx: ReferenceContext,
  counts: (reference: Node) => boolean = () => true
): boolean {
  return changes(binding, ctx, new Set(), false, counts);
}

/** Whether a reference changes the value it reads, as `lines` in `lines.push('b')` does. */
export function isChangedThrough(
  reference: Node,
  ctx: ReferenceContext,
  counts: (reference: Node) => boolean = () => true
): boolean {
  return changedThrough(reference, ctx, new Set(), false, counts);
}

function changes(
  binding: Binding,
  ctx: ReferenceContext,
  visiting: Set<Binding>,
  alias: boolean,
  counts: (reference: Node) => boolean
): boolean {
  if (visiting.has(binding)) {
    return false;
  }
  visiting.add(binding);
  // Giving an alias another value leaves the one it shared alone.
  const elsewhere =
    binding.scope === ctx.editor.scopes.program
      ? ctx.changedElsewhere?.get(binding.name)
      : undefined;
  if (elsewhere === 'mutated' || (elsewhere === 'reassigned' && !alias)) {
    return true;
  }
  return binding.references.some((reference) =>
    changedThrough(reference, ctx, visiting, alias, counts)
  );
}

function changedThrough(
  reference: Node,
  ctx: ReferenceContext,
  visiting: Set<Binding>,
  alias: boolean,
  counts: (reference: Node) => boolean
): boolean {
  if (reference.type !== 'Identifier' || !counts(reference)) {
    return false;
  }
  const { read, depth, parent } = memberRead(reference, ctx);
  if (!parent) {
    return false;
  }
  // `alias = other` gives the alias another value and leaves the one it shared alone.
  if (isWritten(read, parent, ctx)) {
    return !alias || depth > 0;
  }
  if (parent.type === 'CallExpression') {
    if (parent.callee === read) {
      const method = calledMethodName(read);
      // `lines[name]()` may call any method.
      const unknown = read.type === 'MemberExpression' && read.computed && method === undefined;
      return depth > 0 && (unknown || CHANGING_METHODS.has(method ?? ''));
    }
    return (
      parent.arguments[0] === read &&
      (CHANGING_FUNCTIONS.has(textOf(parent.callee)) || appliesChangingMethod(parent.callee))
    );
  }
  return aliasesOf(read, parent, ctx).some((alias) => changes(alias, ctx, visiting, true, counts));
}

// `Array.prototype.push.call(lines, 'b')` and `lines.push.apply(lines, more)`.
function appliesChangingMethod(callee: Node): boolean {
  const applied = unwrapExpression(callee);
  const method = calledMethodName(applied);
  return (
    applied.type === 'MemberExpression' &&
    (method === 'call' || method === 'apply') &&
    CHANGING_METHODS.has(calledMethodName(applied.object) ?? '')
  );
}

// The names that come to hold a value or a part of it, through which it can be changed:
// `const alias = lines`, `alias = lines`, `const { list } = config`, `for (const item of items)`.
function aliasesOf(read: Node, parent: Node, { editor }: ReferenceContext): Binding[] {
  // `lines ?? []` and `ok ? lines : []` hand on `lines` itself.
  let value = read;
  let holder: Node | null = parent;
  while (
    (holder?.type === 'LogicalExpression' && holder.operator !== '&&') ||
    (holder?.type === 'ConditionalExpression' && holder.test !== value) ||
    (holder !== null && isValueWrapper(holder))
  ) {
    value = holder;
    holder = editor.parentOf(value);
  }
  const target =
    holder?.type === 'VariableDeclarator' && holder.init === value
      ? holder.id
      : holder?.type === 'AssignmentExpression' && holder.operator === '=' && holder.right === value
        ? holder.left
        : holder?.type === 'ForOfStatement' && holder.right === value
          ? holder.left.type === 'VariableDeclaration'
            ? holder.left.declarations[0]?.id
            : holder.left
          : undefined;
  return (target ? patternIdentifiers(target) : []).flatMap(
    (id) => editor.scopes.bindingOf(id) ?? []
  );
}
