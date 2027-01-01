import { type ESTree, defineRule } from '@oxlint/plugins';
import { type ModuleReplacement, all } from 'module-replacements';

const replacements = new Map(all.moduleReplacements.map((entry) => [entry.moduleName, entry]));

function message(name: string, entry?: ModuleReplacement) {
  switch (entry?.type) {
    case 'documented':
      return `"${name}" should be replaced with an alternative package. Read more here: https://github.com/es-tooling/module-replacements/blob/main/docs/modules/${entry.docPath}.md`;
    case 'native':
      return `"${name}" should be replaced with native functionality. You can instead use ${entry.replacement}. Read more here: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/${entry.mdnPath}`;
    case 'simple':
      return `"${name}" should be replaced with inline/local logic.${entry.replacement}`;
    default:
      return `"${name}" is a banned dependency. An alternative should be used.`;
  }
}

const banDependencies = defineRule({
  meta: {
    schema: [
      {
        type: 'object',
        properties: { modules: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ modules: [] }],
  },
  createOnce(context) {
    function check(node: ESTree.Node, source: ESTree.Node | undefined) {
      if (source?.type !== 'Literal' || typeof source.value !== 'string') {
        return;
      }

      const specifier = source.value;
      const packageName = specifier.split('/', specifier.startsWith('@') ? 2 : 1).join('/');
      const entry = replacements.get(packageName);
      const { modules } = context.options[0] as { modules: string[] };
      const name =
        entry?.moduleName ??
        modules.find((path) => specifier === path || specifier.startsWith(`${path}/`));
      if (name) {
        context.report({ node, message: message(name, entry) });
      }
    }

    return {
      ImportDeclaration(node) {
        check(node, node.source);
      },
      ImportExpression(node) {
        check(node, node.source);
      },
      TSImportEqualsDeclaration(node) {
        if (node.moduleReference.type === 'TSExternalModuleReference') {
          check(node, node.moduleReference.expression);
        }
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require') {
          check(node, node.arguments[0]);
        }
      },
    };
  },
});

export default { rules: { 'ban-dependencies': banDependencies } };
