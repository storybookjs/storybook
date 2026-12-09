import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import {
  STORY_FILE_TEST_REGEXP,
  getComponentIdFromEntry,
  getStoryImportPathFromEntry,
  withFormattedCode,
} from 'storybook/internal/common';
import { getService } from 'storybook/internal/core-server';
import { storyNameFromExport } from 'storybook/internal/csf/csf-utils';
import {
  type ESTree as E,
  type ESTreeNode as Node,
  type ImportBinding,
  type RenderFunction,
  type StoryArgsResolver,
  type StoryReferenceResolver,
  buildImportStatements,
  collectImportBindings,
  createStoryArgsResolver,
  createStoryReferenceResolver,
  extractStoryJSDocInfo,
  jsDocTagsForNode,
  staticKey,
  loadCsf,
  metaObject,
  noSnippetWarning,
  normalizeStoryDeclaration,
  propertyValue,
  resolveComponentImport,
  resolveEffectiveRender,
  resolveReturnedObjectExpression,
  returnedExpression,
  unresolvedWarning,
  unwrapExpression,
} from 'storybook/internal/csf-tools';
import {
  type HoleMarks,
  type SnippetTemplate,
  createHoleMarks,
  stripHoles,
  withHoleSpace,
} from 'storybook/internal/docs-tools';
import type {
  PrintedStoryDoc,
  StoryDocsPayload,
  StoryDocsProviderInput,
} from 'storybook/internal/types';
import type { DocgenPayload, DocgenService } from 'storybook/open-service';

import {
  classifyArgs,
  type ClassifyArgsResult,
  type VueDocgenArgInfo,
} from './classify-args/classify-args.ts';
import type { ForwardableSetup } from './transform-template/forward-setup.ts';
import { printH } from './print-h/print-h.ts';
import { createRenderContext } from '../shared/render-primitives.ts';
import type { VueHolePlace } from '../../snippet-values.ts';
import {
  readTemplateRenderConfig,
  transformTemplate,
  type TemplateRenderConfig,
} from './transform-template/transform-template.ts';

export interface BuildStoryDocsContext {
  /** Resolve a CSF import path to an absolute file path. Defaults to `process.cwd()` join. */
  resolvePath?: (importPath: string) => string;
  /** Reads docgen for the component id. Defaults to the registered core/docgen service. */
  readDocgen?: (id: string) => Promise<DocgenPayload | undefined>;
  /** How args follow a reference out of the story file. Defaults to resolving against disk. */
  references?: StoryReferenceResolver;
}

interface StorySnippetContext {
  /** The meta's component, which a story that draws only its own template does without. */
  componentName: string | undefined;
  componentImportStatement: string | undefined;
  docgenArgInfo: VueDocgenArgInfo;
}

interface StoryDocsContext {
  /** Present only when the component identifier and docgen data can synthesize snippets. */
  snippet: StorySnippetContext | undefined;
  importBindings: Map<string, ImportBinding>;
  /** Resolves each story's args, following a spread or a name out of the story file. */
  resolver: StoryArgsResolver;
  /** Story file source, for forwarding setup statements verbatim. */
  source: string;
}

// Vue's single-file-component format is tried ahead of the JS/TS extensions, matching how a story
// file resolves an import of a `.vue` module.
const openStoryReferences = createStoryReferenceResolver({ extensions: ['.vue'] });

const RENDER_UNRESOLVED_WARNING =
  'No static snippet: the `render` function could not be resolved statically.';
const SLOT_UNRESOLVED_WARNING =
  'No static snippet: a slot function could not be resolved statically.';
const IMPORT_UNRESOLVED_WARNING =
  "No static snippet: the component's import could not be resolved statically.";
const NO_COMPONENT_WARNING =
  'No static snippet: the meta names no `component` for the story to draw.';
const TEMPLATE_UNRESOLVED_WARNING =
  'No static snippet: the story template could not be resolved statically.';
