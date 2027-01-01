import { type ESTreeNode, SourceEditor, walk } from 'storybook/internal/csf-tools';

import { cachedReadTextFileSync } from './utils.ts';

const parseSource = (filePath: string) => {
  try {
    return new SourceEditor(cachedReadTextFileSync(filePath), filePath);
  } catch {
    return undefined;
  }
};

// What the module at `filePath` declares its export `exportName` as: the local name, and the names of
// the module's own declarations it is built from, such as `Button` for `withTheme(Button)`.
// `undefined` when the module cannot be read, does not declare the export itself or reassigns it.
export function readExportDeclaration(filePath: string, exportName: string) {
  const editor = parseSource(filePath);
  if (!editor) {
    return undefined;
  }
  const { bindings } = editor.scopes.program;
  const builtFrom = new Set<string>();

  const collect = (root: ESTreeNode) =>
    walk(root, (node) => {
      if (node.type === 'TSTypeAnnotation') {
        return false;
      }
      const binding = node.type === 'Identifier' ? editor.scopes.bindingOf(node) : undefined;
      if (
        binding &&
        binding.kind !== 'import' &&
        bindings.get(binding.name) === binding &&
        !builtFrom.has(binding.name)
      ) {
        builtFrom.add(binding.name);
        collect(binding.declaration ?? binding.node);
      }
    });

  let localName = exportName;
  for (const statement of editor.program.body) {
    if (statement.type === 'ExportDefaultDeclaration' && exportName === 'default') {
      const { declaration } = statement;
      if (declaration.type !== 'Identifier') {
        collect(declaration);
        return { localName: 'id' in declaration ? declaration.id?.name : undefined, builtFrom };
      }
      localName = declaration.name;
    } else if (statement.type === 'ExportNamedDeclaration' && !statement.source) {
      const specifier = statement.specifiers.find(
        ({ exported }) =>
          (exported.type === 'Literal' ? exported.value : exported.name) === exportName
      );
      if (specifier?.local.type === 'Identifier') {
        localName = specifier.local.name;
      }
    }
  }

  const binding = bindings.get(localName);
  if (!binding?.constant || binding.kind === 'import') {
    return undefined;
  }
  collect(binding.identifier);
  return { localName, builtFrom };
}
