import {
  type CsfFile,
  type ESTree as E,
  type ESTreeNode as Node,
  type FunctionNode,
  type ImportRef,
  type RenderResolution,
  type StoryArgsResolver,
  textOf,
  collectImportBindings,
  createStoryArgsResolver,
  detachedTextOf,
  isCanonicalCsf2BindCall,
  isStringLiteral,
  lineIndent,
  metaObject,
  normalizeStoryDeclaration,
  parseModule,
  reindent,
  resolveRenderFunction,
  storyShapeError,
  walk,
} from 'storybook/internal/csf-tools';
import {
  type OpeningTag,
  SNIPPET_INDENT,
  type TagAttribute,
  type SnippetTemplate,
  createHoleMarks,
  fitsOnLine,
  layOutWrittenTag,
  printOpeningTag,
  stripHoles,
  withHoleSpace,
} from 'storybook/internal/docs-tools';
import { readMarkup } from 'storybook/open-service';

import {
  type JsxValue,
  type Mark,
  type ReactHolePlace,
  printAttribute,
  printAttributes,
  printChildren,
} from '../snippet-values.ts';
import type { MarkupRange } from 'storybook/internal/types';

import { invariant } from './utils.ts';

function renderFunctionOf(resolution: RenderResolution) {
  if (resolution.kind === 'resolved') {
    return resolution.node;
  }
  return resolution.kind === 'unresolved' ? resolution.shadowedRender : undefined;
}

/** A story's snippet, and what showing it as a complete example still depends on. */
export interface CodeSnippet {
  /** Source of a `const` or `function` declaration named after the story. */
  snippet: string;
  // The snippet with each place an arg prints as a hole; see `StoryDoc`.
  template: SnippetTemplate<ReactHolePlace>;
  /** Imports the snippet needs beyond the component, from arg values that kept a name. */
  imports: ImportRef[];
  /** What a static pass could not read, in the source text it was written as. */
  unresolved: string[];
}

// The snippet is printed once, with each place an arg prints marked by a comment, which parses and
// reindents wherever the place stands. The marks become the template's holes, and the template
// without them is the snippet.
export function getCodeSnippet(
  csf: CsfFile,
  storyName: string,
  componentName?: string,
  resolver: StoryArgsResolver = createStoryArgsResolver(csf)
): CodeSnippet {
  const { args, imports, unresolved } = resolver.resolve(storyName);
  const importedBind = importedBoundStory(csf, storyName, args);
  // All code the snippet prints, so none of it is read as a mark.
  const sources = [csf.editor.code, ...Object.values(args).map(detachedTextOf)];
  const marks = createHoleMarks<ReactHolePlace>(sources, (mark) => `/*${mark}*/`);
  const marked = importedBind
    ? importedBind.print(marks.mark)
    : buildSnippet(csf, storyName, componentName, args, resolver, marks.mark, marks.unmark);
  const holes = marks.toTemplate(marked);
  invariant(holes, 'A place an arg prints was printed inside another.');
  const template = withHoleSpace(
    holes,
    // An attribute a control clears leaves no gap or empty line.
    (hole) => hole.kind === 'attr'
  );
  return {
    snippet: stripHoles(template),
    template,
    imports: importedBind ? [...imports, importedBind.importRef] : imports,
    unresolved,
  };
}

// Where a snippet of `getCodeSnippet` holds how the story is drawn: the JSX of a story whose
// function takes nothing and only returns it, or else its function. A `function` declaration with
// anything else in it is that as it stands, so it has no range.
export function markupRangeOf(snippet: string): MarkupRange | undefined {
  const { program, comments } = parseModule(snippet);
  const statement = program.body.length === 1 ? program.body[0] : undefined;
  const declared = statement?.type === 'FunctionDeclaration';
  const fn = declared
    ? statement
    : statement?.type === 'VariableDeclaration'
      ? statement.declarations[0]?.init
      : undefined;
  if (!fn) {
    return undefined;
  }
  const jsx = onlyJsxOf(fn, comments);
  if (jsx && readsByItself(snippet, jsx)) {
    return { start: jsx.start, end: jsx.end };
  }
  return declared ? undefined : { start: fn.start, end: fn.end };
}

