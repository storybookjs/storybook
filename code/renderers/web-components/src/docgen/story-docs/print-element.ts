import { reindent } from 'storybook/internal/csf-tools';
import type { HoleMarks, TemplateHole } from 'storybook/internal/docs-tools';

import {
  attributeText,
  cssDeclarations,
  printScript,
  slotText,
  slottedHtml,
  styleElement,
  styleRule,
} from '../../snippet-values.ts';
import { type HtmlAttribute, type HtmlNode, parseHtml } from '../../html-parse.ts';
import {
  type HtmlHole,
  type HtmlHolePlace,
  type HtmlSnippetTemplate,
  type ScriptListener,
  type ScriptProperty,
  attrHole,
} from '../../snippet-holes.ts';
import { escapeTemplateText } from '../../lit-template.ts';
import { printHtml } from './html-tree.ts';

// What the element of a story without a render prints. The template wraps an entry with an `arg`
// in a hole; one whose value is `undefined` (or, for a style rule, whose declarations are) is an
// arg the story does not set, which only the template has.
export interface ElementSnippet {
  tag: string;
  attributes: {
    name: string;
    value: unknown;
    // Code the Lit snippet binds in place of `value`.
    expression?: string;
    // Such as `.name` or `?name`.
    expressionName?: string;
    viaField?: boolean;
    // A field that defaults to `true`.
    trueDefault?: boolean;
    // An `-attr` key that never sets a property.
    attrOnly?: boolean;
    arg?: string;
  }[];
  cssProperties: { name: string; value: unknown; arg?: string }[];
  listeners: { event: string; handler: string; tag: string }[];
  // `expression` is undefined for a template-only placeholder.
  properties: { name: string; expression: string | undefined; arg?: string }[];
  slots: {
    name: string;
    html: unknown;
    // Code the Lit snippet binds as the slot's content.
    expression?: string;
    arg?: string;
  }[];
  styleRules: { selector: string; declarations: string | undefined; arg?: string }[];
}

// How a snippet format prints the element: as a Lit template, or as html with a `<script>`.
export interface MarkupFormat {
  // The start-tag attribute of an attribute's expression, if any.
  attributeExpression: (
    attribute: ElementSnippet['attributes'][number]
  ) => HtmlAttribute | undefined;
  // The start-tag bindings after the attributes.
  bindings: (snippet: ElementSnippet) => HtmlAttribute[];
  element: (node: HtmlNode) => HtmlNode;
  text: (code: string) => string;
  wrap: (code: string, snippet: ElementSnippet, marks?: HoleMarks<HtmlHolePlace>) => string;
  // The marks it writes each hole with.
  marks: (marks: HoleMarks<HtmlHolePlace>) => HoleMarks<HtmlHolePlace>;
}

export const LIT: MarkupFormat = {
  attributeExpression: ({ name, expression, expressionName }) => ({
    name: expressionName ?? name,
    value: undefined,
    expression,
  }),
  bindings: (snippet) => litBindings(snippet),
  element: (node) => templateText(node),
  text: escapeTemplateText,
  wrap: (code) => litTemplate(code),
  marks: (marks) => marks,
};

export const HTML: MarkupFormat = {
  // Html sets an attribute's expression, always a property, in its `<script>`.
  attributeExpression: () => undefined,
  bindings: () => [],
  element: (node) => node,
  text: (code) => code,
  wrap: (code, snippet, marks) => code + elementScript(snippet, marks),
  marks: (marks) => ({
    ...marks,
    mark: (ref, text, space) => marks.mark(htmlHole(ref), text, space),
  }),
};

// The element with its args in `format`. With `marks`, its template: the same code with each value
// an arg prints marked as a hole, after a `guard` hole for each arg in `guards`.
export function printSnippet(
  snippet: ElementSnippet,
  format: MarkupFormat,
  marks?: HoleMarks<HtmlHolePlace>,
  guards: string[] = []
): string {
  return printMarkup(snippet, marks && format.marks(marks), guards, format);
}

// `ref` for an html snippet, which never prints Lit's `code` or `prop` holes.
const htmlHole = (ref: HtmlHole): HtmlHole =>
  ref.kind === 'code' || ref.kind === 'prop' ? ref : { ...ref, language: 'html' };

