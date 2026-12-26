import { getComponentIdFromEntry, getStoryImportPathFromEntry } from 'storybook/internal/common';
import { storyNameFromExport } from 'storybook/internal/csf';
import type {
  CsfFile,
  ESTreeNode as Node,
  ImportRef,
  StoryArgsResolver,
  StoryReferences,
} from 'storybook/internal/csf-tools';
import {
  authoredSource,
  createStoryArgsResolver,
  createStoryReferenceResolver,
  detachedTextOf,
  extractStoryJSDocInfo,
  noSnippetWarning,
  resolveEffectiveRender,
  oneLineTextOf,
  reindent,
  unresolvedWarning,
  unwrapExpression,
  walk,
} from 'storybook/internal/csf-tools';
import type {
  StoryDoc,
  StoryDocsPayload,
  StoryDocsProviderInput,
  StrictArgTypes,
} from 'storybook/internal/types';
import { createHoleMarks, printValue, withHoleSpace } from 'storybook/internal/docs-tools';

import { resolve } from 'node:path';

import type { CodeSnippetFormat } from '../../types.ts';
import type { WebComponentsDocgenPayload } from '../component-docgen/build-docgen.ts';
import type { ManifestDeclaration } from '../component-docgen/manifest/types.ts';
import {
  parseStoryFile,
  resolveStoryComponent,
} from '../component-docgen/resolve-component/resolve-component.ts';

import type { HtmlHolePlace, HtmlSnippetTemplate } from '../../snippet-holes.ts';
import { SCRIPT_BREAK, attributeBinding, isObjectValue } from '../../snippet-values.ts';
import { type ArgValue, evaluateArgValue, isFunctionNode } from './arg-values.ts';
import { classifyArg, type ArgBinding } from './classify-args.ts';
import { IDENTIFIER, parseArgKey } from '../../arg-keys.ts';
import {
  type ElementSnippet,
  type MarkupFormat,
  HTML,
  LIT,
  printSnippet,
} from './print-element.ts';
import { renderSnippet } from './render-snippet.ts';

export interface BuildStoryDocsContext {
  getDocgenPayload: (componentId: string) => Promise<WebComponentsDocgenPayload | undefined>;
  resolvePath?: (importPath: string) => string;
  codeSnippetFormat: CodeSnippetFormat;
}

interface StoryDocDeps {
  csf: CsfFile;
  format: SnippetFormat;
  declaration: ManifestDeclaration;
  docgenPayload: WebComponentsDocgenPayload;
  resolveStoryArgs: StoryArgsResolver;
  tag: string;
}

// A story's snippet, and its `template`: the same html with a hole wherever it prints an arg, which
// the preview fills with the args as the controls change them.
type SnippetResult = { snippet?: string; template?: HtmlSnippetTemplate; warning?: string };
type ResolvedStoryArgs = ReturnType<StoryArgsResolver['resolve']>;
type AuthoredFallback = (resolved: ResolvedStoryArgs) => SnippetResult;
type ScriptProblem = 'typescript' | 'module' | 'raw';
// Why the snippet leaves an arg out, while it still prints the element.
type OmitReason = 'object' | 'markup' | ScriptProblem;
// What the snippet does with an arg.
type ArgOutcome = 'added' | 'skipped' | 'unbound' | 'unknown' | 'unresolved' | OmitReason;

// How a snippet format prints the element, and which args it can print.
interface SnippetFormat {
  markup: MarkupFormat;
  // Whether it prints an undeclared key, which Storybook's render sets as a property.
  bindsAsProperty: (key: string) => boolean;
  // Whether an attribute or a slot can hold code.
  markupCode: boolean;
  // Why it cannot print code as written.
  codeProblem: (node: Node) => ScriptProblem | undefined;
  // The names code reads that the page the snippet goes in must define.
  storyNames: (node: Node, csf: CsfFile, imports: ImportRef[]) => string[];
  unbound: string;
}

