import {
  NodeTypes,
  parse,
  type DirectiveNode,
  type ElementNode,
  type SimpleExpressionNode,
  type TemplateChildNode,
} from '@vue/compiler-dom';

import {
  type ESTree as E,
  type ESTreeNode as Node,
  type ImportBinding,
  isStringLiteral,
  staticKey,
  normalizeLineEndings,
  parseModule,
  propertyValue,
  unwrapExpression,
  walk,
} from 'storybook/internal/csf-tools';
import { SNIPPET_INDENT, type TagAttribute, layOutWrittenTag } from 'storybook/internal/docs-tools';

import type { ClassifiedArg } from '../classify-args/classify-args.ts';
import { isFunctionExpression, printValue, snippetValueOf } from '../../shared/classify-value.ts';
import { readForwardableSetup, type ForwardableSetup } from './forward-setup.ts';
import {
  attributeHole,
  createRenderContext,
  hoistArgValue,
  hoistModelRef,
  importStatementForBinding,
  marked,
  renderArgsBindingExpansion,
  renderBoundArgAttribute,
  renderPreparedSfcSnippet,
  templateIndent,
  sharesWrittenConst,
  type RenderContext,
} from '../../shared/render-primitives.ts';
import {
  expressionCode,
  interpolatedText,
  operand,
  wrapSlotContent,
} from '../../../snippet-values.ts';
import { renderSlotArgContent } from './render-slot-content.ts';

export interface TemplateRenderConfig {
  /** Static Vue template string returned from the render function. */
  template: string;
  /** Component tag name to import statement. */
  componentImports: Map<string, string>;
  /** Setup statements to forward into the snippet's script. */
  setup?: ForwardableSetup;
  /**
   * What the snippet leaves out of a story whose template it still shows, as that template names
   * no args: a `setup` it cannot read, components the story makes, what the render does first.
   * Each is a bare clause, which {@link incompleteWarning} says.
   */
  incomplete?: string[];
}

export type TemplateRenderResolution =
  | { kind: 'config'; config: TemplateRenderConfig }
  | { kind: 'bail'; warning: string }
  /** Not a transformable template render object; the h-tree path may still resolve it. */
  | { kind: 'skip' };

export interface ReadTemplateRenderConfigOptions {
  /** Meta component identifier from CSF meta.component. */
  componentName?: string;
  /** Import statement for the meta component, after any `@import` override. */
  componentImportStatement?: string;
  /** Render-function parameter the setup body closes over as the story args. */
  argsParam?: string;
  /** Story file source backing the render object, for forwarding setup statements. */
  source?: string;
  /** The render runs statements before it returns the render object, which the snippet leaves out. */
  madeInRender?: boolean;
}

export interface TransformTemplateInput {
  /** Static Vue template markup from a render object. */
  template: string;
  /** Merged and classified CSF args for the story. */
  args: ClassifiedArg[];
  /** Arg names explicitly set to undefined; their bindings render as if never written. */
  unsetArgs: ReadonlySet<string>;
  /** Component tag name to import statement from the render object's components map. */
  componentImports: Map<string, string>;
  /** Story component tag; role-aware args expansion applies only to it. */
  componentName?: string;
  // The story component's slots, which `v-bind="args"` does not pass as props.
  slots?: ReadonlySet<string>;
  // Whether the template is the one a story without a render function renders with, which passes
  // its slot args as slots.
  argsStory?: boolean;
  /** Import bindings from the CSF module, for components a function slot renders. */
  importBindings?: Map<string, ImportBinding>;
  /** Pre-seeded context carrying imports and hoists an upstream printer collected. */
  ctx?: RenderContext;
  /** Setup statements to forward into the snippet's script. */
  setup?: ForwardableSetup;
}

/** The Vue SFC snippet for the docs payload, and where it holds what is inside its `<template>`. */
export type TransformTemplateResult = ReturnType<typeof renderPreparedSfcSnippet>;

const isListenedByName = (arg: ClassifiedArg) => arg.role === 'event' && arg.byName === true;

interface Edit {
  start: number;
  end: number;
  text: string;
}

interface TransformState {
  argsByName: Map<string, ClassifiedArg>;
  // Listeners that listen with their arg by name, which only `v-bind="args"` gives: a template that
  // names such an arg itself reads a value the snippet cannot print.
  listenedByName: ClassifiedArg[];
  unsetArgs: ReadonlySet<string>;
  ctx: RenderContext;
  edits: Edit[];
  componentImports: Map<string, string>;
  componentName?: string;
  slots: ReadonlySet<string>;
  argsStory: boolean;
  importBindings: Map<string, ImportBinding>;
  template: string;
  // The indentation the template's lines share, which the snippet drops.
  indent: string;
}

type ElementProp = ElementNode['props'][number];

interface ElementContext {
  /** Whether the element is the story component tag, where role-aware expansion applies. */
  storyTag: boolean;
  /** Wrapped slot children waiting to be spliced into the element. */
  slotChildren: string[];
  // The story component's slots the story leaves unset, which a control can set as its children.
  unsetSlots: string[];
  // The attributes a `v-bind="args"` expands to, and the hole for those a control adds.
  expansion?: { attributes: string[]; added: (separator: string) => string };
}

interface ArgsExpansionPlan {
  /** The `v-bind="args"` directive to expand, when the element carries exactly one. */
  directive?: DirectiveNode;
  /** Args surviving later-wins collision resolution against the element's own attributes. */
  surviving: ClassifiedArg[];
  /** Author attributes the expansion overrides, removed because the expansion comes later. */
  removed: Set<ElementProp>;
}

interface ArgsReference {
  start: number;
  end: number;
  name: string;
}

type ExpressionContext = 'directive' | 'interpolation';

const ARGS_NAME = 'args';
const ARGS_IDENTIFIER_REGEXP = /(^|[^\w$])args([^\w$]|$)/;
const ARGS_MEMBER_REGEXP = /^args\.([A-Za-z_$][\w$]*)$/;
const BLANK_REGEXP = /[ \t]/;
const SETUP_PROPERTY = 'setup';

const TEMPLATE_UNREADABLE_WARNING =
  'No static snippet: the `template` could not be read statically.';
