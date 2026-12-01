import { resolveExportedSymbol } from 'storybook/internal/component-meta';
import { parseModule, staticKey } from 'storybook/internal/csf-tools';

import {
  NodeTypes,
  parse as parseTemplate,
  type ElementNode,
  type TemplateChildNode,
} from '@vue/compiler-dom';
import type ts from 'typescript';
import type { ComponentMeta, ComponentMetaChecker, EventMeta, SlotMeta } from 'vue-component-meta';

type JsDocTag = { name: string; text?: string };

type DeclaredEvent = { name: string; description: string; tags: JsDocTag[] };

type TemplateSlot = {
  name: string;
  description: string;
  bindings: { name: string; type: string }[];
};

/**
 * Fill in what Volar leaves out of the extracted meta: event descriptions and tags, runtime-declared
 * emits it drops or leaks as `onX` props, and template slots with their `@slot` comments.
 *
 * Events are read from the checker's own TS program, so their types resolve exactly as the props
 * do. Slots are read from the template of a `.vue` file, which belongs to its default export.
 */
export function fillVolarMetaGaps(
  typescript: typeof ts,
  checker: ComponentMetaChecker,
  filename: string,
  source: string | undefined,
  entries: { name: string; meta: ComponentMeta }[]
): void {
  // Both passes only enrich what Volar extracted, so a failure must not cost the file its docgen.
  try {
    fillEvents(typescript, checker, filename, entries);
  } catch {}
  try {
    fillTemplateSlots(filename, source, entries);
  } catch {}
}

function fillEvents(
  typescript: typeof ts,
  checker: ComponentMetaChecker,
  filename: string,
  entries: { name: string; meta: ComponentMeta }[]
): void {
  const program = checker.getProgram();
  const sourceFile = program?.getSourceFile(filename.replace(/\\/g, '/'));
  if (!program || !sourceFile) {
    return;
  }

  const typeChecker = program.getTypeChecker();
  const emitCallDocs = collectEmitCallDocs(typescript, sourceFile);
  for (const { name, meta } of entries) {
    const declaredEvents = collectDeclaredEvents(
      typescript,
      typeChecker,
      sourceFile,
      filename,
      name
    );
    mergeDeclaredEvents(
      meta,
      declaredEvents.map((event) => ({
        ...event,
        description: event.description || (emitCallDocs.get(event.name) ?? ''),
      }))
    );
  }
}

function fillTemplateSlots(
  filename: string,
  source: string | undefined,
  entries: { name: string; meta: ComponentMeta }[]
): void {
  const sfcMeta = entries.find((entry) => entry.name === 'default')?.meta;
  if (
    filename.endsWith('.vue') &&
    source &&
    sfcMeta &&
    (sfcMeta.slots.length === 0 || sfcMeta.slots.some((slot) => !slot.description)) &&
    /<slot[\s/>]/.test(source)
  ) {
    mergeTemplateSlots(sfcMeta, collectTemplateSlots(source));
  }
}

