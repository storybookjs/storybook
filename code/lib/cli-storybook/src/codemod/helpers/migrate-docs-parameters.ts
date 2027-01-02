import { HandledError } from 'storybook/internal/common';
import {
  type ConfigFile,
  type CsfFile,
  type CsfMutationResult,
  type CsfObject,
  objectProperty,
} from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';

import { readForEdit } from '../../automigrate/helpers/edit-parsed-file.ts';

const rules = [
  {
    from: 'inlineStories',
    to: 'inline',
    normalize: (value: unknown) => (typeof value === 'boolean' ? value : undefined),
  },
  {
    from: 'iframeHeight',
    to: 'iframeHeight',
    normalize: (value: unknown) =>
      typeof value === 'string' ? value : Number.isFinite(value) ? `${value}px` : undefined,
  },
] as const;

function readsPath(file: CsfFile, { target }: CsfObject, path: string[]) {
  const name = target.kind === 'story' ? target.localName : file._metaVariableName;
  const binding = name && file.editor.scopes.program.lookup(name);
  if (!binding) {
    return false;
  }

  // The factory pass has already rewritten local reads to use .input.
  return binding.references.some((reference) => {
    let node = reference;
    for (const key of ['input', ...path]) {
      const parent = file.editor.parentOf(node);
      if (parent?.type !== 'MemberExpression' || parent.object !== node) {
        return node !== reference;
      }
      const { property, computed } = parent;
      const member =
        !computed && property.type === 'Identifier'
          ? property.name
          : property.type === 'Literal'
            ? property.value
            : undefined;
      if (member === undefined) {
        return true;
      }
      if (member !== key) {
        return false;
      }
      node = parent;
    }
    return true;
  });
}

function checkEdit(result: CsfMutationResult) {
  if (!result.ok) {
    const { code, message } = result.diagnostic;
    throw new HandledError(
      code === 'unsupported-member' ? 'A setting is shared or cannot be edited statically' : message
    );
  }
}

function migrate(file: CsfFile | ConfigFile, object: CsfObject, isImported?: () => boolean) {
  if (object.node && !objectProperty(object.node, 'parameters')) {
    return;
  }
  for (const rule of rules) {
    const from = ['parameters', 'docs', rule.from];
    const source = readForEdit(object, from);
    if (!source) {
      continue;
    }
    const to = ['parameters', 'docs', 'story', rule.to];
    if (object.target.kind === 'story' && isImported?.()) {
      throw new HandledError('Another file imports stories from this file');
    }
    if ('objects' in file && (readsPath(file, object, from) || readsPath(file, object, to))) {
      throw new HandledError('Other code reads these Docs settings');
    }
    const original = source.type === 'Literal' ? source.value : undefined;
    const value = rule.normalize(original);
    if (value === undefined) {
      throw new HandledError(`${from.join('.')} is not a supported literal`);
    }
    const existing = readForEdit(object, to);
    if (existing?.type === 'Literal' && existing.value === value) {
      checkEdit(object.remove(from));
      continue;
    }
    checkEdit(object.move(from, to));
    if (original !== value) {
      checkEdit(object.set(to, value));
    }
  }
}

export function migrateDocsParameters(file: CsfFile | ConfigFile, isImported?: () => boolean) {
  const { editor } = file;
  if (!/inlineStories|iframeHeight/.test(editor.code)) {
    return;
  }
  editor.commit();
  try {
    file.transaction(() => {
      const objects = 'objects' in file ? file.objects() : [file];
      for (const object of objects) {
        migrate(file, object, isImported);
      }
    });
  } catch (error) {
    if (!(error instanceof HandledError)) {
      throw error;
    }
    logger.warn(
      `Check ${editor.fileName}: migrate legacy Docs settings to parameters.docs.story manually (${error.message}). See https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#deprecated-docs-parameters`
    );
  }
}
