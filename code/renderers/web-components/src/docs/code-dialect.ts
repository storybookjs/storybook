import { type CodeDialect, UnprintableArgError } from 'storybook/internal/docs-tools/snippets';

import { DEFAULT_SLOT_NAME, parseArgKey, toArgKey } from '../arg-keys.ts';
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
  // What stands between the tags fills the default slot, the arg Storybook's render draws there.
  content: toArgKey('slots', DEFAULT_SLOT_NAME),
  // `<my-el ${ref(el)}>` binds the element, and gives no prop. `.items` and `?disabled` bind the
  // prop to code; `@click` is a listener.
  attribute: (name) =>
    name.startsWith('${')
      ? undefined
      : /^[.?]/.test(name)
        ? { prop: name.slice(1), holds: 'code' }
        : { prop: name, ...(name.startsWith('@') && { holds: 'code' }) },
  // An attribute is all a tag gives. The key of a slot, a CSS part or state, a custom property or an
  // event says so, as Storybook's render reads it; an attribute that shares the name of a property
  // has its own key, which is not its name. A property without an attribute is given another way.
  gives: (prop, { table }) => !parseArgKey(prop) && table?.category !== 'properties',
  printAttribute: (prop, value) => {
    // `@click` of lit is a listener, which takes code.
    if (prop.startsWith('@')) {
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
