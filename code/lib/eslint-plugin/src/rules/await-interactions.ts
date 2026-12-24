/**
 * @file Interactions should be awaited
 * @author Yann Braga
 */
import type { TSESTree } from '@typescript-eslint/types';
import type { TSESLint } from '@typescript-eslint/utils';

import {
  isArrowFunctionExpression,
  isAssignmentExpression,
  isAwaitExpression,
  isCallExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportDeclaration,
  isImportSpecifier,
  isMemberExpression,
  isProgram,
  isProperty,
  isReturnStatement,
  isTSNonNullExpression,
} from '../utils/ast.ts';
import { CategoryId } from '../utils/constants.ts';
import { createStorybookRule } from '../utils/create-storybook-rule.ts';
import { getScope } from '../utils/index.ts';

const getStorybookImportName = (specifier: TSESTree.ImportSpecifier) => {
  const { parent, imported } = specifier;
  if (
    !isImportDeclaration(parent) ||
    parent.importKind === 'type' ||
    specifier.importKind === 'type'
  ) {
    return;
  }

  const name = isIdentifier(imported) ? imported.name : imported.value;
  const source = parent.source.value;
  const testModule = source === 'storybook/test' || source === '@storybook/test';
  if (name === 'userEvent' && (testModule || source === '@storybook/testing-library')) {
    return name;
  }
  if (name === 'expect' && (testModule || source === '@storybook/jest')) {
    return name;
  }
};

const isPlayContextUserEvent = (definition: TSESLint.Scope.Definition) => {
  if (definition.type !== 'Parameter') {
    return false;
  }

  const property = definition.name.parent;
  if (
    !isProperty(property) ||
    property.computed ||
    property.parent !== definition.node.params[0] ||
    !isIdentifier(property.key) ||
    property.key.name !== 'userEvent'
  ) {
    return false;
  }

  const parent = definition.node.parent;
  if (isProperty(parent)) {
    return (
      !parent.computed &&
      parent.value === definition.node &&
      isIdentifier(parent.key) &&
      parent.key.name === 'play'
    );
  }
  return (
    isAssignmentExpression(parent) &&
    parent.right === definition.node &&
    isMemberExpression(parent.left) &&
    !parent.left.computed &&
    isIdentifier(parent.left.property) &&
    parent.left.property.name === 'play'
  );
};

//------------------------------------------------------------------------------
// Rule Definition
//------------------------------------------------------------------------------

export default createStorybookRule({
  name: 'await-interactions',
  defaultOptions: [],
  meta: {
    severity: 'error',
    docs: {
      description: 'Interactions should be awaited',
      categories: [CategoryId.ADDON_INTERACTIONS, CategoryId.RECOMMENDED],
    },
    messages: {
      interactionShouldBeAwaited: 'Interaction should be awaited: {{method}}',
      fixSuggestion: 'Add `await` to method',
    },
    type: 'problem',
    fixable: 'code',
    hasSuggestions: true,
    schema: [],
  },

  create(context) {
    // variables should be defined here

    //----------------------------------------------------------------------
    // Helpers
    //----------------------------------------------------------------------

    // any helper functions should go here or else delete this section

    const FUNCTIONS_TO_BE_AWAITED = [
      'waitFor',
      'waitForElementToBeRemoved',
      'wait',
      'waitForElement',
      'waitForDomChange',
      'play',
    ];

    const imports = context.sourceCode.ast.body.filter(isImportDeclaration);
    const allowNameHeuristics =
      imports.length === 0 ||
      imports.some(({ specifiers }) =>
        specifiers.some(
          (specifier) => isImportSpecifier(specifier) && getStorybookImportName(specifier)
        )
      );
    const shouldAwaitByName = (name: string) =>
      allowNameHeuristics && (FUNCTIONS_TO_BE_AWAITED.includes(name) || name.startsWith('findBy'));

    const getStorybookMethod = (identifier: TSESTree.Identifier) => {
      const variable = getScope(context, identifier).references.find(
        (reference) => reference.identifier === identifier
      )?.resolved;

      for (const definition of variable?.defs ?? []) {
        if (isImportSpecifier(definition.node)) {
          return getStorybookImportName(definition.node);
        }
        if (isPlayContextUserEvent(definition)) {
          return 'userEvent';
        }
      }

      if (allowNameHeuristics && !variable?.defs.length) {
        if (identifier.name === 'userEvent' || identifier.name === 'expect') {
          return identifier.name;
        }
      }
    };

    const getMethodThatShouldBeAwaited = (expr: TSESTree.CallExpression) => {
      // When an expression is a return value it doesn't need to be awaited
      if (isArrowFunctionExpression(expr.parent) || isReturnStatement(expr.parent)) {
        return null;
      }

      if (isMemberExpression(expr.callee) && isIdentifier(expr.callee.object)) {
        const method = getStorybookMethod(expr.callee.object);
        if (method === 'userEvent') {
          return method;
        }
        if (!method && shouldAwaitByName(expr.callee.object.name)) {
          return expr.callee.object.name;
        }
      }

      if (
        isTSNonNullExpression(expr.callee) &&
        isMemberExpression(expr.callee.expression) &&
        isIdentifier(expr.callee.expression.property) &&
        shouldAwaitByName(expr.callee.expression.property.name)
      ) {
        return expr.callee.expression.property.name;
      }

      if (
        isMemberExpression(expr.callee) &&
        isIdentifier(expr.callee.property) &&
        shouldAwaitByName(expr.callee.property.name)
      ) {
        return expr.callee.property.name;
      }

      if (
        isMemberExpression(expr.callee) &&
        isCallExpression(expr.callee.object) &&
        isIdentifier(expr.callee.object.callee) &&
        isIdentifier(expr.callee.property) &&
        getStorybookMethod(expr.callee.object.callee) === 'expect'
      ) {
        return expr.callee.property.name;
      }

      if (isIdentifier(expr.callee)) {
        const method = getStorybookMethod(expr.callee);
        if (method === 'userEvent') {
          return method;
        }
        if (!method && shouldAwaitByName(expr.callee.name)) {
          return expr.callee.name;
        }
      }

      return null;
    };

    const getClosestFunctionAncestor = (node: TSESTree.Node): TSESTree.Node | undefined => {
      const parent = node.parent;

      if (!parent || isProgram(parent)) {
        return undefined;
      }
      if (
        isArrowFunctionExpression(parent) ||
        isFunctionExpression(parent) ||
        isFunctionDeclaration(parent)
      ) {
        return node.parent;
      }

      return getClosestFunctionAncestor(parent);
    };

    return {
      CallExpression(node: TSESTree.CallExpression) {
        const method = getMethodThatShouldBeAwaited(node);
        if (!method || isAwaitExpression(node.parent) || isAwaitExpression(node.parent?.parent)) {
          return;
        }

        const parentFnNode = getClosestFunctionAncestor(node);
        const parentFnNeedsAsync = parentFnNode && !('async' in parentFnNode && parentFnNode.async);

        const fixFn: TSESLint.ReportFixFunction = (fixer) => {
          const fixerResult = [fixer.insertTextBefore(node, 'await ')];

          if (parentFnNeedsAsync) {
            const property = parentFnNode.parent;
            const asyncTarget = isProperty(property) && property.method ? property : parentFnNode;
            fixerResult.push(fixer.insertTextBefore(asyncTarget, 'async '));
          }
          return fixerResult;
        };

        context.report({
          node,
          messageId: 'interactionShouldBeAwaited',
          data: { method },
          fix: fixFn,
          suggest: [{ messageId: 'fixSuggestion', fix: fixFn }],
        });
      },
    };
  },
});