const UNRENDERED_WARNINGS: Record<Exclude<StaticStoryRenderer, { kind: 'bail' }>['kind'], string> =
  {
    h: RENDER_UNRESOLVED_WARNING,
    sfc: SLOT_UNRESOLVED_WARNING,
    template: TEMPLATE_UNRESOLVED_WARNING,
  };

type ParsedCsf = ReturnType<ReturnType<typeof loadCsf>['parse']>;
type ExtractStoriesResult = { stories: Record<string, PrintedStoryDoc> };
type StaticStoryRenderer =
  | { kind: 'bail'; warning: string }
  | { kind: 'h'; argsParam?: string; expression: E.Expression }
  | { kind: 'sfc' }
  | {
      kind: 'template';
      componentImports: TemplateRenderConfig['componentImports'];
      template: string;
      setup?: ForwardableSetup;
      incomplete?: string;
    };
type StorySnippetResult = Pick<Required<PrintedStoryDoc>, 'snippet' | 'markupRange'>;
type StaticStoryArgs = {
  classified: ClassifyArgsResult;
  /** Source text of everything reading the args statically could not account for. */
  unresolved: string[];
};

/**
 * Builds Vue story-docs metadata without snippets so runtime source fallback remains authoritative.
 */
export async function buildStoryDocsPayload(
  input: StoryDocsProviderInput,
  context: BuildStoryDocsContext = {}
): Promise<StoryDocsPayload<PrintedStoryDoc> | undefined> {
  const storyFilePath = getStoryImportPathFromEntry(input.entry);
  if (!storyFilePath || !STORY_FILE_TEST_REGEXP.test(storyFilePath)) {
    return undefined;
  }

  const resolvePath =
    context.resolvePath ??
    ((importPath: string): string =>
      isAbsolute(importPath) ? importPath : join(process.cwd(), importPath));
  const storyPath = resolvePath(storyFilePath);

  let storyFile: string;
  try {
    storyFile = await readFile(storyPath, 'utf8');
  } catch {
    return undefined;
  }

  let csf: ParsedCsf;
  try {
    csf = loadCsf(storyFile, { makeTitle: () => input.entry.title, fileName: storyPath }).parse();
  } catch {
    return undefined;
  }

  const meta = metaObject(csf);
  const id = getComponentIdFromEntry(input.entry);
  let docgenPayload: DocgenPayload | undefined;
  try {
    docgenPayload = await (context.readDocgen ?? readStoredDocgen)(id);
  } catch {
    // Docgen is optional here: without it the payload is still built, just without snippets.
  }
  const componentName = resolveMetaComponentIdentifier(meta);
  const importBindings = collectImportBindings(csf.program);
  const importStatement = createImportStatement(
    componentName,
    importBindings,
    jsDocTagsForNode(meta, csf.editor),
    docgenPayload
  );
  const docgenArgInfo =
    docgenPayload && !docgenPayload.error ? vueDocgenArgInfo(docgenPayload) : undefined;
  // A meta without a component has no props to read the args by: a story then shows its own
  // template, and one drawn by the default render has nothing to show.
  const snippet =
    componentName && docgenArgInfo
      ? { componentName, componentImportStatement: importStatement, docgenArgInfo }
      : propertyValue(meta, 'component') === undefined
        ? { componentName, componentImportStatement: undefined, docgenArgInfo: NO_ARG_INFO }
        : undefined;
  const extracted = extractStories(csf, {
    snippet,
    importBindings,
    resolver: createStoryArgsResolver(csf, {
      filePath: storyPath,
      ...(context.references ?? openStoryReferences()),
    }),
    source: csf._code,
  });

  // The code of a story is what stands inside the `<template>` of its snippet.
  const stories = await Promise.all(
    Object.entries(extracted.stories).map(
      async ([storyId, doc]) =>
        [storyId, doc.markupRange ? await withFormattedCode(doc, storyPath, 'vue') : doc] as const
    )
  );
  return {
    id,
    name: componentName ?? docgenPayload?.name ?? fallbackTitle(input.entry.title),
    path: storyFilePath,
    stories: Object.fromEntries(stories),
  };
}

