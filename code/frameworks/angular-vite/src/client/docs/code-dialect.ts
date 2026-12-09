import { type CodeDialect, UnprintableArgError } from 'storybook/internal/docs-tools/snippets';

import {
  angularText,
  escapeAttributeExpression,
  inputBinding,
  printExpressionValue,
  textValue,
} from '../../snippet-values.ts';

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
    return /^[[(*#@]/.test(name) ? { prop: name, holds: 'code' } : { prop: name };
  },
  printAttribute: (prop, value) => {
    const unprintable = (): never => {
      throw new UnprintableArgError(prop);
    };
    return inputBinding(prop, escapeAttributeExpression(printExpressionValue(value, unprintable)));
  },
  printChildren: (value) => {
    const text = textValue(value)?.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    const printed = text === undefined ? undefined : angularText(text);
    if (printed === undefined) {
      throw new UnprintableArgError('children');
    }
    return printed;
  },
};