// The JSX a function returns, when it takes nothing and does nothing else: the body of an arrow, or
// the one statement of a block. A comment in the function, outside the JSX, is something else to
// read.
function onlyJsxOf(fn: Node, comments: E.Comment[]) {
  if (
    (fn.type !== 'ArrowFunctionExpression' &&
      fn.type !== 'FunctionExpression' &&
      fn.type !== 'FunctionDeclaration') ||
    fn.params.length > 0 ||
    !fn.body
  ) {
    return undefined;
  }
  const { body } = fn;
  const returned =
    body.type === 'BlockStatement' &&
    body.body.length === 1 &&
    body.body[0].type === 'ReturnStatement'
      ? body.body[0].argument
      : body;
  if (!isJsx(returned)) {
    return undefined;
  }
  const commented = comments.some(
    (comment) =>
      fn.start <= comment.start &&
      comment.end <= fn.end &&
      (comment.end <= returned.start || returned.end <= comment.start)
  );
  return commented ? undefined : returned;
}

// Core takes the indent of the line the markup starts on off every line after it, and cannot tell
// a line of a string from a line of code. Where that changes a string, the JSX keeps its function.
function readsByItself(snippet: string, range: MarkupRange) {
  const markup = snippet.slice(range.start, range.end);
  return (
    readMarkup(markup, snippet, range) === reindent(markup, lineIndent(snippet, range.start), '')
  );
}

type Args = Record<string, Node>;

// The args a bound story is called with, one a line, each as its code.
const printArgsObject = (args: [string, string][]) =>
  args.length === 0
    ? '{}'
    : `{\n${args.map(([name, code]) => `    ${JSON.stringify(name)}: ${code}`).join(',\n')}\n}`;

interface Edit {
  start: number;
  end: number;
  text: string;
}

// `Story = helper.bind({})` with `helper` imported: the snippet calls the bound helper with the args.
function importedBoundStory(
  csf: CsfFile,
  storyName: string,
  args: Args
): { print: (mark: Mark) => string; importRef: ImportRef } | undefined {
  const declaration = csf._storyExports[storyName];
  if (declaration?.type !== 'VariableDeclarator' || !isCanonicalCsf2BindCall(declaration.init)) {
    return undefined;
  }
  const local = declaration.init.callee.object.name;
  const binding = collectImportBindings(csf.program).get(local);
  if (!binding) {
    return undefined;
  }

  const print = valuePrinter('    ');
  const bound = textOf(declaration.init);
  // Each value the story writes is a hole for its arg.
  const argsObject = (mark: Mark) =>
    printArgsObject(
      Object.entries(args).map(([key, value]) => [
        key,
        mark({ kind: 'value', arg: key }, print(value)),
      ])
    );
  return {
    print: (mark) => `const ${storyName} = () => ${bound}(${argsObject(mark)});`,
    importRef: {
      localImportName: local,
      importId: binding.importId,
      importName: binding.importName,
      ...(binding.importName === '*' ? { namespace: local } : {}),
    },
  };
}

