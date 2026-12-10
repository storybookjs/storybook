import type * as ts from 'typescript';

import { type AnalyzerContext, resolvedSymbol } from './context.ts';
import { decoratorObjectArg, getDecorators, objectProperty, unwrap } from './decorators.ts';

// The component and directive classes that the templates of the context's file can name: what the
// file imports, and the classes it declares. Storybook compiles a story's template with what the
// story's `moduleMetadata` imports and declares, which the file imports or declares, or imports in
// an object of metadata, in whatever form it writes that metadata. A class it imports for anything else is in scope too: an element
// its selector matches gets its controls, though Angular draws that element without it.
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
    } else if (ts.isObjectLiteralExpression(target)) {
      // Module metadata kept in an object of another file.
      for (const property of target.properties) {
        if (ts.isPropertyAssignment(property)) {
          visitExpression(property.initializer);
        } else if (ts.isShorthandPropertyAssignment(property)) {
          visitExpression(property.name);
        } else if (ts.isSpreadAssignment(property)) {
          visitExpression(property.expression);
        }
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

  for (const statement of ctx.sourceFile.statements) {
    const clause = ts.isImportDeclaration(statement) ? statement.importClause : undefined;
    const bindings = clause?.namedBindings;
    if (ts.isClassDeclaration(statement) && statement.name) {
      visitSymbol(resolvedSymbol(ctx, statement.name));
    } else if (clause && !clause.isTypeOnly) {
      if (clause.name) {
        visitSymbol(resolvedSymbol(ctx, clause.name));
      }
      if (bindings && ts.isNamespaceImport(bindings)) {
        const module = resolvedSymbol(ctx, bindings.name);
        for (const exported of module ? ctx.checker.getExportsOfModule(module) : []) {
          visitSymbol(
            exported.flags & ts.SymbolFlags.Alias
              ? ctx.checker.getAliasedSymbol(exported)
              : exported
          );
        }
      } else {
        for (const element of bindings?.elements ?? []) {
          if (!element.isTypeOnly) {
            visitSymbol(resolvedSymbol(ctx, element.name));
          }
        }
      }
    }
  }

  return [...classes];
}
