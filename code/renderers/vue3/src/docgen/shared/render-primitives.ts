import {
  type ESTreeNode as Node,
  type ImportBinding,
  buildImportStatements,
  unwrapExpression,
  type StoryConstants,
  NO_STORY_CONSTANTS,
} from 'storybook/internal/csf-tools';

import type { HoleMarks, HoleRef } from 'storybook/internal/docs-tools';

import type {
  ClassifiedArg,
  ClassifiedPropLikeArg,
  ClassifiedSlotArg,
  RenderableValuePlan,
} from '../story-docs/classify-args/classify-args.ts';
import {
  type VueHolePlace,
  attributeOrder,
  indent,
  printAttribute,
  slotContent,
  slotOrder,
  wrapSlotContent,
} from '../../snippet-values.ts';
import { isFunctionExpression, printValue, snippetValueOf } from './classify-value.ts';

export interface RenderSfcMarkupInput {
  /** Rendered Vue template markup without the wrapping `<template>` block. */
  templateCode: string;
  /** Imports and variables referenced by the prepared template markup. */
  ctx: RenderContext;
}

/**
 * Everything one generated snippet accumulates while its markup is produced.
 *
 * Passed to every renderer, so nothing has to be threaded through as an extra parameter and a
 * snippet that bails discards its imports and hoists with it.
 */
export interface RenderContext {
  /** Imports hoisted into `<script setup>`. */
  imports: Record<string, Set<string>>;
  /** Identifiers already taken in `<script setup>` scope. */
  bindings: Set<string>;
  /** Const declarations hoisted into `<script setup>`. */
  variables: Map<string, string>;
  constants: StoryConstants;
  declaredConstants: Set<string>;
  // Named like something the render declares, so the snippet cannot declare them.
  shadowedConstants: Set<string>;
  /** Value-identical arg hoists already declared in `<script setup>`. */
  hoistedArgs: Map<string, { binding: string; source: string }>;
  /** Import statements for components the rendered markup references. */
  componentImports: Set<string>;
  /** Setup statements forwarded into `<script setup>`, printed after the hoisted consts. */
  statements: string[];
  // For the story's template, marks each place an arg prints as its hole; see `printHole`.
  mark?: HoleMarks<VueHolePlace>['mark'];
  // The code the snippet prints for code that holds marks, which every layout decision reads.
  measure: (code: string) => string;
}

interface RenderPropValueInput {
  /** Vue template attribute name. */
  attributeName: string;
  /** JavaScript identifier referenced by hoisted values. */
  variableName: string;
  /** CSF arg value expression. */
  value: Node;
  /** Render plan the value was classified with. */
  plan: RenderableValuePlan;
}

const VUE_PACKAGE = 'vue';

/**
 * Split classified args by role, each group sorted in stable attribute order.
 *
 * Sorted before rendering, so hoisted consts are declared in the order their attributes appear.
 */
function partitionArgsByRole(args: ClassifiedArg[]): {
  props: ClassifiedPropLikeArg[];
  events: ClassifiedPropLikeArg[];
  slots: ClassifiedSlotArg[];
} {
  return {
    props: args
      .filter((arg): arg is ClassifiedPropLikeArg => arg.role === 'model' || arg.role === 'prop')
      .sort((a, b) => attributeOrder(a.name, b.name)),
    events: args
      .filter((arg): arg is ClassifiedPropLikeArg => arg.role === 'event')
      .sort((a, b) => attributeOrder(a.name, b.name)),
    slots: args
      .filter((arg): arg is ClassifiedSlotArg => arg.role === 'slot')
      .sort((a, b) => slotOrder(a.name, b.name)),
  };
}

// Create an isolated hoist context for one generated snippet, or with `marks` for its template.
export function createRenderContext(
  marks?: HoleMarks<VueHolePlace>,
  constants: StoryConstants = NO_STORY_CONSTANTS
): RenderContext {
  return {
    imports: {},
    // `ref` is reserved up front so no hoisted arg can shadow the Vue import a v-model may need.
    // So are story-file constants, as in `lines: lines.length`.
    bindings: new Set(['ref', ...constants.names]),
    variables: new Map(),
    constants,
    declaredConstants: new Set(),
    shadowedConstants: new Set(),
    hoistedArgs: new Map(),
    componentImports: new Set(),
    statements: [],
    mark: marks?.mark,
    measure: marks?.unmark ?? ((code) => code),
  };
}

// `text` as the snippet prints it in a place, which a template marks as the place's hole.
export const marked = (
  ctx: RenderContext,
  hole: HoleRef<VueHolePlace>,
  text: string,
  space?: string
) => (ctx.mark ? ctx.mark(hole, text, space) : text);

