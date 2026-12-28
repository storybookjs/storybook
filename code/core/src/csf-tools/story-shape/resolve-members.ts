// Follows the references a story hides its config behind: a spread of a constant, of a sibling
// story, or of something another module owns, applying every write in the order it runs.
import {
  type E,
  type Node,
  csfFactoryReceiver,
  isCanonicalCsf2BindCall,
  isCsfFactoryCall,
  isFunction,
  parseExpression,
  isStringLiteral,
  placeableTextOf,
  staticKey,
  textOf,
  unwrapExpression,
} from '../estree/ast.ts';
import type { SourceEditor } from '../estree/editor.ts';
import { type Binding, constantInit } from '../estree/scope.ts';
import { resolveExpression } from '../estree/values.ts';
import { type DestructuredAccess, destructuredAccess } from './destructured-access.ts';
import { importedName, isTypeSpecifier } from './imports.ts';

/** Members of an object, and what reading it statically could not account for. */
export interface ResolvedMembers {
  /**
   * Member name → value node, as of the last write this pass could read. A method keeps its whole
   * `Property` node, so it stays distinguishable from a property holding a function.
   */
  properties: Record<string, Node>;
  /**
   * Names whose value an `unresolved` entry written after them may replace at runtime. A member
   * absent from `properties` is only knowably absent when `unresolved` is empty.
   */
  shadowed: string[];
  /** Source text of every member `properties` could not absorb; empty exactly when complete. */
  unresolved: string[];
}

/** A module a reference reaches into, parsed and paired with the path it was read from. */
export interface ReferenceModule {
  editor: SourceEditor;
  /** Absolute path `editor` was parsed from; the base every import specifier resolves against. */
  filePath: string;
}

/** Everything following a reference beyond the object it starts at needs. */
export interface ReferenceContext extends ReferenceModule {
  /**
   * Parses the module an import specifier names. Callers that read a single file leave it unset,
   * which confines resolution to that file.
   */
  resolveModule?: (fromFile: string, specifier: string) => ReferenceModule | undefined;
  /**
   * Rewrites a value read out of another module into one that stands on its own, since the name it
   * was written as means nothing where the snippet lands. Returning `undefined` rejects the value,
   * leaving the reference that reached it unresolved.
   */
  externalize?: (node: Node) => Node | undefined;
  /**
   * Keeps what can be read of a spread that also holds something that can't. An unreadable write
   * whose name is known is then listed as that name in `shadowed`, and not in `unresolved`.
   */
  keepPartialSpreads?: boolean;
}

/** The half of a {@link ReferenceContext} that is not specific to one story file. */
export type StoryReferenceResolver = Pick<ReferenceContext, 'resolveModule' | 'externalize'>;

/** How arg resolution leaves the story file; without it only the story file itself is read. */
export interface StoryReferences extends StoryReferenceResolver {
  /** Absolute path of the story file, which every import specifier resolves against. */
  filePath: string;
}

/** Source text of a node on one line, for naming an expression a static pass could not read. */
export const oneLineTextOf = (node: Node): string => textOf(node).replace(/\s*\n\s*/g, ' ');

const complete = (properties: Record<string, Node> = {}): ResolvedMembers => ({
  properties,
  shadowed: [],
  unresolved: [],
});

const isMethod = (node: Node): node is E.ObjectProperty =>
  node.type === 'Property' && (node.method || node.kind !== 'init');

/**
 * Members of an object literal, absorbing every spread the context can follow.
 *
 * A method shorthand keeps its member, since its key is as knowable as any other; a getter, setter
 * or generator does not, because reading it runs code.
 */
export const resolveObjectMembers = (
  object: E.ObjectExpression,
  ctx: ReferenceContext
): ResolvedMembers => membersOf(object, ctx, new Set());

/**
 * An `args` record, absorbing every spread the context can follow.
 *
 * Unlike {@link resolveObjectMembers} every member has to reduce to a printable value, so a method
 * is reported rather than kept, wherever a spread copied it from.
 */
export const resolveArgsRecord = (
  node: Node | undefined,
  ctx: ReferenceContext,
  // Where the record is read, when that is not where `node` is written.
  position?: number
): ResolvedMembers => {
  if (node === undefined) {
    return complete();
  }
  const unwrapped = unwrapExpression(node);
  if (unwrapped.type === 'ObjectExpression') {
    return asArgsRecord(membersOf(unwrapped, ctx, new Set()));
  }
  // `args: shared` names its record instead of writing one, which reads the same as spreading it.
  const referenced = resolveReference(ctx, unwrapped, position ?? startOf(node), new Set());
  return referenced
    ? asArgsRecord(referenced)
    : {
        properties: {},
        shadowed: [],
        unresolved: [`args: ${oneLineTextOf(unwrapped)}`],
      };
};

