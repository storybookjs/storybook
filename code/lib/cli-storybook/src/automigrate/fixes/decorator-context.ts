import { type ConfigFile, unwrapExpression, walk } from 'storybook/internal/csf-tools';

import type { Fix } from '../types.ts';

const migrate = (preview: ConfigFile) => {
  const field = preview.getFieldNode(['decorators']);
  if (!field) {
    return;
  }
  const decorators = unwrapExpression(field);
  const { editor } = preview;
  for (const item of decorators.type === 'ArrayExpression' ? decorators.elements : [decorators]) {
    if (!item || item.type === 'SpreadElement') {
      continue;
    }
    const fn = unwrapExpression(item);
    if (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression') {
      continue;
    }
    const context = fn.params[1];
    if (context?.type !== 'Identifier') {
      continue;
    }
    const binding = editor.scopes.bindingOf(context);
    if (!fn.body || !binding?.constant) {
      continue;
    }
    walk(fn.body, (node) => {
      if (node.type !== 'MemberExpression' || editor.scopes.bindingOf(node.object) !== binding) {
        return;
      }
      const key = node.property;
      if (key.type !== 'Literal' && (key.type !== 'Identifier' || node.computed)) {
        return;
      }
      const name = key.type === 'Literal' ? key.value : key.name;
      if (name === 'kind' || name === 'story') {
        const offset = node.computed ? 1 : 0;
        editor.edits.overwrite(
          key.start + offset,
          key.end - offset,
          name === 'kind' ? 'title' : 'name'
        );
      }
    });
  }
  editor.commit();
};

export const decoratorContext: Fix = {
  id: 'decorator-context',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#deprecated-csf-and-manager-type-aliases-removed',
  prompt: () => 'Replace kind and story with title and name in preview decorator contexts',
  transform: () => [
    { filter: { kind: ['preview'], code: /\b(kind|story)\b/ }, editConfig: migrate },
  ],
};