// The hole of the attribute `name` for `arg`, which names the attribute only where it differs.
export const attributeHole = (name: string, arg: string): HoleRef<VueHolePlace> => ({
  kind: 'attr',
  arg,
  ...(name !== arg && { name }),
});

// An arg's value as code in `<script setup>`.
export function scriptValue(name: string, value: Node, ctx: RenderContext): string {
  return marked(ctx, { kind: 'value', in: 'script', arg: name }, scriptCode(value, ctx));
}

function scriptCode(value: Node, ctx: RenderContext): string {
  const unwrapped = unwrapExpression(value);
  const constant = declaredConstantOf(unwrapped, ctx);
  if (constant !== undefined) {
    return constant;
  }
  ctx.constants.readBy(unwrapped).forEach((name) => declareConstant(name, ctx));
  return printValue(unwrapped);
}

function declaredConstantOf(value: Node, ctx: RenderContext): string | undefined {
  const constant = ctx.constants.declaredAs(value);
  if (constant !== undefined) {
    declareConstant(constant, ctx);
  }
  return constant;
}

function declareConstant(name: string, ctx: RenderContext): void {
  const constant = ctx.constants.declarations.get(name);
  if (constant && !ctx.declaredConstants.has(name)) {
    ctx.declaredConstants.add(name);
    constant.uses.forEach((used) => declareConstant(used, ctx));
  }
}

export function reserveBindings(names: Iterable<string>, ctx: RenderContext): void {
  for (const name of names) {
    ctx.bindings.add(name);
    if (ctx.constants.names.has(name)) {
      ctx.shadowedConstants.add(name);
    }
  }
}

// Unlike `reserveBindings`, hoisted args may still use these names.
export function shadowConstants(names: Iterable<string>, ctx: RenderContext): void {
  for (const name of names) {
    if (ctx.constants.names.has(name)) {
      ctx.shadowedConstants.add(name);
    }
  }
}

export const shadowedDeclarations = (ctx: RenderContext): string[] =>
  [...ctx.declaredConstants].filter((name) => ctx.shadowedConstants.has(name));

/** Wrap prepared template markup with the shared SFC block assembly. */
export function renderPreparedSfcSnippet(input: RenderSfcMarkupInput): string {
  const template = `<template>\n${indent(normalizeTemplateBlock(input.templateCode))}\n</template>`;
  const script = renderScript(input.ctx);

  return script ? `${script}\n\n${template}` : template;
}

/** Render a classified prop or model arg into a Vue template attribute. */
export function renderPropLikeArg(arg: ClassifiedPropLikeArg, ctx: RenderContext): string {
  return arg.role === 'model' ? renderModelArg(arg, ctx) : renderPropArg(arg, ctx);
}

function renderPropArg(arg: ClassifiedPropLikeArg, ctx: RenderContext): string {
  return renderPropValue(
    { attributeName: arg.name, variableName: arg.name, value: arg.value, plan: arg.plan },
    ctx
  );
}

/** Render a classified arg value into a Vue template attribute under a chosen attribute name. */
function renderPropValue(input: RenderPropValueInput, ctx: RenderContext): string {
  const value = unwrapExpression(input.value);

  const attribute =
    input.plan.kind === 'hoist'
      ? undefined
      : printAttribute(input.attributeName, snippetValueOf(value));
  if (attribute === undefined) {
    return hoistedProp(input, ctx);
  }

  return marked(ctx, attributeHole(input.attributeName, input.variableName), attribute);
}

// An arg's value bound from the const it is declared as. Where that const holds a value a render
// writes, which follows no control, the template marks the attribute instead.
function hoistedProp(input: RenderPropValueInput, ctx: RenderContext): string {
  const shared = sharesWrittenConst(input.variableName, input.value, ctx);
  const attribute = `:${input.attributeName}="${hoistArgValue(input.variableName, input.value, ctx)}"`;
  return shared
    ? marked(ctx, attributeHole(input.attributeName, input.variableName), attribute)
    : attribute;
}

function renderModelArg(arg: ClassifiedPropLikeArg, ctx: RenderContext): string {
  const bindingName = hoistModelRef(arg.name, arg.value, ctx);
  const directive = arg.name === 'modelValue' ? 'v-model' : `v-model:${arg.name}`;
  return `${directive}="${bindingName}"`;
}

/** Listeners hoist their handler, because inline handlers would bloat the tag. */
export function renderEventArg(arg: ClassifiedPropLikeArg, ctx: RenderContext): string {
  const bindingName = allocateBindingName(arg.name, ctx);
  ctx.variables.set(bindingName, scriptValue(arg.name, arg.value, ctx));
  return `@${arg.eventName ?? arg.name}="${bindingName}"`;
}