const startOf = (node: Node) => (node as Node & { start: number }).start;

const asArgsRecord = (members: ResolvedMembers): ResolvedMembers => {
  const methods = Object.entries(members.properties).filter(([, node]) => isMethod(node));
  if (methods.length === 0) {
    return members;
  }
  const properties = { ...members.properties };
  const unresolved = [...members.unresolved];
  for (const [key, node] of methods) {
    delete properties[key];
    unresolved.push(oneLineTextOf(node));
  }
  return {
    properties,
    shadowed: members.shadowed.filter((key) => key in properties),
    unresolved,
  };
};

/**
 * The members a module-level binding holds, following the spreads and references it is composed of.
 *
 * For a CSF factory story the members are the ones behind `input`, matching how the factory exposes
 * the config it was called with. `undefined` when the binding cannot be read at all.
 */
export const resolveBindingMembers = (
  ctx: ReferenceContext,
  name: string
): ResolvedMembers | undefined => {
  const bound = bindingMembers(ctx, name, undefined, new Set());
  return bound === undefined || bound.kind === 'namespace' ? undefined : bound.members;
};

/**
 * The value a member chain names, paired with the module whose scope its names resolve against.
 *
 * Unlike {@link resolveObjectMembers} the value is returned as written rather than read into
 * members, so a chain landing on a name, as `internal.config.component` reaching the class an
 * Angular story documents does, can be followed further by the caller. `undefined` when the chain
 * leaves what this pass can read, and for a bare identifier, which names no member.
 */
export const resolveReferencedValue = (
  ctx: ReferenceContext,
  expression: Node
): { node: Node; ctx: ReferenceContext } | undefined => {
  const chain = memberChain(expression);
  if (!chain || chain.path.length === 0) {
    return undefined;
  }

  const visited = new Set<string>();
  const located = locate(ctx, chain, undefined, visited);
  if (!located || located.path.length === 0) {
    return undefined;
  }

  let members = located.members;
  const scope = located.ctx;
  for (const [index, key] of located.path.entries()) {
    // A key shadowed by a later unreadable write may hold something else at runtime; a key this
    // pass never saw written to is knowably absent only once nothing here was left unresolved.
    if (members.shadowed.includes(key)) {
      return undefined;
    }
    const value = members.properties[key];
    if (value === undefined) {
      return undefined;
    }
    if (index === located.path.length - 1) {
      return { node: value, ctx: scope };
    }
    const unwrapped = unwrapExpression(value);
    if (unwrapped.type !== 'ObjectExpression') {
      return undefined;
    }
    members = membersOf(unwrapped, scope, visited);
  }

  return undefined;
};

const membersOf = (
  object: E.ObjectExpression,
  ctx: ReferenceContext,
  visited: Set<string>
): ResolvedMembers => {
  const properties: Record<string, Node> = {};
  const unresolved: string[] = [];
  const shadowed = new Set<string>();

  // A write this pass cannot read may replace any member already written, but a member written
  // after it wins at runtime, so only the keys known so far become uncertain.
  const shadowKnownMembers = (source: string) => {
    unresolved.push(source);
    for (const key of Object.keys(properties)) {
      shadowed.add(key);
    }
  };

  for (const property of object.properties) {
    if (property.type === 'SpreadElement') {
      const spread = spreadMembers(ctx, property, visited);
      if (spread === undefined || spread.unresolved.length > 0) {
        shadowKnownMembers(oneLineTextOf(property));
        if (spread === undefined || !ctx.keepPartialSpreads) {
          continue;
        }
      }
      for (const [key, value] of Object.entries(spread.properties)) {
        properties[key] = value;
        // The spread source already knows which module wrote this value, if it crossed a module
        // boundary to get it; otherwise it is whatever the spread itself reads as.
        shadowed.delete(key);
      }
      spread.shadowed.forEach((key) => shadowed.add(key));
      continue;
    }

    const key = staticKey(property);
    if (key === undefined) {
      // A dynamic key can supply or shadow any member at runtime.
      shadowKnownMembers(oneLineTextOf(property));
      continue;
    }
    if (property.kind !== 'init' || (property.method && (property.value as E.Function).generator)) {
      // An accessor or generator replaces exactly the member it names, with a value only running
      // the story produces.
      delete properties[key];
      if (ctx.keepPartialSpreads) {
        shadowed.add(key);
      } else {
        shadowed.delete(key);
        unresolved.push(oneLineTextOf(property));
      }
      continue;
    }
    properties[key] = property.method ? property : property.value;
    shadowed.delete(key);
  }

  return { properties, shadowed: [...shadowed], unresolved };
};