const COMPONENTS_UNREADABLE_WARNING =
  'No static snippet: the `components` map could not be read statically.';

/** Read a transformable template-render object without resolving the render function itself. */
export function readTemplateRenderConfig(
  renderObject: E.ObjectExpression,
  importBindings: Map<string, ImportBinding>,
  options: ReadTemplateRenderConfigOptions = {}
): TemplateRenderResolution {
  if (!hasOnlySupportedRenderProperties(renderObject)) {
    return { kind: 'skip' };
  }

  const templateProperty = propertyValue(renderObject, 'template');
  if (!templateProperty) {
    return { kind: 'skip' };
  }
  const template = staticTemplateSource(templateProperty);
  if (template === undefined) {
    return { kind: 'bail', warning: TEMPLATE_UNREADABLE_WARNING };
  }

  // A template that names no args is the same whatever the story gives it besides, so it is shown
  // without what the snippet cannot print, which the story still runs: its code is its template.
  const alone = !namesArgs(template, options.argsParam);
  const incomplete: string[] = [];
  if (options.madeInRender) {
    if (!alone) {
      return { kind: 'bail', warning: RENDER_STATEMENTS_WARNING };
    }
    incomplete.push(RENDER_STATEMENTS);
  }

  let setup: ForwardableSetup | undefined;
  const setupProp = setupProperty(renderObject);
  if (setupProp) {
    const resolution = readForwardableSetup(setupProp, {
      argsParam: options.argsParam,
      importBindings,
      source: options.source ?? '',
    });
    // A setup returning a render closure wins over the template at runtime.
    if (resolution.kind === 'render-closure') {
      return { kind: 'skip' };
    }
    if (resolution.kind === 'bail') {
      // Only a setup that returns its object, not a render function, leaves the template drawn.
      const setupFn = unwrapExpression(setupProp.value);
      if (!alone || !isFunctionExpression(setupFn) || !objectReturnedLast(setupFn)) {
        return resolution;
      }
      incomplete.push(resolution.warning.slice(NO_SNIPPET.length));
    } else {
      setup = resolution.setup;
    }
  }

  const read = readComponentImports(
    propertyValue(renderObject, 'components'),
    importBindings,
    options
  );
  if (!read || (read.made.length > 0 && !alone)) {
    return { kind: 'bail', warning: COMPONENTS_UNREADABLE_WARNING };
  }
  if (read.made.length > 0) {
    const list = read.made.map((name) => `\`${name}\``).join(', ');
    incomplete.push(`it does not import ${list}, which the story makes.`);
  }

  return {
    kind: 'config',
    config: {
      template,
      componentImports: read.imports,
      setup,
      ...(incomplete.length > 0 && { incomplete }),
    },
  };
}

// What a function returns where it can return nothing else: `() => ({ … })`, or a body that ends
// with `return { … }` after statements that cannot return, as `const [Define, Use] = make()`.
const CANNOT_RETURN = new Set([
  'VariableDeclaration',
  'FunctionDeclaration',
  'ClassDeclaration',
  'ExpressionStatement',
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
]);
export function objectReturnedLast(
  fn: E.ArrowFunctionExpression | E.Function
): E.ObjectExpression | undefined {
  const { body } = fn;
  const last = body?.type === 'BlockStatement' ? body.body.at(-1) : undefined;
  const returned =
    body?.type !== 'BlockStatement'
      ? body && unwrapExpression(body)
      : last?.type === 'ReturnStatement' &&
          last.argument &&
          body.body.slice(0, -1).every((statement) => CANNOT_RETURN.has(statement.type))
        ? unwrapExpression(last.argument)
        : undefined;
  return returned?.type === 'ObjectExpression' ? returned : undefined;
}

const NO_SNIPPET = 'No static snippet: ';
const RENDER_STATEMENTS = 'the `render` function runs statements before it returns its template.';
const RENDER_STATEMENTS_WARNING = NO_SNIPPET + RENDER_STATEMENTS;

const asSentence = (clause: string) => clause[0].toUpperCase() + clause.slice(1);
/** What a snippet leaves out, said once: its reasons, bare clauses, after the warning `said` first. */
export const incompleteWarning = (reasons: readonly string[], said?: string) =>
  reasons.length === 0
    ? said
    : [
        said ?? `Incomplete snippet: ${reasons[0]}`,
        ...(said ? reasons : reasons.slice(1)).map(asSentence),
      ].join(' ');

// Whether a template may read the story's args, by their name or the render's parameter.
const namesArgs = (template: string, argsParam = ARGS_NAME) =>
  new RegExp(`(?<![\\w$])(?:${ARGS_NAME}|${argsParam.replace(/\$/g, '\\$')})(?![\\w$])`).test(
    template
  );

/**
 * Transform Vue template markup into a static SFC snippet.
 *
 * This is the single args-semantics engine: author-written render templates, markup printed from
 * `h()` trees, and the synthesized template for render-less stories all pass through here. The
 * template is parsed with Vue's own parser, and only understood args ranges are spliced in the
 * original source, so every untouched author byte survives verbatim. Args usage that cannot be
 * substituted safely, and anything Vue itself refuses to parse, bails to the runtime source
 * fallback.
 */
export function transformTemplate(
  input: TransformTemplateInput
): TransformTemplateResult | undefined {
  // `parseModule` normalizes line endings, so template expressions must already use `\n`.
  const template = normalizeLineEndings(input.template);
  let invalid = false;
  const ast = parse(template, { onError: () => (invalid = true) });
  if (invalid) {
    return undefined;
  }

  const state: TransformState = {
    argsByName: new Map(
      input.args.filter((arg) => !isListenedByName(arg)).map((arg) => [arg.name, arg])
    ),
    listenedByName: input.args.filter(isListenedByName),
    unsetArgs: input.unsetArgs,
    ctx: input.ctx ?? createRenderContext(),
    edits: [],
    componentImports: input.componentImports,
    componentName: input.componentName,
    slots: input.slots ?? new Set(),
    argsStory: input.argsStory ?? false,
    importBindings: input.importBindings ?? new Map(),
    template,
    indent: templateIndent(template),
  };

  if (input.setup && !seedForwardedSetup(input.setup, state)) {
    return undefined;
  }

  if (!collectTemplateScopeBindings(ast.children, state.ctx)) {
    return undefined;
  }

  if (!ast.children.every((child) => transformNode(child, state))) {
    return undefined;
  }

  if (input.setup && !appendSetupStatements(input.setup, state)) {
    return undefined;
  }

  return renderPreparedSfcSnippet({
    templateCode: applyEdits(template, state.edits),
    ctx: state.ctx,
  });
}

