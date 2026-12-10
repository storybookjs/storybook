import { getComponentIdFromEntry, getStoryImportPathFromEntry } from 'storybook/internal/common';
import { storyNameFromExport } from 'storybook/internal/csf';
import type {
  CsfFile,
  ESTreeNode as Node,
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
import type { HoleMarks } from 'storybook/internal/docs-tools';

import type { HtmlHolePlace, HtmlSnippetTemplate } from '../../snippet-holes.ts';
import { attributeBinding, isObjectValue } from '../../snippet-values.ts';
import { type ArgValue, evaluateArgValue } from './arg-values.ts';
import { classifyArg, type ArgBinding } from './classify-args.ts';
import { IDENTIFIER, parseArgKey } from '../../arg-keys.ts';
import type { ElementSnippet } from './print-element.ts';
import { printElementSnippet, printLitSnippet } from './print-element.ts';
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

// How a snippet format prints the element, and which args it can print.
interface SnippetFormat {
  print: (snippet: ElementSnippet, marks?: HoleMarks<HtmlHolePlace>, guards?: string[]) => string;
  // Whether it prints an undeclared key, which Storybook's render sets as a property.
  bindsAsProperty: (key: string) => boolean;
  // Whether it prints code in an attribute or slot, not only in a property.
  printsMarkupCode: boolean;
  // Whether it prints code with TypeScript syntax.
  printsTypeScript: boolean;
  unbound: string;
}

const FORMATS: Record<CodeSnippetFormat, SnippetFormat> = {
  lit: {
    print: printLitSnippet,
    // Every category key holds a `-`, so none binds as a Lit property.
    bindsAsProperty: (key) => IDENTIFIER.test(key),
    printsMarkupCode: true,
    printsTypeScript: true,
    unbound: 'functions a Lit template cannot bind',
  },
  html: {
    print: printElementSnippet,
    bindsAsProperty: (key) => parseArgKey(key) === undefined,
    printsMarkupCode: false,
    // Its `<script>` is JavaScript.
    printsTypeScript: false,
    unbound: 'functions HTML cannot bind',
  },
};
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
  resolved: Pick<ResolvedStoryArgs, 'args' | 'unresolved'>,
  customRender: boolean,
  { declaration, docgenPayload, tag, format }: StoryDocDeps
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
  const unresolved: string[] = [];
  const unbound: string[] = [];
  const unknown: string[] = [];
  const dropped: string[] = [];
  const typed: string[] = [];
  // An arg the snippet leaves out still prints its element.
  let omits = false;

  for (const [key, node] of Object.entries(args)) {
    const value = evaluateArgValue(node);
    if (value.kind === 'unset') {
      continue;
    }
    // Code the format's `<script>` would hold, which JavaScript must run.
    const scriptable = value.kind === 'value' || format.printsTypeScript || !hasTypeScript(node);
    const leaveTyped = () => {
      typed.push(key);
      omits = true;
    };
    const binding = classifyArg(key, value.kind === 'function', argTypes ?? {}, declaration);
    switch (binding.kind) {
      case 'listener':
      case 'unknown': {
        // Storybook's render listens with a function given to an `-event` key, and sets any
        // other key as a property.
        const event = parseArgKey(key);
        if (event?.category === 'events') {
          if (!scriptable) {
            leaveTyped();
          } else if (value.kind !== 'value') {
            snippet.listeners.push({ event: event.name, handler: codeText(node), tag });
          }
        } else if (format.bindsAsProperty(key)) {
          if (scriptable) {
            snippet.properties.push({ name: key, expression: argCode(node, value), arg: key });
          } else {
            leaveTyped();
          }
        } else {
          (binding.kind === 'listener' ? unbound : unknown).push(key);
        }
        break;
      }
      case 'property':
        if (scriptable) {
          snippet.properties.push({
            name: binding.name,
            expression: argCode(node, value),
            arg: key,
          });
        } else {
          leaveTyped();
        }
        break;
      case 'method':
        break;
      case 'attribute':
      case 'cssProperty':
      case 'slot':
      case 'cssPart':
      case 'cssState':
        if (binding.kind === 'attribute' && dropsObject(key, node, value)) {
          dropped.push(key);
          omits = true;
        } else if (
          binding.kind === 'attribute' &&
          value.kind === 'value' &&
          isPropertyValue(binding, key, value.value)
        ) {
          addAttributeExpression(snippet, binding, key, argCode(node, value)!, `.${key}`);
        } else if (value.kind === 'value') {
          addBoundValue(snippet, binding, key, value.value, tag);
        } else if (value.kind === 'unresolved') {
          const added = addExpression(
            snippet,
            binding,
            key,
            node,
            argTypes[key],
            format,
            scriptable
          );
          if (added === 'typed') {
            leaveTyped();
          } else if (added !== 'added') {
            unresolved.push(value.source);
            omits ||= added === 'omitted';
          }
        }
        break;
      default: {
        const exhaustive: never = binding;
        return exhaustive;
      }
    }
  }

  const warnings = [
    incompleteList(unbound, format.unbound),
    incompleteList(dropped, 'objects an attribute cannot hold'),
    incompleteList(typed, 'TypeScript a `<script>` cannot run'),
    incompleteList(unknown, `args not declared by \`${tag}\``),
  ];
  const allUnresolved = [...resolved.unresolved, ...unresolved];
  const printed = hasSnippetContent(snippet) || omits || allUnresolved.length === 0;
  warnings.push(printed ? unresolvedWarning(allUnresolved) : noSnippetWarning(allUnresolved));

  if (!printed) {
    return joinWarnings(warnings);
  }
  const code = format.print(snippet);
  return {
    snippet: code,
    template: elementTemplate(code, snippet, args, customRender, { declaration, argTypes, format }),
    ...joinWarnings(warnings),
  };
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
  for (const key of new Set([...Object.keys(args), ...Object.keys(argTypes ?? {})])) {
    const binding = classifyArg(key, kinds.get(key) === 'function', argTypes ?? {}, declaration);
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
  return marks.toTemplate(format.print(template, marks, guarded));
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
const dropsObject = (key: string, node: Node, value: ArgValue): boolean =>
  parseArgKey(key)?.category === 'attributes' &&
  (value.kind === 'value' ? isObjectValue(value.value) : isObjectLiteral(node));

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
  key: string,
  value: unknown
): boolean => attributeBinding(key, value, trueDefault(binding)) === 'property';

const trueDefault = (binding: Extract<ArgBinding, { kind: 'attribute' }>): boolean =>
  binding.viaField === true && binding.defaultValue === 'true';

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

// `omitted` where the format cannot print the code, `typed` where its `<script>` cannot run it,
// `unresolved` where no format can.
const addExpression = (
  snippet: ElementSnippet,
  binding: Exclude<ArgBinding, { kind: 'listener' | 'property' | 'method' | 'unknown' }>,
  key: string,
  node: Node,
  argType: StrictArgTypes[string] | undefined,
  format: SnippetFormat,
  scriptable: boolean
): 'added' | 'omitted' | 'typed' | 'unresolved' => {
  const code = codeText(node);
  switch (binding.kind) {
    case 'attribute': {
      // Storybook's render sets an object as the property of the arg's name, which an `-attr` key
      // never reaches.
      const property =
        parseArgKey(key)?.category !== 'attributes' &&
        (binding.viaField || OBJECT_TYPES.has(argType?.type?.name ?? '') || isObjectLiteral(node));
      if (!property && !format.printsMarkupCode) {
        return 'omitted';
      }
      if (property && !scriptable) {
        return 'typed';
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
      if (!format.printsMarkupCode) {
        return 'omitted';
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

const joinWarnings = (parts: (string | undefined)[]): { warning?: string } => {
  const warning = [...new Set(parts.filter((part) => part !== undefined))].join('\n');
  return warning === '' ? {} : { warning };
};