function buildSnippet(
  csf: CsfFile,
  storyName: string,
  componentName: string | undefined,
  merged: Args,
  resolver: StoryArgsResolver,
  mark: Mark,
  measure: (code: string) => string
): string {
  const editor = csf.editor;
  const storyDeclaration = csf._storyExports[storyName];

  if (!storyDeclaration) {
    const message = 'Expected story to be a function or variable declaration';
    const statement = csf.program.body.find(
      (node) =>
        node.type === 'ExportNamedDeclaration' &&
        node.specifiers.some(
          (specifier) =>
            (specifier.exported.type === 'Identifier'
              ? specifier.exported.name
              : specifier.exported.value) === storyName
        )
    );
    throw statement ? storyShapeError(message, statement, editor) : message;
  }

  const normalizedStory = normalizeStoryDeclaration(storyDeclaration, editor);

  // Find a function (explicit story fn or render())
  let storyFn: FunctionNode | undefined =
    normalizedStory.type === 'fn' ? normalizedStory.node : undefined;

  const storyConfig = normalizedStory.type === 'config' ? normalizedStory.node : undefined;

  const metaRender = resolveRenderFunction(metaObject(csf), editor, resolver.ctx);
  const storyRender = resolveRenderFunction(storyConfig, editor, resolver.ctx);

  // Story render takes precedence. Only fall back to meta render when the story
  // has no render property at all — NOT when it has one that couldn't be resolved.
  // A render shadowed by a later spread is still the best static guess for this manifest,
  // which degrades to synthesis rather than suppressing snippets.
  if (!storyFn) {
    storyFn =
      renderFunctionOf(storyRender) ??
      (storyRender.kind === 'missing' ? renderFunctionOf(metaRender) : undefined);
  }

  if (storyFn) {
    return functionSnippet(
      editor.code,
      storyName,
      storyFn,
      isMethod(editor.parentOf(storyFn)),
      merged,
      mark,
      measure
    );
  }

  // No function: synthesize `<Component {...attrs}/>`
  invariant(componentName, 'Could not generate snippet without component name.');
  return synthesizedSnippet(storyName, componentName, merged, mark, measure);
}

// `<Component {...args} />` on the story's line while it fits, else in parentheses on lines of its
// own, as Prettier prints it.
function synthesizedSnippet(
  storyName: string,
  componentName: string,
  merged: Args,
  mark: Mark,
  measure: (code: string) => string
) {
  const declaration = `const ${storyName} = () => `;
  const contentIndent = `${SNIPPET_INDENT}${SNIPPET_INDENT}`;
  // Printed for the lines of the parentheses: on the story's line only what spans no line fits.
  const print = valuePrinter(contentIndent);
  const attributes = injectedAttributes(merged, new Set(), print, mark);
  const tag: OpeningTag = {
    open: `<${componentName}`,
    attributes: [
      ...attributes,
      (separator) =>
        addedAttributes(
          injectedNames(merged, new Set()),
          Boolean(merged.children),
          mark,
          separator
        ),
    ],
    close: merged.children ? '>' : '/>',
  };
  const closing = `</${componentName}>`;

  const content = merged.children ? childrenHole(merged.children, print, mark) : '';
  const inline = `${printOpeningTag(tag, { broken: false }).text}${merged.children ? `${content}${closing}` : ''}`;
  if (fitsOnLine(measure(`${declaration}${inline};`))) {
    return `${declaration}${inline};`;
  }
  // Inside the parentheses, content that is no element stays on the line of a tag with at most one
  // attribute while it fits there.
  if (
    merged.children &&
    !isJsx(merged.children) &&
    attributes.length <= 1 &&
    fitsOnLine(measure(`${SNIPPET_INDENT}${inline}`))
  ) {
    return `${declaration}(\n${SNIPPET_INDENT}${inline}\n);`;
  }
  const opening = printOpeningTag(tag, { indent: SNIPPET_INDENT, measure }).text;
  const line = `\n${contentIndent}`;
  const children = merged.children
    ? `${childrenHole(merged.children, print, mark, { written: line, space: line })}\n${SNIPPET_INDENT}${closing}`
    : '';
  return `${declaration}(\n${SNIPPET_INDENT}${opening}${children}\n);`;
}

const isMethod = (parent: Node | null) =>
  parent?.type === 'Property' && (parent.method || parent.kind !== 'init');