/** Reserve setup names and route forwarded imports before any hoist can collide with them. */
function seedForwardedSetup(setup: ForwardableSetup, state: TransformState): boolean {
  for (const name of setup.bindings) {
    state.ctx.bindings.add(name);
  }
  for (const { localName, binding } of setup.imports) {
    if (binding.importName === localName) {
      (state.ctx.imports[binding.importId] ??= new Set()).add(localName);
    } else {
      const statement = importStatementForBinding(localName, binding);
      if (!statement) {
        return false;
      }
      state.ctx.componentImports.add(statement);
    }
  }
  return true;
}

function appendSetupStatements(setup: ForwardableSetup, state: TransformState): boolean {
  for (const statement of setup.statements) {
    let text = statement.source;
    for (const read of [...statement.argsReads].sort((a, b) => b.start - a.start)) {
      const arg = state.argsByName.get(read.name);
      const inline =
        !arg || arg.plan.kind === 'inline' || sharesWrittenConst(arg.name, arg.value, state.ctx);
      const rendered = arg
        ? arg.role === 'prop'
          ? arg.plan.kind === 'inline'
            ? printValue(unwrapExpression(arg.value))
            : hoistArgValue(arg.name, arg.value, state.ctx)
          : undefined
        : state.unsetArgs.has(read.name)
          ? 'undefined'
          : undefined;
      if (rendered === undefined) {
        return false;
      }
      const following = text.slice(read.end);
      const wrapped = inline
        ? marked(
            state.ctx,
            { kind: 'value', in: 'statement', ...readsOn(following), arg: read.name },
            wrapSubstitution(rendered, following)
          )
        : rendered;
      text = text.slice(0, read.start) + wrapped + text.slice(read.end);
    }
    state.ctx.statements.push(dedentBy(text, statement.column));
  }
  return true;
}

/**
 * Parenthesize substituted text that would fuse with the surrounding expression.
 *
 * @example `-2` before ` ** 2` → `(-2)`; `5` before `.toFixed(1)` → `(5)`, since `5.toFixed`
 * lexes the dot into the number
 */
function wrapSubstitution(text: string, following: string): string {
  return operand(text, following.startsWith('.'));
}

// A value hole followed by a `.` reads on, where a number needs parentheses.
const readsOn = (following: string) => (following.startsWith('.') ? { readsOn: true } : {});

// Continuation lines keep the story file's nesting; strip the statement's own column from them.
function dedentBy(source: string, column: number): string {
  if (column <= 0) {
    return source;
  }
  const indentation = ' '.repeat(column);
  return source
    .split('\n')
    .map((line, index) => (index > 0 && line.startsWith(indentation) ? line.slice(column) : line))
    .join('\n');
}

function transformNode(node: TemplateChildNode, state: TransformState): boolean {
  if (node.type === NodeTypes.INTERPOLATION) {
    return transformInterpolation(node, state);
  }

  if (node.type === NodeTypes.ELEMENT) {
    return transformElement(node, state);
  }

  return true;
}

// <p>{{ args.label }}</p> -> <p>Hello</p>
function transformInterpolation(
  node: Extract<TemplateChildNode, { type: NodeTypes.INTERPOLATION }>,
  state: TransformState
): boolean {
  const expressionNode =
    node.content.type === NodeTypes.SIMPLE_EXPRESSION ? node.content : undefined;
  const expression = expressionNode?.content.trim() ?? '';
  const argName = exactArgsMemberName(expression);

  if (!argName) {
    if (!expressionNode || !valueReferencesArgs(expression)) {
      return true;
    }

    const edit = substituteArgsExpression(expressionNode, state, 'interpolation');
    if (!edit) {
      return false;
    }
    state.edits.push(edit);
    return true;
  }

  const arg = state.argsByName.get(argName);
  const start = node.loc.start.offset;
  const end = node.loc.end.offset;
  const hole = { kind: 'text', arg: argName } as const;
  if (!arg && state.unsetArgs.has(argName)) {
    state.edits.push({ start, end, text: marked(state.ctx, hole, '') });
    return true;
  }
  if (!arg) {
    return false;
  }

  // Runtime interpolation renders escaped text, so markup and mustache characters in the value
  // are entity-escaped to decode back to the same text when the snippet re-parses.
  const text = interpolatedText(snippetValueOf(arg.value));
  // A value edge touching an author '{' would concatenate into a new '{{'.
  if (
    text === undefined ||
    (text.startsWith('{') && state.template[start - 1] === '{') ||
    (text.endsWith('{') && state.template[end] === '{')
  ) {
    return false;
  }

  state.edits.push({ start, end, text: marked(state.ctx, hole, text) });
  return true;
}