const NO_ARG_INFO: VueDocgenArgInfo = { props: new Set(), slots: new Set(), events: new Set() };

/** Last title segment matches the fallback used by the existing docgen payload builder. */
function fallbackTitle(title: string): string {
  return title.split('/').at(-1)!.replace(/\s+/g, '');
}

/**
 * Name of the identifier assigned to the meta `component` property, used as payload name,
 * import-binding lookup key, and snippet tag so all three stay coherent.
 *
 * @example `component: MyButton` → `'MyButton'`; `component: UI.Button` → `undefined`
 */
function resolveMetaComponentIdentifier(meta: E.ObjectExpression | undefined): string | undefined {
  const value = propertyValue(meta, 'component');
  return value?.type === 'Identifier' ? value.name : undefined;
}

/**
 * Reconstructs the component's import statement from the story file's import bindings, redirected
 * to the source an `@import` tag declares when the story or the component carries one.
 *
 * The CSF `meta` docblock is the supported place to write it, because component-level tags do not
 * survive every docgen backend. A component tag still wins over nothing when one does come through.
 *
 * @example `@import import { Button } from 'my-ds'` above `const meta` for `MyButton` →
 * `import { Button as MyButton } from 'my-ds';`
 */
function createImportStatement(
  componentName: string | undefined,
  importBindings: Map<string, ImportBinding>,
  metaJsDocTags: Record<string, string[]>,
  docgenPayload: DocgenPayload | undefined
): string | undefined {
  if (!componentName) {
    return undefined;
  }

  // The override supplies the source and specifier kind, but the local name has to stay the one the
  // snippet renders, so the statement and the snippet keep referring to the same identifier.
  const ref = resolveComponentImport(componentName, importBindings);
  const importOverride = metaJsDocTags.import?.[0] ?? docgenPayload?.jsDocTags.import?.[0];
  return buildImportStatements({ refs: [{ ...ref, importOverride }] }).join('\n') || undefined;
}

/**
 * Stored docgen for the component, extracted on demand only when nothing is stored yet.
 */
async function readStoredDocgen(id: string): Promise<DocgenPayload | undefined> {
  const docgen = getService<DocgenService>('core/docgen', { internal: true });
  return docgen.queries.docgen.get({ id }) ?? docgen.queries.docgen.loaded({ id });
}

/**
 * Collects the slot and event names from renderer-converted argTypes.
 */
function vueDocgenArgInfo(payload: DocgenPayload): VueDocgenArgInfo {
  const props = new Set<string>();
  const slots = new Set<string>();
  const events = new Set<string>();

  for (const [name, argType] of Object.entries(payload.argTypes ?? {})) {
    const category = argType.table?.category;
    if (category === 'slots') {
      slots.add(name);
    } else if (category === 'events') {
      events.add(name);
    } else {
      props.add(name);
    }
  }

  return { props, slots, events };
}

/**
 * Maps every CSF story export to its PrintedStoryDoc, enriched with a snippet or error where
 * possible.
 */
function extractStories(csf: ParsedCsf, options: StoryDocsContext): ExtractStoriesResult {
  const stories = Object.fromEntries(
    Object.entries(csf._stories).map(([storyExport, story]): [string, PrintedStoryDoc] => {
      const { description, summary } = extractStoryJSDocInfo(
        csf._storyStatements[storyExport],
        csf.editor
      );
      const storyDoc: PrintedStoryDoc = {
        id: story.id,
        name: story.name ?? storyNameFromExport(storyExport),
        description,
        summary,
      };
      const enriched = enrichStoryDoc(csf, storyExport, storyDoc, options);
      return [story.id, enriched];
    })
  );

  return { stories };
}