const FORMATS: Record<CodeSnippetFormat, SnippetFormat> = {
  lit: {
    markup: LIT,
    // Every category key holds a `-`, so none binds as a Lit property.
    bindsAsProperty: (key) => IDENTIFIER.test(key),
    markupCode: true,
    codeProblem: () => undefined,
    storyNames: () => [],
    unbound: 'functions a Lit template cannot bind',
  },
  html: {
    markup: HTML,
    bindsAsProperty: (key) => parseArgKey(key) === undefined,
    markupCode: false,
    codeProblem: (node) => scriptProblem(node),
    storyNames: (node, csf, imports) => storyFileNames(node, csf, imports),
    unbound: 'functions HTML cannot bind',
  },
};
const OMIT_MESSAGES: [OmitReason, string][] = [
  ['object', 'objects an attribute cannot hold'],
  ['typescript', 'TypeScript a `<script>` cannot run'],
  ['module', 'module code a classic `<script>` cannot run'],
  ['raw', 'raw template text a `<script>` cannot hold'],
  ['markup', 'code an HTML attribute or slot cannot hold'],
];
const NO_COMPONENT_WARNING = 'No static snippet: `meta.component` is not set.';
// Storybook's render sets these as a property, never as an attribute.
const OBJECT_TYPES = new Set(['array', 'object']);
// Code that `??` cannot follow without parentheses.
const BELOW_NULLISH = new Set([
  'LogicalExpression',
  'ConditionalExpression',
  'AssignmentExpression',
  'SequenceExpression',
  'ArrowFunctionExpression',
  'YieldExpression',
]);

// TypeScript-only flags a node can set; `optional` on any other node than these is one too.
const TYPESCRIPT_FLAGS = [
  'abstract',
  'accessibility',
  'declare',
  'definite',
  'override',
  'readonly',
];
const OPTIONAL_CHAIN = new Set(['MemberExpression', 'CallExpression']);

const openStoryReferences = createStoryReferenceResolver();

export async function buildStoryDocsPayload(
  input: StoryDocsProviderInput,
  context: BuildStoryDocsContext
): Promise<StoryDocsPayload | undefined> {
  const storyImportPath = getStoryImportPathFromEntry(input.entry);
  if (!storyImportPath) {
    return undefined;
  }
  const resolvePath =
    context.resolvePath ?? ((importPath: string) => resolve(process.cwd(), importPath));
  const storyFilePath = resolvePath(storyImportPath);
  const csf = parseStoryFile(storyFilePath, input.entry.title);
  if (!csf) {
    return undefined;
  }

  const resolved = resolveStoryComponent(csf);
  if ('reason' in resolved && resolved.reason === 'no-meta-component') {
    const titleName = input.entry.title.slice(input.entry.title.lastIndexOf('/') + 1);
    return buildPayload(
      input,
      storyImportPath,
      csf,
      authoredSnippetFactory(csf, storyFilePath, () => ({ warning: NO_COMPONENT_WARNING })),
      titleName
    );
  }

  const docgenPayload = await context.getDocgenPayload(getComponentIdFromEntry(input.entry));
  if (!docgenPayload) {
    return undefined;
  }
  const declaration = docgenPayload?.customElementsManifest?.declaration;
  const snippetFor: (exportName: string) => SnippetResult = declaration
    ? renderedSnippetFactory(
        csf,
        declaration,
        docgenPayload,
        storyFilePath,
        context.codeSnippetFormat
      )
    : authoredSnippetFactory(csf, storyFilePath, () => ({
        warning: `No static snippet: ${
          docgenPayload.error?.message ??
          'no Custom Elements Manifest declaration for this component.'
        }`,
      }));

  return buildPayload(input, storyImportPath, csf, snippetFor, docgenPayload.name);
}

const buildPayload = (
  input: StoryDocsProviderInput,
  storyImportPath: string,
  csf: CsfFile,
  snippetFor: (exportName: string) => SnippetResult,
  name: string
): StoryDocsPayload => {
  const stories = Object.fromEntries(
    Object.entries(csf._stories).map(([exportName, story]) => [
      story.id,
      buildStoryDoc(exportName, story, csf, snippetFor),
    ])
  );

  return {
    id: getComponentIdFromEntry(input.entry),
    name,
    path: storyImportPath,
    stories,
  };
};

const renderedSnippetFactory = (
  csf: CsfFile,
  declaration: ManifestDeclaration,
  docgenPayload: WebComponentsDocgenPayload,
  storyFilePath: string,
  format: CodeSnippetFormat
): ((exportName: string) => SnippetResult) => {
  const references = storyReferences(storyFilePath);
  const deps: StoryDocDeps = {
    csf,
    format: FORMATS[format],
    declaration,
    docgenPayload,
    resolveStoryArgs: createStoryArgsResolver(csf, references),
    tag: declaration.tagName ?? docgenPayload.name,
  };
  return (exportName) => renderedSnippet(exportName, deps);
};

