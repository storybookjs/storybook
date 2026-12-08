import type * as ts from 'typescript';

import { type AnalyzerContext, resolvedSymbol } from './context.ts';
import {
  decoratorObjectArg,
  getDecorators,
  objectProperty,
  resolveReference,
  unwrap,
} from './decorators.ts';

// The component and directive classes that the templates of the context's file can name: what the
// `moduleMetadata` decorators of the file, and the `moduleMetadata` its story functions return,
// import and declare. Storybook compiles a story's template in a component with those imports and
// declarations.
//
// A component or directive brings itself, an NgModule what it exports, and an array what it lists.
// Only a class of a source file counts: a compiled library keeps no decorator to read a directive
// or an NgModule from.
export function templateScope(ctx: AnalyzerContext): ts.ClassDeclaration[] {
  const { ts } = ctx;
  const classes = new Set<ts.ClassDeclaration>();
  const visited = new Set<ts.Node>();

  const visitExpression = (expression: ts.Expression): void => {
    const target = unwrap(ctx, expression);
    if (ts.isArrayLiteralExpression(target)) {
      for (const element of target.elements) {
        visitExpression(ts.isSpreadElement(element) ? element.expression : element);
      }
    } else if (ts.isIdentifier(target) || ts.isPropertyAccessExpression(target)) {
      visitSymbol(valueSymbol(target));
    }
  };

  // `{ imports }` names the property, so the value it stands for is asked for instead.
  const valueSymbol = (
    name: ts.Identifier | ts.PropertyAccessExpression
  ): ts.Symbol | undefined => {
    if (!ts.isShorthandPropertyAssignment(name.parent)) {
      return resolvedSymbol(ctx, name);
    }
    const symbol = ctx.checker.getShorthandAssignmentValueSymbol(name.parent);
    return symbol && symbol.flags & ts.SymbolFlags.Alias
      ? ctx.checker.getAliasedSymbol(symbol)
      : symbol;
  };

  const visitSymbol = (symbol: ts.Symbol | undefined): void => {
    const declaration = symbol?.valueDeclaration;
    if (!declaration || visited.has(declaration) || declaration.getSourceFile().isDeclarationFile) {
      return;
    }
    visited.add(declaration);
    if (ts.isVariableDeclaration(declaration)) {
      if (declaration.initializer) {
        visitExpression(declaration.initializer);
      }
      return;
    }
    if (!ts.isClassDeclaration(declaration)) {
      return;
    }
    const decorators = new Set(getDecorators(ctx, declaration).map((decorator) => decorator.name));
    if (decorators.has('Component') || decorators.has('Directive')) {
      classes.add(declaration);
      return;
    }
    const ngModule = decoratorObjectArg(ctx, declaration, 'NgModule');
    const exported = ngModule && objectProperty(ctx, ngModule, 'exports');
    if (exported) {
      visitExpression(exported);
    }
  };

  // The decorator is matched by how it is written, like the snippet of a story matches it: asking
  // the type checker about every call of a story file costs more than a foreign `moduleMetadata`,
  // which does not arise.
  const isModuleMetadataCall = (node: ts.Node): node is ts.CallExpression => {
    if (!ts.isCallExpression(node)) {
      return false;
    }
    const callee = node.expression;
    return ts.isIdentifier(callee)
      ? callee.text === 'moduleMetadata'
      : ts.isPropertyAccessExpression(callee) && callee.name.text === 'moduleMetadata';
  };

  // What a `moduleMetadata(...)` decorator is called with, or what a story function returns as its
  // `moduleMetadata`.
  const metadataOf = (node: ts.Node): ts.Expression | undefined => {
    if (isModuleMetadataCall(node)) {
      return node.arguments[0];
    }
    if (ts.isShorthandPropertyAssignment(node)) {
      return node.name.text === 'moduleMetadata' ? node.name : undefined;
    }
    return ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name)) &&
      node.name.text === 'moduleMetadata'
      ? node.initializer
      : undefined;
  };

  const visitMetadata = (written: ts.Expression): void => {
    const metadata = resolveReference(ctx, written);
    if (!metadata || !ts.isObjectLiteralExpression(metadata) || visited.has(metadata)) {
      return;
    }
    visited.add(metadata);
    for (const property of metadata.properties) {
      if (ts.isSpreadAssignment(property)) {
        visitMetadata(property.expression);
      }
    }
    for (const key of ['imports', 'declarations']) {
      const listed = objectProperty(ctx, metadata, key);
      if (listed) {
        visitExpression(listed);
      }
    }
  };

  const visitNode = (node: ts.Node): void => {
    const written = metadataOf(node);
    if (written) {
      visitMetadata(written);
    }
    ts.forEachChild(node, visitNode);
  };
  visitNode(ctx.sourceFile);

  return [...classes];
}