function transformElement(node: ElementNode, state: TransformState): boolean {
  // Vue reads either spelling as the built-in dynamic component only when an `is` binding is
  // present. One that names a component resolves against registrations a snippet cannot re-create;
  // one that gives the component itself, as `:is="Modal.Root"`, draws it in a snippet too. Without
  // a binding, the tag resolves like any other component, including one named `Component`.
  if ((node.tag === 'component' || node.tag === 'Component') && isByName(node)) {
    return false;
  }

  const importStatement = componentImportForTag(node.tag, state.componentImports);
  if (importStatement) {
    state.ctx.componentImports.add(importStatement);
  }

  const element: ElementContext = {
    storyTag: node.tag === state.componentName,
    slotChildren: [],
    unsetSlots: [],
  };
  const attributesByName = attributePropsByName(node);
  const plan = planArgsBindingExpansion(node, attributesByName, state);
  if (!plan) {
    return false;
  }

  const propEdits = state.edits.length;
  for (const prop of node.props) {
    if (plan.removed.has(prop)) {
      state.edits.push(replacementFor(prop, '', state.template));
      continue;
    }
    if (plan.directive && prop === plan.directive) {
      if (
        !expandArgsBinding({ ...plan, directive: plan.directive }, attributesByName, element, state)
      ) {
        return false;
      }
      continue;
    }
    const bound =
      plan.directive && boundProp(prop, plan.directive, attributesByName, element, state);
    if (bound === false) {
      return false;
    }
    if (bound) {
      state.edits.push(bound);
      continue;
    }
    if (
      prop.type === NodeTypes.DIRECTIVE &&
      !transformDirective(prop, attributesByName, element, state)
    ) {
      return false;
    }
  }

  const closeStart = layOutStartTag(
    node,
    plan.directive,
    element,
    state.edits.splice(propEdits),
    state
  );

  // The slots a control sets join those the story sets, or open the tag if it closes itself.
  const slotsHole = (text: string, tag?: string) => {
    const place = { kind: 'slots', slots: element.unsetSlots, indent: '', spread: true } as const;
    return marked(state.ctx, tag ? { ...place, tag, closing: text } : place, text);
  };
  if (element.slotChildren.length > 0) {
    // Slot children joining an element that already renders its own content would reorder or
    // duplicate what the story shows, so only an empty element takes them.
    if (hasNonWhitespaceChildren(node)) {
      return false;
    }
    const after = element.unsetSlots.length > 0 ? slotsHole('') : '';
    const edit = slotChildrenEdit(node, element.slotChildren, after, state.template, closeStart);
    if (!edit) {
      return false;
    }
    state.edits.push(edit);
  } else if (node.isSelfClosing && element.unsetSlots.length > 0) {
    const end = node.loc.end.offset;
    const start = closeStart ?? blankRunStart(state.template, end - 2);
    state.edits.push({ start, end, text: slotsHole(state.template.slice(start, end), node.tag) });
  }

  return node.children.every((child) => transformNode(child, state));
}

/**
 * Collision resolution for a `v-bind="args"` expansion, mirroring Vue's own merge order: the
 * binding that appears later in the source wins.
 *
 * @example `<C v-bind="args" label="x" />` drops the `label` arg;
 * `<C label="x" v-bind="args" />` removes the attribute
 */
function planArgsBindingExpansion(
  node: ElementNode,
  attributesByName: Map<string, ElementProp[]>,
  state: TransformState
): ArgsExpansionPlan | undefined {
  const directives = node.props.filter(
    (prop): prop is DirectiveNode =>
      prop.type === NodeTypes.DIRECTIVE &&
      prop.name === 'bind' &&
      !prop.arg &&
      prop.exp?.type === NodeTypes.SIMPLE_EXPRESSION &&
      prop.exp.content.trim() === ARGS_NAME
  );
  if (directives.length === 0) {
    return { surviving: [], removed: new Set() };
  }
  // Two expansions of the same args cannot both win the element.
  if (directives.length > 1) {
    return undefined;
  }

  const [directive] = directives;
  const removed = new Set<ElementProp>();
  const surviving: ClassifiedArg[] = [];

  for (const arg of [...state.argsByName.values(), ...state.listenedByName]) {
    const attributeName = arg.role === 'event' ? (arg.eventName ?? arg.name) : arg.name;
    const competitors = attributesByName.get(attributeName) ?? [];
    if (competitors.length === 0) {
      surviving.push(arg);
      continue;
    }
    // A listener that listens with its arg by name gives way to one the template writes.
    if (isListenedByName(arg)) {
      continue;
    }
    // Vue merges class and style from every source, runs every colliding listener, and pairs a
    // v-model with an update listener; none of those reduce to a single later-wins winner.
    if (attributeName === 'class' || attributeName === 'style' || arg.role !== 'prop') {
      return undefined;
    }
    if (competitors.some((prop) => prop.loc.start.offset > directive.loc.start.offset)) {
      continue;
    }
    for (const prop of competitors) {
      removed.add(prop);
    }
    surviving.push(arg);
  }

  return { directive, surviving, removed };
}

function expandArgsBinding(
  { directive, surviving }: Required<ArgsExpansionPlan>,
  attributesByName: Map<string, ElementProp[]>,
  element: ElementContext,
  state: TransformState
): boolean {
  const rendered = renderArgsBindingExpansion(surviving, state.ctx, {
    roleAware: element.storyTag,
    renderSlotArg: (slot) =>
      renderSlotArgContent(slot, state.ctx, state.importBindings, state.componentImports),
  });
  if (!rendered) {
    return false;
  }

  element.slotChildren.push(...rendered.slotChildren);
  if (element.storyTag && state.argsStory) {
    element.unsetSlots = [...state.slots].filter(
      (slot) => !surviving.some((arg) => arg.name === slot)
    );
  }
  // The args a control sets go after the args the story writes, but those the element prints
  // itself, but for a `.prop` or `.attr` binding, which sets another key, and its slots.
  const printed = [
    ...[...attributesByName.entries()].flatMap(([name, props]) =>
      props.every(setsOwnKey) ? [] : spellings(name)
    ),
    ...surviving.map((arg) => arg.name),
    ...state.slots,
  ];
  const except = [...new Set(printed)];
  element.expansion = {
    attributes: rendered.attributes,
    added: (separator) =>
      marked(state.ctx, { kind: 'props', except, separator, spread: true }, '', separator),
  };
  const edit = replacementFor(directive, rendered.attributes.join(' '), state.template);
  state.edits.push({ ...edit, text: edit.text + element.expansion.added(' ') });
  return true;
}