/** The object a spread copies from, whether it is written out or named. */
const spreadMembers = (
  ctx: ReferenceContext,
  spread: E.SpreadElement,
  visited: Set<string>
): ResolvedMembers | undefined => {
  const argument = unwrapExpression(spread.argument);
  return argument.type === 'ObjectExpression'
    ? membersOf(argument, ctx, visited)
    : resolveReference(ctx, argument, startOf(spread), visited);
};

/** A member chain of statically-known keys, like `HeaderStories.LoggedIn.input.args`. */
const memberChain = (node: Node): { root: string; path: string[] } | undefined => {
  const path: string[] = [];
  let current = unwrapExpression(node);
  while (current.type === 'MemberExpression') {
    const key =
      current.property.type === 'Identifier' && !current.computed
        ? current.property.name
        : isStringLiteral(current.property)
          ? current.property.value
          : undefined;
    if (key === undefined) {
      return undefined;
    }
    path.unshift(key);
    current = unwrapExpression(current.object);
  }
  return current.type === 'Identifier' ? { root: current.name, path } : undefined;
};

/**
 * The object a reference names, as of `position` in the file it is written in, or the module's final
 * state when `position` is `undefined` (which is what a reference from another file sees).
 *
 * `undefined` whenever the value at that moment cannot be pinned down: the binding is declared after
 * the reference runs, something mutates it in between, or the chain leaves what this pass can read.
 */
const resolveReference = (
  ctx: ReferenceContext,
  expression: Node,
  position: number | undefined,
  visited: Set<string>
): ResolvedMembers | undefined => {
  const chain = memberChain(expression);
  return chain ? resolveChain(ctx, chain, position, visited) : undefined;
};

const resolveChain = (
  ctx: ReferenceContext,
  chain: { root: string; path: string[] },
  position: number | undefined,
  visited: Set<string>
): ResolvedMembers | undefined => {
  // Reading a reference can lead back to itself, as `{ args: { ...Self.args } }` does. The guard
  // spans the whole read, since the object a chain lands on is only known once it is descended.
  const key = `ref:${ctx.filePath}#${chain.root}.${chain.path.join('.')}`;
  if (visited.has(key)) {
    return undefined;
  }
  visited.add(key);
  try {
    return unguardedResolveReference(ctx, chain, position, visited);
  } finally {
    visited.delete(key);
  }
};

const unguardedResolveReference = (
  ctx: ReferenceContext,
  chain: { root: string; path: string[] },
  position: number | undefined,
  visited: Set<string>
): ResolvedMembers | undefined => {
  const located = locate(ctx, chain, position, visited);
  if (!located) {
    return undefined;
  }
  const members = membersAtPath(located.members, located.ctx, located.path, visited);
  return members && located.external ? externalized(members, located.ctx) : members;
};

// Whether a member may hold something else at runtime, given members read with `keepPartialSpreads`.
const isUncertain = ({ properties, shadowed, unresolved }: ResolvedMembers, key: string) =>
  shadowed.includes(key) || (unresolved.length > 0 && !Object.hasOwn(properties, key));

// The members of the object `path` reaches from `start`, read in the scope its nodes belong to.
const membersAtPath = (
  start: ResolvedMembers,
  scope: ReferenceContext,
  path: string[],
  visited: Set<string>
): ResolvedMembers | undefined => {
  let members = start;
  for (const [index, key] of path.entries()) {
    const value = Object.hasOwn(members.properties, key) ? members.properties[key] : undefined;
    const uncertain = scope.keepPartialSpreads
      ? isUncertain(members, key)
      : members.unresolved.length > 0;
    if (uncertain) {
      return undefined;
    }
    if (value === undefined) {
      // Spreading a member the object does not have copies nothing; reading through one throws.
      return index === path.length - 1 ? complete() : undefined;
    }
    const unwrapped = unwrapExpression(value);
    if (unwrapped.type !== 'ObjectExpression') {
      return undefined;
    }
    members = membersOf(unwrapped, scope, visited);
  }
  return members;
};

