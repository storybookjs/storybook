import { type CodeDialect, UnprintableArgError } from 'storybook/internal/docs-tools/snippets';

import {
  angularText,
  escapeAttributeExpression,
  inputBinding,
  printExpressionValue,
  textValue,
} from '../../snippet-values.ts';
import { matchesSelector, openingOf } from './selector.ts';

// How an Angular template writes a tag. An edit of a story's code prints a value with the printers
// the snippet prints one with, so the template reads the same whichever of the two wrote it. It is
// the template itself that is written: code that holds it in a template literal escapes it after.
export const codeDialect: CodeDialect = {
  grammar: 'html',
  components: true,
  code: ['{{', '}}'],
  // Angular reads `@if (on) {` and `{{ label }}` in text, where it takes `{`, `}` and `@` only
  // as character references.
  blocks: /[@{}]/,
  attribute: (name) => {
    const input = /^\[([\w$]+)\]$/.exec(name);
    if (input) {
      return { prop: input[1], holds: 'expression' };
    }
    // An output, and an input bound both ways, give the prop of their name code.
    const bound = /^\[?\(([\w$]+)\)\]?$/.exec(name);
    if (bound) {
      return { prop: bound[1], holds: 'code' };
    }
    return /^[[(*#@]/.test(name) ? { prop: name, holds: 'code' } : { prop: name };
  },
  // Text is written as an author writes it, `size="lg"`, where Angular reads it as that text.
  printAttribute: (prop, value) => {
    if (typeof value === 'string' && !/["&\n]|\{\{/.test(value)) {
      return `${prop}="${value}"`;
    }
    const unprintable = (): never => {
      throw new UnprintableArgError(prop);
    };
    return inputBinding(prop, escapeAttributeExpression(printExpressionValue(value, unprintable)));
  },
  // A prop that is still to get its code binds it, and an output its event.
  openAttribute: (prop, event) => (event ? [`(${prop})="`, '"'] : [`[${prop}]="`, '"']),
  // A component is called by its selector, which an element matches by its tag and attributes.
  draws: matchesSelector,
  opens: openingOf,
  printChildren: (value) => {
    const text = textValue(value)?.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    const printed = text === undefined ? undefined : angularText(text);
    if (printed === undefined) {
      throw new UnprintableArgError('children');
    }
    return printed;
  },
};
