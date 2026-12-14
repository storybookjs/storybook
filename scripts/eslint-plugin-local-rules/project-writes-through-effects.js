// @ts-nocheck

const FS_MODULES = new Set(['fs', 'node:fs', 'fs/promises', 'node:fs/promises']);

const FS_WRITES = new Set([
  'appendFile',
  'appendFileSync',
  'copyFile',
  'copyFileSync',
  'cp',
  'cpSync',
  'createWriteStream',
  'rename',
  'renameSync',
  'rm',
  'rmSync',
  'rmdir',
  'rmdirSync',
  'unlink',
  'unlinkSync',
  'writeFile',
  'writeFileSync',
]);

const nameOf = (node) => {
  if (!node) {
    return undefined;
  }
  if (node.type === 'Identifier') {
    return node.name;
  }
  return node.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined;
};

module.exports = {
  meta: {
    type: /** @type {const} */ ('problem'),
    docs: {
      description: 'Require CLI code to change project files through effects',
      category: 'Possible Errors',
      recommended: true,
      url: 'https://github.com/storybookjs/storybook/blob/next/.agents/guidelines/code-authoring.md',
    },
    messages: {
      fsWrite:
        'Write and remove project files through `effects` from `storybook/internal/common`, so a dry run stages the change and lists it. A write that is not a project change, such as a cache, disables this rule with a reason.',
    },
    schema: [],
  },
  create(context) {
    // Local names of `fs` modules and of their `promises` namespace.
    const fsNamespaces = new Set();

    const isFsNamespace = (node) =>
      (node.type === 'Identifier' && fsNamespaces.has(node.name)) ||
      (node.type === 'MemberExpression' &&
        nameOf(node.property) === 'promises' &&
        isFsNamespace(node.object));

    return {
      ImportDeclaration(node) {
        if (!FS_MODULES.has(node.source.value) || node.importKind === 'type') {
          return;
        }
        let writes = false;
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportSpecifier') {
            const imported = nameOf(specifier.imported);
            if (imported === 'promises') {
              fsNamespaces.add(specifier.local.name);
            } else if (FS_WRITES.has(imported) && specifier.importKind !== 'type') {
              writes = true;
            }
          } else {
            fsNamespaces.add(specifier.local.name);
          }
        }
        if (writes) {
          context.report({ node, messageId: 'fsWrite' });
        }
      },
      MemberExpression(node) {
        if (FS_WRITES.has(nameOf(node.property)) && isFsNamespace(node.object)) {
          context.report({ node, messageId: 'fsWrite' });
        }
      },
    };
  },
};