interface LocatedMembers {
  members: ResolvedMembers;
  /** Context the member value nodes belong to, which is what their own references resolve against. */
  ctx: ReferenceContext;
  /** Keys still to read, after any accessor the binding hides its members behind. */
  path: string[];
  /** Whether reaching the members crossed a module boundary. */
  external: boolean;
}

const locate = (
  ctx: ReferenceContext,
  chain: { root: string; path: string[] },
  position: number | undefined,
  visited: Set<string>
): LocatedMembers | undefined => {
  const binding = bindingMembers(ctx, chain.root, position, visited);
  if (!binding) {
    return undefined;
  }

  if (binding.kind === 'namespace') {
    const [exportName, ...path] = chain.path;
    if (exportName === undefined) {
      return undefined;
    }
    const exported = bindingMembers(binding.ctx, exportName, undefined, visited);
    if (exported === undefined || exported.kind === 'namespace') {
      return undefined;
    }
    const located = withAccessor(exported, path);
    return located === undefined ? undefined : { ...located, external: true };
  }

  const located = withAccessor(binding, chain.path);
  return located === undefined ? undefined : { ...located, external: binding.external };
};

/**
 * Strips the accessor a CSF factory keeps its config behind, so `Primary.input.args` reads the
 * config while a bare `...Primary` does not: spreading the factory object copies its methods, not
 * the config they close over.
 */
const withAccessor = (
  binding: Extract<BoundMembers, { kind: 'members' }>,
  path: string[]
): Omit<LocatedMembers, 'external'> | undefined => {
  if (binding.accessor === undefined) {
    return { members: binding.members, ctx: binding.ctx, path };
  }
  return path[0] === binding.accessor
    ? { members: binding.members, ctx: binding.ctx, path: path.slice(1) }
    : undefined;
};

const externalized = (
  members: ResolvedMembers,
  ctx: ReferenceContext
): ResolvedMembers | undefined => {
  if (!ctx.externalize) {
    return members;
  }
  const properties: Record<string, Node> = {};
  for (const [key, node] of Object.entries(members.properties)) {
    const value = ctx.externalize(node);
    if (value === undefined) {
      return undefined;
    }
    properties[key] = value;
  }
  return {
    properties,
    shadowed: members.shadowed,
    unresolved: members.unresolved,
  };
};

type BoundMembers =
  | {
      kind: 'members';
      members: ResolvedMembers;
      ctx: ReferenceContext;
      external: boolean;
      /** Accessor the members sit behind, for a CSF factory story whose config lives on `input`. */
      accessor?: 'input';
    }
  | { kind: 'namespace'; ctx: ReferenceContext };

const bindingMembers = (
  ctx: ReferenceContext,
  name: string,
  position: number | undefined,
  visited: Set<string>
): BoundMembers | undefined => {
  const key = `${ctx.filePath}#${name}`;
  if (visited.has(key)) {
    return undefined;
  }
  visited.add(key);
  try {
    return unguardedBindingMembers(ctx, name, position, visited);
  } finally {
    visited.delete(key);
  }
};

const unguardedBindingMembers = (
  ctx: ReferenceContext,
  name: string,
  position: number | undefined,
  visited: Set<string>
): BoundMembers | undefined => {
  const binding = ctx.editor.scopes.program.bindings.get(name);
  if (!binding) {
    return undefined;
  }

  if (binding.kind === 'import') {
    return importedBinding(ctx, binding.node, binding.declaration, visited);
  }

  if (!binding.constant) {
    return undefined;
  }

  const rootName = localAliasRoot(ctx, name);
  const rootBinding = ctx.editor.scopes.program.bindings.get(rootName);
  const declared = declaredBindingMembers(ctx, rootBinding ?? binding, position, visited);
  if (declared === undefined) {
    return undefined;
  }

  const assigned = assignedMembers(ctx, localAliases(ctx, rootName), position);

  return {
    kind: 'members',
    ctx,
    external: false,
    ...(declared.accessor ? { accessor: declared.accessor } : {}),
    members: {
      properties: { ...declared.members.properties, ...assigned.properties },
      shadowed: [
        ...declared.members.shadowed.filter((key) => !(key in assigned.properties)),
        ...(ctx.keepPartialSpreads ? assigned.shadowedIn(declared.members.properties) : []),
      ],
      unresolved: [
        ...declared.members.unresolved,
        ...(ctx.keepPartialSpreads ? assigned.unnamed : assigned.unresolved),
      ],
    },
  };
};

