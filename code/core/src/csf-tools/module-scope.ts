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
 * The statement to append to a story file that hands its names to the preview: a function that
 * returns the values the file has at its top, what it imports and what it declares, by the names
 * its author wrote. It is put in `globalThis.__STORYBOOK_MODULE_SCOPES__` under the file's
 * `importPath`, where the preview reads it, and is no export: code that goes through a story
 * file's exports, such as a story that draws the stories of another file, meets only the author's.
 *
 * `source` is the file as its author wrote it, and `code` is that file once it is JavaScript. A name
 * is handed out when the author wrote it and `code` still gives it a value: the types of `source`
 * have none, and a compiler adds names of its own to `code`. An import is handed out only when
 * `code` uses it, so a build treats the file's imports as it did without the statement.
 *
 * Returns `undefined` when either does not parse, or `code` is not an ES module: compiled to
 * CommonJS, the names its author imported are no longer its own.
 *
 * @example
 *
 * ```ts
 * moduleScopeRegistration(
 *   `import { jsx } from 'react/jsx-runtime';\nimport { Button } from './Button';\nexport default { component: Button };`,
 *   `import { Button, type Props } from './Button';\nexport default { component: Button };`,
 *   './src/Button.stories.tsx'
 * );
 * // '(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})["./src/Button.stories.tsx"] = () => ({ Button });'
 * ```
 */
export function moduleScopeRegistration(
  code: string,
  source: string,
  importPath: string,
  fileName = importPath
): string | undefined {
  let compiled, authored;
  try {
    compiled = scopesOf(code);
    authored = scopesOf(source, fileName).scopes;
  } catch {
    return undefined;
  }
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

  return `(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})[${JSON.stringify(importPath)}] = () => ({ ${entries.join(', ')} });`;
}
