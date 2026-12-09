import { type CodeDialect, UnprintableArgError } from 'storybook/internal/docs-tools/snippets';

import {
  angularText,
  escapeAttributeExpression,
  inputBinding,
  printExpressionValue,
  textValue,
} from '../../snippet-values.ts';
import { headOf, matchesSelector, openingOf } from './selector.ts';

// How an Angular template writes a tag. An edit of a story's code prints a value with the printers
// the snippet prints one with, except text, which it writes as an author does: `size="lg"`, where
// the snippet binds `[size]="'lg'"`, as `argsToTemplate` does. It is the template itself that is
// written: code that holds it in a template literal escapes it after.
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
    // A bare attribute gives an input the empty string, not `true`.
    return /^[[(*#@]/.test(name) ? { prop: name, holds: 'code' } : { prop: name, alone: "''" };
  },
  // Text that Angular reads as written; any other text only a binding holds.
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
  openAttribute: (prop, holds) => (holds === 'event' ? [`(${prop})="`, '"'] : [`[${prop}]="`, '"']),
  // The story's render returns the template, and draws it with the args that render takes.
  drawnByRender: true,
  // A template binds the inputs and outputs of a component, whatever else its props table shows,
  // and not what its table hides: an attribute its selector names, or content it does not draw.
  gives: (_, { table }) =>
    !table?.disable && (!table?.category || ['inputs', 'outputs'].includes(table.category)),
  // A component is called by its selector, which an element matches by its tag and attributes.
  draws: matchesSelector,
  opens: openingOf,
  head: headOf,
  printChildren: (value) => {
    const text = textValue(value)?.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    const printed = text === undefined ? undefined : angularText(text);
    if (printed === undefined) {
      throw new UnprintableArgError('children');
    }
    return printed;
  },
};
