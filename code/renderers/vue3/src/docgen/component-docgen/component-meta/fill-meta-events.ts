import { slash } from 'storybook/internal/common';

import type ts from 'typescript';
import type { ComponentMeta, ComponentMetaChecker, EventMeta } from 'vue-component-meta';

type DeclaredEvent = { name: string; description: string; tags: { name: string; text?: string }[] };

type Context = { typescript: typeof ts; typeChecker: ts.TypeChecker };

export function fillEvents(
  typescript: typeof ts,
  checker: ComponentMetaChecker,
  filename: string,
  entries: { name: string; meta: ComponentMeta }[]
): void {
  const program = checker.getProgram();
  const sourceFile = program?.getSourceFile(slash(filename));
  if (!program || !sourceFile) {
    return;
  }

  const context: Context = { typescript, typeChecker: program.getTypeChecker() };
  for (const { name, meta } of entries) {
    const moduleSymbol = context.typeChecker.getSymbolAtLocation(sourceFile);
    const exportSymbol = moduleSymbol
      ? context.typeChecker
          .getExportsOfModule(moduleSymbol)
          .find((candidate) => candidate.getName() === name)
      : undefined;
    const optionsObjects = withInheritedOptions(
      context,
      componentOptionsOf(
        context,
        initializerOf(context, declarationOfSymbol(context, exportSymbol))
      )
    );
    // `<script setup>` declares the events of an SFC's default export anywhere in its source.
    const sfcScope = filename.endsWith('.vue') && name === 'default' ? [sourceFile] : [];

    const emitCallDocs = collectEmitCallDocs(context, [...sfcScope, ...optionsObjects]);
    const declaredEvents = [
      ...sfcScope.flatMap((scope) => defineEmitsEvents(context, scope)),
      ...optionsObjects.flatMap((options) => {
        const emits = optionProperty(context, options, 'emits');
        return emits ? eventsOfRuntimeDeclaration(context, emits) : [];
      }),
    ];

    mergeDeclaredEvents(
      meta,
      declaredEvents.map((event) => ({
        ...event,
        description: event.description || (emitCallDocs.get(event.name) ?? ''),
      }))
    );
  }
}

function defineEmitsEvents(context: Context, scope: ts.Node): DeclaredEvent[] {
  const { typescript, typeChecker } = context;
  const events: DeclaredEvent[] = [];
  const visit = (node: ts.Node): void => {
    if (isDefineEmitsCall(typescript, node)) {
      const [typeArgument] = node.typeArguments ?? [];
      const [runtimeArgument] = node.arguments;
      if (typeArgument) {
        events.push(...eventsOfType(context, typeChecker.getTypeFromTypeNode(typeArgument)));
      } else if (runtimeArgument) {
        events.push(...eventsOfRuntimeDeclaration(context, runtimeArgument));
      }
      return;
    }
    typescript.forEachChild(node, visit);
  };
  visit(scope);
  return events;
}

function isDefineEmitsCall(typescript: typeof ts, node: ts.Node): node is ts.CallExpression {
  return (
    typescript.isCallExpression(node) &&
    typescript.isIdentifier(node.expression) &&
    node.expression.text === 'defineEmits'
  );
}

// The classic way to document an Options API event is a JSDoc block on its `$emit` call.
function collectEmitCallDocs(context: Context, scopes: ts.Node[]): Map<string, string> {
  const { typescript } = context;
  const docs = new Map<string, string>();
  const visit = (node: ts.Node): void => {
    const [eventName] = typescript.isCallExpression(node) ? node.arguments : [];
    if (
      typescript.isCallExpression(node) &&
      typescript.isExpressionStatement(node.parent) &&
      eventName &&
      typescript.isStringLiteralLike(eventName) &&
      !docs.has(eventName.text) &&
      isEmitCallee(context, node.expression)
    ) {
      const description = typescript
        .getJSDocCommentsAndTags(node.parent)
        .filter(typescript.isJSDoc)
        .map((jsDoc) => typescript.getTextOfJSDocComment(jsDoc.comment) ?? '')
        .join('\n')
        .trim();
      if (description) {
        docs.set(eventName.text, description);
      }
    }
    typescript.forEachChild(node, visit);
  };
  scopes.forEach(visit);
  return docs;
}