const printMarkup = (
  snippet: ElementSnippet,
  marks: HoleMarks<HtmlHolePlace> | undefined,
  guards: string[],
  format: MarkupFormat
): string => {
  const rules = snippet.styleRules.filter(
    (rule): rule is { selector: string; declarations: string; arg?: string } =>
      rule.declarations !== undefined
  );
  const element = format.element({
    attributes: [...elementAttributes(snippet, format), ...format.bindings(snippet)],
    children: slotNodes(snippet.slots),
    closed: true,
    kind: 'element',
    name: snippet.tag,
    selfClosing: false,
  });
  if (!marks) {
    return format.wrap(
      [...(rules.length > 0 ? [format.text(styleElement(rules))] : []), printHtml([element])].join(
        '\n'
      ),
      snippet
    );
  }
  // Each part and state rule is a hole in the `<style>`; one the story leaves unset goes in it, or
  // is a `<style>` of its own while there is none.
  const unset = snippet.styleRules.filter(
    (rule): rule is { selector: string; declarations: undefined; arg: string } =>
      rule.declarations === undefined && rule.arg !== undefined
  );
  const rule = ({ selector, arg }: { selector: string; arg: string }): HtmlHole =>
    rules.length > 0 ? { kind: 'rule', selector, arg } : { kind: 'style', selector, arg };
  const style =
    rules.length > 0
      ? `<style>\n${rules
          .map((written) => {
            const text = styleRule(written.selector, written.declarations);
            return written.arg === undefined
              ? text
              : marks.mark(rule({ ...written, arg: written.arg }), text);
          })
          .join('\n')}${unset.map((arg) => marks.mark(rule(arg), '', '\n')).join('')}\n</style>\n`
      : unset.map((arg) => marks.mark(rule(arg), '')).join('');
  const guarded = guards.map((arg) => marks.mark({ kind: 'guard', arg }, '')).join('');
  return (
    guarded + format.wrap(`${format.text(style)}${printHtml([element], marks)}`, snippet, marks)
  );
};

const litTemplate = (code: string): string => `html\`${code}\``;

// `node` with its text escaped for a template literal; its expressions stay code.
const templateText = (node: HtmlNode): HtmlNode => {
  switch (node.kind) {
    case 'element':
      return {
        ...node,
        attributes: node.attributes.map(templateAttribute),
        children: node.children.map(templateText),
      };
    case 'rawText':
      return {
        ...node,
        attributes: node.attributes.map(templateAttribute),
        text: escapeTemplateText(node.text),
      };
    case 'hole':
      return { ...node, nodes: node.nodes.map(templateText) };
    case 'expression':
      return node;
    default:
      return { ...node, text: escapeTemplateText(node.text) };
  }
};

const templateAttribute = (attribute: HtmlAttribute): HtmlAttribute => ({
  ...attribute,
  name: escapeTemplateText(attribute.name),
  ...(attribute.value !== undefined && { value: escapeTemplateText(attribute.value) }),
  ...(attribute.holeValue && {
    holeValue: attribute.holeValue.map((segment) =>
      typeof segment === 'string'
        ? escapeTemplateText(segment)
        : { ...segment, text: escapeTemplateText(segment.text) }
    ),
  }),
});

// The `<script>` after an html snippet, after a line break. With `marks`, a hole of the args that
// set its properties, which prints no `<script>` while it has no statement.
const elementScript = (
  snippet: ElementSnippet,
  marks: HoleMarks<HtmlHolePlace> | undefined
): string => {
  const properties = [
    ...snippet.properties.map(({ name, expression, arg }): ScriptProperty => ({
      name,
      ...(arg !== undefined && { arg }),
      ...(expression !== undefined && { code: inScript(expression) }),
    })),
    // An `-attr` key never sets a property.
    ...snippet.attributes.flatMap(({ arg, expression, trueDefault, attrOnly }): ScriptProperty[] =>
      arg === undefined || attrOnly
        ? []
        : [
            {
              name: arg,
              arg,
              ...(expression !== undefined && { code: inScript(expression) }),
              attribute: trueDefault ? 'object-or-false' : 'object',
            },
          ]
    ),
  ];
  const listeners = uniqueListenersByEvent(
    snippet.listeners.filter(({ tag }) => tag === snippet.tag)
  ).map(({ event, handler }): ScriptListener => ({ event, handler: inScript(handler) }));
  const text = printScript({ properties, listeners });
  const args = properties.flatMap(({ arg }) => (arg === undefined ? [] : [arg]));
  if (!marks || args.length === 0) {
    return text && `\n${text}`;
  }
  const hole: HtmlHole = { kind: 'script', args, properties, listeners, language: 'html' };
  return text ? `\n${marks.mark(hole, text)}` : marks.mark(hole, '', '\n');
};

// Start-tag code, re-indented for the `<script>`.
const inScript = (code: string): string => reindent(code, '  ', '    ');

const uniqueListenersByEvent = (
  listeners: { event: string; handler: string; tag?: string }[]
): { event: string; handler: string; tag?: string }[] => {
  const events = new Set<string>();
  return listeners.filter(({ event }) => {
    if (events.has(event)) {
      return false;
    }
    events.add(event);
    return true;
  });
};

