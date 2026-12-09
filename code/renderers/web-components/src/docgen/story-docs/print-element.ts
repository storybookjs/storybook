import type { HoleMarks, TemplateHole } from 'storybook/internal/docs-tools';

import {
  attributeText,
  cssDeclarations,
  slotPlacement,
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
  attrHole,
} from '../../snippet-holes.ts';
import { litTemplate } from '../../lit-template.ts';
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
    defaultValue?: string;
    source?: string;
    arg?: string;
  }[];
  cssProperties: { name: string; value: unknown; arg?: string }[];
  listeners: { event: string; handler: string; tag: string }[];
  // Lit only; `expression` is undefined for a template-only placeholder.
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

// The element with its args as a Lit `html` template. With `marks`, its template: the same code
// with each value an arg prints marked as a hole.
export function printLitSnippet(snippet: ElementSnippet, marks?: HoleMarks<HtmlHolePlace>): string {
  return litTemplate(printMarkup(snippet, marks, true));
}

// The element with its args as html, which binds no property, listener or expression.
export function printElementSnippet(
  snippet: ElementSnippet,
  marks?: HoleMarks<HtmlHolePlace>
): string {
  return printMarkup(snippet, marks, false);
}

const printMarkup = (
  snippet: ElementSnippet,
  marks: HoleMarks<HtmlHolePlace> | undefined,
  lit: boolean
): string => {
  const rules = snippet.styleRules.filter(
    (rule): rule is { selector: string; declarations: string; arg?: string } =>
      rule.declarations !== undefined
  );
  const element: HtmlNode = {
    attributes: lit
      ? [...elementAttributes(snippet, lit), ...litBindings(snippet)]
      : elementAttributes(snippet, lit),
    children: slotNodes(snippet.slots, lit),
    closed: true,
    kind: 'element' as const,
    name: snippet.tag,
    selfClosing: false,
  };
  const listenerScript = lit ? undefined : printListenerScript(snippet.tag, snippet.listeners);
  const withScript = (html: string) => (listenerScript ? `${html}\n${listenerScript}` : html);
  if (!marks) {
    return withScript(
      [...(rules.length > 0 ? [styleElement(rules)] : []), printHtml([element])].join('\n')
    );
  }
  // Each part and state rule is a hole in the `<style>`; one the story leaves unset goes in it, or
  // is a `<style>` of its own while there is none.
  const unset = snippet.styleRules.filter(
    (rule): rule is { selector: string; declarations: undefined; arg: string } =>
      rule.declarations === undefined && rule.arg !== undefined
  );
  const rule = ({ selector, arg }: { selector: string; arg: string }): HtmlHole => ({
    kind: rules.length > 0 ? 'rule' : 'style',
    selector,
    arg,
  });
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
  return withScript(`${style}${printHtml([element], marks)}`);
};

export function printListenerScript(
  tag: string,
  listeners: { event: string; handler: string; tag: string }[]
): string | undefined {
  const uniqueListeners = uniqueListenersByEvent(
    listeners.filter((listener) => listener.tag === tag)
  );
  if (uniqueListeners.length === 0) {
    return undefined;
  }
  const lines = uniqueListeners.map(({ event, handler }) => {
    const target = 'host';
    return `    ${target}.addEventListener('${escapeScriptString(
      event
    )}', ${sanitizeScriptHandler(handler)});`;
  });
  return `<script>
  {
    const host = document.currentScript.previousElementSibling;
${lines.join('\n')}
  }
</script>`;
}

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
const elementAttributes = (snippet: ElementSnippet, lit: boolean): HtmlAttribute[] => {
  const attributes = snippet.attributes.flatMap((attribute): HtmlAttribute[] => {
    const node = attributeNode(attribute, lit);
    if (attribute.arg === undefined) {
      return node ? [node] : [];
    }
    const hole = attrHole(attribute.arg, attribute.name, attribute.viaField ? 'field' : 'render');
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

const attributeNode = (
  { name, value, expression, expressionName, viaField }: ElementSnippet['attributes'][number],
  lit: boolean
): HtmlAttribute | undefined => {
  if (expression !== undefined) {
    return lit ? { name: expressionName ?? name, value: undefined, expression } : undefined;
  }
  const text = attributeText(value, viaField);
  return text === undefined ? undefined : { name, value: text === true ? undefined : text };
};

// The template has a hole for the html of each slot an arg sets.
const slotNodes = (slots: ElementSnippet['slots'], lit: boolean): HtmlNode[] => {
  let content = 0;
  return slots.flatMap((slot): HtmlNode[] => {
    const expression = lit ? slot.expression : undefined;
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

// A `<span>` takes the `slot` attribute as a node around the html's own nodes, which html that
// does not close each element it opens keeps.
const nodesForSlot = (name: string, content: string): HtmlNode[] =>
  slotPlacement(name, content) === 'span'
    ? [
        {
          attributes: [{ name: 'slot', value: name }],
          children: parseHtml(content),
          closed: true,
          kind: 'element',
          name: 'span',
          selfClosing: false,
        },
      ]
    : parseHtml(slottedHtml(name, content));

const escapeScriptString = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/</g, '\\x3C');

const sanitizeScriptHandler = (value: string): string =>
  value
    .replace(/<!--/g, '<\\!--')
    .replace(/<script/gi, '<\\script')
    .replace(/<\/script/gi, '<\\/script');
