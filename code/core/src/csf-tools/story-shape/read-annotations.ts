import { type E, type Node, staticKey } from '../estree/ast.ts';
import { type ReferenceContext, resolveObjectMembers } from './resolve-members.ts';

export interface Annotation {
  value: Node;
  method: boolean;
}

export interface Annotations {
  // The last write of each annotation that can be read.
  known: Map<string, Annotation>;
  // The annotations that a spread sets, or may set, to a value that can't be read.
  uncertain: Set<string>;
  // Whether a spread may set annotations that are in neither.
  unread: boolean;
}

// The annotations of a meta, story or test config. Its own members are read as written, and its
// spreads as far as their sources can be read. `canRead` tells whether a spread's value is of use.
export const readAnnotations = (
  object: E.ObjectExpression,
  ctx: ReferenceContext,
  canRead: (key: string, value: Node) => boolean
): Annotations => {
  const known: Annotations['known'] = new Map();
  const uncertain: Annotations['uncertain'] = new Set();
  let unread = false;

  for (const property of object.properties) {
    if (property.type !== 'SpreadElement') {
      const key = staticKey(property);
      if (key !== undefined) {
        known.set(key, { value: property.value, method: property.method });
        uncertain.delete(key);
      }
      continue;
    }

    const { properties, shadowed, unresolved } = resolveObjectMembers(
      { ...object, properties: [property] },
      { ...ctx, keepPartialSpreads: true }
    );
    if (unresolved.length > 0) {
      unread = true;
      known.forEach((_, key) => uncertain.add(key));
    }
    for (const [key, node] of Object.entries(properties)) {
      const method = node.type === 'Property';
      const value = method ? node.value : node;
      if (canRead(key, value)) {
        known.set(key, { value, method });
        uncertain.delete(key);
      } else {
        uncertain.add(key);
      }
    }
    shadowed.forEach((key) => uncertain.add(key));
  }

  return { known, uncertain, unread };
};