// The template has a hole for each attribute an arg prints, and for each custom property in the
// `style` attribute. While none is set, the `style` attribute is a `cssattr` hole of them all.
const elementAttributes = (snippet: ElementSnippet, format: MarkupFormat): HtmlAttribute[] => {
  const attributes = snippet.attributes.flatMap((attribute): HtmlAttribute[] => {
    const node =
      attribute.expression === undefined
        ? attributeNode(attribute)
        : format.attributeExpression(attribute);
    if (attribute.arg === undefined) {
      return node ? [node] : [];
    }
    const hole = attrHole(
      attribute.arg,
      attribute.name,
      attribute.viaField ? 'field' : 'render',
      attribute.trueDefault,
      attribute.attrOnly
    );
    return [{ ...(node ?? { name: attribute.name, value: undefined, omitted: true }), hole }];
  });
  const style = cssDeclarations(snippet.cssProperties);
  // A declaration the story leaves unset goes after the others, after a space once it prints.
  const declaration = ({
    name,
    value,
    arg,
  }: ElementSnippet['cssProperties'][number]): string | TemplateHole<HtmlHolePlace> => {
    const text = cssDeclarations([{ name, value }]) ?? '';
    return arg === undefined
      ? text
      : {
          kind: 'css',
          arg,
          ...(name !== arg && { property: name }),
          text,
          ...(text ? {} : { space: ' ' }),
        };
  };
  const set = snippet.cssProperties.filter((property) => cssDeclarations([property]));
  const unset = snippet.cssProperties.filter(
    (property): property is typeof property & { arg: string } =>
      property.arg !== undefined && !cssDeclarations([property])
  );
  if (style === undefined) {
    const properties = unset.map(({ arg, name }) => ({ arg, property: name }));
    return properties.length === 0
      ? attributes
      : [
          ...attributes,
          {
            name: 'style',
            value: undefined,
            omitted: true,
            hole: { kind: 'cssattr', spread: true, properties },
          },
        ];
  }
  const holeValue: HtmlSnippetTemplate = [
    ...set.flatMap((property, index) => [...(index > 0 ? [' '] : []), declaration(property)]),
    ...unset.map(declaration),
  ];
  return [...attributes, { name: 'style', value: style, holeValue }];
};

// Each property as a `.name=${…}` binding, and each listener as an `@event=${…}` one. The template
// has a hole for each property an arg sets.
const litBindings = (snippet: ElementSnippet): HtmlAttribute[] => [
  ...snippet.properties.flatMap(({ name, expression, arg }): HtmlAttribute[] => {
    const node: HtmlAttribute =
      expression === undefined
        ? { name: `.${name}`, value: undefined, omitted: true }
        : { name: `.${name}`, value: undefined, expression };
    if (arg === undefined) {
      return expression === undefined ? [] : [node];
    }
    return [{ ...node, hole: { kind: 'prop', arg, ...(name !== arg && { name }) } }];
  }),
  ...uniqueListenersByEvent(snippet.listeners.filter(({ tag }) => tag === snippet.tag)).map(
    ({ event, handler }): HtmlAttribute => ({
      name: `@${event}`,
      value: undefined,
      expression: handler,
    })
  ),
];

const attributeNode = ({
  name,
  value,
  viaField,
}: ElementSnippet['attributes'][number]): HtmlAttribute | undefined => {
  const text = attributeText(value, viaField);
  return text === undefined ? undefined : { name, value: text === true ? undefined : text };
};

// The template has a hole for the html of each slot an arg sets.
const slotNodes = (slots: ElementSnippet['slots']): HtmlNode[] => {
  let content = 0;
  return slots.flatMap((slot): HtmlNode[] => {
    const { expression } = slot;
    const html = expression === undefined ? slotText(slot.html) : '';
    const separator =
      (html !== '' || expression !== undefined) && content++ > 0 ? [slotSeparatorNode()] : [];
    const nodes =
      expression !== undefined
        ? expressionForSlot(slot.name, expression)
        : html !== ''
          ? nodesForSlot(slot.name, html)
          : [];
    return slot.arg === undefined
      ? [...separator, ...nodes]
      : [
          ...separator,
          {
            hole: { kind: 'slot', arg: slot.arg, name: slot.name },
            kind: 'hole',
            nodes,
          },
        ];
  });
};

const slotSeparatorNode = (): HtmlNode => ({ kind: 'text', text: '\n' });

// Storybook's render parses a slot arg as html, so the snippet does too. A named slot's expression
// takes its `slot` attribute on a `<span>` around it.
const expressionForSlot = (name: string, code: string): HtmlNode[] => {
  const node: HtmlNode = { code: `unsafeHTML(${code})`, kind: 'expression' };
  return name === 'default'
    ? [node]
    : [
        {
          attributes: [{ name: 'slot', value: name }],
          children: [node],
          closed: true,
          kind: 'element',
          name: 'span',
          selfClosing: false,
        },
      ];
};

const nodesForSlot = (name: string, content: string): HtmlNode[] =>
  parseHtml(slottedHtml(name, content));
