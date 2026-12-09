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
} from 'storybook/internal/csf-tools';
import type {
  StoryDoc,
  StoryDocsPayload,
  StoryDocsProviderInput,
  StrictArgTypes,
} from 'storybook/internal/types';
import { createHoleMarks, printValue, withHoleSpace } from 'storybook/internal/docs-tools';

import { resolve } from 'node:path';

import type { WebComponentsDocgenPayload } from '../component-docgen/build-docgen.ts';
import { IDENTIFIER } from '../component-docgen/api-description.ts';
import type { ManifestDeclaration } from '../component-docgen/manifest/types.ts';
import {
  parseStoryFile,
  resolveStoryComponent,
} from '../component-docgen/resolve-component/resolve-component.ts';
import type { HtmlHolePlace, HtmlSnippetTemplate } from '../../snippet-holes.ts';
import { type ArgValue, evaluateArgValue } from './arg-values.ts';
import { classifyArg, type ArgBinding } from './classify-args.ts';
import { parseArgKey } from '../../arg-keys.ts';
import type { ElementSnippet } from './print-element.ts';
import { printLitSnippet } from './print-element.ts';
import { renderSnippet } from './render-snippet.ts';

export interface BuildStoryDocsContext {
  getDocgenPayload: (componentId: string) => Promise<WebComponentsDocgenPayload | undefined>;
  resolvePath?: (importPath: string) => string;
}