const storyReferences = (storyFilePath: string): StoryReferences => ({
  filePath: storyFilePath,
  resolveModule: openStoryReferences().resolveModule,
});

const baseStoryDoc = (
  csf: CsfFile,
  exportName: string,
  story: CsfFile['_stories'][string],
  result: SnippetResult
): StoryDoc => {
  const { description, summary } = extractStoryJSDocInfo(
    csf._storyStatements[exportName],
    csf.editor
  );
  return {
    id: story.id,
    name: story.name ?? storyNameFromExport(exportName),
    ...(result.snippet === undefined ? {} : { snippet: result.snippet }),
    ...(result.snippet === undefined || result.template === undefined
      ? {}
      : {
          // A value a control clears leaves no gap or empty line.
          template: withHoleSpace(result.template, (hole) => hole.kind !== 'code'),
        }),
    ...(result.warning === undefined ? {} : { warning: result.warning }),
    ...(description ? { description } : {}),
    ...(summary === undefined ? {} : { summary }),
  };
};

const buildStoryDoc = (
  exportName: string,
  story: CsfFile['_stories'][string],
  csf: CsfFile,
  snippetFor: (exportName: string) => SnippetResult
): StoryDoc => {
  try {
    return baseStoryDoc(csf, exportName, story, snippetFor(exportName));
  } catch (e) {
    const err = e instanceof Error ? e : undefined;
    return {
      id: story.id,
      name: story.name ?? storyNameFromExport(exportName),
      error: { name: err?.name ?? 'Error', message: err?.message ?? String(e) },
    };
  }
};

const renderedSnippet = (exportName: string, deps: StoryDocDeps): SnippetResult => {
  return authoredOrFallback(exportName, deps.resolveStoryArgs, (resolved) =>
    renderedArgsSnippet(exportName, resolved, deps)
  );
};

const authoredSnippetFactory = (
  csf: CsfFile,
  storyFilePath: string,
  fallback: AuthoredFallback
): ((exportName: string) => SnippetResult) => {
  const resolveStoryArgs = createStoryArgsResolver(csf, storyReferences(storyFilePath));
  return (exportName) => authoredOrFallback(exportName, resolveStoryArgs, fallback);
};

const authoredOrFallback = (
  exportName: string,
  resolveStoryArgs: StoryArgsResolver,
  fallback: AuthoredFallback
): SnippetResult => {
  const resolved = resolveStoryArgs.resolve(exportName);
  const warnings: (string | undefined)[] = [];
  const authored = authoredSource(resolved, resolveStoryArgs.ctx);
  if (authored.kind === 'code') {
    return { snippet: authored.code };
  }
  if (authored.kind === 'disabled') {
    return {};
  }
  if (authored.kind === 'unresolvable') {
    warnings.push(unresolvedWarning([authored.source]));
  }
  const result = fallback(resolved);
  return { ...result, ...joinWarnings([...warnings, result.warning]) };
};

const renderedArgsSnippet = (
  exportName: string,
  resolved: ResolvedStoryArgs,
  deps: StoryDocDeps
): SnippetResult => {
  const warnings: (string | undefined)[] = [];
  const render = resolveEffectiveRender(deps.csf, exportName, deps.resolveStoryArgs.ctx);
  if (render.kind === 'resolved') {
    // The render function's own code, with the args it reads filled in.
    const code = render.node.body && renderSnippet(render.node, exportName, resolved.args);
    if (code) {
      return code;
    }
    warnings.push(unresolvedWarning([oneLineTextOf(render.node)]));
  } else if (render.kind === 'unresolved') {
    warnings.push(unresolvedWarning(unresolvedRenderSource(render, resolved)));
  }

  const args = argsSnippet(resolved, render.kind !== 'missing', deps);
  warnings.push(args.warning);

  return {
    ...(args.snippet ? { snippet: args.snippet, template: args.template } : {}),
    ...joinWarnings(warnings),
  };
};

