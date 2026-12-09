import {
  type PrintHole,
  UnprintableArgError,
  unknownHoleKind,
} from 'storybook/internal/docs-tools/snippets';

import {
  type AngularHolePlace,
  angularText,
  escapeAttributeExpression,
  inputBinding,
  printExpressionValue,
  textValue,
} from '../../snippet-values.ts';

// Fills a hole of a story's template with an arg a control changed, printed as the build prints
// the story's own args there: every value prints with `snippet-values.ts`. `AngularHolePlace`
// names each place. The holes are those of the template as it reads, out of the template literal
// of the snippet, so nothing is escaped for one.
export const printHole: PrintHole<AngularHolePlace> = (hole, value) => {
  const arg = hole.arg ?? '';
  const unprintable = (): never => {
    throw new UnprintableArgError(arg);
  };
  const expression = () => escapeAttributeExpression(printExpressionValue(value, unprintable));
  switch (hole.kind) {
    case 'bind':
      return expression();
    case 'prop':
      // `argsToTemplate` binds no input for an unset arg, and a function as an output instead.
      return value === undefined || typeof value === 'function'
        ? ''
        : inputBinding(arg, expression());
    case 'field':
      return printExpressionValue(value, unprintable);
    case 'text':
      return text(value) ?? unprintable();
    default:
      return unknownHoleKind(hole.kind);
  }
};

// Text as the build prints it, and a cleared arg as none.
const text = (value: unknown): string | undefined => {
  if (value === undefined) {
    return '';
  }
  const printed = textValue(value);
  return printed === undefined ? undefined : angularText(printed);
};
