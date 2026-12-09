import type { ESTree as E, ESTreeNode as Node, RenderFunction } from 'storybook/internal/csf-tools';
import {
  detachedTextOf,
  isStringLiteral,
  isTSWrapper,
  textOf,
  walk,
} from 'storybook/internal/csf-tools';
import { createHoleMarks, printValue } from 'storybook/internal/docs-tools';

import type { MarkupRange } from 'storybook/internal/types';

import type { HtmlHole, HtmlHolePlace, HtmlSnippetTemplate } from '../../snippet-holes.ts';
import { printBinding } from '../../snippet-values.ts';
import { evaluateArgValue } from './arg-values.ts';

// A story's render function as its snippet: its own code, with each arg it reads, as `args.label`
// or a name its destructured parameter binds, replaced by the arg's value as code, in a `code` hole.
// An expression body prints alone; a block body as the story's function. A read of `args` as a
// whole prints the story's args as an object; such a render has no template, as no hole prints the
// args a control did not change.
//
// An arg that is all a `${}` of a lit template holds, as an attribute, a property or a listener
// binds it without quotes, or as a child, prints in a `binding` hole, which leaves out what lit
// draws nothing for while the arg is `undefined`; see `printBinding`.
//
// A body that is a template literal of markup alone, which starts with a tag and escapes nothing
// markup is read without, is the html it holds: its range is that text.
//
// `undefined` for a render whose names the snippet cannot fill in: a parameter with a default, a
// rest or a nested pattern, or a body that binds or assigns a name it reads an arg through.
export function renderSnippet(
  render: RenderFunction,
  exportName: string,
  args: Record<string, Node>
):
  | { snippet: string; template: HtmlSnippetTemplate | undefined; markupRange?: MarkupRange }
  | undefined {
  const body = render.body!;
  const reads = argReads(render);
  if (!reads) {
    return undefined;
  }
  // The code of the body, which may be in a file the story imports it from.
  const code = textOf(body);
  // The continuation lines lose the indent of the body's last line, as the line it closes on.
  const indent = /\n([ \t]*)[^\n]*$/.exec(code)?.[1] ?? '';
  const dedent = (text: string) => (indent ? text.replaceAll(`\n${indent}`, '\n') : text);

  const edits = reads.map((read) =>
    edit(read, args, (from, to) => code.slice(from - body.start, to - body.start))
  );

  const declaration = `const ${exportName} = `;
  const print = (mark?: (hole: HtmlHole, text: string, space?: string) => string) => {
    let text = '';
    let cursor = 0;
    for (const { start, end, before, value, after, hole, space } of edits) {
      text += dedent(code.slice(cursor, start - body.start));
      text += before + (mark && hole ? mark(hole, value, space && dedent(space)) : value) + after;
      cursor = end - body.start;
    }
    text += dedent(code.slice(cursor));
    return body.type === 'BlockStatement'
      ? `${declaration}${render.async ? 'async ' : ''}() => ${text};`
      : text;
  };

  const snippet = print();
  const markupRange =
    body.type === 'BlockStatement'
      ? // The function of a block body is how the story is drawn, without the name it is declared as.
        { start: declaration.length, end: snippet.length - 1 }
      : body.type === 'TemplateLiteral' &&
          body.expressions.length === 0 &&
          /^\s*</.test(body.quasis[0].value.raw) &&
          // Markup is read without the escapes of `\\`, `` ` `` and `${`, and with no other.
          !body.quasis[0].value.raw.replace(/\\(?:[\\`]|\$\{)/g, '').includes('\\')
        ? markupOfLiteral(snippet)
        : undefined;
  if (reads.some((read) => read.arg === undefined)) {
    return { snippet, template: undefined, markupRange };
  }
  const marks = createHoleMarks<HtmlHolePlace>([snippet]);
  return { snippet, template: marks.toTemplate(print(marks.mark)), markupRange };
}

// The text a template literal holds, without the whitespace around it.
const markupOfLiteral = (literal: string): MarkupRange => {
  const text = literal.slice(1, -1);
  const start = 1 + (text.length - text.trimStart().length);
  return {
    start,
    end: Math.max(start, literal.length - 1 - (text.length - text.trimEnd().length)),
    templateLiteral: true,
  };
};

// A place the body reads `arg`, or the args as a whole but those in `rest`, as `node`. `shorthand`
// where it is the value of a shorthand property, `{ label }`, and `wrap` where its value needs
// parentheses. `literal` where it is all the `${}` at `index` of a template literal holds, and `tag`
// the code of that literal's tag.
type Read = {
  node: Node;
  arg?: string;
  rest?: string[];
  shorthand?: string;
  wrap: boolean;
  literal?: { node: E.TemplateLiteral; index: number; tag?: string };
};

function argReads(render: RenderFunction): Read[] | undefined {
  const [param] = render.params;
  const argsName = param?.type === 'Identifier' ? param.name : undefined;
  const pattern: ReturnType<typeof destructuredArgs> =
    param?.type === 'ObjectPattern' ? destructuredArgs(param) : { names: new Map() };
  if (!pattern || (param && !argsName && param.type !== 'ObjectPattern')) {
    return undefined;
  }
  const { names: destructured, rest } = pattern;
  const names = new Set([
    ...destructured.keys(),
    ...(argsName ? [argsName] : []),
    ...(rest ? [rest] : []),
  ]);
  const reads: Read[] = [];
  let rebound = false;
  const tags = new Map<Node, string>();

  walk(render.body!, (node, parent) => {
    // Types read no arg, but for the wrappers around an expression.
    if (node.type.startsWith('TS') && !isTSWrapper(node)) {
      return false;
    }
    if (bindsName(node, names)) {
      rebound = true;
    }
    if (node.type === 'TaggedTemplateExpression') {
      tags.set(node.quasi, textOf(node.tag));
    }
    if (isName(node, parent)) {
      return false;
    }
    const arg =
      node.type === 'Identifier'
        ? (destructured.get(node.name) ??
          (node.name === argsName || node.name === rest ? null : undefined))
        : node.type === 'MemberExpression' &&
            node.object.type === 'Identifier' &&
            node.object.name === argsName
          ? memberKey(node)
          : undefined;
    if (arg === undefined) {
      return undefined;
    }
    reads.push({
      node,
      ...(arg !== null && { arg }),
      ...(arg === null &&
        node.type === 'Identifier' &&
        node.name === rest && {
          rest: [...destructured.values()],
        }),
      ...(parent?.type === 'Property' && parent.shorthand && { shorthand: textOf(parent.key) }),
      ...(parent?.type === 'TemplateLiteral' && {
        literal: {
          node: parent,
          index: parent.expressions.indexOf(node as E.Expression),
          tag: tags.get(parent),
        },
      }),
      wrap: needsParentheses(node, parent),
    });
    return false;
  });
  return rebound ? undefined : reads;
}

// The arg each name of a destructured parameter reads, and the name of its rest, or `undefined`
// for a pattern other than plain names, as `{ label, count: n, ...rest }`.
function destructuredArgs(
  pattern: E.ObjectPattern
): { names: Map<string, string>; rest?: string } | undefined {
  const names = new Map<string, string>();
  let rest: string | undefined;
  for (const property of pattern.properties) {
    if (property.type === 'RestElement' && property.argument.type === 'Identifier') {
      rest = property.argument.name;
      continue;
    }
    if (property.type !== 'Property' || property.value.type !== 'Identifier') {
      return undefined;
    }
    const key = property.computed
      ? undefined
      : property.key.type === 'Identifier'
        ? property.key.name
        : isStringLiteral(property.key)
          ? property.key.value
          : undefined;
    if (key === undefined) {
      return undefined;
    }
    names.set(property.value.name, key);
  }
  return { names, rest };
}

// The arg `args.label` or `args['label']` reads.
const memberKey = (node: E.MemberExpression): string | undefined =>
  node.computed
    ? isStringLiteral(node.property)
      ? node.property.value
      : undefined
    : node.property.type === 'Identifier'
      ? node.property.name
      : undefined;

// A member or key name, which reads no arg. A shorthand property's value reads one.
const isName = (node: Node, parent: Node | null) =>
  (parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) ||
  (parent?.type === 'Property' && parent.key === node && !parent.computed && parent.value !== node);

// Whether `node` binds or assigns one of `names`, which a read of an arg through it then cannot
// tell from its own.
const bindsName = (node: Node, names: Set<string>): boolean => {
  const targets: Node[] =
    node.type === 'VariableDeclarator'
      ? [node.id]
      : node.type === 'AssignmentExpression'
        ? [node.left]
        : node.type === 'UpdateExpression'
          ? [node.argument]
          : node.type === 'CatchClause' && node.param
            ? [node.param]
            : 'params' in node && Array.isArray(node.params)
              ? (node.params as Node[])
              : [];
  let binds = false;
  targets.forEach((target) =>
    walk(target, (child) => {
      binds ||= child.type === 'Identifier' && names.has(child.name);
    })
  );
  return binds;
};

// Whether a value in place of `node` needs parentheses to keep its meaning, as a number before a
// member, `(5).toFixed()`, a function called, `(() => {})()`, an object an arrow returns,
// `() => ({})`, or a negative number after a minus, `1 - (-2)`.
const needsParentheses = (node: Node, parent: Node | null) =>
  (parent?.type === 'MemberExpression' && parent.object === node) ||
  (parent?.type === 'ArrowFunctionExpression' && parent.body === node) ||
  (parent?.type === 'BinaryExpression' && parent.operator === '-' && parent.right === node) ||
  ((parent?.type === 'CallExpression' || parent?.type === 'NewExpression') &&
    parent.callee === node) ||
  parent?.type === 'UnaryExpression' ||
  parent?.type === 'UpdateExpression' ||
  (parent?.type === 'BinaryExpression' && parent.operator === '**');

// The code a read is replaced with, from `start` to `end`: the arg's value as code, in a hole for
// the arg, or a lit binding in place of the `${…}` it is all of; see `litBinding`.
function edit(
  read: Read,
  args: Record<string, Node>,
  source: (from: number, to: number) => string
): {
  start: number;
  end: number;
  before: string;
  value: string;
  after: string;
  hole?: HtmlHole;
  space?: string;
} {
  const span = { start: read.node.start, end: read.node.end };
  const before = `${read.shorthand ? `${read.shorthand}: ` : ''}${read.wrap ? '(' : ''}`;
  const after = read.wrap ? ')' : '';
  if (read.arg === undefined) {
    const entries = Object.entries(args)
      .filter(([name]) => !read.rest?.includes(name))
      .map(([name, node]) => `${printKey(name)}: ${valueCode(name, node)}`);
    return { ...span, before, value: `{ ${entries.join(', ')} }`, after };
  }
  const code = valueCode(read.arg, args[read.arg]);
  const binding = read.literal && litBinding(read.literal, read.node, source);
  if (binding) {
    const node = args[read.arg];
    const value = node ? evaluateArgValue(node) : { kind: 'unset' as const };
    const text = printBinding(binding.name, value.kind === 'unset' ? undefined : code);
    // A binding left out takes the whitespace before it along.
    const space = binding.name !== undefined && text === '' ? binding.space : undefined;
    return {
      start: binding.start - (space?.length ?? 0),
      end: binding.end,
      before: '',
      value: text,
      after: '',
      hole: { kind: 'binding', arg: read.arg, ...(binding.name && { name: binding.name }) },
      ...(space && { space }),
    };
  }
  return { ...span, before, value: code, after, hole: { kind: 'code', arg: read.arg } };
}

// Where a read is all the `${}` of an `html` or `svg` template holds, as an attribute, a property or
// a listener `name` binds it without quotes, or as a child outside any tag: the span of the
// `name=${…}`, or of the `${…}`, and the `space` before the name.
function litBinding(
  { node: literal, index, tag }: NonNullable<Read['literal']>,
  read: Node,
  source: (from: number, to: number) => string
): { start: number; end: number; name?: string; space: string } | undefined {
  if (tag !== 'html' && tag !== 'svg') {
    return undefined;
  }
  const { quasis } = literal;
  // The text before the `${`, each `${}` before it written as `0`, and the text after its `}`.
  const before = quasis
    .slice(0, index + 1)
    .map((quasi) => quasi.value.raw)
    .join('0');
  const after = quasis[index + 1].value.raw;
  const [, space = '', name] = /(\s+)([.?@]?[^\s"'<>/=]+)=$/.exec(before) ?? [];
  if (name === undefined ? inTag(before) : !inTag(before) || !/^(\s|\/?>)/.test(after)) {
    return undefined;
  }
  // The `${` right after the text before the read, which may or may not span the backtick or the
  // `}` before it, and the `}` after the read.
  const { raw } = quasis[index].value;
  const lead = source(quasis[index].start, read.start);
  const open = lead.indexOf('${', lead.startsWith(raw) ? raw.length : raw.length + 1);
  const close = source(read.end, quasis[index + 1].end).indexOf('}');
  if (open === -1 || close === -1) {
    return undefined;
  }
  return {
    start: quasis[index].start + open - (name === undefined ? 0 : name.length + 1),
    end: read.end + close + 1,
    ...(name !== undefined && { name }),
    space,
  };
}

// Whether markup ends in a tag, or in the quote of one of its attributes.
const inTag = (markup: string) =>
  /<[a-z/](?:"[^"]*"|'[^']*'|[^>"'])*(?:"[^"]*|'[^']*)?$/i.test(
    markup.replace(/<!--[\s\S]*?(?:-->|$)/g, '')
  );

// An arg's value as code, as `printHole` prints it, or as the story writes it where the server
// cannot read it.
const valueCode = (name: string, node: Node | undefined): string => {
  const value = node ? evaluateArgValue(node) : { kind: 'unset' as const };
  return value.kind === 'value'
    ? printValue(value.value, name, { quote: "'" })
    : value.kind === 'unset' || !node
      ? 'undefined'
      : detachedTextOf(node);
};

const printKey = (name: string) =>
  /^[A-Za-z_$][\w$]*$/.test(name) ? name : printValue(name, name, { quote: "'" });