/**
 * Attaches a synthesized snippet to a story doc, or a standalone `warning` saying why none could
 * be produced.
 *
 * The runtime source decorator still renders an exact snippet in the browser, but payload
 * consumers that never run the story (manifests, agents) would otherwise see nothing at all, so
 * every statically unresolvable story names what could not be read instead of staying silent.
 * Only stories outside the provider's scope (CSF2 function stories, unreadable declarations,
 * missing docgen) stay unmarked.
 */
function enrichStoryDoc(
  csf: ParsedCsf,
  storyExport: string,
  storyDoc: PrintedStoryDoc,
  options: StoryDocsContext
): PrintedStoryDoc {
  const plain = storyDoc;
  const withWarning = (warning: string | undefined): PrintedStoryDoc =>
    warning ? { ...storyDoc, warning } : plain;

  if (!options.snippet) {
    return plain;
  }
  const { componentName, componentImportStatement, docgenArgInfo } = options.snippet;

  let normalized;
  try {
    normalized = normalizeStoryDeclaration(csf._storyExports[storyExport], csf.editor);
  } catch {
    return plain;
  }

  if (normalized.type === 'fn') {
    return plain;
  }

  const effectiveRender = resolveEffectiveRender(csf, storyExport, options.resolver.ctx);
  const renderer =
    effectiveRender.kind === 'resolved'
      ? staticRendererForRenderFunction(effectiveRender.node, options)
      : effectiveRender.kind === 'missing'
        ? { kind: 'sfc' as const }
        : undefined;
  if (!renderer) {
    return withWarning(RENDER_UNRESOLVED_WARNING);
  }
  if (renderer.kind === 'bail') {
    return withWarning(renderer.warning);
  }

  if (renderer.kind === 'sfc' && !componentName) {
    return withWarning(NO_COMPONENT_WARNING);
  }
  // The SFC renderer needs the component's import statement; without one, the bail below would
  // otherwise blame a slot that was never involved.
  if (renderer.kind === 'sfc' && !componentImportStatement) {
    return withWarning(IMPORT_UNRESOLVED_WARNING);
  }

  const resolved = resolveStaticStoryArgs(storyExport, docgenArgInfo, options);
  const { classified } = resolved;
  const { args, unresolved: classifyUnresolved } = classified;
  const unresolved = [...classifyUnresolved, ...resolved.unresolved];

  // A snippet showing none of the args the story actually sets would be a worse example than the
  // runtime one, so no snippet is emitted and the warning names everything that was dropped.
  if (args.length === 0 && unresolved.length > 0) {
    return withWarning(noSnippetWarning(unresolved));
  }

  // The snippet, and its template: the same print with each place an arg prints marked as a hole.
  const print = (marks?: HoleMarks<VueHolePlace>) =>
    renderStaticStorySnippet(renderer, classified, componentName, docgenArgInfo, options, marks);
  const rendered = print();
  if (!rendered) {
    return withWarning(UNRENDERED_WARNINGS[renderer.kind]);
  }
  // The snippet holds every character the marked print does but the marks, so no code it prints
  // is read as a mark.
  const marks = createHoleMarks<VueHolePlace>([rendered.snippet]);
  const printed = print(marks)?.snippet;
  const holes = printed === undefined ? undefined : marks.toTemplate(printed);

  return {
    ...storyDoc,
    snippet: rendered.snippet,
    markupRange: rendered.markupRange,
    // An attribute a control clears leaves no gap.
    ...(holes && {
      template: withHoleSpace(laidOut(holes), (hole) => hole.kind === 'attr'),
    }),
    ...withWarnings(
      unresolved.length > 0 ? unresolvedWarning(unresolved) : undefined,
      renderer.kind === 'template' ? renderer.incomplete : undefined
    ),
  };
}

const withWarnings = (...warnings: (string | undefined)[]) => {
  const warning = warnings.filter(Boolean).join(' ');
  return warning ? { warning } : {};
};