// A prop the element writes before its args binding, which the binding writes over once a control
// sets the arg it names, as an `attr` hole for that arg. Its text is the prop as the snippet prints
// it, with the args it reads filled in.
function boundProp(
  prop: ElementProp,
  directive: DirectiveNode,
  attributesByName: Map<string, ElementProp[]>,
  element: ElementContext,
  state: TransformState
): Edit | false | undefined {
  const binding = prop.type === NodeTypes.DIRECTIVE ? prop : undefined;
  const name = binding
    ? binding.name === 'bind' && !setsOwnKey(binding)
      ? staticDirectiveArg(binding)
      : undefined
    : prop.name;
  const exp = binding?.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? binding.exp : undefined;
  const read = exp && state.argsByName.get(exactArgsMemberName(exp.content.trim()) ?? '');
  // An earlier one of two props of a name leaves it to the later one, which Vue keeps.
  const later = attributesByName
    .get(name ?? '')
    ?.some(
      (other) =>
        other.loc.start.offset > prop.loc.start.offset &&
        (other.type === NodeTypes.ATTRIBUTE || other.name === 'bind') &&
        !setsOwnKey(other)
    );
  if (
    !name ||
    prop.loc.start.offset > directive.loc.start.offset ||
    later ||
    read?.role === 'slot'
  ) {
    return undefined;
  }

  // The prop's own edits, which fill in the args it reads but mark no hole in it, as one hole holds
  // it; a value it declares in `<script setup>` keeps its hole there.
  const { mark } = state.ctx;
  const own = {
    ...state,
    edits: [] as Edit[],
    ctx: {
      ...state.ctx,
      mark:
        mark &&
        ((hole, text, space) =>
          hole.kind === 'value' && hole.in === 'script' ? mark(hole, text, space) : text),
    } satisfies RenderContext,
  };
  if (binding && !transformDirective(binding, attributesByName, element, own)) {
    return false;
  }
  const start = Math.min(prop.loc.start.offset, ...own.edits.map((edit) => edit.start));
  const end = Math.max(prop.loc.end.offset, ...own.edits.map((edit) => edit.end));
  const text = applyEdits(
    state.template.slice(start, end),
    own.edits.map((edit) => ({ ...edit, start: edit.start - start, end: edit.end - start }))
  );
  const by = camelCase(name);
  return {
    start,
    end,
    // A prop the snippet leaves out takes the space before it once a control sets it.
    text: marked(
      state.ctx,
      { kind: 'attr', arg: by, ...(name !== by && { name }) },
      text,
      text ? undefined : ' '
    ),
  };
}

// A `.prop` or `.attr` binding sets a key of its own, which no args binding writes over.
const setsOwnKey = (prop: ElementProp) =>
  prop.type === NodeTypes.DIRECTIVE &&
  prop.name === 'bind' &&
  prop.modifiers.some(({ content }) => content === 'prop' || content === 'attr');

const camelCase = (name: string) =>
  name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

// The arg names that set the same prop as an attribute: `max-count` and `maxCount`.
const spellings = (name: string) => [
  name,
  camelCase(name),
  name.replace(/\B([A-Z])/g, '-$1').toLowerCase(),
];

function transformDirective(
  directive: DirectiveNode,
  attributesByName: Map<string, ElementProp[]>,
  element: ElementContext,
  state: TransformState
): boolean {
  // A dynamic argument (`:[args.key]`, `#[args.slotName]`) reads a binding the snippet's script
  // never declares, so it would throw where the story renders.
  if (directive.arg && !staticDirectiveArg(directive)) {
    return false;
  }

  const expressionNode =
    directive.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? directive.exp : undefined;
  const expression = expressionNode?.content.trim();

  const boundProp = staticDirectiveArg(directive);
  const argName = expression === undefined ? undefined : exactArgsMemberName(expression);

  // <MyButton :label="args.label" />
  if (directive.name === 'bind' && boundProp && directive.modifiers.length === 0 && argName) {
    const arg = state.argsByName.get(argName);
    if ((attributesByName.get(boundProp)?.length ?? 0) > 1) {
      return false;
    }
    if (!arg && state.unsetArgs.has(argName)) {
      // Vue resolves a prop bound to undefined to its declared default, exactly as an absent attribute does.
      const edit = replacementFor(directive, '', state.template);
      const hole = attributeHole(boundProp, argName);
      state.edits.push({ ...edit, text: marked(state.ctx, hole, '', ' ') });
      return true;
    }
    if (!arg) {
      return false;
    }
    // <MyButton :header="args.header" /> fills the slot the binding names.
    if (arg.role === 'slot') {
      if (!element.storyTag) {
        return false;
      }
      const content = renderSlotArgContent(
        arg,
        state.ctx,
        state.importBindings,
        state.componentImports
      );
      if (content === undefined) {
        return false;
      }
      element.slotChildren.push(wrapSlotContent(boundProp, content));
      state.edits.push(replacementFor(directive, '', state.template));
      return true;
    }
    state.edits.push({
      start: directive.loc.start.offset,
      end: directive.loc.end.offset,
      text: renderBoundArgAttribute(boundProp, arg, state.ctx),
    });
    return true;
  }

  // <MyButton @click="args.onClick" />
  if (directive.name === 'on' && boundProp && argName && expressionNode) {
    const arg = state.argsByName.get(argName);
    if (!arg && state.unsetArgs.has(argName)) {
      // An undefined handler attaches no listener, exactly as an absent binding does.
      state.edits.push(replacementFor(directive, '', state.template));
      return true;
    }
    if (!arg) {
      return false;
    }
    if (!isFunctionExpression(arg.value)) {
      return false;
    }
    state.edits.push({
      start: expressionNode.loc.start.offset,
      end: expressionNode.loc.end.offset,
      text: hoistArgValue(argName, arg.value, state.ctx),
    });
    return true;
  }

  // <MyButton v-model="args.modelValue" />
  if (directive.name === 'model' && argName && expressionNode) {
    const arg = state.argsByName.get(argName);
    if (!arg && !state.unsetArgs.has(argName)) {
      return false;
    }
    if (arg && (arg.role === 'slot' || arg.role === 'event')) {
      return false;
    }
    // Dropping the binding would drop the two-way flow the story demonstrates, so it starts its ref empty.
    state.edits.push({
      start: expressionNode.loc.start.offset,
      end: expressionNode.loc.end.offset,
      text: hoistModelRef(argName, arg?.value, state.ctx),
    });
    return true;
  }

  if (!expressionNode || !expression || !valueReferencesArgs(expression)) {
    return true;
  }

  if (directive.name === 'on' || directive.name === 'model' || directive.name === 'slot') {
    return false;
  }

  const edit = substituteArgsExpression(expressionNode, state, 'directive');
  if (!edit) {
    return false;
  }
  state.edits.push(edit);
  return true;
}

