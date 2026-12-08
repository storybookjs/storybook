import { createLanguage } from './reader.ts';
import type { CodeDialect, CodeLanguage } from './types.ts';
import { childrenOf, javascript } from './values.ts';

export const jsx = (dialect: CodeDialect): CodeLanguage =>
  createLanguage(
    {
      parse: (code) => javascript.parse(code),
      // A fragment is neither: it has no name, and a place in it is in the element around it.
      tags: ['JSXOpenTag', 'JSXSelfClosingTag'],
      start: ['JSXStartTag'],
      names: ['JSXIdentifier', 'JSXBuiltin', 'JSXMemberExpression', 'JSXNamespacedName'],
      attribute: 'JSXAttribute',
      end: 'JSXEndTag',
      selfClosingEnd: 'JSXSelfCloseEndTag',
      closeTag: 'JSXCloseTag',
      lastWins: true,
      brackets: ['{', '}'],
      held: (value, code) => {
        const text = code.slice(value.from, value.to);
        if (value.name === 'JSXAttributeValue') {
          return { text: text.slice(1, -1) };
        }
        return value.name === 'JSXEscape' ? { expression: text.slice(1, -1) } : { code: text };
      },
      codeIn: (content) =>
        content.every(({ name }) => name === 'JSXText' || name === 'JSXEscape')
          ? content.filter(({ name }) => name === 'JSXEscape')
          : undefined,
      takesArgs: (tree) => {
        // The code is one expression. An arrow function is one, and `function () {}` by itself is
        // a statement.
        const statement = tree.topNode.firstChild;
        const written =
          statement?.name === 'ExpressionStatement' ? statement.firstChild : statement;
        const parameters =
          written && /^(ArrowFunction|Function(Expression|Declaration))$/.test(written.name)
            ? written.getChild('ParamList')
            : null;
        return Boolean(
          parameters &&
          childrenOf(parameters).some(({ name }) => /^\w/.test(name) && !name.endsWith('Comment'))
        );
      },
      open: (prop, code) => (code ? [`${prop}={`, '}'] : [`${prop}="`, '"']),
    },
    dialect
  );
