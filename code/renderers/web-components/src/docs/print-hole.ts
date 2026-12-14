import {
  type PrintHole,
  UnprintableArgError,
  printValue,
  unknownHoleKind,
} from 'storybook/internal/docs-tools/snippets';

import {
  cssDeclarations,
  escapeAttribute,
  printAttribute,
  quotedAttribute,
  slotText,
  slottedHtml,
  styleElement,
  styleRule,
} from '../snippet-values.ts';
import { escapeTemplateText } from '../lit-template.ts';
import type { HtmlHolePlace } from '../snippet-holes.ts';

// Prints a changed arg for a hole of a template from `build-story-docs.ts`, with the printer the
// static snippet prints a value in that place with; see `HtmlHolePlace`. Markup is escaped as the
// static snippet's is.
export const printHole: PrintHole<HtmlHolePlace> = (hole, changed) => {
  const arg = hole.arg ?? '';
  const value = printable(arg, changed);
  switch (hole.kind) {
    case 'code':
      return printValue(value, arg, { quote: "'", opaque: isLitValue });
    case 'prop':
      // Storybook's render skips a `null` or `undefined` arg, so the snippet binds none.
      return value === undefined || value === null
        ? ''
        : `.${hole.name ?? arg}=\${${printValue(value, arg, { quote: "'", opaque: isLitValue })}}`;
    case 'guard':
      throw new UnprintableArgError(arg);
    case 'attr':
      // Storybook's render sets an object, or a `true`-default field's `false`, as a property.
      if ((typeof value === 'object' && value !== null) || (value === false && hole.trueDefault)) {
        return `.${arg}=\${${printValue(value, arg, { quote: "'", opaque: isLitValue })}}`;
      }
      return escapeTemplateText(printMarkup(hole, value, changed));
    default:
      return escapeTemplateText(printMarkup(hole, value, changed));
  }
};

const printMarkup = (
  hole: Exclude<HtmlHolePlace, { kind: 'code' | 'prop' | 'guard' }> & { arg?: string },
  value: unknown,
  changed: unknown
): string => {
  const arg = hole.arg ?? '';
  switch (hole.kind) {
    case 'attr':
      return printAttribute(hole.name ?? arg, value, hole.mode === 'field') ?? '';
    case 'css':
      return escapeAttribute(cssDeclarations([{ name: hole.property ?? arg, value }]) ?? '');
    case 'cssattr': {
      const args = changed as Record<string, unknown>;
      const style = cssDeclarations(
        hole.properties
          .filter((property) => Object.hasOwn(args, property.arg))
          .map((property) => ({
            name: property.property,
            value: printable(property.arg, args[property.arg]),
          }))
      );
      return style === undefined ? '' : quotedAttribute('style', style);
    }
    case 'slot':
      return slottedHtml(hole.name, slotText(value));
    case 'rule':
      return isSet(value) ? styleRule(hole.selector, String(value)) : '';
    case 'style':
      return isSet(value)
        ? `${styleElement([{ selector: hole.selector, declarations: String(value) }])}\n`
        : '';
    default:
      return unknownHoleKind(hole);
  }
};

const isSet = (value: unknown) => value !== null && value !== undefined && value !== '';

// A function, or a lit template or directive, has no html the snippet could show.
function printable(arg: string, value: unknown): unknown {
  if (typeof value === 'function' || typeof value === 'symbol' || isLitValue(value)) {
    throw new UnprintableArgError(arg);
  }
  return value;
}

// Lit's own `isTemplateResult` and `isDirectiveResult` tests, so the manager, which bundles this
// printer, does not bundle `lit`.
const isLitValue = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  (('_$litType$' in value && value._$litType$ !== undefined) ||
    ('_$litDirective$' in value && value._$litDirective$ !== undefined));