// The story function renamed to the story, with the args it reads inlined into its JSX.
function functionSnippet(
  code: string,
  storyName: string,
  fn: FunctionNode,
  method: boolean,
  merged: Args,
  mark: Mark,
  measure: (code: string) => string
): string {
  const asyncPrefix = fn.async ? 'async ' : '';
  const params = fn.params.length
    ? code.slice(fn.params[0].start, fn.params[fn.params.length - 1].end)
    : '';
  const edits: Edit[] = [];
  const bodyStart = fn.body?.start ?? fn.start;
  const layout: Layout = {
    measure,
    base: lineIndent(code, bodyStart),
    first: { start: bodyStart, prefix: `const ${storyName} = () => ` },
  };

  if (fn.type === 'ArrowFunctionExpression' && isJsx(fn.body)) {
    if (rewriteJsx(code, fn.body, merged, edits, mark, layout)) {
      const body = printRange(code, fn.body, edits);
      const kept = readsParams(params, `${asyncPrefix}() => (${body});`) ? params : '';
      return `const ${storyName} = ${asyncPrefix}(${kept}) => ${body};`;
    }
  } else if (fn.body?.type === 'BlockStatement') {
    let changed = false;
    for (const statement of fn.body.body) {
      if (statement.type === 'ReturnStatement' && isJsx(statement.argument)) {
        changed = rewriteJsx(code, statement.argument, merged, edits, mark, layout) || changed;
      }
    }
    if (changed) {
      const body = printRange(code, fn.body, edits);
      const head = `${asyncPrefix}function${fn.generator ? '*' : ''}`;
      const kept = readsParams(params, `${head} f() ${body}`) ? params : '';
      return fn.type === 'FunctionDeclaration'
        ? `${asyncPrefix}function${fn.generator ? '*' : ''} ${storyName}(${kept}) ${body}`
        : `const ${storyName} = ${asyncPrefix}(${kept}) => ${body};`;
    }
  }

  // The story as written, but for the reads of args it does not set, which are marked.
  if (fn.type === 'FunctionDeclaration' && fn.body) {
    return `${asyncPrefix}function${fn.generator ? '*' : ''} ${storyName}(${params}) ${printRange(code, fn.body, edits)}`;
  }
  if (method && fn.body) {
    return `const ${storyName} = ${asyncPrefix}(${params}) => ${printRange(code, fn.body, edits)};`;
  }
  return `const ${storyName} = ${printRange(code, fn, edits)};`;
}

const isJsx = (node: Node | null | undefined): node is E.JSXElement | E.JSXFragment =>
  node?.type === 'JSXElement' || node?.type === 'JSXFragment';

