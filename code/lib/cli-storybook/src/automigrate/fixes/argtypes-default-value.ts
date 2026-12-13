import {
  type CsfObject,
  type ESTreeNode,
  type SourceEditor,
  anyKey,
  objectList,
  objectProperty,
  removeFromList,
  staticKey,
  unwrapExpression,
} from 'storybook/internal/csf-tools';

import picocolors from 'picocolors';

import { loadSvelteCsf } from '../helpers/svelte-csf-file.ts';
import type { Fix } from '../types.ts';

// An arg the source does not show a defaultValue for, such as `intl: intlArgType(...)`, is left.
// `remove` refuses a config with mixed default and named exports even when nothing matches.
const strip = (object: CsfObject) => {
  if (object.inspect(['argTypes']).kind !== 'missing') {
    object.remove(['argTypes', anyKey, 'defaultValue']);
  }
};

const stripSvelteArgTypes = (editor: SourceEditor, node: ESTreeNode | undefined) => {
  const argTypes = unwrapExpression(node);
  if (argTypes?.type !== 'ObjectExpression') {
    return;
  }

  for (const argType of argTypes.properties) {
    if (argType.type !== 'Property') {
      continue;
    }
    const definition = unwrapExpression(argType.value);
    if (definition.type !== 'ObjectExpression') {
      continue;
    }
    const defaultValues = definition.properties.filter(
      (member) => staticKey(member) === 'defaultValue'
    );
    if (defaultValues.length > 0) {
      removeFromList(editor, objectList(editor, definition), defaultValues);
    }
  }
};

export const argtypesDefaultValue: Fix = {
  id: 'argtypes-default-value',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#argtypes-defaultvalue-removed',

  prompt() {
    return `Remove deprecated ${picocolors.cyan('argTypes.<name>.defaultValue')}? It no longer sets an arg. Use ${picocolors.cyan('args')} or ${picocolors.cyan('table.defaultValue')}.`;
  },

  transform: () => [
    {
      filter: { kind: ['preview', 'story'], code: 'defaultValue' },
      editConfig: strip,
      editCsf: (csf) => csf.objects().forEach(strip),
    },
    {
      filter: { kind: ['story'], id: /\.svelte$/, code: 'defaultValue' },
      async handler(code, { id }) {
        const file = await loadSvelteCsf(code, id);
        if (file.module && file.meta?.object) {
          stripSvelteArgTypes(
            file.module.editor,
            objectProperty(file.meta.object, 'argTypes')?.value
          );
        }
        for (const story of file.stories) {
          const argTypes = story.attributes.get('argTypes');
          if (argTypes) {
            stripSvelteArgTypes(argTypes.editor, argTypes.node);
          }
        }
        const updated = file.toString();
        return updated === code ? null : updated;
      },
    },
  ],
};