const declaredBindingMembers = (
  ctx: ReferenceContext,
  binding: Binding,
  position: number | undefined,
  visited: Set<string>
): { members: ResolvedMembers; accessor?: 'input' } | undefined => {
  const { node } = binding;
  if (node.type === 'FunctionDeclaration') {
    // Hoisted, so it is readable at any position; the CSF2 form gives it members by assignment.
    return { members: complete() };
  }
  if (node.type !== 'VariableDeclarator') {
    return undefined;
  }
  if (node.id.type !== 'Identifier') {
    const members = destructuredMembers(ctx, destructuredAccess(binding), position, visited);
    return members && { members };
  }
  if (position !== undefined && node.start > position) {
    return undefined;
  }
  return node.init ? declaredMembers(ctx, node.init, position, visited) : { members: complete() };
};

// A rest element copies the object its pattern reads, without the keys the other properties take.
const destructuredMembers = (
  ctx: ReferenceContext,
  access: DestructuredAccess | undefined,
  position: number | undefined,
  visited: Set<string>
): ResolvedMembers | undefined => {
  if (!access || (position !== undefined && access.position > position)) {
    return undefined;
  }
  const source = sourceMembers(ctx, access, access.path, visited);
  const { rest } = access;
  // The name shares every object below it with its source, so a write into the source that this
  // pass cannot place, made after the pattern ran, may have changed what the name holds.
  if (source && unreadableSourceWrites(ctx, access, access.position, position)) {
    return undefined;
  }
  if (!source || rest === undefined) {
    return source;
  }
  return {
    properties: Object.fromEntries(
      Object.entries(source.properties).filter(([key]) => !rest.includes(key))
    ),
    shadowed: source.shadowed.filter((key) => !rest.includes(key)),
    unresolved: source.unresolved,
  };
};

// The object `path` reaches from what the pattern destructures, as it is when the pattern runs.
const sourceMembers = (
  ctx: ReferenceContext,
  access: DestructuredAccess,
  path: string[],
  visited: Set<string>
): ResolvedMembers | undefined => {
  const init = unwrapExpression(access.init);
  if (init.type === 'ObjectExpression') {
    return membersAtPath(membersOf(init, ctx, visited), ctx, path, visited);
  }
  const chain = memberChain(init);
  return chain
    ? resolveChain(
        ctx,
        { root: chain.root, path: [...chain.path, ...path] },
        access.position,
        visited
      )
    : undefined;
};

// Whether a write this pass cannot place reached the object a pattern reads, after `from` and up to
// `to`: `source.size += 1`, `source[key] = value` or `source.args.label = 'x'`.
const unreadableSourceWrites = (
  ctx: ReferenceContext,
  access: DestructuredAccess,
  from: number,
  to: number | undefined
): boolean => {
  const chain = memberChain(unwrapExpression(access.init));
  const root = chain && ctx.editor.scopes.program.bindings.get(chain.root);
  if (!chain || !root?.constant) {
    return false;
  }
  const aliases = localAliases(ctx, localAliasRoot(ctx, chain.root));
  if (root.kind === 'import') {
    // An imported source is read as its own module leaves it, so no write made here is placed.
    const written = assignedMembers(ctx, aliases, to);
    return Object.keys(written.properties).length > 0 || written.unresolved.length > 0;
  }
  const count = (position: number | undefined) =>
    assignedMembers(ctx, aliases, position).unresolved.length;
  return from === Number.NEGATIVE_INFINITY ? count(to) > 0 : count(to) > count(from);
};

