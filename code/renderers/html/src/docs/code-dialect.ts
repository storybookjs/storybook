import { type CodeDialect, UnprintableArgError } from 'storybook/internal/docs-tools/snippets';

const text = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

// How html writes a tag. An attribute holds text: `count="3"` is the string, and an attribute that
// is `false` is left out.
export const codeDialect: CodeDialect = {
  grammar: 'html',
  textNumbers: true,
  attribute: (name) => ({ prop: name }),
  printAttribute: (prop, value) => {
    if (typeof value === 'boolean' || value === null) {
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