// Dedents continuation lines so the snippet does not carry the story file's nesting.
function printRange(code: string, range: { start: number; end: number }, edits: Edit[]): string {
  let text = '';
  let cursor = range.start;
  for (const edit of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) {
    text += code.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  text += code.slice(cursor, range.end);

  return reindent(text, lineIndent(code, range.start), '');
}

// The identifiers code reads or binds, but those that only name a property.
function identifiersOf(source: string): Set<string> {
  // A key or a member name names a property, not a variable.
  const named = new Set<Node>();
  const identifiers = new Set<string>();

  walk(parseModule(source).program, (current) => {
    if (current.type === 'MemberExpression' && !current.computed) {
      named.add(current.property);
    }
    if (current.type === 'Property' && !current.computed && !current.shorthand) {
      named.add(current.key);
    }
    if (current.type === 'Identifier' && !named.has(current)) {
      identifiers.add(current.name);
    }
  });

  return identifiers;
}

// Whether a function's body still reads a name its parameters bind, so the snippet has to keep
// declaring them: `args`, a name taken out of it, or the story's context.
const readsParams = (params: string, body: string) => {
  const bound = identifiersOf(`(${params}) => 0;`);
  return [...identifiersOf(body)].some((name) => bound.has(name));
};

type ValuePrinter = ((node: Node) => string) & { indent: string };

// Prints an arg value for a snippet line indented by `indent`.
const valuePrinter = (indent: string): ValuePrinter =>
  Object.assign((node: Node) => reindent(detachedTextOf(node), '', indent), { indent });

// An arg's node as the shared printers read it, its code printed by `print`.
const toJsxValue = (node: Node, print: ValuePrinter): JsxValue => {
  if (node.type === 'Literal' && typeof node.value === 'boolean') {
    return { kind: 'boolean', value: node.value };
  }
  if (isStringLiteral(node)) {
    return { kind: 'string', value: node.value, code: print(node) };
  }
  return { kind: isJsx(node) ? 'jsx' : 'code', code: print(node) };
};

// An arg's node as the value of an attribute. JSX over several lines stands on lines of its own
// between the braces, one level deeper, as Prettier prints it.
const toAttributeValue = (node: Node, print: ValuePrinter): JsxValue => {
  const value = toJsxValue(node, print);
  if (value.kind !== 'jsx' || !value.code.includes('\n')) {
    return value;
  }
  const inner = `${print.indent}${SNIPPET_INDENT}`;
  return { kind: 'code', code: `\n${inner}${valuePrinter(inner)(node)}\n${print.indent}` };
};

const toAttr = (key: string, value: Node, print: ValuePrinter) =>
  printAttribute(key, toAttributeValue(value, print));

// The args an element gets as attributes: every one it does not set by name, but `children`.
const injectedArgs = (merged: Args, existing: ReadonlySet<string>) =>
  Object.entries(merged).filter(([k, v]) => v != null && k !== 'children' && !existing.has(k));

const injectedNames = (merged: Args, existing: ReadonlySet<string>) =>
  injectedArgs(merged, existing).map(([k]) => k);

// Attributes for every arg not already set by name, with invalid names collected in a spread.
const injectedAttributes = (
  merged: Args,
  existing: ReadonlySet<string>,
  print: ValuePrinter,
  mark: Mark
) =>
  printAttributes(
    injectedArgs(merged, existing).map(([k, v]) => [k, toAttributeValue(v, print)]),
    mark
  );

// Where a spread passes the args a control sets, but those the element prints already: by name,
// or `children` where it has content.
const addedAttributes = (printed: string[], hasContent: boolean, mark: Mark, separator: string) =>
  mark(
    {
      kind: 'attrs',
      spread: true,
      except: hasContent ? [...printed, 'children'] : printed,
      separator,
    },
    '',
    separator
  );

// The `children` arg as content, in a hole for it.
// The `children` arg as content, in a hole for it. Content on a line of its own starts its hole
// with the line break, as `written`, and holds it as `space`, as the snippet prints it after the
// body's indent goes, so a control that clears the content leaves no empty line.
const childrenHole = (
  node: Node,
  print: ValuePrinter,
  mark: Mark,
  { written, space }: { written: string; space: string } = { written: '', space: '' }
) => mark({ kind: 'text', arg: 'children' }, `${written}${toJsxChildren(node, print)}`, space);

const toJsxChildren = (node: Node | null | undefined, print: ValuePrinter) =>
  node ? printChildren(toJsxValue(node, print)) : '';

// The attributes an `{...args}` spread prints, at `index` among the element's attributes, and the
// hole for those a control adds, given the whitespace before each.
interface SpreadPieces {
  index: number;
  attributes: (indent: string) => string[];
  added: (separator: string) => string;
}

// The edits of an opening tag the story writes on one line, with each attribute on a line of its own
// once the args its spread prints make the line too long; `broken` says where the tag then stands.
function layOutOpening(
  code: string,
  opening: E.JSXOpeningElement,
  spread: SpreadPieces,
  own: Edit[],
  { measure, base, first }: Layout
): { edits: Edit[]; broken?: { indent: string; closeStart: number } } {
  const close = opening.selfClosing ? '/>' : '>';
  const closeStart = opening.end - close.length;
  const nameEnd = (opening.typeArguments ?? opening.name).end;
  const indent = lineIndent(code, opening.start);
  const attributes = opening.attributes.flatMap((attribute, index): TagAttribute[] => {
    if (index === spread.index) {
      // Printed for a line of its own: on the tag's line only what spans no line fits.
      return [
        ...spread.attributes(`${indent}${SNIPPET_INDENT}`),
        (separator) =>
          spread.added(
            separator.startsWith('\n')
              ? `\n${indent.slice(base.length)}${SNIPPET_INDENT}`
              : separator
          ),
      ];
    }
    const removed = own.some(
      (edit) => edit.text === '' && edit.start < attribute.start && edit.end >= attribute.end
    );
    const text = own
      .filter((edit) => edit.start >= attribute.start && edit.end <= attribute.end)
      .sort((a, b) => b.start - a.start)
      .reduce(
        (printed, edit) =>
          printed.slice(0, edit.start - attribute.start) +
          edit.text +
          printed.slice(edit.end - attribute.start),
        code.slice(attribute.start, attribute.end)
      );
    return removed || text === '' ? [] : [text];
  });

  const onFirstLine = code.lastIndexOf('\n', opening.start - 1) + 1 <= first.start;
  const text = layOutWrittenTag(
    code,
    { start: opening.start, nameEnd, closeStart, close },
    attributes,
    {
      measure,
      before: (written) =>
        onFirstLine
          ? `${first.prefix}${code.slice(first.start, opening.start)}`
          : written.slice(base.length),
    }
  );
  if (text === undefined) {
    return { edits: own };
  }
  return {
    edits: [
      ...own.filter((edit) => edit.start < nameEnd || edit.end > closeStart),
      { start: nameEnd, end: closeStart, text },
    ],
    broken: { indent, closeStart },
  };
}

/** Return `key` if expression is `args.key` (incl. optional chaining), else `null`. */
function getArgsMemberKey(expr: Node) {
  const member = expr.type === 'ChainExpression' ? expr.expression : expr;
  if (
    member.type !== 'MemberExpression' ||
    member.object.type !== 'Identifier' ||
    member.object.name !== 'args'
  ) {
    return null;
  }
  if (member.property.type === 'Identifier' && !member.computed) {
    return member.property.name;
  }
  if (isStringLiteral(member.property) && member.computed) {
    return member.property.value;
  }
  return null;
}

// How a rewritten element measures its opening tag: `measure` reads code that holds marks, `base`
// is the indent the snippet drops from every line of the story's body, and `first.prefix` what the
// snippet prints before the body, which starts at `first.start`.
interface Layout {
  measure: (code: string) => string;
  base: string;
  first: { start: number; prefix: string };
}

// Records edits expanding `{...args}` and inlining `args.foo` reads; returns whether any were made.
// A read of an arg the story does not set is kept as written, and only marked.
function rewriteJsx(
  code: string,
  node: E.JSXElement | E.JSXFragment,
  merged: Args,
  edits: Edit[],
  mark: Mark,
  layout: Layout
): boolean {
  let changed = false;
  const printAt = (offset: number) => valuePrinter(lineIndent(code, offset));

  if (node.type === 'JSXElement') {
    const opening = node.openingElement;
    const attrs = opening.attributes;
    const isArgsSpread = (a: Node) =>
      a.type === 'JSXSpreadAttribute' &&
      a.argument.type === 'Identifier' &&
      a.argument.name === 'args';
    const firstSpread = attrs.findIndex(isArgsSpread);
    const tagEnd = (opening.typeArguments ?? opening.name).end;

    const elementEdits = edits.length;
    let spread: SpreadPieces | undefined;
    if (firstSpread !== -1) {
      changed = true;
      const existing = new Set(
        attrs.flatMap((a) =>
          a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' ? [a.name.name] : []
        )
      );
      const injected = injectedNames(merged, existing);
      spread = {
        index: firstSpread,
        attributes: (indent) => injectedAttributes(merged, existing, valuePrinter(indent), mark),
        added: (separator) =>
          addedAttributes(
            [...existing, ...injected],
            Boolean(merged.children) || node.children.length > 0,
            mark,
            separator
          ),
      };
      const pieces =
        spread.attributes(lineIndent(code, attrs[firstSpread].start)).join(' ') + spread.added(' ');
      attrs.forEach((a, index) => {
        if (!isArgsSpread(a)) {
          return;
        }
        if (index === firstSpread && injected.length > 0) {
          edits.push({ start: a.start, end: a.end, text: pieces });
        } else {
          const start = index > 0 ? attrs[index - 1].end : tagEnd;
          edits.push({ start, end: a.end, text: index === firstSpread ? pieces : '' });
        }
      });
    }

    // Each attribute that reads an arg is a hole for it. A spread writes over the attributes before
    // it, so each of those is a hole for the arg it names, which the spread then leaves out, and
    // prints that arg where the story sets it.
    const lastSpread = attrs.findLastIndex(isArgsSpread);
    attrs.forEach((a, index) => {
      if (a.type !== 'JSXAttribute' || a.name.type !== 'JSXIdentifier') {
        return;
      }
      const name = a.name.name;
      const key =
        a.value?.type === 'JSXExpressionContainer' ? getArgsMemberKey(a.value.expression) : null;
      const arg = index < lastSpread ? name : key;
      if (arg === null) {
        return;
      }
      const read = [arg, key].find((k): k is string => k !== null && Object.hasOwn(merged, k));
      const set = read !== undefined;
      const text = set ? toAttr(name, merged[read], printAt(a.start)) : code.slice(a.start, a.end);
      edits.push({
        start: a.start,
        end: a.end,
        text: mark({ kind: 'attr', arg, ...(arg !== name && { name }) }, text),
      });
      changed ||= set;
    });

    if (spread) {
      const { edits: laidOut, broken } = layOutOpening(
        code,
        opening,
        spread,
        edits.splice(elementEdits),
        layout
      );
      edits.push(...laidOut);
      // The `children` arg the story sets is the content of an element that has none, on a line of
      // its own below a broken tag.
      if (node.children.length === 0 && merged.children) {
        const name = code.slice(opening.name.start, opening.name.end);
        const inner = broken && `${broken.indent}${SNIPPET_INDENT}`;
        const children = inner
          ? `${childrenHole(merged.children, valuePrinter(inner), mark, {
              written: `\n${inner}`,
              space: `\n${inner.slice(layout.base.length)}`,
            })}\n${broken.indent}`
          : childrenHole(merged.children, printAt(opening.start), mark);
        const start = broken
          ? broken.closeStart
          : attrs.length > 0
            ? attrs[attrs.length - 1].end
            : tagEnd;
        edits.push(
          opening.selfClosing
            ? { start, end: opening.end, text: `>${children}</${name}>` }
            : { start: opening.end, end: opening.end, text: children }
        );
      }
    }
  }

  for (const child of node.children) {
    if (isJsx(child)) {
      changed = rewriteJsx(code, child, merged, edits, mark, layout) || changed;
    } else if (child.type === 'JSXExpressionContainer') {
      // A read of an arg the story sets is filled in; one of an arg it does not set stays as written.
      const key = getArgsMemberKey(child.expression);
      if (key === null) {
        continue;
      }
      const set = Object.hasOwn(merged, key);
      const text = set
        ? toJsxChildren(merged[key], printAt(child.start))
        : code.slice(child.start, child.end);
      edits.push({
        start: child.start,
        end: child.end,
        text: mark({ kind: 'text', arg: key }, text),
      });
      changed ||= set;
    }
  }

  return changed;
}