/** Slot children for one classified slot arg with a renderable plan. */
export function renderSlotContent(
  arg: ClassifiedSlotArg,
  plan: RenderableValuePlan,
  ctx: RenderContext
): string {
  const value = unwrapExpression(arg.value);
  // The content a slot function returns is no arg's value, so it has no hole.
  const own = arg.returned ? { ...ctx, mark: undefined } : ctx;

  if (plan.kind === 'inline') {
    const content = slotContent(snippetValueOf(value));
    // Vue's whitespace condensing would alter padded text, so it hoists to an interpolation.
    if (content !== undefined) {
      return marked(own, { kind: 'text', slot: true, arg: arg.name }, content);
    }
  }

  const bindingName = allocateBindingName(arg.name, ctx);
  ctx.variables.set(bindingName, scriptValue(arg.name, value, own));
  return `{{ ${bindingName} }}`;
}

/** Source text of a primitive arg value that can appear directly in template text, unescaped. */
export function inlinePrimitiveSource(node: Node): string | undefined {
  const value = unwrapExpression(node);

  if (value.type !== 'Literal') {
    return undefined;
  }
  return typeof value.value === 'string'
    ? value.value
    : typeof value.value === 'number' || typeof value.value === 'boolean'
      ? String(value.value)
      : undefined;
}

function renderScript(ctx: RenderContext): string | undefined {
  const importsCode = Object.entries(ctx.imports)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([packageName, imports]) => {
      return `import { ${Array.from(imports.values()).sort().join(', ')} } from "${packageName}";`;
    })
    .concat(Array.from(ctx.componentImports).sort())
    .join('\n');
  // Story-file constants come first, in file order, since the hoisted consts read them.
  const constantsCode = Array.from(ctx.declaredConstants)
    .map((name) => [name, ctx.constants.declarations.get(name)!] as const)
    .sort(([, a], [, b]) => a.start - b.start)
    .map(
      ([name, { type, value }]) =>
        `const ${name}${type ? `: ${printValue(type)}` : ''} = ${printValue(value)};`
    );
  const variablesCode = constantsCode
    .concat(Array.from(ctx.variables.entries()).map(([name, value]) => `const ${name} = ${value};`))
    .join('\n\n');
  const statementsCode = ctx.statements.join('\n');

  const sections = [importsCode, variablesCode, statementsCode].filter(Boolean);
  if (sections.length === 0) {
    return undefined;
  }

  return `<script lang="ts" setup>
${sections.join('\n\n')}
</script>`;
}

function allocateBindingName(name: string, ctx: RenderContext): string {
  const baseName = toIdentifier(name);
  let bindingName = baseName;
  let suffix = 2;

  while (ctx.bindings.has(bindingName)) {
    bindingName = `${baseName}${suffix}`;
    suffix += 1;
  }

  ctx.bindings.add(bindingName);
  return bindingName;
}

const RESERVED_WORDS = new Set(
  (
    'break case catch class const continue debugger default delete do else enum export extends ' +
    'false finally for function if import in instanceof new null return super switch this throw ' +
    'true try typeof var void while with implements interface let package private protected ' +
    'public static yield await arguments eval'
  ).split(' ')
);

// Same output as Babel's `toIdentifier`, which earlier snippets were generated with.
function toIdentifier(input: string): string {
  const name = [...input]
    .map((char) => (/[\p{ID_Continue}$\u200C\u200D]/u.test(char) ? char : '-'))
    .join('')
    .replace(/^[-0-9]+/, '')
    .replace(/[-\s]+(.)?/g, (_, next?: string) => (next ? next.toUpperCase() : ''));
  return name && !RESERVED_WORDS.has(name) ? name : `_${name}`;
}

export interface ArgsBindingExpansion {
  /** Formatted attribute text for each expanded prop, model, and event arg. */
  attributes: string[];
  /** Wrapped slot children for each expanded slot arg, in stable slot order. */
  slotChildren: string[];
}

export interface RenderArgsBindingExpansionOptions {
  /** Upgrade model args to `v-model` bindings and slot args to slot children (story tag only). */
  roleAware: boolean;
  /** Renders one slot arg's children; `undefined` content bails the whole expansion. */
  renderSlotArg?: (arg: ClassifiedSlotArg) => string | undefined;
}

/**
 * Expanded `v-bind="args"` attributes and slot children, or `undefined` when no faithful
 * expansion exists.
 *
 * On the story tag the expansion is role-aware, showing what the args mean to the component:
 * model args become `v-model` bindings and slot args become slot children. Any other tag spreads
 * one-way props and listeners only, which is all `v-bind` does for it at runtime, so its slot
 * args bail.
 */
