import {
  type Binding,
  type ESTreeNode as Node,
  type ImportBinding,
  type SourceEditor,
  calledMethodName,
  collectImportBindings,
  isFunction,
  isInStoryConfig,
  isValueWrapper,
  staticKey,
  textOf,
  unwrapExpression,
} from 'storybook/internal/csf-tools';

// Functions that keep the function they are given rather than call it while the script loads,
// with the modules they come from; `undefined` for a global. Lifecycle hooks and timers run it once
// the story renders, spies when they are called.
const KEEPING_FUNCTIONS = new Map<string, readonly string[] | undefined>([
  ['$effect', undefined],
  ['requestAnimationFrame', undefined],
  ['setInterval', undefined],
  ['setTimeout', undefined],
  ['afterUpdate', ['svelte']],
  ['onDestroy', ['svelte']],
  ['onMount', ['svelte']],
  ['fn', ['storybook/test', '@storybook/test']],
  ['vi.fn', ['vitest']],
]);

const SPIES = new Set(['fn', 'vi.fn']);

const KEEPING_METHODS = new Set(['addEventListener', 'removeEventListener']);

// The config keys whose functions Storybook runs before a story renders.
const BEFORE_RENDER_KEYS = new Set(['beforeAll', 'beforeEach', 'decorators', 'loaders', 'render']);

// What another script of the story file declares and imports, and calls while it loads.
export interface Elsewhere {
  calls: ReadonlySet<string>;
  declares: ReadonlySet<string>;
  imports: ReadonlyMap<string, ImportBinding>;
}

export const NOWHERE: Elsewhere = { calls: new Set(), declares: new Set(), imports: new Map() };

// Spy methods that return the spy, as `fn(cb).mockName('click')` does.
const RETURNING_SPY_METHODS = new Set(
  (
    'mockClear mockName mockImplementation mockImplementationOnce mockReset mockReturnThis mockReturnValue ' +
    'mockReturnValueOnce mockResolvedValue mockResolvedValueOnce mockRejectedValue ' +
    'mockRejectedValueOnce'
  ).split(' ')
);

const IMPLEMENTING_SPY_METHODS = new Set(['mockImplementation', 'mockImplementationOnce']);

// A function runs while the script loads unless every use of it keeps it for later.
export const runsWhileLoading = (node: Node, editor: SourceEditor, elsewhere = NOWHERE) =>
  loadingAnalysis(editor, elsewhere).runs(node);

