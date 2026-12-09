import {
  type PrintHole,
  UnprintableArgError,
  printArgsObject,
  printValue,
  unknownHoleKind,
} from 'storybook/internal/docs-tools/snippets';

import { type HtmlHolePlace, printText } from '../snippet-holes.ts';

// Prints a changed arg for a hole of a template from `build-story-docs.ts`: as code, or as the text
// of the html the story draws, which is shown as it reads, not as it stands in the literal.
export const printHole: PrintHole<HtmlHolePlace> = (hole, changed) => {
  const arg = hole.arg ?? '';
  switch (hole.kind) {
    case 'args':
      return printArgsObject(hole, changed as Record<string, unknown>);
    case 'code':
      if (typeof changed === 'function' || typeof changed === 'symbol') {
        throw new UnprintableArgError(arg);
      }
      return printValue(changed, arg, { quote: "'" });
    case 'text': {
      const text = printText(changed);
      if (text === undefined) {
        throw new UnprintableArgError(arg);
      }
      return text;
    }
    default:
      return unknownHoleKind(hole);
  }
};