// The template with each hole laid out on its line. A hole that prints nothing on a line of its
// own, which the snippet leaves blank, takes that line's indent as its `space`, and a `slots` hole
// indents the children it prints as its line, or past it where it opens a tag.
function laidOut(template: SnippetTemplate<VueHolePlace>): SnippetTemplate<VueHolePlace> {
  const result: SnippetTemplate<VueHolePlace> = [];
  for (const [index, segment] of template.entries()) {
    const previous = result.at(-1);
    const next = template[index + 1];
    if (typeof segment === 'string') {
      result.push(segment);
    } else if (segment.kind === 'slots') {
      const line = /[^\n]*$/.exec(stripHoles(result))![0];
      result.push({ ...segment, indent: /^\s*/.exec(line)![0] + (segment.tag ? '  ' : '') });
    } else if (segment.kind === 'props' && segment.separator.startsWith('\n')) {
      const line = /[^\n]*$/.exec(stripHoles(result))![0];
      const separator = `\n${/^\s*/.exec(line)![0]}`;
      result.push({ ...segment, separator, space: separator });
    } else if (
      typeof previous === 'string' &&
      /\n[ \t]+$/.test(previous) &&
      segment.text === '' &&
      segment.space === undefined &&
      (next === undefined || (typeof next === 'string' && next.startsWith('\n')))
    ) {
      const space = /[ \t]+$/.exec(previous)![0];
      result[result.length - 1] = previous.slice(0, -space.length);
      result.push({ ...segment, space });
    } else {
      result.push(segment);
    }
  }
  return result;
}

function staticRendererForRenderFunction(
  renderFunction: RenderFunction,
  options: StoryDocsContext
): StaticStoryRenderer | undefined {
  const returned = resolveReturnedObjectExpression(
    renderFunction,
    options.resolver.ctx.editor.program
  );
  const madeObject = returned ? undefined : objectReturnedLast(renderFunction);
  const renderObject = returned ?? madeObject;
  if (renderObject) {
    const resolution = readTemplateRenderConfig(renderObject, options.importBindings, {
      argsParam: argsParameterName(renderFunction),
      componentImportStatement: options.snippet?.componentImportStatement,
      componentName: options.snippet?.componentName,
      source: options.source,
      madeInRender: madeObject !== undefined,
    });
    if (resolution.kind === 'bail') {
      return { kind: 'bail', warning: resolution.warning };
    }
    if (resolution.kind === 'config') {
      return { kind: 'template', ...resolution.config };
    }

    const setupExpression = setupReturnedRenderExpression(renderObject);
    if (setupExpression) {
      return {
        argsParam: argsParameterName(renderFunction),
        expression: setupExpression,
        kind: 'h',
      };
    }
  }

  const hExpression = returnedExpression(renderFunction);
  return hExpression
    ? {
        argsParam: argsParameterName(renderFunction),
        expression: hExpression,
        kind: 'h',
      }
    : undefined;
}

function resolveStaticStoryArgs(
  storyExport: string,
  docgenArgInfo: VueDocgenArgInfo,
  options: StoryDocsContext
): StaticStoryArgs {
  // A name another module owns stays as written, for the classifier to report.
  const resolved = options.resolver.resolve(storyExport);
  return {
    classified: classifyArgs(resolved.args, docgenArgInfo),
    unresolved: resolved.unresolved,
  };
}