const unresolvedRenderSource = (
  render: Extract<ReturnType<typeof resolveEffectiveRender>, { kind: 'unresolved' }>,
  resolved: ResolvedStoryArgs
): string[] => {
  const node =
    resolved.storyMembers.properties.render ??
    resolved.metaMembers.properties.render ??
    render.shadowedRender;
  return node ? [oneLineTextOf(node)] : [];
};

const argsSnippet = (
  resolved: Pick<ResolvedStoryArgs, 'args' | 'imports' | 'unresolved'>,
  customRender: boolean,
  { csf, declaration, docgenPayload, tag, format }: StoryDocDeps
): SnippetResult => {
  const { args } = resolved;
  const argTypes = docgenPayload.argTypes ?? {};
  const snippet: ElementSnippet = {
    tag,
    attributes: [],
    cssProperties: [],
    listeners: [],
    properties: [],
    slots: [],
    styleRules: [],
  };
  const outcomes: Record<ArgOutcome, string[]> = {
    added: [],
    skipped: [],
    unbound: [],
    unknown: [],
    unresolved: [],
    object: [],
    markup: [],
    typescript: [],
    module: [],
    raw: [],
  };
  const storyNames: string[] = [];
  for (const [key, node] of Object.entries(args)) {
    const value = evaluateArgValue(node);
    if (value.kind === 'unset') {
      continue;
    }
    const outcome = addArg(snippet, key, node, value, { argTypes, declaration, format, tag });
    outcomes[outcome].push(
      value.kind === 'unresolved' && outcome === 'unresolved' ? value.source : key
    );
    if (outcome === 'added' && value.kind !== 'value') {
      storyNames.push(...format.storyNames(node, csf, resolved.imports));
    }
  }

  const warnings = [
    incompleteList(outcomes.unbound, format.unbound),
    ...OMIT_MESSAGES.map(([reason, message]) => incompleteList(outcomes[reason], message)),
    incompleteList(outcomes.unknown, `args not declared by \`${tag}\``),
  ];
  const allUnresolved = [...resolved.unresolved, ...outcomes.unresolved];
  warnings.push(storyNamesWarning(storyNames, allUnresolved));
  // An arg the snippet leaves out still prints its element.
  const omits = OMIT_MESSAGES.some(([reason]) => outcomes[reason].length > 0);
  const printed = hasSnippetContent(snippet) || omits || allUnresolved.length === 0;
  warnings.push(printed ? unresolvedWarning(allUnresolved) : noSnippetWarning(allUnresolved));

  if (!printed) {
    return joinWarnings(warnings);
  }
  const code = printSnippet(snippet, format.markup);
  return {
    snippet: code,
    template: elementTemplate(code, snippet, args, customRender, { declaration, argTypes, format }),
    ...joinWarnings(warnings),
  };
};

// Adds an arg to the snippet as Storybook's render binds it, or says why it does not.
const addArg = (
  snippet: ElementSnippet,
  key: string,
  node: Node,
  value: Exclude<ArgValue, { kind: 'unset' }>,
  {
    argTypes,
    declaration,
    format,
    tag,
  }: Pick<StoryDocDeps, 'declaration' | 'format' | 'tag'> & { argTypes: StrictArgTypes }
): ArgOutcome => {
  const problem = value.kind === 'value' ? undefined : format.codeProblem(node);
  const binding = classifyArg(key, value.kind === 'function', argTypes, declaration);
  switch (binding.kind) {
    case 'listener':
    case 'unknown': {
      // Storybook's render listens with a function given to an `-event` key, and sets any other key
      // as a property.
      const event = parseArgKey(key);
      if (event?.category === 'events') {
        if (value.kind === 'value') {
          return 'skipped';
        }
        if (problem) {
          return problem;
        }
        snippet.listeners.push({ event: event.name, handler: codeText(node), tag });
        return 'added';
      }
      if (!format.bindsAsProperty(key)) {
        return binding.kind === 'listener' ? 'unbound' : 'unknown';
      }
      if (problem) {
        return problem;
      }
      snippet.properties.push({ name: key, expression: argCode(node, value), arg: key });
      return 'added';
    }
    case 'property':
      if (problem) {
        return problem;
      }
      snippet.properties.push({ name: binding.name, expression: argCode(node, value), arg: key });
      return 'added';
    case 'method':
      return 'skipped';
    case 'attribute':
    case 'cssProperty':
    case 'slot':
    case 'cssPart':
    case 'cssState':
      if (binding.kind === 'attribute' && dropsObject(binding, node, value)) {
        return 'object';
      }
      if (value.kind === 'value') {
        if (binding.kind === 'attribute' && isPropertyValue(binding, value.value)) {
          addAttributeExpression(snippet, binding, key, argCode(node, value)!, `.${key}`);
        } else {
          addBoundValue(snippet, binding, key, value.value, tag);
        }
        return 'added';
      }
      return value.kind === 'unresolved'
        ? addExpression(snippet, binding, key, node, argTypes[key], format, problem)
        : 'skipped';
    default: {
      const exhaustive: never = binding;
      return exhaustive;
    }
  }
};

