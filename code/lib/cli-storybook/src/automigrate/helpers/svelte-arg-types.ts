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
// `defaultValue:` in markup, apart from the supported `table.defaultValue`
const MARKUP_DEFAULT_VALUE = /(?<!\btable\s*:\s*\{[^{}]*)\bdefaultValue\s*:/g;

// What a node holds: the whole `argTypes`, one arg of it, or code that builds either
type Shape = 'argTypes' | 'argType' | 'unknown';

const isArgTypes = (node: Node) => node.type === 'Property' && staticKey(node) === 'argTypes';

// Remove `argTypes.<name>.defaultValue` from a Svelte CSF file, or `null` when it has none. A
// `defaultValue` that is not in the object literals of the meta or a `<Story>` fails the file.
export const removeSvelteDefaultValues = async (code: string, id: string, link: string) => {
  const file = await loadSvelteCsf(code, id);
  const scripts = [file.instance, file.module].filter((script) => script !== undefined);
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
    // An attribute reads the names of both scripts, and the instance script those of the module
    const script = scopes.unbound.has(identifier.name)
      ? scripts.find(({ editor }) => editor.scopes.program.bindings.has(identifier.name))
      : undefined;
    return (
      script && {
        region: script,
        binding: script.editor.scopes.program.bindings.get(identifier.name)!,
      }
    );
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
        if (child.type === 'Identifier') {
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

  if (file.module && metaArgTypes?.type === 'Property') {
    remove(file.module, metaArgTypes.value);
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
  if (file.unparsed(/\bargTypes\b/g).length > 0) {
    file.unparsed(MARKUP_DEFAULT_VALUE).forEach((index) => unremoved.add(index));
  }

  if (unremoved.size > 0) {
    const lines = [...unremoved].map((index) => locationOf(code, index, index).start.line);
    const places = [...new Set(lines)].sort((a, b) => a - b).map((line) => `line ${line}`);
    throw new HandledError(
      `Could not remove every \`argTypes.<name>.${KEY}\`, so this file is unchanged. Remove it by hand from ${places.join(', ')}: ${link}`
    );
  }
  const migrated = file.toString();
  return migrated === code ? null : migrated;
};