function renderStaticStorySnippet(
  renderer: Exclude<StaticStoryRenderer, { kind: 'bail' }>,
  classified: ClassifyArgsResult,
  componentName: string | undefined,
  docgenArgInfo: VueDocgenArgInfo,
  options: StoryDocsContext,
  marks: HoleMarks<VueHolePlace> | undefined
): StorySnippetResult | undefined {
  const componentImportStatement = options.snippet?.componentImportStatement;
  const { args } = classified;
  const ctx = createRenderContext(marks);
  const slots = docgenArgInfo.slots;

  // A story without a render function shows the component receiving the args directly.
  if (renderer.kind === 'sfc') {
    return componentName && componentImportStatement
      ? transformTemplate({
          args,
          componentImports: new Map([[componentName, componentImportStatement]]),
          componentName,
          ctx,
          importBindings: options.importBindings,
          argsStory: true,
          slots,
          template: `<${componentName} v-bind="args" />`,
          unsetArgs: classified.unset,
        })
      : undefined;
  }

  if (renderer.kind === 'template') {
    return transformTemplate({
      args,
      componentImports: renderer.componentImports,
      componentName,
      ctx,
      importBindings: options.importBindings,
      setup: renderer.setup,
      slots,
      template: renderer.template,
      unsetArgs: classified.unset,
    });
  }

  const printed = printH({
    argsParam: renderer.argsParam,
    componentImportStatement,
    componentName,
    ctx,
    docgen: docgenArgInfo,
    importBindings: options.importBindings,
    node: renderer.expression,
  });
  if (!printed) {
    return undefined;
  }

  return transformTemplate({
    args,
    componentImports: printed.componentImports,
    componentName,
    ctx,
    importBindings: options.importBindings,
    slots,
    template: printed.template,
    unsetArgs: classified.unset,
  });
}

/**
 * The `h()` tree a render object's `setup` returns through its render closure, when nothing else
 * on the object can change what the story renders.
 *
 * @example `render: (args) => ({ setup: () => () => h(C, { label: args.label }) })` -> the `h(...)` call
 */
function setupReturnedRenderExpression(renderObject: E.ObjectExpression): E.Expression | undefined {
  const supported = renderObject.properties.every((property) => {
    if (property.type === 'SpreadElement') {
      return false;
    }
    const key = staticKey(property);
    return key === 'setup' || key === 'components' || key === 'inheritAttrs';
  });
  if (!supported) {
    return undefined;
  }

  const setup = renderObject.properties.find(
    (property): property is E.ObjectProperty =>
      property.type === 'Property' && staticKey(property) === 'setup'
  );
  const setupFn = setup && unwrapExpression(setup.value);
  if (!setupFn || !isFunction(setupFn)) {
    return undefined;
  }

  const renderClosure = returnedExpression(setupFn);
  const closure = renderClosure && unwrapExpression(renderClosure);
  // A render closure with parameters would receive values the snippet cannot reproduce.
  if (!closure || !isFunction(closure) || closure.params.length > 0) {
    return undefined;
  }

  return returnedExpression(closure);
}

// The render object a render returns at the end of a body that first runs statements of its own,
// as one that makes the components its template uses: `const [Define, Use] = make(); return { … }`.
function objectReturnedLast(renderFunction: RenderFunction): E.ObjectExpression | undefined {
  const body = renderFunction.body;
  if (body?.type !== 'BlockStatement') {
    return undefined;
  }
  // Only what cannot return comes first: a statement that branches could return another object.
  const statements = body.body.slice(0, -1);
  const cannotReturn = new Set([
    'VariableDeclaration',
    'FunctionDeclaration',
    'ClassDeclaration',
    'ExpressionStatement',
  ]);
  const last = body.body.at(-1);
  const returned =
    last?.type === 'ReturnStatement' && last.argument && unwrapExpression(last.argument);
  return returned &&
    returned.type === 'ObjectExpression' &&
    statements.every((statement) => cannotReturn.has(statement.type))
    ? returned
    : undefined;
}

function isFunction(node: Node): node is RenderFunction {
  return (
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'FunctionExpression' ||
    node.type === 'FunctionDeclaration'
  );
}

function argsParameterName(renderFunction: RenderFunction): string | undefined {
  const [parameter] = renderFunction.params;
  return parameter?.type === 'Identifier' ? parameter.name : undefined;
}
