import {
  type HolePlace,
  type HoleRef,
  type SnippetTemplate,
  createHoleMarks,
} from '../../docs-tools/snippetTemplate.ts';
import { type ArgsHolePlace, printArgsObject, printValue } from '../../docs-tools/snippetValues.ts';
import type { MarkupRange } from '../../shared/open-service/services/story-docs/types.ts';
import { type E, type Node, isStringLiteral, isTSWrapper, textOf, walk } from '../estree/ast.ts';
import { detachedTextOf } from '../estree/editor.ts';
import { type ArgValue, evaluateArgValue } from './arg-values.ts';
import type { RenderFunction } from './render.ts';

// The place of an arg the snippet prints as code.
type CodeHolePlace = { kind: 'code' };

/**
 * How a renderer prints an arg that is all a `${}` of a template literal holds, where it does not
 * print it as code: by the `tag` of the literal as written, none for a plain string, its text
 * `before` the `${`, each `${}` of that text written as `0`, and its text `after` the `}` up to the
 * next `${`. It gives the place of the hole, the
 * `text` that stands in place of the `${…}`, and how many characters before the `${` the hole
 * `takes` in with it, such as the `.label=` of a binding, and where it prints no text, the `space`
 * among those that it prints before a value; see `TemplateHole.space`. `undefined` prints the arg
 * as code. `code` is the arg's value as code, as the snippet prints it otherwise.
 */
export type TemplateRead<Place extends HolePlace> = (read: {
  tag: string | undefined;
  before: string;
  after: string;
  value: ArgValue;
  code: string;
}) => { place: Place; text: string; takes?: number; space?: string } | undefined;

// A story's render function as its snippet: its own code, with each arg it reads, as `args.label`
// or a name its destructured parameter binds, replaced by the arg's value as code, in a `code` hole.
// Where an arg is all a `${}` of a template literal holds, the renderer may print it otherwise; see
// `TemplateRead`. An expression body prints alone; a block body as the story's function. A read of
// `args` as a whole prints the story's args as an object, in an `args` hole; see `ArgsHolePlace`.
//
// An expression body that is a template literal whose text starts with a tag, escapes nothing but
// what markup is read without, and whose every `${}` the renderer printed, is markup: its range is
// the text the literal holds.
//
// `undefined` for a render whose names the snippet cannot fill in: a parameter with a default, a
// rest or a nested pattern, or a body that binds or assigns a name it reads an arg through.
export function renderSnippet<Place extends HolePlace = never>(
  render: RenderFunction,
  exportName: string,
  args: Record<string, Node>,
  templateRead?: TemplateRead<Place>
):
  | {
      snippet: string;
      template: SnippetTemplate<Place | CodeHolePlace | ArgsHolePlace> | undefined;
      markupRange?: MarkupRange;
    }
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
    edit(read, args, templateRead, (from, to) => code.slice(from - body.start, to - body.start))
  );

  const declaration = `const ${exportName} = `;
  const print = (
    mark?: (
      hole: HoleRef<Place | CodeHolePlace | ArgsHolePlace>,
      text: string,
      space?: string
    ) => string
  ) => {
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
          /^\s*</.test(body.quasis[0].value.raw) &&
          // Markup is read without the escapes of `\\`, `` ` `` and `${`, and with no other.
          body.quasis.every(
            (quasi) => !quasi.value.raw.replace(/\\(?:[\\`]|\$\{)/g, '').includes('\\')
          ) &&
          body.expressions.every((expression) =>
            edits.some((each) => each.read.node === expression && each.inLiteral)
          )
        ? markupOfLiteral(snippet)
        : undefined;
  const marks = createHoleMarks<Place | CodeHolePlace | ArgsHolePlace>([snippet]);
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
// the arg, or what the renderer prints for an arg that is all a `${}` holds, in place of the `${…}`.
function edit<Place extends HolePlace>(
  read: Read,
  args: Record<string, Node>,
  templateRead: TemplateRead<Place> | undefined,
  source: (from: number, to: number) => string
): {
  read: Read;
  start: number;
  end: number;
  before: string;
  value: string;
  after: string;
  hole?: HoleRef<Place | CodeHolePlace | ArgsHolePlace>;
  space?: string;
  // The renderer printed the read in place of its `${…}`.
  inLiteral?: true;
} {
  const span = { read, start: read.node.start, end: read.node.end };
  const before = `${read.shorthand ? `${read.shorthand}: ` : ''}${read.wrap ? '(' : ''}`;
  const after = read.wrap ? ')' : '';
  if (read.arg === undefined) {
    const place: ArgsHolePlace = {
      kind: 'args',
      entries: Object.entries(args)
        .filter(([name]) => !read.rest?.includes(name))
        .map(([name, node]) => [name, valueCode(name, node)]),
      ...(read.rest && { except: read.rest }),
    };
    return {
      ...span,
      before,
      value: printArgsObject(place, {}),
      after,
      hole: { ...place, spread: true },
    };
  }
  const { literal } = read;
  if (literal && templateRead) {
    const { quasis } = literal.node;
    const node = args[read.arg];
    // The `${` right after the text of the element before the read, which may or may not span the
    // backtick or the `}` before it, and the `}` after the read.
    const { raw } = quasis[literal.index].value;
    const lead = source(quasis[literal.index].start, read.node.start);
    const open = lead.indexOf('${', lead.startsWith(raw) ? raw.length : raw.length + 1);
    const close = source(read.node.end, quasis[literal.index + 1].end).indexOf('}');
    const printed = templateRead({
      tag: literal.tag,
      before: quasis
        .slice(0, literal.index + 1)
        .map((quasi) => quasi.value.raw)
        .join('0'),
      after: quasis[literal.index + 1].value.raw,
      value: node ? evaluateArgValue(node) : { kind: 'unset' },
      code: valueCode(read.arg, node),
    });
    if (printed && open !== -1 && close !== -1) {
      return {
        read,
        start: quasis[literal.index].start + open - (printed.takes ?? 0),
        end: read.node.end + close + 1,
        before: '',
        value: printed.text,
        after: '',
        hole: { ...printed.place, arg: read.arg },
        ...(printed.space && { space: printed.space }),
        inLiteral: true,
      };
    }
  }
  return {
    ...span,
    before,
    value: valueCode(read.arg, args[read.arg]),
    after,
    hole: { kind: 'code', arg: read.arg },
  };
}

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