// An arg the template cannot follow gets a `guard` hole: one an unreadable custom render reads, or
// an undeclared category key Storybook's render binds. Marks avoid every character of `code`.
const elementTemplate = (
  code: string,
  snippet: ElementSnippet,
  args: Record<string, Node>,
  customRender: boolean,
  {
    declaration,
    argTypes,
    format,
  }: Pick<StoryDocDeps, 'declaration' | 'format'> & { argTypes: StrictArgTypes }
): HtmlSnippetTemplate | undefined => {
  const kinds = new Map(
    Object.entries(args).map(([key, node]) => [key, evaluateArgValue(node).kind])
  );
  const template: ElementSnippet = {
    ...snippet,
    attributes: [...snippet.attributes],
    cssProperties: [...snippet.cssProperties],
    properties: [...snippet.properties],
    slots: [...snippet.slots],
    styleRules: [...snippet.styleRules],
  };
  const guarded: string[] = [];
  for (const key of new Set([...Object.keys(args), ...Object.keys(argTypes)])) {
    const binding = classifyArg(key, kinds.get(key) === 'function', argTypes, declaration);
    switch (binding.kind) {
      case 'attribute':
      case 'cssProperty':
      case 'slot':
      case 'cssPart':
      case 'cssState':
        // An arg the snippet already prints keeps its entry; one it leaves out gets an empty one.
        addBoundValue(template, binding, key, undefined, snippet.tag, true);
        break;
      case 'property':
      case 'unknown':
        if (customRender) {
          guarded.push(key);
        } else if (binding.kind === 'unknown' && !format.bindsAsProperty(key)) {
          if (parseArgKey(key)) {
            guarded.push(key);
          }
        } else if (!template.properties.some((property) => property.arg === key)) {
          template.properties.push({
            name: binding.kind === 'property' ? binding.name : key,
            expression: undefined,
            arg: key,
          });
        }
        break;
      default:
        break;
    }
  }
  const marks = createHoleMarks<HtmlHolePlace>([code]);
  return marks.toTemplate(printSnippet(template, format.markup, marks, guarded));
};

// The code of an arg the snippet binds as a Lit expression: its value, or its source as written.
// Storybook's render skips a `null` or `undefined` arg, so the snippet binds none.
const argCode = (node: Node, value: ArgValue): string | undefined =>
  value.kind === 'value'
    ? value.value === null
      ? undefined
      : printValue(value.value, '', { quote: "'" })
    : codeText(node);

// Storybook's render drops an object an `-attr` key holds.
const dropsObject = (
  binding: Extract<ArgBinding, { kind: 'attribute' }>,
  node: Node,
  value: ArgValue
): boolean =>
  binding.attrOnly === true &&
  (value.kind === 'value' ? isObjectValue(value.value) : isObjectLiteral(node));

// Names `node` reads that the story file declares or imports at its top, or that code the resolver
// brought in from elsewhere imports.
const storyFileNames = (node: Node, csf: CsfFile, imports: ImportRef[]): string[] => {
  const { scopes } = csf.editor;
  const imported = new Set(imports.flatMap((ref) => [ref.localImportName, ref.namespace]));
  const names: string[] = [];
  walk(node, (child, parent) => {
    if (child.type !== 'Identifier' || isPropertyName(child, parent)) {
      return true;
    }
    const binding = scopes.bindingOf(child);
    if (binding ? binding.scope === scopes.program : imported.has(child.name)) {
      names.push(child.name);
    }
    return true;
  });
  return names;
};

const isPropertyName = (node: Node, parent: Node | null): boolean =>
  (parent?.type === 'MemberExpression' && !parent.computed && parent.property === node) ||
  (parent?.type === 'Property' && !parent.computed && !parent.shorthand && parent.key === node);

