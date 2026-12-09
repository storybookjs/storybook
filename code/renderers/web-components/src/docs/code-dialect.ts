import { type CodeDialect, UnprintableArgError } from 'storybook/internal/docs-tools/snippets';

import { printHole } from './print-hole.ts';

// A lit template is a template literal, where a backtick ends the html, `${` opens code and a
// backslash escapes. Html reads all three from a character reference, so none is written as it is.
const inTemplate = (html: string) =>
  html.replaceAll('\\', '&#92;').replaceAll('`', '&#96;').replaceAll('${', '&#36;{');

// How html writes a tag, and a lit template its bindings. An edit of a story's code prints an
// attribute as `printHole` prints one a control changed, so the html reads the same whichever of
// the two wrote it. In html an attribute holds text: `count="3"` is the string, and an attribute
// that is `false` is left out.
export const codeDialect: CodeDialect = {
  grammar: 'html',
  code: ['${', '}'],
  // `<my-el ${ref(el)}>` binds the element, and gives no prop. `.items` and `?disabled` bind the
  // prop to code; `@click` is a listener.
  attribute: (name) =>
    name.startsWith('${')
      ? undefined
      : /^[.?]/.test(name)
        ? { prop: name.slice(1), holds: 'code' }
        : { prop: name, ...(name.startsWith('@') && { holds: 'code' }) },
  // An attribute is all a tag gives: a slot, a CSS part or a property without an attribute is
  // given another way, and a prop that only the story's own docgen knows is given as one.
  writes: ({ table }) => !table?.category || table.category === 'attributes',
  printAttribute: (prop, value) => {
    // `.items`, `?disabled` and `@click` of lit take code, which an attribute of html is not.
    if (/^[.?@]/.test(prop)) {
      throw new UnprintableArgError(prop);
    }
    return inTemplate(printHole({ kind: 'attr', arg: prop, mode: 'render' }, value));
  },
  // Text, not the html a slot arg holds: a `<` in it is written as the character it is.
  printChildren: (value) => {
    if (!['string', 'number', 'boolean'].includes(typeof value)) {
      throw new UnprintableArgError('children');
    }
    return inTemplate(String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;'));
  },
};
