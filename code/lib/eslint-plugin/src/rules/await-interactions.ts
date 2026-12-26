/**
 * @file Interactions should be awaited
 * @author Yann Braga
 */
import type { TSESTree } from '@typescript-eslint/types';
import type { TSESLint } from '@typescript-eslint/utils';

import {
  ASTUtils,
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

type StorybookTestBinding =
  | { kind: 'userEvent' | 'expect' }
  | { kind: 'testingLibrary'; name: string };

type RootBinding = StorybookTestBinding | { kind: 'otherImport' | 'local' | 'unresolved' };

const getStorybookImport = (
  specifier: TSESTree.ImportSpecifier
): StorybookTestBinding | undefined => {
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
    return { kind: name };
  }
  if (name === 'expect' && (testModule || source === '@storybook/jest')) {
    return { kind: name };
  }
  if (testModule || source === '@storybook/testing-library') {
    return { kind: 'testingLibrary', name };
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
        specifiers.some((specifier) => {
          const binding = isImportSpecifier(specifier) && getStorybookImport(specifier);
          return binding && (binding.kind === 'userEvent' || binding.kind === 'expect');
        })
      );
    const shouldAwaitByName = (name: string) =>
      FUNCTIONS_TO_BE_AWAITED.includes(name) || name.startsWith('findBy');

    const classifyRoot = (identifier: TSESTree.Identifier): RootBinding => {
      const variable = ASTUtils.findVariable(getScope(context, identifier), identifier);

      for (const definition of variable?.defs ?? []) {
        if (definition.type === 'ImportBinding') {
          return (
            (isImportSpecifier(definition.node) && getStorybookImport(definition.node)) || {
              kind: 'otherImport',
            }
          );
        }
        if (isPlayContextUserEvent(definition)) {
          return { kind: 'userEvent' };
        }
      }

      if (variable?.defs.length) {
        return { kind: 'local' };
      }
      const { name } = identifier;
      if (allowNameHeuristics && (name === 'userEvent' || name === 'expect')) {
        return { kind: name };
      }
      return { kind: 'unresolved' };
    };

    const getMethodThatShouldBeAwaited = (expr: TSESTree.CallExpression): string | null => {
      // When an expression is a return value it doesn't need to be awaited
      if (isArrowFunctionExpression(expr.parent) || isReturnStatement(expr.parent)) {
        return null;
      }

      const callee = isTSNonNullExpression(expr.callee) ? expr.callee.expression : expr.callee;
      const root = isMemberExpression(callee) ? callee.object : callee;
      const binding = isIdentifier(root) ? classifyRoot(root) : undefined;

      if (binding?.kind === 'userEvent') {
        return 'userEvent';
      }

      if (isIdentifier(callee)) {
        if (binding?.kind === 'testingLibrary' && shouldAwaitByName(binding.name)) {
          return binding.name;
        }
        return binding?.kind === 'unresolved' &&
          allowNameHeuristics &&
          shouldAwaitByName(callee.name)
          ? callee.name
          : null;
      }

      if (!isMemberExpression(callee) || callee.computed || !isIdentifier(callee.property)) {
        return null;
      }

      const { name } = callee.property;
      if (
        isCallExpression(root) &&
        isIdentifier(root.callee) &&
        classifyRoot(root.callee).kind === 'expect'
      ) {
        return name;
      }
      if (
        binding?.kind === 'testingLibrary' &&
        (binding.name === 'screen' || binding.name === 'queries')
      ) {
        return shouldAwaitByName(name) ? name : null;
      }
      if (
        (!binding || binding.kind === 'local' || binding.kind === 'unresolved') &&
        allowNameHeuristics &&
        shouldAwaitByName(name)
      ) {
        return name;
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
