import {
  type PrintHole,
  UnprintableArgError,
  printValue,
  unknownHoleKind,
} from 'storybook/internal/docs-tools/snippets';

import {
  cssDeclarations,
  escapeAttribute,
  attributeBinding,
  isLitValue,
  printAttribute,
  printScript,
  quotedAttribute,
  slotText,
  slottedHtml,
  styleElement,
  styleRule,
} from '../snippet-values.ts';
import { escapeTemplateText } from '../lit-template.ts';
import type { HtmlHole, HtmlHolePlace } from '../snippet-holes.ts';

// Prints a changed arg for a hole of a template from `build-story-docs.ts`, with the printer the
// static snippet prints a value in that place with; see `HtmlHolePlace`. Markup is escaped as the
// static snippet's is.
export const printHole: PrintHole<HtmlHolePlace> = (hole, changed) =>
  hole.language === 'html' ? printHtmlHole(hole, changed) : printLitHole(hole, changed);

const printLitHole = (hole: Extract<HtmlHole, { language?: never }>, changed: unknown): string => {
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
      switch (attributeBinding(value, hole.trueDefault, hole.attrOnly)) {
        case 'attribute':
          return escapeTemplateText(printMarkup(hole, value, changed));
        case 'none':
          // Storybook's render drops an object an `-attr` key holds.
          return '';
        default:
          return `.${arg}=\${${printValue(value, arg, { quote: "'", opaque: isLitValue })}}`;
      }
    default:
      return escapeTemplateText(printMarkup(hole, value, changed));
  }
};

// The `<script>` after the element sets a value an attribute's arg holds as a property, and the
// render drops an object an `-attr` key holds, so the attribute prints nothing for either.
const printHtmlHole = (hole: Extract<HtmlHole, { language: 'html' }>, changed: unknown): string => {
  if (hole.kind === 'script') {
    return printScript(
      hole,
      Object.fromEntries(
        [...changedArgs(changed)].map(([arg, value]) => [arg, printable(arg, value)])
      )
    );
  }
  const arg = hole.arg ?? '';
  const value = printable(arg, changed);
  switch (hole.kind) {
    case 'guard':
      throw new UnprintableArgError(arg);
    case 'attr':
      switch (attributeBinding(value, hole.trueDefault, hole.attrOnly)) {
        case 'attribute':
          return printMarkup(hole, value, changed);
        default:
          return '';
      }
    default:
      return printMarkup(hole, value, changed);
  }
};

// The args a control changed, which core gives an `args` or `spread` hole as an object.
const changedArgs = (changed: unknown): Map<string, unknown> =>
  new Map(typeof changed === 'object' && changed !== null ? Object.entries(changed) : []);

const printMarkup = (
  hole: Exclude<HtmlHolePlace, { kind: 'code' | 'prop' | 'script' | 'guard' }> & { arg?: string },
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
      const args = changedArgs(changed);
      const style = cssDeclarations(
        hole.properties
          .filter((property) => args.has(property.arg))
          .map((property) => ({
            name: property.property,
            value: printable(property.arg, args.get(property.arg)),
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