// The value a name bound by an object pattern holds, such as `'Save'` for `label` in
// `const { label } = { label: 'Save' }`. Undefined when the key may hold something else at runtime,
// or holds a method.
export const resolveDestructuredValue = (ctx: ReferenceContext, name: string): Node | undefined => {
  const access = destructuredAccess(ctx.editor.scopes.program.bindings.get(name));
  const key = access?.path.at(-1);
  if (!access || access.rest !== undefined || key === undefined) {
    return undefined;
  }
  const source = sourceMembers(ctx, access, access.path.slice(0, -1), new Set());
  // `properties` is a plain record, so a key like `toString` must be its own to count as a member.
  if (!source || !Object.hasOwn(source.properties, key) || source.shadowed.includes(key)) {
    return undefined;
  }
  const value = source.properties[key];
  if (
    isMethod(value) ||
    unreadableSourceWrites(ctx, access, Number.NEGATIVE_INFINITY, access.position)
  ) {
    return undefined;
  }
  // A name holding an object, written out or named, shares it with its source, and nothing says
  // where the name is read: any later write into either may have changed it.
  if (unwrapExpression(value).type !== 'Literal') {
    const own = assignedMembers(ctx, localAliases(ctx, name), undefined);
    if (
      Object.keys(own.properties).length > 0 ||
      own.unresolved.length > 0 ||
      unreadableSourceWrites(ctx, access, access.position, undefined)
    ) {
      return undefined;
    }
  }
  return value;
};

/** Members an initializer declares, plus the accessor a CSF factory keeps them behind. */
const declaredMembers = (
  ctx: ReferenceContext,
  init: E.Expression,
  position: number | undefined,
  visited: Set<string>
): { members: ResolvedMembers; accessor?: 'input' } | undefined => {
  const unwrapped = unwrapExpression(init);

  if (unwrapped.type === 'ObjectExpression') {
    return { members: membersOf(unwrapped, ctx, visited) };
  }

  const factory = factoryCall(unwrapped);
  if (factory === undefined && (isFunction(unwrapped) || isCanonicalCsf2BindCall(unwrapped))) {
    return { members: complete() };
  }
  if (unwrapped.type === 'Identifier') {
    const referenced = bindingMembers(ctx, unwrapped.name, position, visited);
    if (referenced?.kind === 'members') {
      const members = referenced.external
        ? ctx.externalize && externalized(referenced.members, referenced.ctx)
        : referenced.members;
      if (members) {
        return {
          members,
          ...(referenced.accessor ? { accessor: referenced.accessor } : {}),
        };
      }
    }
  }
  if (factory === undefined) {
    return {
      members: {
        properties: {},
        shadowed: [],
        unresolved: [oneLineTextOf(unwrapped)],
      },
    };
  }

  const config = factory.config ? membersOf(factory.config, ctx, visited) : complete();
  if (factory.method === 'story') {
    return { members: config, accessor: 'input' };
  }

  const parent = bindingMembers(ctx, factory.parent, position, visited);
  // A parent another module owns would mix nodes whose names resolve elsewhere into a record read
  // as local, so it is reported instead of merged.
  if (
    parent === undefined ||
    parent.kind === 'namespace' ||
    parent.accessor !== 'input' ||
    parent.external
  ) {
    return undefined;
  }
  const merged = mergedAnnotations(parent.members, config);
  const members = {
    properties: merged.properties,
    shadowed: [
      ...parent.members.shadowed.filter((key) => !(key in config.properties)),
      ...config.shadowed,
    ],
    unresolved: [...parent.members.unresolved, ...config.unresolved],
  };
  return {
    members: ctx.keepPartialSpreads
      ? withExtendedTags(ctx, members, parent.members, config)
      : members,
    accessor: 'input',
  };
};

// `extend` adds the tags of the child to those of the parent.
const withExtendedTags = (
  ctx: ReferenceContext,
  merged: ResolvedMembers,
  parent: ResolvedMembers,
  child: ResolvedMembers
): ResolvedMembers => {
  const tags = concatenatedArray(ctx, [parent.properties.tags, child.properties.tags]);
  const uncertain = !tags || isUncertain(parent, 'tags') || isUncertain(child, 'tags');
  return {
    ...merged,
    properties: tags ? { ...merged.properties, tags } : merged.properties,
    shadowed: [...merged.shadowed.filter((key) => key !== 'tags'), ...(uncertain ? ['tags'] : [])],
  };
};

/** Annotations `extend` merges per key rather than replacing outright. */
const MERGED_ANNOTATIONS = ['args', 'argTypes', 'parameters', 'globals'];

/** Name a chain of constant local aliases (`const Alias = Base`) bottoms out at. */
const localAliasRoot = (ctx: ReferenceContext, name: string): string => {
  const { bindings } = ctx.editor.scopes.program;
  const visited = new Set<string>();
  let current = name;
  while (!visited.has(current)) {
    visited.add(current);
    const declared = constantInit(bindings.get(current));
    if (!declared) {
      break;
    }
    const init = unwrapExpression(declared);
    if (init.type !== 'Identifier') {
      break;
    }
    const target = bindings.get(init.name);
    if (!target?.constant || target.kind === 'import') {
      break;
    }
    current = init.name;
  }
  return current;
};