function collectDeclaredEvents(
  typescript: typeof ts,
  typeChecker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  filename: string,
  exportName: string
): DeclaredEvent[] {
  const events: DeclaredEvent[] = [];

  if (filename.endsWith('.vue') && exportName === 'default') {
    const visit = (node: ts.Node): void => {
      if (
        typescript.isCallExpression(node) &&
        typescript.isIdentifier(node.expression) &&
        node.expression.text === 'defineEmits'
      ) {
        const [typeArgument] = node.typeArguments ?? [];
        const [runtimeArgument] = node.arguments;
        if (typeArgument) {
          events.push(
            ...eventsOfType(typescript, typeChecker, typeChecker.getTypeFromTypeNode(typeArgument))
          );
        } else if (runtimeArgument) {
          events.push(...eventsOfRuntimeDeclaration(typescript, typeChecker, runtimeArgument));
        }
        return;
      }
      typescript.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  const exportSymbol = resolveExportedSymbol(typescript, typeChecker, sourceFile, exportName);
  const options = componentOptionsOf(
    typescript,
    typeChecker,
    initializerOf(typescript, exportSymbol?.valueDeclaration ?? exportSymbol?.declarations?.[0])
  );
  for (const optionsObject of withInheritedOptions(typescript, typeChecker, options)) {
    const emits = optionProperty(typescript, optionsObject, 'emits');
    if (emits) {
      events.push(...eventsOfRuntimeDeclaration(typescript, typeChecker, emits));
    }
  }

  return events;
}

// The classic way to document an Options API event is a JSDoc block on its `$emit` call.
function collectEmitCallDocs(
  typescript: typeof ts,
  sourceFile: ts.SourceFile
): Map<string, string> {
  const docs = new Map<string, string>();
  const visit = (node: ts.Node): void => {
    if (typescript.isCallExpression(node) && typescript.isExpressionStatement(node.parent)) {
      const callee = node.expression;
      const calleeName = typescript.isPropertyAccessExpression(callee)
        ? callee.name.text
        : typescript.isIdentifier(callee)
          ? callee.text
          : undefined;
      const [eventName] = node.arguments;
      if (
        (calleeName === '$emit' || calleeName === 'emit') &&
        eventName &&
        typescript.isStringLiteralLike(eventName) &&
        !docs.get(eventName.text)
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
    }
    typescript.forEachChild(node, visit);
  };
  visit(sourceFile);
  return docs;
}

function eventsOfType(
  typescript: typeof ts,
  typeChecker: ts.TypeChecker,
  type: ts.Type
): DeclaredEvent[] {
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

function eventsOfRuntimeDeclaration(
  typescript: typeof ts,
  typeChecker: ts.TypeChecker,
  expression: ts.Expression
): DeclaredEvent[] {
  const declaration = unwrap(typescript, expression);

  if (typescript.isArrayLiteralExpression(declaration)) {
    return declaration.elements
      .filter(typescript.isStringLiteralLike)
      .map((element) => ({ name: element.text, description: '', tags: [] }));
  }
  if (typescript.isObjectLiteralExpression(declaration)) {
    return eventsOfType(typescript, typeChecker, typeChecker.getTypeAtLocation(declaration));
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
  typescript: typeof ts,
  node: ts.Node | undefined
): ts.Expression | undefined {
  if (node && typescript.isExportAssignment(node)) {
    return node.expression;
  }
  return node && typescript.isVariableDeclaration(node) ? node.initializer : undefined;
}

function initializerOfIdentifier(
  typescript: typeof ts,
  typeChecker: ts.TypeChecker,
  identifier: ts.Node
): ts.Expression | undefined {
  const symbol = typeChecker.getSymbolAtLocation(identifier);
  const target =
    symbol && symbol.flags & typescript.SymbolFlags.Alias
      ? typeChecker.getAliasedSymbol(symbol)
      : symbol;
  return initializerOf(typescript, target?.valueDeclaration ?? target?.declarations?.[0]);
}

// Follows `defineComponent(...)` calls and constants to the options object literal.
function componentOptionsOf(
  typescript: typeof ts,
  typeChecker: ts.TypeChecker,
  start: ts.Expression | undefined
): ts.ObjectLiteralExpression | undefined {
  let expression = start;
  // Bounded so that constants initialized from each other cannot loop forever.
  for (let step = 0; expression && step < 8; step += 1) {
    if (typescript.isObjectLiteralExpression(expression)) {
      return expression;
    }
    if (typescript.isCallExpression(expression)) {
      const callee = expression.expression;
      const calleeName = typescript.isPropertyAccessExpression(callee)
        ? callee.name.text
        : typescript.isIdentifier(callee)
          ? callee.text
          : undefined;
      expression = /^define(?:Component|CustomElement)$/.test(calleeName ?? '')
        ? expression.arguments[0]
        : undefined;
    } else if (
      (typescript.isAsExpression(expression) || typescript.isTypeAssertionExpression(expression)) &&
      typescript.isTypeQueryNode(expression.type)
    ) {
      // Volar types an SFC's export as `{} as typeof __VLS_export`, where the options live.
      expression = initializerOfIdentifier(typescript, typeChecker, expression.type.exprName);
    } else if (typescript.isIdentifier(expression)) {
      expression = initializerOfIdentifier(typescript, typeChecker, expression);
    } else {
      const unwrapped = unwrap(typescript, expression);
      expression = unwrapped === expression ? undefined : unwrapped;
    }
  }

  return undefined;
}

function withInheritedOptions(
  typescript: typeof ts,
  typeChecker: ts.TypeChecker,
  options: ts.ObjectLiteralExpression | undefined
): ts.ObjectLiteralExpression[] {
  const collected = options ? [options] : [];
  for (let index = 0; index < collected.length && collected.length < 16; index += 1) {
    const current = collected[index]!;
    const mixins = optionProperty(typescript, current, 'mixins');
    const parents = [
      optionProperty(typescript, current, 'extends'),
      ...(mixins && typescript.isArrayLiteralExpression(unwrap(typescript, mixins))
        ? (unwrap(typescript, mixins) as ts.ArrayLiteralExpression).elements
        : []),
    ];
    for (const parent of parents) {
      const parentOptions = componentOptionsOf(typescript, typeChecker, parent);
      if (parentOptions && !collected.includes(parentOptions)) {
        collected.push(parentOptions);
      }
    }
  }
  return collected;
}

function optionProperty(
  typescript: typeof ts,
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

function collectTemplateSlots(source: string): TemplateSlot[] {
  const template = parseTemplate(source, {
    parseMode: 'sfc',
    comments: true,
    // A malformed template should not fail the rest of the docgen.
    onError: () => {},
  }).children.find(
    (node): node is ElementNode =>
      node.type === NodeTypes.ELEMENT &&
      node.tag === 'template' &&
      !node.props.some(
        (prop) =>
          prop.type === NodeTypes.ATTRIBUTE &&
          prop.name === 'lang' &&
          prop.value?.content !== 'html'
      )
  );
  return template ? slotsIn(template.children) : [];
}

function slotsIn(children: TemplateChildNode[]): TemplateSlot[] {
  return children.flatMap((node, index) => {
    if (node.type !== NodeTypes.ELEMENT) {
      return [];
    }
    const nested = slotsIn(node.children);
    const slot =
      node.tag === 'slot' ? readSlot(node, precedingSlotComment(children, index)) : undefined;
    return slot ? [slot, ...nested] : nested;
  });
}

function precedingSlotComment(siblings: TemplateChildNode[], index: number): string {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const sibling = siblings[cursor]!;
    if (sibling.type === NodeTypes.TEXT && !sibling.content.trim()) {
      continue;
    }
    if (sibling.type !== NodeTypes.COMMENT) {
      return '';
    }
    const content = sibling.content.trim();
    if (/^@slot\b/.test(content)) {
      return content.slice('@slot'.length);
    }
  }
  return '';
}

function readSlot(node: ElementNode, comment: string): TemplateSlot | undefined {
  const [description = '', ...bindingDocs] = comment.split(/^\s*@binding\b/m);
  const bindingTypes = new Map(
    bindingDocs.flatMap((doc) => {
      const match = doc.match(/^\s*\{(.+)\}\s+([\w$-]+)/);
      return match ? [[match[2]!, match[1]!.trim()] as const] : [];
    })
  );

  let name: string | undefined = 'default';
  const bindingNames: string[] = [];
  for (const prop of node.props) {
    if (prop.type === NodeTypes.ATTRIBUTE) {
      if (prop.name === 'name') {
        name = prop.value?.content || 'default';
      } else {
        bindingNames.push(prop.name);
      }
      continue;
    }
    if (prop.name !== 'bind') {
      continue;
    }
    const expression = prop.exp?.loc.source ?? '';
    if (!prop.arg) {
      bindingNames.push(...objectLiteralKeys(expression));
    } else if (prop.arg.type === NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic) {
      if (prop.arg.content === 'name') {
        name = foldDynamicSlotName(expression);
      } else {
        bindingNames.push(prop.arg.content);
      }
    }
  }

  if (!name) {
    return undefined;
  }
  return {
    name,
    description: description.trim(),
    bindings: bindingNames.map((bindingName) => ({
      name: bindingName,
      type: bindingTypes.get(bindingName) ?? 'unknown',
    })),
  };
}

// `expr ?? 'literal'` folds to its literal; other dynamic names have no addressable story arg.
function foldDynamicSlotName(expression: string): string | undefined {
  const fallback = expression.match(/^\s*[\w$][\w$.]*\s*\?\?\s*(?:'([^']+)'|"([^"]+)")\s*$/);
  return fallback?.[1] || fallback?.[2];
}

function objectLiteralKeys(expression: string): string[] {
  try {
    const [statement] = parseModule(`(${expression}\n)`).program.body;
    const object = statement?.type === 'ExpressionStatement' ? statement.expression : undefined;
    return object?.type === 'ObjectExpression'
      ? object.properties.flatMap((property) => staticKey(property) ?? [])
      : [];
  } catch {
    return [];
  }
}

function mergeTemplateSlots(meta: ComponentMeta, slots: TemplateSlot[]): void {
  for (const slot of slots) {
    const existing = meta.slots.find((candidate) => candidate.name === slot.name);
    if (existing) {
      if (!existing.description && slot.description) {
        existing.description = slot.description;
      }
      continue;
    }

    const type =
      slot.bindings.length > 0
        ? `{ ${slot.bindings.map((binding) => `${binding.name}: ${binding.type}`).join('; ')} }`
        : '{}';
    meta.slots.push({
      name: slot.name,
      description: slot.description,
      type,
      schema: type,
      tags: [],
    } as unknown as SlotMeta);
  }
}