// What runs while a script loads, for many questions about the same script.
export function loadingAnalysis(editor: SourceEditor, elsewhere: Elsewhere = NOWHERE) {
  const imports = collectImportBindings(editor.program);
  let visiting = new Set<Node>();
  const runs = (code: Node): boolean => {
    const fn = enclosingFunction(code, editor);
    if (!fn) {
      return true;
    }
    // A recursive function runs as often as its first caller.
    if (visiting.has(fn)) {
      return false;
    }
    visiting.add(fn);
    return fn.type === 'FunctionDeclaration' && fn.id
      ? bindingRuns(editor.scopes.bindingOf(fn.id), false, fn)
      : valueRuns(fn, false);
  };
  const bindingRuns = (binding: Binding | undefined, spy: boolean, fallback: Node): boolean => {
    if (!binding) {
      return runs(fallback);
    }
    return (
      (binding.scope === editor.scopes.program && elsewhere.calls.has(binding.name)) ||
      binding.references.some(
        (reference) =>
          reference.type === 'Identifier' && !isAssigned(reference) && valueRuns(reference, spy)
      )
    );
  };
  // Whether a function, or a read of one, is called while loading, by how it is held. A spy stands
  // for the function it wraps.
  const valueRuns = (value: Node, spy: boolean): boolean => {
    const { read, parent } = outermost(value, editor);
    if (spy && parent?.type === 'MemberExpression' && parent.object === read) {
      const method = calledMethodName(parent) ?? '';
      if (RETURNING_SPY_METHODS.has(method)) {
        const call = editor.parentOf(parent);
        return call?.type === 'CallExpression' && call.callee === parent
          ? valueRuns(call, true)
          : false;
      }
      // `.mock.calls` and the like read the spy without calling it.
      return /^(?:call|apply|bind|getMockImplementation)$/.test(method) && runs(value);
    }
    if (spy && parent?.type === 'CallExpression' && textOf(parent.callee) === 'expect') {
      return false;
    }
    // A spy whose value is dropped, as in `spy.mockName('x');`, is not called there.
    if (spy && parent?.type === 'ExpressionStatement') {
      return false;
    }
    // `fn().mockImplementation(cb)` hands `cb` to the spy, which calls it when it is called.
    if (
      parent?.type === 'CallExpression' &&
      parent.callee !== read &&
      parent.callee.type === 'MemberExpression' &&
      IMPLEMENTING_SPY_METHODS.has(calledMethodName(parent.callee) ?? '')
    ) {
      const receiver = unwrapExpression(parent.callee.object);
      if (isSpyCall(receiver)) {
        return valueRuns(parent, true);
      }
      const binding =
        receiver.type === 'Identifier' ? editor.scopes.bindingOf(receiver) : undefined;
      if (binding && isSpyBinding(binding)) {
        if (visiting.has(binding.identifier)) {
          return false;
        }
        visiting.add(binding.identifier);
        return bindingRuns(binding, true, value);
      }
    }
    const keeper = keeperOf(read, parent, editor, imports, elsewhere);
    if (keeper !== undefined && SPIES.has(keeper)) {
      return valueRuns(parent!, true);
    }
    if (
      keeper !== undefined ||
      parent?.type === 'ExportSpecifier' ||
      isStoryHandler(read, editor)
    ) {
      return false;
    }
    const holder =
      parent?.type === 'VariableDeclarator' && parent.init === read
        ? parent.id
        : parent?.type === 'AssignmentExpression' && parent.right === read
          ? parent.left
          : undefined;
    if (holder?.type !== 'Identifier') {
      return runs(value);
    }
    if (visiting.has(holder)) {
      return false;
    }
    visiting.add(holder);
    return bindingRuns(editor.scopes.bindingOf(holder), spy, value);
  };
  // `fn()`, also through `.mockName('x')` and the methods like it that return the spy.
  const isSpyCall = (node: Node): boolean => {
    if (node.type !== 'CallExpression') {
      return false;
    }
    const callee = unwrapExpression(node.callee);
    if (
      callee.type === 'MemberExpression' &&
      RETURNING_SPY_METHODS.has(calledMethodName(callee) ?? '')
    ) {
      return isSpyCall(unwrapExpression(callee.object));
    }
    const name = keepingName(callee, editor, imports, elsewhere);
    return name !== undefined && SPIES.has(name);
  };
  const isSpyBinding = (binding: Binding): boolean =>
    binding.constant &&
    binding.node.type === 'VariableDeclarator' &&
    binding.node.id.type === 'Identifier' &&
    binding.node.init != null &&
    isSpyCall(unwrapExpression(binding.node.init));
  // `s = fn(cb)` gives `s` a value without reading it.
  const isAssigned = (reference: Node): boolean => {
    const parent = editor.parentOf(reference);
    return parent?.type === 'AssignmentExpression' && parent.left === reference;
  };
  const fresh =
    <T>(question: (node: Node) => T) =>
    (node: Node): T => {
      visiting = new Set();
      return question(node);
    };
  return {
    runs: fresh(runs),
    // Whether a read of a function may call it while the script loads.
    calls: fresh((reference) => valueRuns(reference, false)),
  };
}

// The node a value is read as once the wrappers around it are left out, and what holds it.
function outermost(value: Node, editor: SourceEditor) {
  let read = value;
  let parent = editor.parentOf(read);
  while (parent && isValueWrapper(parent)) {
    read = parent;
    parent = editor.parentOf(read);
  }
  return { read, parent };
}