/** Every name aliasing `root`, mapped to where it starts aliasing it. */
const localAliases = (ctx: ReferenceContext, root: string): Map<string, number> => {
  const aliases = new Map<string, number>([[root, Number.NEGATIVE_INFINITY]]);
  for (const [name, binding] of ctx.editor.scopes.program.bindings) {
    if (name !== root && binding.constant && localAliasRoot(ctx, name) === root) {
      aliases.set(name, (binding.node as { start?: number }).start ?? Number.POSITIVE_INFINITY);
    }
  }
  return aliases;
};

/**
 * Config members an `extend` call ends up with.
 *
 * `extend` composes annotations rather than spreading the object, so a record the parent and the
 * child both declare keeps the parent's entries the child does not name. The merge is expressed as
 * an object of two spreads so that resolving it reads both sides the same way any other spread is
 * read, whether each side is written out or named.
 */
const mergedAnnotations = (
  parent: Pick<ResolvedMembers, 'properties'>,
  child: Pick<ResolvedMembers, 'properties'>
): { properties: Record<string, Node> } => {
  const properties = { ...parent.properties, ...child.properties };

  for (const key of MERGED_ANNOTATIONS) {
    const from = parent.properties[key];
    const over = child.properties[key];
    if (from === undefined || over === undefined || isMethod(from) || isMethod(over)) {
      continue;
    }
    properties[key] = spreadPair(from, over);
  }

  return { properties };
};

// The spreads point at the original nodes, so each still resolves in the scope it was written in.
const spreadPair = (from: Node, over: Node): E.ObjectExpression => {
  const merged = parseExpression(`{ ...${placeableTextOf(from)}, ...${placeableTextOf(over)} }`);
  const object = unwrapExpression(merged) as E.ObjectExpression;
  (object.properties[0] as E.SpreadElement).argument = from as E.Expression;
  (object.properties[1] as E.SpreadElement).argument = over as E.Expression;
  return object;
};

// An array of the elements of the given arrays, or `undefined` when one of them can't be read.
const concatenatedArray = (
  ctx: ReferenceContext,
  nodes: (Node | undefined)[]
): Node | undefined => {
  const elements: string[] = [];
  for (const node of nodes) {
    if (!node) {
      continue;
    }
    const array = resolveExpression(ctx.editor.scopes, node, 'read');
    if (array?.type !== 'ArrayExpression' || array.elements.includes(null)) {
      return undefined;
    }
    elements.push(...array.elements.map((element) => placeableTextOf(element!)));
  }
  return parseExpression(`[${elements.join(', ')}]`);
};

/** A CSF factory call, which holds its config behind `input` rather than as its own members. */
const factoryCall = (
  node: Node
): { method: 'story' | 'extend'; parent: string; config?: E.ObjectExpression } | undefined => {
  if (!isCsfFactoryCall(node)) {
    return undefined;
  }
  const method = node.callee.property.name;
  if (method !== 'story' && method !== 'extend') {
    return undefined;
  }
  const [argument] = node.arguments;
  const config = argument && unwrapExpression(argument);
  if (argument !== undefined && config?.type !== 'ObjectExpression') {
    return undefined;
  }
  return {
    method,
    parent: csfFactoryReceiver(node).name,
    ...(config?.type === 'ObjectExpression' ? { config } : {}),
  };
};

/**
 * Members a top-level `Name.key = value` assignment adds, which is the CSF2 annotation form.
 *
 * Only assignments that have already run at `position` count. An assignment reaching deeper than one
 * level is reported rather than applied: it changes an object this pass reads by reference, so the
 * record stays usable while saying that something inside it moved.
 */
