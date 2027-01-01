import { HandledError } from 'storybook/internal/common';
import {
  type ESTreeNode as Node,
  locationOf,
  objectList,
  removeFromList,
  staticKey,
  unwrapExpression,
  walk,
} from 'storybook/internal/csf-tools';

import { type ParsedRegion, loadSvelteCsf } from './svelte-csf-file.ts';

const KEY = 'defaultValue';

// What a node holds: the whole `argTypes`, one arg of it, or code that builds either
type Shape = 'argTypes' | 'argType' | 'unknown';

const isArgTypes = <T extends Node>(node: T): node is Extract<T, { type: 'Property' }> =>
  node.type === 'Property' && staticKey(node) === 'argTypes';

// A property key or a member name, such as `label` in `{ label: … }` or `argTypes.label`
const isName = (node: Node, parent: Node | null) =>
  (parent?.type === 'Property' && parent.key === node && !parent.computed && !parent.shorthand) ||
  (parent?.type === 'MemberExpression' && parent.property === node && !parent.computed);

// Remove `argTypes.<name>.defaultValue` from a Svelte CSF file, or `null` when it has none. A
// `defaultValue` that is not in the object literals of the meta or a `<Story>` fails the file.
export const removeSvelteDefaultValues = async (code: string, id: string, link: string) => {
  const file = await loadSvelteCsf(code, id);
  const { instance, module } = file;
  const scripts = [instance, module].filter((script) => script !== undefined);
  const attributes = file.stories.flatMap((story) => [...story.attributes.entries()]);
  const metaArgTypes = file.meta?.object?.properties.find(isArgTypes);
  const unremoved = new Set<number>();
  const visited: Record<Shape, Set<Node>> = {
    argTypes: new Set(),
    argType: new Set(),
    unknown: new Set(),
  };

  const declarationOf = (region: ParsedRegion, identifier: Node & { name: string }) => {
    const { scopes } = region.editor;
    const binding = scopes.bindingOf(identifier);
    if (binding) {
      return { region, binding };
    }
    if (region === module || !scopes.unbound.has(identifier.name)) {
      return undefined;
    }
    // An attribute reads the names of both scripts, and the instance script those of the module
    for (const script of region === instance ? [module] : scripts) {
      const found = script?.editor.scopes.program.bindings.get(identifier.name);
      if (script && found) {
        return { region: script, binding: found };
      }
    }
    return undefined;
  };

  const follow = (region: ParsedRegion, identifier: Node & { name: string }, shape: Shape) => {
    const declared = declarationOf(region, identifier);
    if (!declared || visited[shape].has(declared.binding.node)) {
      return;
    }
    const { node } = declared.binding;
    visited[shape].add(node);
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init) {
      findUnremoved(declared.region, node.init, shape);
    } else {
      findUnremoved(declared.region, node, 'unknown');
    }
  };

  const findUnremoved = (region: ParsedRegion, node: Node, shape: Shape) => {
    const value = unwrapExpression(node);
    if (value.type === 'Identifier') {
      follow(region, value, shape);
    } else if (value.type === 'ObjectExpression' && shape !== 'unknown') {
      for (const member of value.properties) {
        if (member.type === 'SpreadElement') {
          findUnremoved(region, member.argument, shape);
        } else if (shape === 'argTypes') {
          findUnremoved(region, member.value, 'argType');
        } else if (staticKey(member) === KEY) {
          unremoved.add(region.toFile(member.start));
        }
      }
    } else {
      walk(value, (child, parent) => {
        if (child.type === 'Property' && parent?.type === 'ObjectExpression') {
          if (staticKey(child) === KEY) {
            unremoved.add(region.toFile(child.start));
          }
          return staticKey(child) !== 'table';
        }
        if (child.type === 'Identifier' && !isName(child, parent)) {
          follow(region, child, 'unknown');
        }
      });
    }
  };

  const remove = (region: ParsedRegion, node: Node) => {
    const argTypes = unwrapExpression(node);
    if (argTypes.type !== 'ObjectExpression') {
      findUnremoved(region, argTypes, 'argTypes');
      return;
    }
    for (const member of argTypes.properties) {
      if (member.type === 'SpreadElement') {
        findUnremoved(region, member.argument, 'argTypes');
        continue;
      }
      const argType = unwrapExpression(member.value);
      if (argType.type !== 'ObjectExpression') {
        findUnremoved(region, argType, 'argType');
        continue;
      }
      const { properties } = argType;
      // Unlike the JS/TS path, a spread doesn't stop this removal: the spread object is checked on
      // its own below, and its `defaultValue` is ignored at runtime too
      const defaultValues = properties.filter((property) => staticKey(property) === KEY);
      if (defaultValues.length > 0) {
        removeFromList(region.editor, objectList(region.editor, argType), defaultValues);
      }
      for (const property of properties) {
        if (property.type === 'SpreadElement') {
          findUnremoved(region, property.argument, 'argType');
        }
      }
    }
  };

  if (module && metaArgTypes) {
    remove(module, metaArgTypes.value);
  }
  for (const [name, attribute] of attributes) {
    if (name === 'argTypes') {
      remove(attribute, attribute.node);
    }
  }
  // Other `argTypes`, such as those of an object that a `<Story>` spreads
  for (const region of [...scripts, ...attributes.map(([, attribute]) => attribute)]) {
    walk(region.editor.program, (node) => {
      if (node.type === 'Property' && isArgTypes(node) && node !== metaArgTypes) {
        findUnremoved(region, node.value, 'argTypes');
      }
    });
  }
  // A `defaultValue:` key in markup such as `<Meta argTypes={…} />`, which isn't parsed, so it may be
  // the supported `table.defaultValue` as well
  const unchecked =
    file.unparsed(/\bargTypes\b/g).length > 0 ? file.unparsed(/\bdefaultValue\b['"]?\s*:/g) : [];

  if (unremoved.size > 0 || unchecked.length > 0) {
    const places = (indexes: Iterable<number>) => {
      const lines = [...indexes].map((index) => locationOf(code, index, index).start.line);
      return [...new Set(lines)]
        .sort((a, b) => a - b)
        .map((line) => `line ${line}`)
        .join(', ');
    };
    const reasons = [
      unremoved.size > 0 && `Remove it by hand from ${places(unremoved)}.`,
      unchecked.length > 0 &&
        `Check ${places(unchecked)}: the \`${KEY}\` there is outside the \`<script module>\` and the \`<Story>\` attributes, so the fix can't tell whether it is the deprecated field.`,
    ].filter(Boolean);
    throw new HandledError(
      `Could not remove every \`argTypes.<name>.${KEY}\`, so this file is unchanged. ${reasons.join(' ')} See ${link}`
    );
  }
  const migrated = file.toString();
  return migrated === code ? null : migrated;
};
