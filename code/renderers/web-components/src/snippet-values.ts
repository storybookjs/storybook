import { printValue } from 'storybook/internal/docs-tools/snippets';

import { IDENTIFIER, parseArgKey } from './arg-keys.ts';
import { type TopLevelNode, topLevelNodes } from './html-parse.ts';
import type { ScriptListener, ScriptProperty } from './snippet-holes.ts';

const STRING_ESCAPES: Record<string, string> = {
  '\\': '\\\\',
  "'": "\\'",
  '\n': '\\n',
  '\r': '\\r',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

// How a story-docs snippet prints one arg value in html, for the story-docs build that prints the
// static snippet and for `printHole`, which prints a value a control changed, so both print a
// value alike. Layout is the build's alone.

export function escapeAttribute(value: string, quote: '"' | "'" = '"'): string {
  const escaped = value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return quote === "'" ? escaped.replace(/'/g, '&#39;') : escaped.replace(/"/g, '&quot;');
}

// An attribute with `text` as its value, in double quotes.
export const quotedAttribute = (name: string, text: string): string =>
  `${name}="${escapeAttribute(text)}"`;

// What an attribute Storybook's render sets to `value` holds: `undefined` while it is left out,
// `true` while it is the name alone, else its text. An empty value is left out unless a field
// reflects it.
export function attributeText(value: unknown, viaField?: boolean): string | true | undefined {
  if (value === true) {
    return true;
  }
  if (value === '') {
    return viaField ? '' : undefined;
  }
  if (value === false || value === null || value === undefined) {
    return undefined;
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

// The attribute Storybook's render sets to `value`, or `undefined` while it is left out.
export function printAttribute(
  name: string,
  value: unknown,
  viaField?: boolean
): string | undefined {
  const text = attributeText(value, viaField);
  return text === undefined ? undefined : text === true ? name : quotedAttribute(name, text);
}

// The `style` declarations of the custom properties that are set, or `undefined` for none.
export const cssDeclarations = (
  properties: { name: string; value: unknown }[]
): string | undefined => {
  const declarations = properties
    .filter(({ value }) => value !== null && value !== undefined && value !== '')
    .map(({ name, value }) => `${name}: ${String(value)};`);
  return declarations.length === 0 ? undefined : declarations.join(' ');
};

// A part or state rule, as a line of the `<style>`. CSS reads `<\/style` as `</style`, which would
// end the `<style>`.
export const styleRule = (selector: string, declarations: string): string =>
  `  ${selector} { ${declarations.replace(/<\/(?=style)/gi, '<\\/')} }`;

// The `<style>` of part and state rules.
export const styleElement = (rules: { selector: string; declarations: string }[]): string => {
  const lines = rules.map(({ selector, declarations }) => styleRule(selector, declarations));
  return `<style>\n${lines.join('\n')}\n</style>`;
};

// The html a slot arg holds: none while it is unset or empty.
export const slotText = (value: unknown): string =>
  value === null || value === undefined || value === '' ? '' : String(value);

// Text with its whitespace collapsed as a text node prints, trimmed at its `first` and `last` end.
export const inlineText = (text: string, first: boolean, last: boolean): string => {
  let collapsed = text.replace(/\s+/g, ' ');
  if (first) {
    collapsed = collapsed.trimStart();
  }
  if (last) {
    collapsed = collapsed.trimEnd();
  }
  return collapsed;
};

// The html of a named slot as Storybook's render slots it: each element at its top takes the
// `slot` attribute, text that is not blank goes in a `<span>` that takes it, and blank text and
// comments are left out. The default slot, and html it cannot read, stays as written.
export function slottedHtml(name: string, html: string): string {
  if (name === 'default' || html === '') {
    return html;
  }
  const nodes = topLevelNodes(html);
  if (nodes.some((node) => node.kind === 'malformed')) {
    return `<span ${quotedAttribute('slot', name)}>${html}</span>`;
  }
  const slot = quotedAttribute('slot', name);
  return nodes
    .map((node) => {
      const text = html.slice(node.start, node.end);
      switch (node.kind) {
        case 'comment':
        case 'malformed':
          return '';
        case 'text':
          return text.trim() === '' ? '' : `<span ${slot}>${text}</span>`;
        case 'element':
          return slottedStartTag(html, node, slot) + html.slice(node.tagEnd, node.end);
      }
    })
    .join('');
}

export const isObjectValue = (value: unknown): value is object =>
  typeof value === 'object' && value !== null;

// Lit's own `isTemplateResult` and `isDirectiveResult` tests, so the manager, which bundles the hole
// printer, does not bundle `lit`.
export const isLitValue = (value: unknown): boolean =>
  isObjectValue(value) &&
  (('_$litType$' in value && value._$litType$ !== undefined) ||
    ('_$litDirective$' in value && value._$litDirective$ !== undefined));

// How Storybook's render binds a value of an attribute's arg: an object, or a `true`-default
// field's `false`, as the property of the arg's name, except that an `-attr` key drops an object.
export const attributeBinding = (
  key: string,
  value: unknown,
  trueDefault?: boolean
): 'attribute' | 'property' | 'none' => {
  const attrKey = parseArgKey(key)?.category === 'attributes';
  if (isObjectValue(value)) {
    return attrKey ? 'none' : 'property';
  }
  return value === false && trueDefault && !attrKey ? 'property' : 'attribute';
};

// The `<script>` after an html snippet, or '' while it has no statement. A property prints the value
// of its arg in `changed`, where a control changed it, else its code.
export function printScript(
  { properties, listeners }: { properties: ScriptProperty[]; listeners: ScriptListener[] },
  changed: Record<string, unknown> = {}
): string {
  const assignments = properties.flatMap(({ name, arg, code, attribute, trueDefault }) => {
    if (arg === undefined || !Object.hasOwn(changed, arg)) {
      return code === undefined ? [] : [{ name, code }];
    }
    const value = changed[arg];
    return value === undefined ||
      value === null ||
      (attribute && attributeBinding(arg, value, trueDefault) !== 'property')
      ? []
      : [{ name, code: printValue(value, arg, { quote: "'", opaque: isLitValue }) }];
  });
  if (assignments.length === 0 && listeners.length === 0) {
    return '';
  }
  const host = freeName('host', [
    ...assignments.map(({ code }) => code),
    ...listeners.map(({ handler }) => handler),
  ]);
  const statements = [
    ...assignments.map(({ name, code }) => `${host}${memberAccess(name)} = ${scriptCode(code)};`),
    ...listeners.map(
      ({ event, handler }) =>
        `${host}.addEventListener(${scriptString(event)}, ${scriptCode(handler)});`
    ),
  ];
  return `<script>\n  {\n    const ${host} = document.currentScript.previousElementSibling;${statements
    .map((statement) => `\n    ${statement}`)
    .join('')}\n  }\n</script>`;
}

// `value` as a single-quoted JavaScript string on one line.
export const stringLiteral = (value: string): string =>
  `'${value.replace(/[\\'\n\r\u2028\u2029]/g, (char) => STRING_ESCAPES[char]!)}'`;

// A string in a `<script>`, which `<` cannot end.
const scriptString = (value: string): string => stringLiteral(value).replace(/</g, '\\x3C');

// `</script` or `<!--` would end or break the `<script>`.
const scriptCode = (code: string): string => code.replace(/<(?=\/script|!--)/gi, '\\x3C');

const memberAccess = (name: string): string =>
  IDENTIFIER.test(name) ? `.${name}` : `[${scriptString(name)}]`;

// `name`, or `name` with a number, so that it is no name `code` reads.
const freeName = (name: string, code: string[]): string => {
  const reads = (candidate: string) =>
    code.some((text) => new RegExp(`(?<![\\w$])${candidate}(?![\\w$])`).test(text));
  let candidate = name;
  for (let index = 2; reads(candidate); index++) {
    candidate = `${name}${index}`;
  }
  return candidate;
};

// The start tag of an element with the `slot` attribute after its others, in place of its own.
const slottedStartTag = (
  html: string,
  node: Extract<TopLevelNode, { kind: 'element' }>,
  slot: string
): string => {
  const close = node.selfClosing ? ' />' : '>';
  if (node.attributes.some((attribute) => attribute.name.toLowerCase() === 'slot')) {
    const attributes = node.attributes
      .filter((attribute) => attribute.name.toLowerCase() !== 'slot')
      .map(({ name, value }) => (value === undefined ? name : quotedAttribute(name, value)));
    return `<${[node.name, ...attributes, slot].join(' ')}${close}`;
  }
  const head = html.slice(node.start, node.tagEnd - 1);
  return `${node.selfClosing ? head.replace(/\s*\/\s*$/, '') : head.trimEnd()} ${slot}${close}`;
};