function substituteArgsExpression(
  exp: SimpleExpressionNode,
  state: TransformState,
  context: ExpressionContext
): Edit | undefined {
  const source = state.template.slice(exp.loc.start.offset, exp.loc.end.offset);
  if (source !== exp.content) {
    return undefined;
  }

  const ast = parseTemplateExpression(exp.content);
  if (!ast) {
    return undefined;
  }

  const references = collectArgsReferences(ast);
  if (!references) {
    return undefined;
  }

  const quote =
    context === 'directive' ? surroundingAttributeQuote(exp, state.template) : undefined;
  if (context === 'directive' && !quote) {
    return undefined;
  }

  const replacements = new Map<string, Replacement>();
  for (const reference of references) {
    const replacement =
      replacements.get(reference.name) ?? replacementForArgsReference(reference, quote, state);
    if (!replacement) {
      return undefined;
    }
    replacements.set(reference.name, replacement);
  }

  // A value the template writes inline is a hole that says how it is quoted and read on.
  const where = quote ? { in: 'attribute' as const, quote } : { in: 'interpolation' as const };
  const text = references
    .sort((a, b) => b.start - a.start)
    .reduce((expression, reference) => {
      const { text: replacement, inline } = replacements.get(reference.name)!;
      const following = expression.slice(reference.end);
      const wrapped = wrapSubstitution(replacement, following);
      const hole = { kind: 'value' as const, ...where, ...readsOn(following), arg: reference.name };
      return (
        expression.slice(0, reference.start) +
        (inline ? marked(state.ctx, hole, wrapped) : wrapped) +
        expression.slice(reference.end)
      );
    }, exp.content);

  return { start: exp.loc.start.offset, end: exp.loc.end.offset, text };
}

function collectTemplateScopeBindings(nodes: TemplateChildNode[], ctx: RenderContext): boolean {
  for (const node of nodes) {
    if (node.type !== NodeTypes.ELEMENT) {
      continue;
    }

    for (const prop of node.props) {
      if (prop.type !== NodeTypes.DIRECTIVE) {
        continue;
      }

      const pattern = bindingPatternForDirective(prop);
      if (pattern && !addBindingPattern(pattern, ctx)) {
        return false;
      }
    }

    if (!collectTemplateScopeBindings(node.children, ctx)) {
      return false;
    }
  }

  return true;
}

function bindingPatternForDirective(directive: DirectiveNode): string | undefined {
  const expression =
    directive.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? directive.exp.content.trim() : undefined;
  if (!expression) {
    return undefined;
  }

  if (directive.name === 'for') {
    const match = /\s+(?:in|of)\s+/.exec(expression);
    return match ? expression.slice(0, match.index).trim() : expression;
  }

  return directive.name === 'slot' ? expression : undefined;
}

function addBindingPattern(pattern: string, ctx: RenderContext): boolean {
  const ast = parseTemplateExpression(`${arrowParamsForPattern(pattern)} => 0`);
  if (ast?.type !== 'ArrowFunctionExpression') {
    return false;
  }

  for (const param of ast.params) {
    addBindingNames(param, ctx.bindings);
  }

  return true;
}

// ({ a, b: [c] }, ...rest) -> a, c, rest
function addBindingNames(pattern: Node, into: Set<string>): void {
  switch (pattern.type) {
    case 'Identifier':
      into.add(pattern.name);
      break;
    case 'AssignmentPattern':
      addBindingNames(pattern.left, into);
      break;
    case 'RestElement':
      addBindingNames(pattern.argument, into);
      break;
    case 'ObjectPattern':
      for (const property of pattern.properties) {
        addBindingNames(property.type === 'RestElement' ? property.argument : property.value, into);
      }
      break;
    case 'ArrayPattern':
      for (const element of pattern.elements) {
        if (element) {
          addBindingNames(element, into);
        }
      }
      break;
  }
}

// Offsets index into `code`; `undefined` unless `code` is exactly one expression.
function parseTemplateExpression(code: string): E.Expression | undefined {
  let program: E.Program;
  try {
    ({ program } = parseModule(`(${code}\n)`));
  } catch {
    return undefined;
  }
  const [statement, ...rest] = program.body;
  // An expression that closed the wrapping paren, as in `a) + (b`, starts at the paren itself.
  // Whitespace and outer parentheses (which the parser drops) make a valid expression start later.
  if (
    rest.length > 0 ||
    statement?.type !== 'ExpressionStatement' ||
    (statement.expression as E.Expression & { start: number }).start === 0
  ) {
    return undefined;
  }
  walk(statement.expression, (node) => {
    const span = node as Node & { start: number; end: number };
    span.start -= 1;
    span.end -= 1;
  });
  return statement.expression;
}

function arrowParamsForPattern(pattern: string): string {
  const trimmed = pattern.trim();
  return trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed : `(${trimmed})`;
}

function surroundingAttributeQuote(
  exp: SimpleExpressionNode,
  template: string
): '"' | "'" | undefined {
  const quote = template[exp.loc.start.offset - 1];
  return quote === '"' || quote === "'" ? quote : undefined;
}

function collectArgsReferences(expression: E.Expression): ArgsReference[] | undefined {
  const references: ArgsReference[] = [];
  let invalid = false;

  walk(expression, (node, parent) => {
    if (invalid) {
      return false;
    }

    if (
      node.type === 'AssignmentExpression' ||
      node.type === 'UpdateExpression' ||
      (node.type === 'UnaryExpression' && node.operator === 'delete')
    ) {
      invalid = true;
      return false;
    }

    const reference = argsReference(node);
    if (reference) {
      references.push(reference);
    }

    if (
      node.type === 'Identifier' &&
      node.name === ARGS_NAME &&
      !isAllowedArgsObject(node, parent)
    ) {
      invalid = true;
      return false;
    }
  });

  return invalid ? undefined : references;
}

function argsReference(node: Node): ArgsReference | undefined {
  if (
    node.type !== 'MemberExpression' ||
    node.computed ||
    node.object.type !== 'Identifier' ||
    node.object.name !== ARGS_NAME ||
    node.property.type !== 'Identifier'
  ) {
    return undefined;
  }

  const { start, end } = node as E.MemberExpression & { start: number; end: number };
  return { start, end, name: node.property.name };
}

