import { type TopLevelNode, topLevelNodes } from './html-parse.ts';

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

// A part or state rule, as a line of the `<style>`.
export const styleRule = (selector: string, declarations: string): string =>
  `  ${selector} { ${declarations} }`;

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
