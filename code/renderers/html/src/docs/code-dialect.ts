import { type CodeDialect, UnprintableArgError } from 'storybook/internal/docs-tools/snippets';

// Html reads a character reference as the character, so text written with them reads the same in
// html and in the template literal of a render: none ends the html, opens code or escapes.
const text = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('\\', '&#92;')
    .replaceAll('`', '&#96;')
    .replaceAll('${', '&#36;{');

// How html writes a tag, also in a template literal of a story's render, where `${}` is code. An
// attribute holds text: `count="3"` is the string, and an attribute that is `false` is left out.
export const codeDialect: CodeDialect = {
  grammar: 'html',
  code: ['${', '}'],
  script: true,
  textNumbers: true,
  attribute: (name) => (name.startsWith('${') ? undefined : { prop: name }),
  printAttribute: (prop, value) => {
    if (typeof value === 'boolean' || value === null || value === undefined) {
      return value ? prop : '';
    }
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new UnprintableArgError(prop);
    }
    return `${prop}="${text(String(value)).replaceAll('"', '&quot;')}"`;
  },
  printChildren: (value) => {
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new UnprintableArgError('children');
    }
    return text(String(value));
  },
};