// `$emit`, the function `defineEmits` returns, or the `emit` of the `setup` context.
function isEmitCallee(context: Context, callee: ts.Expression): boolean {
  const { typescript } = context;
  if (typescript.isPropertyAccessExpression(callee)) {
    return (
      callee.name.text === '$emit' ||
      (callee.name.text === 'emit' &&
        isSetupContext(typescript, declarationOf(context, callee.expression)))
    );
  }
  if (!typescript.isIdentifier(callee)) {
    return false;
  }
  if (callee.text === '$emit') {
    return true;
  }

  const declaration = declarationOf(context, callee);
  if (declaration && typescript.isVariableDeclaration(declaration) && declaration.initializer) {
    return isDefineEmitsCall(typescript, unwrap(typescript, declaration.initializer));
  }
  const boundName =
    declaration && typescript.isBindingElement(declaration)
      ? (declaration.propertyName ?? declaration.name)
      : undefined;
  return (
    !!boundName &&
    typescript.isIdentifier(boundName) &&
    boundName.text === 'emit' &&
    isSetupContext(typescript, declaration!.parent.parent)
  );
}

function isSetupContext(typescript: typeof ts, node: ts.Node | undefined): boolean {
  if (!node || !typescript.isParameter(node) || node.parent.parameters[1] !== node) {
    return false;
  }
  const setup = node.parent;
  const setupName = typescript.isMethodDeclaration(setup)
    ? setup.name
    : typescript.isPropertyAssignment(setup.parent)
      ? setup.parent.name
      : undefined;
  return !!setupName && typescript.isIdentifier(setupName) && setupName.text === 'setup';
}

function declarationOf(context: Context, node: ts.Node): ts.Declaration | undefined {
  return declarationOfSymbol(context, context.typeChecker.getSymbolAtLocation(node));
}

function eventsOfType({ typescript, typeChecker }: Context, type: ts.Type): DeclaredEvent[] {
  const events = typeChecker.getPropertiesOfType(type).map((symbol) => ({
    name: symbol.getName(),
    ...jsDocOf(
      typescript,
      symbol.getDocumentationComment(typeChecker),
      symbol.getJsDocTags(typeChecker)
    ),
  }));

  for (const signature of typeChecker.getSignaturesOfType(type, typescript.SignatureKind.Call)) {
    const [eventParameter] = signature.getParameters();
    if (!eventParameter) {
      continue;
    }
    const eventType = typeChecker.getTypeOfSymbol(eventParameter);
    for (const member of eventType.isUnion() ? eventType.types : [eventType]) {
      if (member.isStringLiteral()) {
        events.push({
          name: member.value,
          ...jsDocOf(
            typescript,
            signature.getDocumentationComment(typeChecker),
            signature.getJsDocTags()
          ),
        });
      }
    }
  }

  return events;
}

function eventsOfRuntimeDeclaration(context: Context, expression: ts.Expression): DeclaredEvent[] {
  const { typescript, typeChecker } = context;
  const visited = new Set<ts.Node>();
  let declaration: ts.Expression | undefined = unwrap(typescript, expression);
  // An `emits` list is often shared through a constant.
  while (declaration && typescript.isIdentifier(declaration) && !visited.has(declaration)) {
    visited.add(declaration);
    const initializer = initializerOfIdentifier(context, declaration);
    declaration = initializer && unwrap(typescript, initializer);
  }

  if (declaration && typescript.isArrayLiteralExpression(declaration)) {
    return declaration.elements
      .filter(typescript.isStringLiteralLike)
      .map((element) => ({ name: element.text, description: '', tags: [] }));
  }
  if (declaration && typescript.isObjectLiteralExpression(declaration)) {
    return eventsOfType(context, typeChecker.getTypeAtLocation(declaration));
  }
  return [];
}