export function renderArgsBindingExpansion(
  args: ClassifiedArg[],
  ctx: RenderContext,
  options: RenderArgsBindingExpansionOptions
): ArgsBindingExpansion | undefined {
  const partitioned = partitionArgsByRole(args);
  if (partitioned.slots.length > 0 && !options.roleAware) {
    return undefined;
  }

  const props = partitioned.props.map((arg) =>
    options.roleAware
      ? renderPropLikeArg(arg, ctx)
      : renderPropValue(
          { attributeName: arg.name, variableName: arg.name, value: arg.value, plan: arg.plan },
          ctx
        )
  );
  const events = partitioned.events.map((arg) => renderEventArg(arg, ctx));

  const slotChildren: string[] = [];
  for (const slot of partitioned.slots) {
    const content = options.renderSlotArg?.(slot);
    if (content === undefined) {
      return undefined;
    }
    slotChildren.push(wrapSlotContent(slot.name, content));
  }

  return { attributes: [...props, ...events], slotChildren };
}

/** Attribute text for one `:prop="args.x"` binding rewritten to the arg's static value. */
export function renderBoundArgAttribute(
  attributeName: string,
  arg: ClassifiedPropLikeArg,
  ctx: RenderContext
): string {
  return renderPropValue(
    { attributeName, variableName: arg.name, value: arg.value, plan: arg.plan },
    ctx
  );
}

/**
 * Hoist an arg value into `<script setup>` and return the binding name that replaces it. Hoists
 * share one const per arg name and value, so every reference keeps the same identity.
 */
export function hoistArgValue(name: string, value: Node, ctx: RenderContext): string {
  // An arg written as a constant's name prints as that name. A function stays its own const, so a
  // control can replace it without changing the constant.
  const constant = isFunctionExpression(value) ? undefined : declaredConstantOf(value, ctx);
  if (constant !== undefined) {
    return constant;
  }

  const source = scriptValue(name, value, ctx);
  const existing = ctx.hoistedArgs.get(name);
  if (existing && (existing.source === source || sharesWrittenConst(name, value, ctx))) {
    return existing.binding;
  }

  const bindingName = allocateBindingName(name, ctx);
  ctx.variables.set(bindingName, source);
  ctx.hoistedArgs.set(name, { binding: bindingName, source });
  return bindingName;
}

// Whether a template's arg shares the const of a value a render writes, which `h()` declares
// before any arg and no template marks; the snippet declares the two as one when they print alike.
export function sharesWrittenConst(name: string, value: Node, ctx: RenderContext): boolean {
  return (
    ctx.mark !== undefined &&
    ((!isFunctionExpression(value) && ctx.constants.declaredAs(value) !== undefined) ||
      ctx.hoistedArgs.get(name)?.source === printValue(unwrapExpression(value)))
  );
}

/** Hoist an arg value as a `ref` for a `v-model` binding; an absent value starts the ref empty. */
export function hoistModelRef(name: string, value: Node | undefined, ctx: RenderContext): string {
  (ctx.imports[VUE_PACKAGE] ??= new Set()).add('ref');
  const bindingName = allocateBindingName(name, ctx);
  const initial = value ? scriptCode(value, ctx) : '';
  ctx.variables.set(
    bindingName,
    `ref(${marked(ctx, { kind: 'value', in: 'script', arg: name }, initial)})`
  );
  return bindingName;
}

/**
 * Import statement binding a component tag, or `undefined` when no statement can name it.
 *
 * A namespace binding has no importable member to alias, so it yields no statement rather than an
 * import the snippet could not compile against.
 */
export function importStatementForBinding(
  localName: string,
  binding: ImportBinding | undefined
): string | undefined {
  if (!binding || binding.importName === '*') {
    return undefined;
  }

  return buildImportStatements({
    refs: [
      {
        importId: binding.importId,
        importName: binding.importName,
        localImportName: localName,
      },
    ],
  }).join('\n');
}

// Normalize author template literals so story-file indentation does not leak into snippets.
function normalizeTemplateBlock(source: string): string {
  const lines = source.split('\n').map((line) => (/\S/.test(line) ? line : ''));
  const start = lines.findIndex((line) => line !== '');
  if (start === -1) {
    return '';
  }
  const end = lines.findLastIndex((line) => line !== '') + 1;
  const indent = templateIndent(source);
  return lines
    .slice(start, end)
    .map((line) => line.slice(indent.length))
    .join('\n');
}

/** The indentation the lines of markup share, which its `<template>` block drops. */
export function templateIndent(source: string): string {
  const indents = source
    .split('\n')
    .filter((line) => /\S/.test(line))
    .map((line) => /^\s*/.exec(line)![0]);
  return indents.reduce((common, indent) => {
    let length = 0;
    while (length < common.length && common[length] === indent[length]) {
      length += 1;
    }
    return common.slice(0, length);
  }, indents[0] ?? '');
}
