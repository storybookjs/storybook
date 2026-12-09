import { registerCodeDialect, registerPrintHole } from 'storybook/internal/docs-tools/snippets';

import { codeDialect } from './code-dialect.ts';
import { printHole } from './print-hole.ts';

registerPrintHole(printHole);
registerCodeDialect(codeDialect);
