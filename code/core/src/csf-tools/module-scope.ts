import { type Node, parseModule, walk } from './estree/ast.ts';
import { analyzeScopes } from './estree/scope.ts';

const isModuleSyntax = (statement: Node) =>
  statement.type === 'ImportDeclaration' ||
  statement.type === 'ExportNamedDeclaration' ||
  statement.type === 'ExportDefaultDeclaration' ||
  statement.type === 'ExportAllDeclaration';

const scopesOf = (code: string, fileName?: string) => {
  const { program } = parseModule(code, fileName);
  return { program, scopes: analyzeScopes(program) };
};

/**
 * The `__moduleScope` export to append to a story file: a function that returns the values the file
 * has at its top, what it imports and what it declares, by the names its author wrote.
 *
 * `source` is the file as its author wrote it, and `code` is that file once it is JavaScript. A name
 * is handed out when the author wrote it and `code` still gives it a value: the types of `source`
 * have none, and a compiler adds names of its own to `code`. An import is handed out only when
 * `code` uses it, so a build treats the file's imports as it did without the export.
 *
 * Returns `undefined` when the names cannot be had: `code` is not an ES module, either does not
 * parse, or the file already uses the name.
 *
 * @example
 *
 * ```ts
 * moduleScopeExport(
 *   `import { jsx } from 'react/jsx-runtime';\nimport { Button } from './Button';\nexport default { component: Button };`,
 *   `import { Button, type Props } from './Button';\nexport default { component: Button };`
 * );
 * // 'export const __moduleScope = () => ({ Button });'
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
    compiled = scopesOf(code);
    authored = scopesOf(source, fileName).scopes;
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

  const entries = [...compiled.scopes.program.bindings.values()]
    .filter(
      ({ name, kind, references }) =>
        // An enum or a namespace is a TypeScript declaration that has a value once compiled.
        (authored.program.bindings.has(name) || authored.tsDeclarationNames.has(name)) &&
        (kind !== 'import' || references.length > 0)
    )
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