// Why a classic `<script>` cannot hold `node` as written: TypeScript syntax, syntax only a module
// allows, or a tagged template whose raw text holds what the `<script>` must escape.
const scriptProblem = (node: Node): ScriptProblem | undefined => {
  if (hasTypeScript(node)) {
    return 'typescript';
  }
  let problem: ScriptProblem | undefined;
  walk(node, (child) => {
    if (child.type === 'MetaProperty' && child.meta.name === 'import') {
      problem = 'module';
    } else if (
      child.type === 'TaggedTemplateExpression' &&
      child.quasi.quasis.some((quasi) => SCRIPT_BREAK.test(quasi.value.raw))
    ) {
      problem ??= 'raw';
    }
    return problem !== 'module';
  });
  return problem ?? (hasTopLevelAwait(node) ? 'module' : undefined);
};

const hasTopLevelAwait = (node: Node): boolean => {
  let found = false;
  walk(node, (child) => {
    found ||= child.type === 'AwaitExpression';
    return !found && !isFunctionNode(child);
  });
  return found;
};

const hasTypeScript = (node: Node): boolean => {
  let found = false;
  walk(node, (child) => {
    const flags = child as unknown as Record<string, unknown>;
    found ||=
      child.type.startsWith('TS') ||
      TYPESCRIPT_FLAGS.some((flag) => flags[flag]) ||
      (flags.optional === true && !OPTIONAL_CHAIN.has(child.type));
    return !found;
  });
  return found;
};

const isObjectLiteral = (node: Node): boolean => {
  const { type } = unwrapExpression(node);
  return type === 'ArrayExpression' || type === 'ObjectExpression';
};

// Storybook's render sets an object, or a field's `false`, as a property, so a `true` default
// does not win.
const isPropertyValue = (
  binding: Extract<ArgBinding, { kind: 'attribute' }>,
  value: unknown
): boolean => attributeBinding(value, trueDefault(binding), binding.attrOnly) === 'property';

const trueDefault = (binding: Extract<ArgBinding, { kind: 'attribute' }>): boolean =>
  binding.viaField === true && binding.defaultValue === 'true' && !binding.attrOnly;

// Whether code yields a string, which `unsafeHTML` needs; other values get `String`, as Storybook's
// render does, and `null` or `undefined` none.
const isStringCode = (node: Node): boolean => {
  const code = unwrapExpression(node);
  switch (code.type) {
    case 'Literal':
      return typeof code.value === 'string';
    case 'TemplateLiteral':
      return true;
    case 'BinaryExpression':
      return code.operator === '+' && (isStringCode(code.left) || isStringCode(code.right));
    case 'ConditionalExpression':
      return isStringCode(code.consequent) && isStringCode(code.alternate);
    default:
      return false;
  }
};

// `markup` where the format cannot print the code, the problem where its `<script>` cannot hold it,
// `unresolved` where no format can.
const addExpression = (
  snippet: ElementSnippet,
  binding: Exclude<ArgBinding, { kind: 'listener' | 'property' | 'method' | 'unknown' }>,
  key: string,
  node: Node,
  argType: StrictArgTypes[string] | undefined,
  format: SnippetFormat,
  problem: ScriptProblem | undefined
): Extract<ArgOutcome, 'added' | 'markup' | 'unresolved' | ScriptProblem> => {
  const code = codeText(node);
  switch (binding.kind) {
    case 'attribute': {
      // Storybook's render sets an object as the property of the arg's name, which an `-attr` key
      // never reaches.
      const property =
        !binding.attrOnly &&
        (binding.viaField || OBJECT_TYPES.has(argType?.type?.name ?? '') || isObjectLiteral(node));
      if (!property && !format.markupCode) {
        return 'markup';
      }
      if (property && problem) {
        return problem;
      }
      addAttributeExpression(
        snippet,
        binding,
        key,
        code,
        property ? `.${key}` : argType?.type?.name === 'boolean' ? `?${binding.name}` : binding.name
      );
      return 'added';
    }
    case 'slot':
      if (!format.markupCode) {
        return 'markup';
      }
      upsertByName(snippet.slots, {
        name: binding.name,
        html: undefined,
        expression: isStringCode(node)
          ? code
          : `String(${BELOW_NULLISH.has(node.type) ? `(${code})` : code} ?? '')`,
        arg: key,
      });
      return 'added';
    default:
      return 'unresolved';
  }
};