const assignedMembers = (
  ctx: ReferenceContext,
  aliases: Map<string, number>,
  position: number | undefined
): {
  properties: Record<string, Node>;
  unresolved: string[];
  // The unresolved assignments that may write any member.
  unnamed: string[];
  // The members that an unresolved assignment may have changed since their last readable write.
  shadowedIn: (declared: Record<string, Node>) => string[];
} => {
  const properties: Record<string, Node> = {};
  const unresolved: string[] = [];
  const unnamed: string[] = [];
  const changed = new Set<string>();
  const settled = new Set<string>();

  for (const statement of ctx.editor.program.body) {
    if (
      statement.type !== 'ExpressionStatement' ||
      statement.expression.type !== 'AssignmentExpression'
    ) {
      continue;
    }
    const assignment = statement.expression;
    let target: Node = assignment.left;
    let depth = 0;
    let outermost: string | undefined;
    while (target.type === 'MemberExpression') {
      depth += 1;
      outermost =
        target.property.type === 'Identifier' && !target.computed
          ? target.property.name
          : isStringLiteral(target.property)
            ? target.property.value
            : undefined;
      target = target.object;
    }
    if (depth === 0 || target.type !== 'Identifier' || !aliases.has(target.name)) {
      continue;
    }
    if (assignment.start < aliases.get(target.name)!) {
      continue;
    }
    if (position !== undefined && assignment.start > position) {
      continue;
    }
    if (depth > 1 || outermost === undefined || assignment.operator !== '=') {
      unresolved.push(oneLineTextOf(assignment));
      if (outermost === undefined) {
        unnamed.push(oneLineTextOf(assignment));
        settled.clear();
      } else {
        changed.add(outermost);
      }
      continue;
    }
    properties[outermost] = assignment.right;
    changed.delete(outermost);
    settled.add(outermost);
  }

  const shadowedIn = (declared: Record<string, Node>) => [
    ...changed,
    ...(unnamed.length > 0
      ? Object.keys({ ...declared, ...properties }).filter((key) => !settled.has(key))
      : []),
  ];
  return { properties, unresolved, unnamed, shadowedIn };
};

const importedBinding = (
  ctx: ReferenceContext,
  specifier: Node,
  declaration: Node | undefined,
  visited: Set<string>
): BoundMembers | undefined => {
  if (
    declaration?.type !== 'ImportDeclaration' ||
    declaration.importKind === 'type' ||
    !(
      specifier.type === 'ImportSpecifier' ||
      specifier.type === 'ImportDefaultSpecifier' ||
      specifier.type === 'ImportNamespaceSpecifier'
    ) ||
    isTypeSpecifier(specifier)
  ) {
    return undefined;
  }

  const target = resolveTargetModule(ctx, declaration.source.value);
  if (!target) {
    return undefined;
  }

  if (specifier.type === 'ImportNamespaceSpecifier') {
    return { kind: 'namespace', ctx: target };
  }

  const exportName =
    specifier.type === 'ImportDefaultSpecifier' ? 'default' : importedName(specifier.imported);
  return exportedBinding(target, exportName, visited);
};

const resolveTargetModule = (
  ctx: ReferenceContext,
  specifier: string
): ReferenceContext | undefined => {
  const target = ctx.resolveModule?.(ctx.filePath, specifier);
  return target ? { ...ctx, ...target } : undefined;
};

/** The binding a module's export name reaches, following a re-export to the module that owns it. */
const exportedBinding = (
  ctx: ReferenceContext,
  exportName: string,
  visited: Set<string>
): BoundMembers | undefined => {
  const asExternal = (bound: BoundMembers | undefined) =>
    bound === undefined || bound.kind === 'namespace' ? bound : { ...bound, external: true };

  for (const statement of ctx.editor.program.body) {
    if (statement.type === 'ExportDefaultDeclaration' && exportName === 'default') {
      const declaration = unwrapExpression(statement.declaration as Node);
      if (declaration.type === 'Identifier') {
        return asExternal(bindingMembers(ctx, declaration.name, undefined, visited));
      }
      return declaration.type === 'ObjectExpression'
        ? {
            kind: 'members',
            ctx,
            external: true,
            members: membersOf(declaration, ctx, visited),
          }
        : undefined;
    }

    if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') {
      continue;
    }
    const specifier = statement.specifiers.find(
      (candidate) =>
        candidate.exportKind !== 'type' && importedName(candidate.exported) === exportName
    );
    if (!specifier || specifier.local.type !== 'Identifier') {
      continue;
    }
    if (!statement.source) {
      return asExternal(bindingMembers(ctx, specifier.local.name, undefined, visited));
    }
    const target = resolveTargetModule(ctx, statement.source.value);
    return target ? exportedBinding(target, specifier.local.name, visited) : undefined;
  }

  // `export const X = …` binds `X` in module scope, so the local lookup is the export.
  return exportName === 'default'
    ? undefined
    : asExternal(bindingMembers(ctx, exportName, undefined, visited));
};