function unwrap(typescript: typeof ts, expression: ts.Expression): ts.Expression {
  let current = expression;
  while (
    typescript.isParenthesizedExpression(current) ||
    typescript.isAsExpression(current) ||
    typescript.isSatisfiesExpression(current) ||
    typescript.isTypeAssertionExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function initializerOf(
  { typescript }: Context,
  node: ts.Node | undefined
): ts.Expression | undefined {
  if (node && typescript.isExportAssignment(node)) {
    return node.expression;
  }
  return node && typescript.isVariableDeclaration(node) ? node.initializer : undefined;
}

function initializerOfIdentifier(context: Context, identifier: ts.Node): ts.Expression | undefined {
  return initializerOf(context, declarationOf(context, identifier));
}

function declarationOfSymbol(
  { typescript, typeChecker }: Context,
  symbol: ts.Symbol | undefined
): ts.Declaration | undefined {
  const target =
    symbol && symbol.flags & typescript.SymbolFlags.Alias
      ? typeChecker.getAliasedSymbol(symbol)
      : symbol;
  return target?.valueDeclaration ?? target?.declarations?.[0];
}

// Follows `define*(...)` calls and constants to the options object literal.
function componentOptionsOf(
  context: Context,
  start: ts.Expression | undefined
): ts.ObjectLiteralExpression | undefined {
  const { typescript } = context;
  const visited = new Set<ts.Node>();
  let expression = start;
  while (expression && !visited.has(expression)) {
    visited.add(expression);
    if (typescript.isObjectLiteralExpression(expression)) {
      return expression;
    }
    if (typescript.isCallExpression(expression)) {
      const callee = expression.expression;
      const calleeName = typescript.isPropertyAccessExpression(callee)
        ? callee.name.text
        : typescript.isIdentifier(callee)
          ? callee.text
          : '';
      expression = /^define[A-Z]/.test(calleeName) ? expression.arguments[0] : undefined;
    } else if (
      (typescript.isAsExpression(expression) || typescript.isTypeAssertionExpression(expression)) &&
      typescript.isTypeQueryNode(expression.type)
    ) {
      // Volar types an SFC's export as `{} as typeof __VLS_export`, where the options live.
      expression = initializerOfIdentifier(context, expression.type.exprName);
    } else if (typescript.isIdentifier(expression)) {
      expression = initializerOfIdentifier(context, expression);
    } else {
      expression = unwrap(typescript, expression);
    }
  }

  return undefined;
}

function withInheritedOptions(
  context: Context,
  options: ts.ObjectLiteralExpression | undefined
): ts.ObjectLiteralExpression[] {
  const { typescript } = context;
  const collected = options ? [options] : [];
  for (const current of collected) {
    const mixins = optionProperty(context, current, 'mixins');
    const mixinList = mixins && unwrap(typescript, mixins);
    const parents = [
      optionProperty(context, current, 'extends'),
      ...(mixinList && typescript.isArrayLiteralExpression(mixinList) ? mixinList.elements : []),
    ];
    for (const parent of parents) {
      const parentOptions = componentOptionsOf(context, parent);
      if (parentOptions && !collected.includes(parentOptions)) {
        collected.push(parentOptions);
      }
    }
  }
  return collected;
}

function optionProperty(
  { typescript }: Context,
  options: ts.ObjectLiteralExpression,
  name: string
): ts.Expression | undefined {
  const property = options.properties.find(
    (candidate): candidate is ts.PropertyAssignment =>
      typescript.isPropertyAssignment(candidate) &&
      (typescript.isIdentifier(candidate.name) || typescript.isStringLiteral(candidate.name)) &&
      candidate.name.text === name
  );
  return property?.initializer;
}

function jsDocOf(
  typescript: typeof ts,
  documentation: ts.SymbolDisplayPart[],
  tags: ts.JSDocTagInfo[]
): Omit<DeclaredEvent, 'name'> {
  return {
    description: typescript.displayPartsToString(documentation),
    tags: tags.map((tag) => ({
      name: tag.name,
      text: tag.text ? typescript.displayPartsToString(tag.text) : undefined,
    })),
  };
}

function mergeDeclaredEvents(meta: ComponentMeta, declaredEvents: DeclaredEvent[]): void {
  for (const declared of declaredEvents) {
    const existing = meta.events.find((event) => event.name === declared.name);
    if (existing) {
      if (!existing.description) {
        (existing as { description: string }).description = declared.description;
      }
      if (!existing.tags.length) {
        existing.tags = declared.tags;
      }
      continue;
    }

    meta.events.push({
      name: declared.name,
      description: declared.description,
      tags: declared.tags,
      type: 'any[]',
      signature: `(event: "${declared.name}", ...args: any[]): void`,
      schema: ['any'],
      declarations: [],
    } as unknown as EventMeta);
    removeLeakedEventHandlerProp(meta, declared.name);
  }
}

// A declared emit and its `onX` prop are one contract in Vue, so the prop is a duplicate.
function removeLeakedEventHandlerProp(meta: ComponentMeta, eventName: string): void {
  const propName = `on${eventName.charAt(0).toUpperCase()}${eventName.slice(1)}`;
  const index = meta.props.findIndex((prop) => prop.name === propName);
  if (index !== -1) {
    // `meta.props` is a getter on the checker's meta object, so it is edited in place.
    meta.props.splice(index, 1);
  }
}