function isAllowedArgsObject(node: Node, parent: Node | null): boolean {
  return parent?.type === 'MemberExpression' && parent.object === node && !parent.computed;
}

// What an args read is replaced with, which is `inline` where it is the value rather than the
// name of a const the script declares it as.
type Replacement = { text: string; inline: boolean };

function replacementForArgsReference(
  reference: ArgsReference,
  quote: '"' | "'" | undefined,
  state: TransformState
): Replacement | undefined {
  const arg = state.argsByName.get(reference.name);
  if (!arg && state.unsetArgs.has(reference.name)) {
    return { text: 'undefined', inline: true };
  }
  if (!arg) {
    return undefined;
  }
  if (arg.role === 'slot') {
    return undefined;
  }

  // Non-slot args are typed with renderable plans only, so no 'function-slot' check is needed.
  const text =
    arg.plan.kind === 'inline'
      ? printValue(unwrapExpression(arg.value))
      : hoistArgValue(arg.name, arg.value, state.ctx);

  // Vue entity-decodes generated markup on re-parse, so `&` cannot be substituted faithfully.
  if (expressionCode(text, quote) === undefined) {
    return undefined;
  }

  return {
    text,
    inline: arg.plan.kind === 'inline' || sharesWrittenConst(arg.name, arg.value, state.ctx),
  };
}

/**
 * Removing an attribute outright must also consume the whitespace that separated it from its
 * neighbors, so `<MyButton v-bind="args" />` with nothing to expand stays `<MyButton />`.
 */
function replacementFor(prop: { loc: ElementProp['loc'] }, text: string, template: string): Edit {
  const start = prop.loc.start.offset;
  const end = prop.loc.end.offset;
  if (text !== '') {
    return { start, end, text };
  }

  const lineStart = blankRunStart(template, start);
  const lineEnd = blankRunEnd(template, end);
  if (template[lineStart - 1] === '\n' && template[lineEnd] === '\n') {
    return { start: lineStart - 1, end: lineEnd, text };
  }
  return { start: lineStart, end, text };
}

/**
 * Puts each attribute of a start tag the story writes on one line on a line of its own once its
 * `v-bind="args"` makes the line too long, replacing the edits of its attributes. Returns where the
 * bracket that ends the tag starts then, where the edits that open or close the tag begin.
 */
function layOutStartTag(
  node: ElementNode,
  directive: DirectiveNode | undefined,
  element: ElementContext,
  propEdits: Edit[],
  state: TransformState
): number | undefined {
  const { template } = state;
  const tagEnd = openTagEndOffset(node, template);
  const keep = () => {
    state.edits.push(...propEdits);
    return undefined;
  };
  if (!element.expansion || tagEnd === undefined) {
    return keep();
  }

  const attributes: TagAttribute[] = [];
  for (const prop of node.props) {
    const start = prop.loc.start.offset;
    const end = prop.loc.end.offset;
    if (prop === directive) {
      attributes.push(...element.expansion.attributes, element.expansion.added);
      continue;
    }
    const inside = propEdits.filter((edit) => edit.start >= start && edit.end <= end);
    const around = propEdits.filter(
      (edit) => edit.start < end && edit.end > start && !inside.includes(edit)
    );
    if (around.some((edit) => edit.text !== '')) {
      return keep();
    }
    const text =
      around.length > 0
        ? ''
        : applyEdits(
            template.slice(start, end),
            inside.map((edit) => ({ ...edit, start: edit.start - start, end: edit.end - start }))
          );
    if (text !== '') {
      attributes.push(text);
    }
  }

  const close = node.isSelfClosing ? '/>' : '>';
  const tag = {
    start: node.loc.start.offset,
    nameEnd: node.loc.start.offset + 1 + node.tag.length,
    closeStart: tagEnd - close.length,
    close,
  } as const;
  const text = layOutWrittenTag(template, tag, attributes, {
    measure: state.ctx.measure,
    // The snippet's `<template>` holds the markup dedented, one level in.
    before: (written) => SNIPPET_INDENT + written.slice(state.indent.length),
  });
  if (text === undefined) {
    return keep();
  }
  state.edits.push({ start: tag.nameEnd, end: tag.closeStart, text });
  return tag.closeStart;
}

function blankRunStart(template: string, index: number): number {
  let cursor = index;
  while (cursor > 0 && BLANK_REGEXP.test(template[cursor - 1])) {
    cursor -= 1;
  }
  return cursor;
}

function blankRunEnd(template: string, index: number): number {
  let cursor = index;
  while (cursor < template.length && BLANK_REGEXP.test(template[cursor])) {
    cursor += 1;
  }
  return cursor;
}

/**
 * Splices slot children into an element, opening a self-closing tag when needed.
 *
 * Children always sit on their own indented lines: slot text is whitespace-safe by construction,
 * because padded strings hoist to interpolations before they get here.
 *
 * @example `<C label="Hi" />` + `Body` → `<C label="Hi">\n  Body\n</C>`
 */
function slotChildrenEdit(
  node: ElementNode,
  children: string[],
  after: string,
  template: string,
  closeStart: number | undefined
): Edit | undefined {
  const baseIndent = ' '.repeat(Math.max(node.loc.start.column - 1, 0));
  const joined = `\n${children
    .map((child) => indentBy(child, `${baseIndent}  `))
    .join('\n')}${after}\n${baseIndent}`;

  if (node.isSelfClosing) {
    let start = closeStart ?? node.loc.end.offset - 2;
    while (closeStart === undefined && start > 0 && template[start - 1] === ' ') {
      start -= 1;
    }
    return { start, end: node.loc.end.offset, text: `>${joined}</${node.tag}>` };
  }

  if (node.children.length > 0) {
    const start = node.children[0].loc.start.offset;
    const end = node.children[node.children.length - 1].loc.end.offset;
    return { start, end, text: joined };
  }

  const innerStart = openTagEndOffset(node, template);
  return innerStart === undefined
    ? undefined
    : { start: innerStart, end: innerStart, text: joined };
}