// The keeping function `onMount(fn)` or `button.addEventListener('click', fn)` hands `fn` to, as
// named in `KEEPING_FUNCTIONS`, when it comes from the module it is listed with.
function keeperOf(
  value: Node,
  parent: Node | null,
  editor: SourceEditor,
  imports: ReadonlyMap<string, ImportBinding>,
  elsewhere: Elsewhere
): string | undefined {
  if (
    (parent?.type !== 'CallExpression' && parent?.type !== 'NewExpression') ||
    parent.callee === value
  ) {
    return undefined;
  }
  const method = calledMethodName(parent.callee);
  if (method !== undefined && KEEPING_METHODS.has(method)) {
    return method;
  }
  return keepingName(parent.callee, editor, imports, elsewhere);
}

// The name `KEEPING_FUNCTIONS` lists a callee under, when it comes from the module listed with it.
function keepingName(
  calleeNode: Node,
  editor: SourceEditor,
  imports: ReadonlyMap<string, ImportBinding>,
  elsewhere: Elsewhere
): string | undefined {
  let root: Node = calleeNode;
  while (root.type === 'MemberExpression') {
    root = root.object;
  }
  if (root.type !== 'Identifier') {
    return undefined;
  }
  const callee = textOf(calleeNode);
  const local = editor.scopes.bindingOf(root);
  // The instance script reads the imports of the module script.
  const imported = local
    ? local.kind === 'import'
      ? imports.get(root.name)
      : undefined
    : elsewhere.imports.get(root.name);
  if (imported) {
    // `mount` of `import { onMount as mount }` and `svelte.onMount` both name `onMount`.
    const rest = callee.slice(root.name.length);
    const name =
      imported.importName === '*'
        ? rest.slice(1)
        : imported.importName === 'default'
          ? undefined
          : imported.importName + rest;
    return name !== undefined && KEEPING_FUNCTIONS.get(name)?.includes(imported.importId)
      ? name
      : undefined;
  }
  if (local || elsewhere.declares.has(root.name)) {
    return undefined;
  }
  // `vi` is a global with vitest's `globals` option.
  const global =
    KEEPING_FUNCTIONS.has(callee) &&
    (KEEPING_FUNCTIONS.get(callee) === undefined || callee === 'vi.fn');
  return global ? callee : undefined;
}

// `onclick: () => count++` in a story's args: a handler a story holds outside its before-render
// keys, in `defineMeta()` or in any story config core recognizes.
function isStoryHandler(value: Node, editor: SourceEditor): boolean {
  let node = value;
  let parent = editor.parentOf(node);
  let held = false;
  while (parent) {
    if (parent.type === 'Property' && parent.value === node) {
      if (BEFORE_RENDER_KEYS.has(staticKey(parent) ?? '')) {
        return false;
      }
      held = true;
    } else if (
      parent.type !== 'ObjectExpression' &&
      parent.type !== 'ArrayExpression' &&
      !isValueWrapper(parent)
    ) {
      break;
    }
    node = parent;
    parent = editor.parentOf(node);
  }
  if (!held || !parent) {
    return false;
  }
  if (parent.type === 'CallExpression' && textOf(parent.callee) === 'defineMeta') {
    return parent.callee !== node;
  }
  // `beforeEach: hooks.reset` may run any function `hooks` holds.
  const holder =
    parent.type === 'VariableDeclarator' && parent.init === node && parent.id.type === 'Identifier'
      ? editor.scopes.bindingOf(parent.id)
      : undefined;
  if (
    holder?.references.some((reference) => editor.parentOf(reference)?.type === 'MemberExpression')
  ) {
    return false;
  }
  return isInStoryConfig(node, editor);
}

function enclosingFunction(node: Node, editor: SourceEditor): Node | undefined {
  for (let current = editor.parentOf(node); current; current = editor.parentOf(current)) {
    if (isFunction(current)) {
      return current;
    }
  }
  return undefined;
}