const addAttributeExpression = (
  snippet: ElementSnippet,
  binding: Extract<ArgBinding, { kind: 'attribute' }>,
  key: string,
  expression: string,
  expressionName: string
): void =>
  upsertByName(snippet.attributes, {
    name: binding.name,
    value: undefined,
    expression,
    expressionName,
    viaField: binding.viaField,
    trueDefault: trueDefault(binding),
    ...(binding.attrOnly && { attrOnly: true }),
    arg: key,
  });

// Each value is the arg `source`'s, so the template prints a hole for it. An unset arg is only
// added where no other arg already sets the same attribute, slot or rule.
const addBoundValue = (
  snippet: ElementSnippet,
  binding: Exclude<ArgBinding, { kind: 'listener' | 'property' | 'method' | 'unknown' }>,
  source: string,
  value: unknown,
  tag: string,
  unset = false
): void => {
  // Storybook's render skips a `null` or `undefined` arg, so another arg's value stays.
  const upsert = unset || value === null || value === undefined ? addIfAbsent : upsertByName;
  switch (binding.kind) {
    case 'attribute':
      upsert(snippet.attributes, {
        name: binding.name,
        value,
        viaField: binding.viaField,
        trueDefault: trueDefault(binding),
        ...(binding.attrOnly && { attrOnly: true }),
        arg: source,
      });
      break;
    case 'cssProperty':
      upsert(snippet.cssProperties, { name: binding.name, value, arg: source });
      break;
    case 'slot':
      upsert(snippet.slots, { name: binding.name, html: value, arg: source });
      break;
    case 'cssPart':
    case 'cssState': {
      const selector =
        binding.kind === 'cssPart'
          ? `${tag}::part(${binding.name})`
          : `${tag}:state(${binding.name})`;
      const rule = {
        selector,
        declarations: unset ? undefined : String(value),
        arg: source,
      };
      if (!unset) {
        upsertBySelector(snippet.styleRules, rule);
      } else if (!snippet.styleRules.some((existing) => existing.selector === selector)) {
        snippet.styleRules.push(rule);
      }
      break;
    }
    default: {
      const exhaustive: never = binding;
      return exhaustive;
    }
  }
};

const upsertByName = <T extends { name: string }>(items: T[], next: T): void => {
  const index = items.findIndex((item) => item.name === next.name);
  if (index === -1) {
    items.push(next);
    return;
  }
  items[index] = next;
};

const addIfAbsent = <T extends { name: string }>(items: T[], next: T): void => {
  if (!items.some((item) => item.name === next.name)) {
    items.push(next);
  }
};

const upsertBySelector = <T extends { selector: string }>(items: T[], next: T): void => {
  const index = items.findIndex((item) => item.selector === next.selector);
  if (index === -1) {
    items.push(next);
    return;
  }
  items[index] = next;
};

const hasSnippetContent = (snippet: ElementSnippet): boolean =>
  snippet.attributes.length > 0 ||
  snippet.cssProperties.length > 0 ||
  snippet.properties.some(({ expression }) => expression !== undefined) ||
  snippet.listeners.length > 0 ||
  snippet.slots.length > 0 ||
  snippet.styleRules.length > 0;

// Code the snippet binds keeps its lines and comments, re-indented from the story file to the
// snippet, where it sits in the element's start tag or content.
const codeText = (node: Node): string => reindent(detachedTextOf(node), '', '  ');

const incompleteList = (names: string[], suffix: string): string | undefined =>
  names.length === 0
    ? undefined
    : `Incomplete snippet: ${suffix}: ${names.map((name) => `\`${name}\``).join(', ')}.`;

// A name already reported as unresolved is not reported again.
const storyNamesWarning = (names: string[], unresolved: string[]): string | undefined => {
  const unreported = [...new Set(names)].filter((name) => !unresolved.includes(name));
  return unreported.length === 0
    ? undefined
    : `Snippet reads names from the story file: ${unreported.map((name) => `\`${name}\``).join(', ')}.`;
};

const joinWarnings = (parts: (string | undefined)[]): { warning?: string } => {
  const warning = [...new Set(parts.filter((part) => part !== undefined))].join('\n');
  return warning === '' ? {} : { warning };
};