function hasNonWhitespaceChildren(node: ElementNode): boolean {
  return node.children.some(
    (child) => child.type !== NodeTypes.TEXT || child.content.trim() !== ''
  );
}

// After the last attribute only whitespace and the tag close remain, so scanning for '>' is safe.
function openTagEndOffset(node: ElementNode, template: string): number | undefined {
  const lastProp = node.props.at(-1);
  let offset = lastProp ? lastProp.loc.end.offset : node.loc.start.offset + 1 + node.tag.length;
  while (offset < template.length && template[offset] !== '>') {
    offset += 1;
  }
  return template[offset] === '>' ? offset + 1 : undefined;
}

function indentBy(source: string, indentation: string): string {
  return source
    .split('\n')
    .map((line) => `${indentation}${line}`)
    .join('\n');
}

function applyEdits(template: string, edits: Edit[]): string {
  return edits
    .sort((a, b) => b.start - a.start)
    .reduce(
      (source, edit) => source.slice(0, edit.start) + edit.text + source.slice(edit.end),
      template
    );
}

// ':label' or 'v-bind:label' -> 'label'; dynamic args ('[key]') have no static name
function staticDirectiveArg(directive: DirectiveNode): string | undefined {
  return directive.arg?.type === NodeTypes.SIMPLE_EXPRESSION && directive.arg.isStatic
    ? directive.arg.content
    : undefined;
}

// <component is="x">, <component :is="x">, or the legacy <component v-is="x">
// Whether an element's `is` may be a component's name: a plain attribute, any expression but a
// name or a member chain, or the args.
function isByName(node: ElementNode): boolean {
  return node.props.some((prop) => {
    if (prop.type === NodeTypes.ATTRIBUTE) {
      return prop.name === 'is';
    }
    if (prop.name !== 'is' && !(prop.name === 'bind' && staticDirectiveArg(prop) === 'is')) {
      return false;
    }
    // A name or a member of one is taken for a component, as `Modal.Root` or a slot's `month`:
    // anything else may give the name of one, as `cond ? 'MyButton' : 'div'`. A name the setup
    // sets to a string still draws in the story, whose components the snippet does not import.
    const value = prop.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? prop.exp.content.trim() : '';
    return !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(value) || valueReferencesArgs(value);
  });
}

/**
 * The element's attributes grouped by the prop or event name each one binds, counting a directive
 * by its static argument. Callers consult positions to resolve name collisions the way Vue does.
 */
function attributePropsByName(node: ElementNode): Map<string, ElementProp[]> {
  const byName = new Map<string, ElementProp[]>();
  const add = (name: string | undefined, prop: ElementProp): void => {
    if (name) {
      byName.set(name, [...(byName.get(name) ?? []), prop]);
    }
  };

  for (const prop of node.props) {
    if (prop.type === NodeTypes.ATTRIBUTE) {
      add(prop.name, prop);
    } else if (prop.name === 'model' && !prop.arg) {
      add('modelValue', prop);
    } else {
      add(staticDirectiveArg(prop), prop);
    }
  }

  return byName;
}

/**
 * Import statement for a template tag, matched the way Vue resolves components: the literal tag
 * first, then its PascalCase form (`<my-button>` -> `MyButton`).
 */
function componentImportForTag(
  tag: string,
  componentImports: Map<string, string>
): string | undefined {
  return componentImports.get(tag) ?? componentImports.get(pascalCase(tag));
}

function pascalCase(tag: string): string {
  const camel = tag.replace(/-(\w)/g, (_match, char: string) => char.toUpperCase());
  return camel.charAt(0).toUpperCase() + camel.slice(1);
}

// 'args.label' -> 'label'
function exactArgsMemberName(value: string): string | undefined {
  return ARGS_MEMBER_REGEXP.exec(value)?.[1];
}

function valueReferencesArgs(value: string): boolean {
  return ARGS_IDENTIFIER_REGEXP.test(value);
}

// '<MyButton />' or `<MyButton />` without substitutions
function staticTemplateSource(node: Node | undefined): string | undefined {
  if (isStringLiteral(node)) {
    return node.value;
  }
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

// { components: { Button }, setup: () => ({ args }), template: '<Button />' }
function hasOnlySupportedRenderProperties(renderObject: E.ObjectExpression): boolean {
  return renderObject.properties.every((property) => {
    // { ...baseRender, template: '<Button />' }
    if (property.type === 'SpreadElement') {
      return false;
    }

    const key = staticKey(property);
    // `inheritAttrs` only tunes runtime attribute fallthrough; the markup stays faithful without it.
    return (
      key === 'components' || key === SETUP_PROPERTY || key === 'template' || key === 'inheritAttrs'
    );
  });
}

// { Button, 'my-button': Button }
// The import of each component the render object registers, and the names of those it registers
// that no import gives, as the story makes them itself.
function readComponentImports(
  value: Node | undefined,
  importBindings: Map<string, ImportBinding>,
  options: ReadTemplateRenderConfigOptions
): { imports: Map<string, string>; made: string[] } | undefined {
  const imports = new Map<string, string>();
  const made: string[] = [];
  if (options.componentName && options.componentImportStatement) {
    imports.set(options.componentName, options.componentImportStatement);
  }
  if (!value) {
    return { imports, made };
  }
  if (value.type !== 'ObjectExpression') {
    return undefined;
  }

  for (const property of value.properties) {
    if (property.type !== 'Property' || property.method || property.kind !== 'init') {
      return undefined;
    }

    const tagName = staticKey(property);
    const component = unwrapExpression(property.value);
    if (!tagName || component.type !== 'Identifier') {
      return undefined;
    }

    const importStatement =
      component.name === options.componentName
        ? options.componentImportStatement
        : importStatementForBinding(component.name, importBindings.get(component.name));
    if (importStatement) {
      imports.set(tagName, importStatement);
    } else {
      made.push(tagName);
    }
  }

  return { imports, made };
}

// setup() { return { args }; }
function setupProperty(renderObject: E.ObjectExpression): E.ObjectProperty | undefined {
  return renderObject.properties.find(
    (property): property is E.ObjectProperty =>
      property.type === 'Property' && staticKey(property) === SETUP_PROPERTY
  );
}