interface StoryDocDeps {
  csf: CsfFile;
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

const NO_COMPONENT_WARNING = 'No static snippet: `meta.component` is not set.';
// Storybook's render sets these as a property, never as an attribute.
const OBJECT_TYPES = new Set(['array', 'object']);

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
    ? renderedSnippetFactory(csf, declaration, docgenPayload, storyFilePath)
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
  storyFilePath: string
): ((exportName: string) => SnippetResult) => {
  const references = storyReferences(storyFilePath);
  const deps: StoryDocDeps = {
    csf,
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

  const args = argsSnippet(
    resolved.args,
    deps.declaration,
    deps.docgenPayload.argTypes ?? {},
    deps.tag,
    resolved,
    render.kind !== 'missing'
  );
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
  args: Record<string, Node>,
  declaration: ManifestDeclaration,
  argTypes: WebComponentsDocgenPayload['argTypes'],
  tag: string,
  resolved: Pick<ResolvedStoryArgs, 'unresolved' | 'unresolvedByArg'>,
  customRender: boolean
): SnippetResult => {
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
  // Their code is printed, so nothing in it is unresolved.
  const printedCode = new Set<string>();

  for (const [key, node] of Object.entries(args)) {
    const value = evaluateArgValue(node);
    if (value.kind === 'unset') {
      continue;
    }
    const binding = classifyArg(key, value.kind === 'function', argTypes ?? {}, declaration);
    switch (binding.kind) {
      case 'listener':
      case 'unknown': {
        // Storybook's render listens with a function given to an `-event` key, and sets any
        // other key as a property.
        const event = parseArgKey(key);
        if (event?.category === 'events') {
          if (value.kind !== 'value') {
            snippet.listeners.push({ event: event.name, handler: codeText(node), tag });
            printedCode.add(key);
          }
        } else if (bindsAsProperty(key)) {
          snippet.properties.push({ name: key, expression: argCode(node, value), arg: key });
          printedCode.add(key);
        } else {
          (binding.kind === 'listener' ? unbound : unknown).push(key);
        }
        break;
      }
      case 'property':
        snippet.properties.push({ name: binding.name, expression: argCode(node, value), arg: key });
        printedCode.add(key);
        break;
      case 'method':
        break;
      case 'attribute':
      case 'cssProperty':
      case 'slot':
      case 'cssPart':
      case 'cssState':
        if (binding.kind === 'attribute' && isObject(value)) {
          // Storybook's render sets an object as a property, never as an attribute.
          snippet.properties.push({ name: key, expression: argCode(node, value), arg: key });
        } else if (value.kind === 'value') {
          addBoundValue(snippet, binding, key, value.value, tag);
        } else if (
          value.kind === 'unresolved' &&
          addExpression(snippet, binding, key, codeText(node), argTypes?.[key])
        ) {
          printedCode.add(key);
        } else if (value.kind === 'unresolved') {
          unresolved.push(value.source);
        }
        break;
      default: {
        const exhaustive: never = binding;
        return exhaustive;
      }
    }
  }

  const warnings = [
    incompleteList(unbound, 'functions a Lit template cannot bind'),
    incompleteList(unknown, `args not declared by \`${tag}\``),
    incompleteList(falseDefaultAttributes(snippet), 'false values an attribute cannot express'),
  ];
  const allUnresolved = [
    ...withoutArgs(resolved.unresolved, resolved.unresolvedByArg, printedCode),
    ...unresolved,
  ];
  const printed = hasSnippetContent(snippet) || allUnresolved.length === 0;
  warnings.push(printed ? unresolvedWarning(allUnresolved) : noSnippetWarning(allUnresolved));

  if (!printed) {
    return joinWarnings(warnings);
  }
  const code = printLitSnippet(snippet);
  return {
    snippet: code,
    template: elementTemplate(code, snippet, args, argTypes, declaration, customRender),
    ...joinWarnings(warnings),
  };
};

// An arg the template cannot follow gets a `guard` hole: one an unreadable custom render reads, or
// an undeclared category key Storybook's render binds. Marks avoid every character of `code`.
const elementTemplate = (
  code: string,
  snippet: ElementSnippet,
  args: Record<string, Node>,
  argTypes: WebComponentsDocgenPayload['argTypes'],
  declaration: ManifestDeclaration,
  customRender: boolean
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
        // The snippet prints the value of an arg the story sets to a value.
        if (kinds.get(key) !== 'value') {
          addBoundValue(template, binding, key, undefined, snippet.tag, true);
        }
        break;
      case 'property':
      case 'unknown':
        if (customRender) {
          guarded.push(key);
        } else if (binding.kind === 'unknown' && !bindsAsProperty(key)) {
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
  const guards = guarded.map((arg) => marks.mark({ kind: 'guard', arg }, '')).join('');
  return marks.toTemplate(guards + printLitSnippet(template, marks));
};

// The code of an arg the snippet binds as a Lit expression: its value, or its source as written.
// Storybook's render skips a `null` or `undefined` arg, so the snippet binds none.
const argCode = (node: Node, value: ArgValue): string | undefined =>
  value.kind === 'value'
    ? value.value === null
      ? undefined
      : printValue(value.value, '', { quote: "'" })
    : codeText(node);

const isObject = (value: ArgValue): boolean =>
  value.kind === 'value' && typeof value.value === 'object' && value.value !== null;

// Every category key holds a `-`, so none passes.
const bindsAsProperty = (key: string): boolean => IDENTIFIER.test(key);

// `unresolved` without one entry of each that an arg in `args` adds.
const withoutArgs = (
  unresolved: readonly string[],
  byArg: Record<string, string[]>,
  args: Set<string>
): string[] => {
  const left = [...unresolved];
  for (const source of [...args].flatMap((arg) => byArg[arg] ?? [])) {
    const index = left.indexOf(source);
    if (index !== -1) {
      left.splice(index, 1);
    }
  }
  return left;
};

// `false` where an expression cannot go.
const addExpression = (
  snippet: ElementSnippet,
  binding: Exclude<ArgBinding, { kind: 'listener' | 'property' | 'method' | 'unknown' }>,
  key: string,
  code: string,
  argType: StrictArgTypes[string] | undefined
): boolean => {
  switch (binding.kind) {
    case 'attribute':
      upsertByName(snippet.attributes, {
        name: binding.name,
        value: undefined,
        expression: code,
        expressionName:
          binding.viaField || OBJECT_TYPES.has(argType?.type?.name ?? '')
            ? `.${key}`
            : argType?.type?.name === 'boolean'
              ? `?${binding.name}`
              : binding.name,
        viaField: binding.viaField,
        defaultValue: binding.defaultValue,
        source: key,
        arg: key,
      });
      return true;
    case 'slot':
      upsertByName(snippet.slots, {
        name: binding.name,
        html: undefined,
        expression: code,
        arg: key,
      });
      return true;
    default:
      return false;
  }
};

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
  const upsert = unset ? addIfAbsent : upsertByName;
  switch (binding.kind) {
    case 'attribute':
      upsert(snippet.attributes, {
        name: binding.name,
        value,
        viaField: binding.viaField,
        defaultValue: binding.defaultValue,
        source,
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

const falseDefaultAttributes = (snippet: ElementSnippet): string[] =>
  snippet.attributes
    .filter(({ value, defaultValue }) => value === false && defaultValue === 'true')
    .map(({ source, name }) => source ?? name);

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
