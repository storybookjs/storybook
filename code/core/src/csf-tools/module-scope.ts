import { type Node, parseModule, walk } from './estree/ast.ts';
import { analyzeScopes } from './estree/scope.ts';

const isModuleSyntax = (statement: Node) =>
  statement.type === 'ImportDeclaration' ||
  statement.type === 'ExportNamedDeclaration' ||
  statement.type === 'ExportDefaultDeclaration' ||
  statement.type === 'ExportAllDeclaration';

const topLevelBindings = (code: string, fileName?: string) => {
  const { program } = parseModule(code, fileName);
  return { program, bindings: analyzeScopes(program).program.bindings };
};

/**
 * The `__moduleScope` export to append to a story file: a function that returns the values the file
 * has at its top, what it imports and what it declares, by the names its author wrote.
 *
 * `source` is the file as its author wrote it, and `code` is that file once it is JavaScript. Only a
 * name that is in both is handed out: the types of `source` have no value, and a compiler adds names
 * of its own to `code`. Returns `undefined` when the names cannot be had: `code` is not an ES
 * module, either does not parse, or the file already uses the name.
 *
 * @example
 *
 * ```ts
 * moduleScopeExport(
 *   `import { jsx } from 'react/jsx-runtime';\nimport { Button } from './Button';\nexport const Primary = {};`,
 *   `import { Button, type Props } from './Button';\nexport const Primary = {};`
 * );
 * // 'export const __moduleScope = () => ({ Button, Primary });'
 * ```
 */
export function moduleScopeExport(
  code: string,
  source: string,
  fileName?: string
): string | undefined {
  if (code.includes('__moduleScope')) {
    return undefined;
  }
  let compiled, authored;
  try {
    compiled = topLevelBindings(code);
    authored = topLevelBindings(source, fileName).bindings;
  } catch {
    return undefined;
  }
  // An `export` appended to a CommonJS file would make it an ES module, in which `exports` throws.
  if (!compiled.program.body.some(isModuleSyntax)) {
    return undefined;
  }

  const memberReads = new Map<Node, string>();
  walk(compiled.program, (node) => {
    if (
      node.type === 'MemberExpression' &&
      !node.computed &&
      node.object.type === 'Identifier' &&
      node.property.type === 'Identifier'
    ) {
      memberReads.set(node.object, node.property.name);
    }
  });

  const entries = [...compiled.bindings.values()]
    .filter((binding) => authored.has(binding.name))
    .map((binding) => {
      const members = binding.references.map((reference) => memberReads.get(reference));
      // Handing out a whole namespace would keep a build from dropping the members the file never
      // reads, so one that is only read member by member is handed out as those members.
      return binding.node.type === 'ImportNamespaceSpecifier' && !members.includes(undefined)
        ? `${binding.name}: {${[...new Set(members)].map((member) => `${member}: ${binding.name}.${member}`).join(', ')}}`
        : binding.name;
    });

  return `export const __moduleScope = () => ({ ${entries.join(', ')} });`;
}
